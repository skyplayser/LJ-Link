package dev.ljlinkpro;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/**
 * What LJ Link does when beat-link shuts the virtual CDJ down: after a network loss it keeps reconnecting, after a real
 * player number conflict it says so. Simulated: the rejoin attempt and the waiting are replaced, no network is used.
 */
class ProDjLinkRejoinTest {
    // The log lines beat-link 8.0.0 writes right before it stops the virtual CDJ (VirtualCdj.java 996, 1212, 2865).
    static final String READ_FAILED = "[DeviceStatus receiver] WARN org.deepsymmetry.beatlink.VirtualCdj - Problem reading from"
            + " DeviceStatus socket, flushing DeviceFinder due to likely network change and shutting down.";
    static final String SEND_FAILED = "[beat-link VirtualCdj announcement sender] WARN org.deepsymmetry.beatlink.VirtualCdj - Unable"
            + " to send announcement packet, flushing DeviceFinder due to likely network change and shutting down.";
    static final String CLAIMED = "[beat-link VirtualCdj status receiver] WARN org.deepsymmetry.beatlink.VirtualCdj - Another device"
            + " has claimed it owns our device number, shutting down.";

    private ProDjLinkSource source;

    private ProDjLinkSource source(Hub.Scope scope) {
        source = new ProDjLinkSource(scope);
        return source;
    }

    @AfterEach
    void stopSource() {
        if (source != null) {
            source.stop();
        }
        ProDjLinkSource.forgetLossHint();
    }

    private static boolean waitFor(java.util.function.BooleanSupplier condition, long ms) throws InterruptedException {
        long end = System.currentTimeMillis() + ms;
        while (!condition.getAsBoolean()) {
            if (System.currentTimeMillis() > end) {
                return false;
            }
            Thread.sleep(5);
        }
        return true;
    }

    private static long rejoinThreads() {
        return Thread.getAllStackTraces().keySet().stream()
                .filter(t -> t.isAlive() && t.getName().equals("prodjlink-rejoin")).count();
    }

    @Test
    void theLogLinesTellANetworkLossFromANumberConflict() {
        assertEquals(ProDjLinkSource.LossCause.NETWORK, ProDjLinkSource.lossCauseOf(READ_FAILED));
        assertEquals(ProDjLinkSource.LossCause.NETWORK, ProDjLinkSource.lossCauseOf(SEND_FAILED));
        assertEquals(ProDjLinkSource.LossCause.NETWORK, ProDjLinkSource.lossCauseOf(
                "[main] WARN org.deepsymmetry.beatlink.DeviceFinder - Problem reading from DeviceAnnouncement socket, stopping"));
        assertEquals(ProDjLinkSource.LossCause.NUMBER_CLAIMED, ProDjLinkSource.lossCauseOf(CLAIMED));
        assertNull(ProDjLinkSource.lossCauseOf("Another device is defending device number 7, so we can't use it."));
        assertNull(ProDjLinkSource.lossCauseOf(null));

        ProDjLinkSource.noteLogLine(READ_FAILED);
        assertEquals(ProDjLinkSource.LossCause.NETWORK, ProDjLinkSource.takeLossCause(System.currentTimeMillis()));
        assertEquals(ProDjLinkSource.LossCause.UNKNOWN, ProDjLinkSource.takeLossCause(System.currentTimeMillis()),
                "a hint is used once");
        ProDjLinkSource.noteLogLine(CLAIMED);
        assertEquals(ProDjLinkSource.LossCause.UNKNOWN, ProDjLinkSource.takeLossCause(System.currentTimeMillis() + 60_000),
                "an old hint does not explain a later loss");
    }

