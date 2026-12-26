package dev.ljlinkpro;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.Test;

/** The retry loop after a network loss, with a simulated clock: no network, no real waiting. */
class NetworkRejoinTest {
    /** A sleeper that only moves a simulated clock forward. */
    private static final class FakeClock implements NetworkRejoin.Sleeper {
        final AtomicLong now = new AtomicLong();

        @Override
        public void sleep(long ms) {
            now.addAndGet(ms);
        }
    }

    @Test
    void theBackoffGrowsAndThenStaysAtThirtySeconds() {
        long first = NetworkRejoin.BACKOFF_MS[0];
        assertEquals(2_000, NetworkRejoin.delay(0, first));
        assertEquals(5_000, NetworkRejoin.delay(1, first));
        assertEquals(10_000, NetworkRejoin.delay(2, first));
        assertEquals(15_000, NetworkRejoin.delay(3, first));
        assertEquals(30_000, NetworkRejoin.delay(4, first));
        assertEquals(30_000, NetworkRejoin.delay(50, first));
        assertEquals(9_000, NetworkRejoin.delay(0, 9_000), "the first pause can be set (after a number conflict)");
        assertEquals(5_000, NetworkRejoin.delay(1, 9_000));
    }

    @Test
    void itKeepsTryingWithBackoffUntilTheJoinWorks() {
        FakeClock clock = new FakeClock();
        List<Long> attemptsAt = new ArrayList<>();
        List<Exception> errors = new ArrayList<>();
        NetworkRejoin r = new NetworkRejoin(NetworkRejoin.BACKOFF_MS[0], () -> false, () -> false, () -> {
            attemptsAt.add(clock.now.get());
            if (attemptsAt.size() == 2) {
                throw new java.net.SocketException("Network is unreachable");
            }
            return attemptsAt.size() == 6;
        }, clock, errors::add);
        r.run();

        assertEquals(List.of(2_000L, 7_000L, 17_000L, 32_000L, 62_000L, 92_000L), attemptsAt,
                "2, 5, 10, 15, then every 30 s; a failing attempt does not end the loop");
        assertEquals(6, r.attempts());
        assertEquals(1, errors.size());
    }

    @Test
    void aPauseEndsSoonAfterTheDevicesComeBack() {
        FakeClock clock = new FakeClock();
        List<Long> attemptsAt = new ArrayList<>();
        // The devices are back after 40 s, in the middle of the 15 s pause (32 s to 47 s).
        NetworkRejoin r = new NetworkRejoin(NetworkRejoin.BACKOFF_MS[0], () -> false, () -> clock.now.get() >= 40_000, () -> {
            attemptsAt.add(clock.now.get());
            return clock.now.get() >= 40_000;
        }, clock, e -> { });
        r.run();

        long last = attemptsAt.get(attemptsAt.size() - 1);
        assertTrue(last >= 40_000 && last <= 40_000 + NetworkRejoin.POLL_MS, "joined right after the devices came back: " + attemptsAt);
    }

    @Test
    void visibleDevicesDoNotShortenThePausesWhenTheJoinKeepsFailing() {
        FakeClock clock = new FakeClock();
        List<Long> attemptsAt = new ArrayList<>();
        NetworkRejoin r = new NetworkRejoin(NetworkRejoin.BACKOFF_MS[0], () -> false, () -> true, () -> {
            attemptsAt.add(clock.now.get());
            return attemptsAt.size() == 3;
        }, clock, e -> { });
        r.run();
        assertEquals(List.of(2_000L, 7_000L, 17_000L), attemptsAt);
    }

    @Test
    void itEndsWhenTheSearchStops() {
        FakeClock clock = new FakeClock();
        AtomicBoolean stopped = new AtomicBoolean();
        AtomicInteger attempts = new AtomicInteger();
        NetworkRejoin r = new NetworkRejoin(NetworkRejoin.BACKOFF_MS[0], stopped::get, () -> false, () -> {
            if (attempts.incrementAndGet() == 3) {
                stopped.set(true);
            }
            return false;
        }, clock, e -> { });
        r.run();
        assertEquals(3, attempts.get());
    }

    @Test
    void aFailingDeviceCheckOrAttemptDoesNotEndTheLoop() {
        FakeClock clock = new FakeClock();
        List<Long> attemptsAt = new ArrayList<>();
        List<Exception> errors = new ArrayList<>();
        NetworkRejoin r = new NetworkRejoin(NetworkRejoin.BACKOFF_MS[0], () -> false, () -> {
            throw new IllegalStateException("DeviceFinder stopped meanwhile");
        }, () -> {
            attemptsAt.add(clock.now.get());
            if (attemptsAt.size() == 1) {
                throw new IllegalStateException("VirtualCdj not running");
            }
            return attemptsAt.size() == 3;
        }, clock, e -> {
            errors.add(e);
            throw new IllegalArgumentException("the handler fails too");
        });
        r.run();

        assertEquals(List.of(2_000L, 7_000L, 17_000L), attemptsAt, "the pauses run their full length, the loop goes on");
        assertEquals(1, errors.size(), "the attempt's exception is reported, the device check's is not");
    }

    @Test
    void anErrorEndsTheLoop() {
        FakeClock clock = new FakeClock();
        AtomicInteger attempts = new AtomicInteger();
        NetworkRejoin r = new NetworkRejoin(NetworkRejoin.BACKOFF_MS[0], () -> false, () -> false, () -> {
            attempts.incrementAndGet();
            throw new OutOfMemoryError("test");
        }, clock, e -> { });
        org.junit.jupiter.api.Assertions.assertThrows(OutOfMemoryError.class, r::run);
        assertEquals(1, attempts.get());
    }
}
