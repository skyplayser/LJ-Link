package dev.ljlinkpro;

import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

/**
 * Joins the Pro DJ Link network again after the virtual CDJ was lost (ADR-048): waits 2, 5, 10, 15 s, then every 30 s
 * between attempts, until one works or the search stops. It waits without holding any lock. When the devices come back
 * during a pause (the DeviceFinder sees them again), the pause ends, so LJ Link rejoins as soon as the network is back.
 * The waiting and the attempt are passed in, so the loop can be tested without a network or a real clock.
 */
final class NetworkRejoin implements Runnable {
    /** Pauses before the attempts; the last one repeats. */
    static final long[] BACKOFF_MS = {2_000, 5_000, 10_000, 15_000, 30_000};
    /** How often a pause checks whether the search stopped or the devices came back. */
    static final long POLL_MS = 250;

    /** One attempt to join; true when LJ Link is connected again (or there is nothing left to do). */
    interface Attempt {
        boolean join() throws Exception;
    }

    interface Sleeper {
        void sleep(long ms) throws InterruptedException;
    }

    private final long firstDelayMs;
    private final BooleanSupplier stopped;
    private final BooleanSupplier devicesVisible;
    private final Attempt attempt;
    private final Sleeper sleeper;
    private final Consumer<Exception> failed;
    private volatile int attempts;

    /**
     * @param firstDelayMs   the pause before the first attempt (after a number conflict it grows with the conflicts)
     * @param devicesVisible true while DJ Link devices are seen on the network
     * @param failed         gets every exception of an attempt or a pause; the loop goes on (an {@link Error} ends it)
     */
    NetworkRejoin(long firstDelayMs, BooleanSupplier stopped, BooleanSupplier devicesVisible, Attempt attempt, Sleeper sleeper,
            Consumer<Exception> failed) {
        this.firstDelayMs = firstDelayMs;
        this.stopped = stopped;
        this.devicesVisible = devicesVisible;
        this.attempt = attempt;
        this.sleeper = sleeper;
        this.failed = failed;
    }

    /** The pause before attempt {@code round} (0 = the first). */
    static long delay(int round, long firstDelayMs) {
        if (round <= 0) {
            return firstDelayMs;
        }
        return BACKOFF_MS[Math.min(round, BACKOFF_MS.length - 1)];
    }

    /** Attempts made so far. */
    int attempts() {
        return attempts;
    }

    @Override
    public void run() {
        try {
            for (int round = 0; !stopped.getAsBoolean(); round++) {
                try {
                    if (!pause(delay(round, firstDelayMs))) {
                        return;
                    }
                } catch (RuntimeException e) {
                    report(e); // the attempt follows anyway
                }
                attempts++;
                try {
                    if (attempt.join()) {
                        return;
                    }
                } catch (InterruptedException e) {
                    throw e;
                } catch (Exception e) {
                    report(e);
                }
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt(); // stop(): end at once
        }
    }

    /**
     * Waits up to {@code ms}. Ends early when the devices were not visible at the start of the pause and are now (the
     * network is back); visible devices alone do not shorten it, or a join that keeps failing would be tried every
     * POLL_MS. False when the search stopped meanwhile.
     */
    private boolean pause(long ms) throws InterruptedException {
        boolean visibleBefore = visible();
        for (long waited = 0; waited < ms; waited += POLL_MS) {
            if (stopped.getAsBoolean()) {
                return false;
            }
            if (!visibleBefore && visible()) {
                break;
            }
            sleeper.sleep(Math.min(POLL_MS, ms - waited));
        }
        return !stopped.getAsBoolean();
    }

    /** Whether devices are seen; a failing check counts as "none" (not reported: it is asked every POLL_MS). */
    private boolean visible() {
        try {
            return devicesVisible.getAsBoolean();
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** Hands an exception on; one from the handler itself must not end the loop either. */
    private void report(Exception e) {
        try {
            failed.accept(e);
        } catch (RuntimeException ignored) {
            // nothing more to do: the next attempt follows
        }
    }
}