    @Test
    void afterRepeatedNetworkLossesItKeepsReconnectingAndNeverBlamesThePlayerNumber() throws Exception {
        Hub hub = new Hub();
        Hub.Scope scope = hub.scope("pioneer", "pioneer", true, "Pro DJ Link");
        ProDjLinkSource s = source(scope);
        AtomicInteger attempts = new AtomicInteger();
        s.rejoinSleeper = ms -> Thread.sleep(1);
        s.rejoinAttempt = () -> attempts.incrementAndGet() >= 8; // the network is back after seven tries

        for (int i = 0; i < 5; i++) { // five losses in a row, each within a minute of joining
            s.joinedAt = System.currentTimeMillis();
            ProDjLinkSource.noteLogLine(i % 2 == 0 ? READ_FAILED : SEND_FAILED);
            s.onVirtualCdjLost();
            assertEquals("searching", scope.phase(), "loss " + (i + 1));
            assertEquals(ProDjLinkSource.NETWORK_LOST, scope.message);
        }
        assertTrue(waitFor(() -> attempts.get() >= 8, 5_000), "it keeps trying, tries: " + attempts.get());
        assertTrue(waitFor(() -> s.rejoinThread() == null || !s.rejoinThread().isAlive(), 5_000));
        assertFalse(scope.message.contains("player number"), scope.message);
        assertEquals(0, s.lostInARow(), "network losses are not counted as number conflicts");
        String report = String.join("\n", s.summary(false, List.of()));
        assertTrue(report.contains("network connection lost 5 times"), report);
        assertTrue(report.contains("rejoin attempts 8"), report);
        assertFalse(report.contains("claimed LJ Link's player number"), report);
    }

    @Test
    void aRealNumberConflictIsStillReportedAsSuch() throws Exception {
        Hub hub = new Hub();
        Hub.Scope scope = hub.scope("pioneer", "pioneer", true, "Pro DJ Link");
        ProDjLinkSource s = source(scope);
        AtomicBoolean waiting = new AtomicBoolean(true);
        s.rejoinSleeper = ms -> {
            while (waiting.get()) {
                Thread.sleep(5);
            }
        };
        s.rejoinAttempt = () -> false;
        for (int i = 0; i < 4; i++) {
            s.joinedAt = System.currentTimeMillis();
            ProDjLinkSource.noteLogLine(CLAIMED);
            s.onVirtualCdjLost();
        }
        assertEquals("error", scope.phase());
        assertTrue(scope.message.contains("player number"), scope.message);
        assertEquals(4, s.lostInARow());
        waiting.set(false);
    }

    @Test
    void stopDuringTheWaitReturnsAtOnceAndEndsTheRejoinThread() throws Exception {
        Hub hub = new Hub();
        Hub.Scope scope = hub.scope("pioneer", "pioneer", true, "Pro DJ Link");
        ProDjLinkSource s = source(scope);
        AtomicInteger attempts = new AtomicInteger();
        s.rejoinAttempt = () -> attempts.incrementAndGet() < 0; // never works: the network stays away
        s.devicesVisible = () -> false;
        // Real waiting (Thread.sleep): 2 s, then 5 s ...
        ProDjLinkSource.noteLogLine(READ_FAILED);
        s.onVirtualCdjLost();
        Thread rejoin = s.rejoinThread();
        assertNotNull(rejoin);
        assertTrue(waitFor(() -> rejoin.getState() == Thread.State.TIMED_WAITING, 2_000), "the rejoin thread waits");

        long t0 = System.nanoTime();
        s.stop();
        long ms = (System.nanoTime() - t0) / 1_000_000;
        assertTrue(ms < 1_000, "stop() returned after " + ms + " ms");
        rejoin.join(1_000);
        assertFalse(rejoin.isAlive(), "the rejoin thread ended");
        assertEquals(0, attempts.get(), "no attempt after stop()");
    }

    @Test
    void aLossWhileTheJoinIsFinishingIsNotMissed() throws Exception {
        Hub hub = new Hub();
        Hub.Scope scope = hub.scope("pioneer", "pioneer", true, "Pro DJ Link");
        ProDjLinkSource s = source(scope);
        AtomicInteger attempts = new AtomicInteger();
        java.util.concurrent.atomic.AtomicReference<Thread> rejoin = new java.util.concurrent.atomic.AtomicReference<>();
        s.rejoinSleeper = ms -> Thread.sleep(1);
        s.rejoinAttempt = () -> {
            rejoin.set(Thread.currentThread());
            if (attempts.incrementAndGet() == 1) {
                // joined, and lost again before the rejoin thread ended
                ProDjLinkSource.noteLogLine(SEND_FAILED);
                s.onVirtualCdjLost();
            }
            return true;
        };
        ProDjLinkSource.noteLogLine(READ_FAILED);
        s.onVirtualCdjLost();
        assertTrue(waitFor(() -> s.rejoinThread() == null, 5_000));
        assertEquals(2, attempts.get(), "the second loss got a rejoin of its own");
        rejoin.get().join(2_000); // it is cleared just before the thread ends
        assertEquals(0, rejoinThreads());
    }

    @Test
    void noLockIsHeldWhileWaitingAndThereIsOnlyOneRejoinThread() throws Exception {
        Hub hub = new Hub();
        Hub.Scope scope = hub.scope("pioneer", "pioneer", true, "Pro DJ Link");
        ProDjLinkSource s = source(scope);
        AtomicInteger lockedWaits = new AtomicInteger();
        AtomicInteger waits = new AtomicInteger();
        s.rejoinSleeper = ms -> {
            waits.incrementAndGet();
            if (Thread.holdsLock(s.lifecycle)) {
                lockedWaits.incrementAndGet();
            }
            Thread.sleep(Math.min(ms, 20));
        };
        s.rejoinAttempt = () -> false;
        s.devicesVisible = () -> false;
        for (int i = 0; i < 3; i++) {
            ProDjLinkSource.noteLogLine(READ_FAILED);
            s.onVirtualCdjLost();
        }
        assertTrue(waitFor(() -> waits.get() > 20, 5_000));
        assertEquals(0, lockedWaits.get(), "the lifecycle lock is never held while waiting");
        assertEquals(1, rejoinThreads(), "losses while reconnecting start no second rejoin thread");

        // "Search again" and "Stop" take the lifecycle lock: it is free while the rejoin waits.
        Thread taker = new Thread(() -> {
            synchronized (s.lifecycle) {
                // got it
            }
        });
        taker.start();
        taker.join(500);
        assertFalse(taker.isAlive(), "the lifecycle lock was free");
    }

    @Test
    void connectedDoesNotCoverTheLossMessageWhileTheRejoinRuns() throws Exception {
        Hub hub = new Hub();
        Hub.Scope scope = hub.scope("pioneer", "pioneer", true, "Pro DJ Link");
        ProDjLinkSource s = source(scope);
        s.rejoinSleeper = ms -> Thread.sleep(Math.min(ms, 20));
        s.rejoinAttempt = () -> false;
        s.devicesVisible = () -> false;

        // A join (the first one after "Search", or a number change) begins, and the network goes while it finishes.
        int lossesAtJoin = s.lossCount();
        ProDjLinkSource.noteLogLine(READ_FAILED);
        s.onVirtualCdjLost();
        assertEquals(ProDjLinkSource.NETWORK_LOST, scope.message);
        s.showConnected("Connected", lossesAtJoin);
        assertEquals(ProDjLinkSource.NETWORK_LOST, scope.message, "a loss came after the join began");
        s.showConnected("Connected", s.lossCount());
        assertEquals(ProDjLinkSource.NETWORK_LOST, scope.message, "the rejoin of another thread is still running");
        assertEquals("searching", scope.phase());
    }

    @Test
    void connectedIsShownWhenNoLossCameMeanwhile() {
        Hub hub = new Hub();
        Hub.Scope scope = hub.scope("pioneer", "pioneer", true, "Pro DJ Link");
        ProDjLinkSource s = source(scope);
        s.showConnected("Connected", s.lossCount());
        assertEquals("monitoring", scope.phase());
        assertEquals("Connected", scope.message);
    }
}
