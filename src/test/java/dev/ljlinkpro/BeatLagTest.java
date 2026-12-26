package dev.ljlinkpro;

import java.lang.reflect.Field;
import java.net.DatagramPacket;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.util.Map;

import org.deepsymmetry.beatlink.Beat;
import org.deepsymmetry.beatlink.BeatListener;
import org.deepsymmetry.beatlink.CdjStatus;
import org.deepsymmetry.beatlink.DeviceUpdate;
import org.deepsymmetry.beatlink.DeviceUpdateListener;
import org.deepsymmetry.beatlink.data.BeatGrid;
import org.deepsymmetry.beatlink.data.BeatGridFinder;
import org.deepsymmetry.beatlink.data.DataReference;
import org.deepsymmetry.beatlink.data.DeckReference;
import org.deepsymmetry.beatlink.data.TimeFinder;
import org.deepsymmetry.beatlink.data.TrackPositionUpdate;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * beat-link 8.0.0's TimeFinder can stay exactly one beat behind a player without precise positions (NXS2 and older) for
 * the rest of the track (support case "timeline a bit off until the next song", 2026-12-26). These tests drive the real
 * TimeFinder with synthetic status and beat packets of a CDJ-2000NXS2 and then check {@link BeatLag}, which corrects it.
 * No hardware involved.
 */
class BeatLagTest {
    private static final byte[] HEADER = {0x51, 0x73, 0x70, 0x74, 0x31, 0x57, 0x6d, 0x4a, 0x4f, 0x4c};
    private static final int PLAYER = 3;
    private static final long MS = 1_000_000L;
    /** 120 BPM: beat n at n * 500 ms, four beats a bar, beat 1 is the first beat of a bar. */
    private static final int BEATS = 400;
    private static final long BEAT_MS = 500;

    private BeatGrid grid;
    private long origin;
    private boolean finderWasRunning;

    private static BeatGrid grid() {
        int[] inBar = new int[BEATS];
        int[] bpm = new int[BEATS];
        long[] times = new long[BEATS];
        for (int i = 0; i < BEATS; i++) {
            inBar[i] = i % 4 + 1;
            bpm[i] = 12000;
            times[i] = (i + 1) * BEAT_MS;
        }
        return new BeatGrid(new DataReference(PLAYER, CdjStatus.TrackSourceSlot.USB_SLOT, 1), inBar, bpm, times);
    }

    /**
     * A beat grid whose bar count is one beat behind the player's (an edited, unsaved or outdated grid): every beat has
     * the place in the bar of the beat before, so the beat after TimeFinder's (right) beat matches the beat packet.
     */
    private static BeatGrid gridOneBeatOff() {
        BeatGrid g = grid();
        int[] inBar = new int[BEATS];
        int[] bpm = new int[BEATS];
        long[] times = new long[BEATS];
        for (int i = 0; i < BEATS; i++) {
            inBar[i] = (i + 3) % 4 + 1;
            bpm[i] = 12000;
            times[i] = g.getTimeWithinTrack(i + 1);
        }
        return new BeatGrid(new DataReference(PLAYER, CdjStatus.TrackSourceSlot.USB_SLOT, 1), inBar, bpm, times);
    }

    private void useGrid(BeatGrid g) throws Exception {
        Map<DeckReference, BeatGrid> cache = field(BeatGridFinder.getInstance(), "hotCache");
        cache.put(DeckReference.getDeckReference(PLAYER, 0), g);
        grid = g;
    }

    private static void forgetTimeFinderPosition() throws Exception {
        Map<Integer, ?> positions = field(TimeFinder.getInstance(), "positions");
        positions.remove(PLAYER);
    }

    private static byte[] packet(int length, int type) {
        byte[] b = new byte[length];
        System.arraycopy(HEADER, 0, b, 0, HEADER.length);
        b[0x0a] = (byte) type;
        byte[] n = "CDJ-2000NXS2".getBytes(StandardCharsets.US_ASCII);
        System.arraycopy(n, 0, b, 0x0b, n.length);
        b[0x21] = (byte) PLAYER;
        int payload = b.length - 36;
        b[0x22] = (byte) (payload >> 8);
        b[0x23] = (byte) payload;
        b[0x24] = (byte) PLAYER;
        return b;
    }

    private static void stamp(DeviceUpdate u, long nanos) throws Exception {
        Field f = DeviceUpdate.class.getDeclaredField("timestamp");
        f.setAccessible(true);
        f.setLong(u, nanos);
    }

    /** Status of a player playing forward at +0 % in the given beat. */
    private CdjStatus status(long atMs, int beat) throws Exception {
        byte[] b = packet(0x11c, 0x0a);
        b[0x2f] = 1; // rekordbox id 1, the one of the beat grid
        b[0x7b] = 3; // play state 1: playing
        b[0x89] = 0x40; // status flags: playing
        b[0x8d] = 0x10; // pitch 0x100000 = +0 %
        b[0x92] = (byte) (12000 >> 8);
        b[0x93] = (byte) 12000;
        b[0x9d] = 13; // play state 3: forward, CDJ mode
        b[0xa0] = (byte) (beat >> 24);
        b[0xa1] = (byte) (beat >> 16);
        b[0xa2] = (byte) (beat >> 8);
        b[0xa3] = (byte) beat;
        b[0xa6] = (byte) ((beat - 1) % 4 + 1);
        CdjStatus s = new CdjStatus(new DatagramPacket(b, b.length, InetAddress.getLoopbackAddress(), 50002));
        stamp(s, origin + atMs * MS);
        return s;
    }

    private Beat beat(long atMs, int beat) throws Exception {
        byte[] b = packet(0x60, 0x28);
        b[0x55] = 0x10;
        b[0x5a] = (byte) (12000 >> 8);
        b[0x5b] = (byte) 12000;
        b[0x5c] = (byte) ((beat - 1) % 4 + 1);
        Beat x = new Beat(new DatagramPacket(b, b.length, InetAddress.getLoopbackAddress(), 50001));
        stamp(x, origin + atMs * MS);
        return x;
    }

    @SuppressWarnings("unchecked")
    private static <T> T field(Object owner, String name) throws Exception {
        Field f = owner.getClass().getDeclaredField(name);
        f.setAccessible(true);
        return (T) f.get(owner);
    }

    @BeforeEach
    void setUp() throws Exception {
        grid = grid();
        origin = System.nanoTime();
        BeatGridFinder finder = BeatGridFinder.getInstance();
        finderWasRunning = ((java.util.concurrent.atomic.AtomicBoolean) field(finder, "running")).getAndSet(true);
        Map<DeckReference, BeatGrid> cache = field(finder, "hotCache");
        cache.put(DeckReference.getDeckReference(PLAYER, 0), grid);
    }

    @AfterEach
    void tearDown() throws Exception {
        BeatGridFinder finder = BeatGridFinder.getInstance();
        Map<DeckReference, BeatGrid> cache = field(finder, "hotCache");
        cache.remove(DeckReference.getDeckReference(PLAYER, 0));
        ((java.util.concurrent.atomic.AtomicBoolean) field(finder, "running")).set(finderWasRunning);
        Map<Integer, ?> positions = field(TimeFinder.getInstance(), "positions");
        positions.remove(PLAYER);
        Map<Integer, ?> updates = field(TimeFinder.getInstance(), "updates");
        updates.remove(PLAYER);
    }

    private static TrackPositionUpdate latest() throws Exception {
        Map<Integer, TrackPositionUpdate> positions = field(TimeFinder.getInstance(), "positions");
        return positions.get(PLAYER);
    }

    /** TimeFinder.getTimeFor at the given test time (its own formula, at our clock instead of System.nanoTime). */
    private long timeFinderAt(long atMs) throws Exception {
        TrackPositionUpdate u = latest();
        long elapsed = (origin + atMs * MS - u.timestamp) / MS;
        return u.playing ? u.milliseconds + Math.round(u.pitch * elapsed) : u.milliseconds;
    }

    /**
     * The player plays at +0 % from {@code startPos} (track ms) at test time 0 and jumps to {@code jumpTo} at test time
     * {@code jumpAt} (none when negative). Status packets every 200 ms, a beat packet exactly on every beat it plays
     * through (a beat and a status in the same millisecond: the beat first), fed to the real TimeFinder in time order;
     * after each packet {@code lag} (if any) gets what the source gives it. Returns TimeFinder's (corrected) position
     * minus the true one at {@code endMs}.
     */
    private long run(long startPos, long jumpAt, long jumpTo, long endMs, BeatLag lag) throws Exception {
        DeviceUpdateListener statusListener = field(TimeFinder.getInstance(), "updateListener");
        BeatListener beatListener = field(TimeFinder.getInstance(), "beatListener");
        long before = -1;
        for (long t = 0; t <= endMs; t++) {
            long pos = jumpAt >= 0 && t >= jumpAt ? jumpTo + (t - jumpAt) : startPos + t;
            boolean jumped = jumpAt >= 0 && t == jumpAt;
            if (before >= 0 && !jumped && pos / BEAT_MS > before / BEAT_MS) {
                Beat b = beat(t, (int) (pos / BEAT_MS));
                beatListener.newBeat(b);
                if (lag != null) {
                    lag.onBeat(latest(), b.getTimestamp(), b.getBeatWithinBar(), false);
                    lag.see(latest());
                }
            }
            if (t % 200 == 0) {
                statusListener.received(status(t, (int) (pos / BEAT_MS)));
                if (lag != null) {
                    lag.see(latest());
                }
            }
            before = pos;
        }
        long shown = timeFinderAt(endMs);
        if (lag != null) {
            shown = lag.apply(shown);
        }
        long truth = jumpAt >= 0 ? jumpTo + (endMs - jumpAt) : startPos + endMs;
        return shown - truth;
    }

    private long run(long startPos, long endMs, BeatLag lag) throws Exception {
        return run(startPos, -1, 0, endMs, lag);
    }

    @Test
    void beatLinkStaysOneBeatBehindAfterStartingLateInABeat() throws Exception {
        // TimeFinder puts a player it first sees (or that jumped, or was moved while paused) at the start of the beat its
        // status reports. Here the next beat packet comes before the next status; TimeFinder's position is then less than
        // a fifth into the beat, so it takes the packet as "out of order" and keeps the old beat, and does the same on
        // every later beat: one beat behind for the rest of the track.
        assertEquals(-BEAT_MS, run(20 * BEAT_MS + 450, 30_000, null), 2, "beat-link 8.0.0 itself (characterization)");
    }

    @Test
    void beatLinkIsRightWhenAStatusComesBeforeTheNextBeat() throws Exception {
        assertEquals(0, run(20 * BEAT_MS + 250, 30_000, null), 2, "beat-link 8.0.0 itself (characterization)");
    }

    @Test
    void theOneBeatLagIsCorrected() throws Exception {
        BeatLag lag = new BeatLag();
        assertEquals(0, run(20 * BEAT_MS + 450, 30_000, lag), 2);
        assertEquals(1, lag.corrections(), "found once, then kept on every beat");
        assertTrue(lag.correcting());
    }

    @Test
    void aRightPositionIsLeftAlone() throws Exception {
        BeatLag lag = new BeatLag();
        assertEquals(0, run(20 * BEAT_MS + 250, 30_000, lag), 2);
        assertEquals(0, lag.corrections());
    }

    @Test
    void aJumpLateInABeatLeavesBeatLinkBehindAndIsCorrected() throws Exception {
        // A beat jump or needle search while playing that lands late in a beat.
        assertEquals(-BEAT_MS, run(20 * BEAT_MS + 250, 10_000, 60 * BEAT_MS + 350, 30_000, null), 2, "beat-link 8.0.0 itself");
        BeatLag lag = new BeatLag();
        assertEquals(0, run(20 * BEAT_MS + 250, 10_000, 60 * BEAT_MS + 350, 30_000, lag), 2);
    }

    @Test
    void theCorrectionEndsWhenBeatLinkJumpsAndIsRightAgain() throws Exception {
        // Behind first; then a jump that beat-link gets right by itself: the old correction must not stay.
        assertEquals(0, run(20 * BEAT_MS + 450, 10_000, 60 * BEAT_MS + 50, 30_000, null), 2, "beat-link 8.0.0 itself");
        BeatLag lag = new BeatLag();
        assertEquals(0, run(20 * BEAT_MS + 450, 10_000, 60 * BEAT_MS + 50, 30_000, lag), 2);
        assertFalse(lag.correcting());
    }

    private static TrackPositionUpdate update(long atMs, long ms, int beat, boolean fromBeat, boolean playing, boolean reverse,
                                              BeatGrid g) {
        return new TrackPositionUpdate(atMs * MS, ms, beat, fromBeat, playing, 1.0, reverse, g, false, fromBeat);
    }

    @Test
    void noCorrectionWhileLoopingOrWithoutTheBeatInTheBar() {
        BeatGrid g = grid();
        // TimeFinder on beat 20 (fourth in the bar), the packet says first in the bar (beat 21): one beat behind ...
        TrackPositionUpdate u = update(0, 20 * BEAT_MS, 20, true, true, false, g);
        BeatLag lag = new BeatLag();
        lag.onBeat(u, 0, 1, true);
        assertFalse(lag.correcting(), "a loop of three beats looks the same");
        lag.onBeat(u, 0, 0, false);
        assertFalse(lag.correcting(), "beat within the bar unknown");
        lag.onBeat(u, 0, 2, false);
        assertFalse(lag.correcting(), "neither this nor the next beat: no guess");
        lag.onBeat(u, 0, 1, false);
        assertTrue(lag.correcting());
        assertEquals(20 * BEAT_MS + 10 + BEAT_MS, lag.apply(20 * BEAT_MS + 10));
        assertEquals(-1, lag.apply(-1), "unknown stays unknown");
        lag.see(null);
        assertFalse(lag.correcting(), "TimeFinder lost the position");
    }

    @Test
    void aPauseKeepsTheCorrectionAndAnotherTrackEndsIt() {
        BeatGrid g = grid();
        BeatLag lag = new BeatLag();
        lag.onBeat(update(0, 20 * BEAT_MS, 20, true, true, false, g), 0, 1, false);
        // Paused 120 ms later where TimeFinder carried the position to: a continuation, the lag stays.
        lag.see(update(120, 20 * BEAT_MS + 120, 21, false, false, false, g));
        assertTrue(lag.correcting());
        lag.see(update(900, 20 * BEAT_MS + 120, 21, false, false, false, g));
        assertTrue(lag.correcting(), "still paused at the same place");
        lag.see(update(1000, 1000, 2, false, false, false, grid()));
        assertFalse(lag.correcting(), "another beat grid: another track");
    }

    @Test
    void reversePlayIsCarriedOnBackwards() {
        BeatGrid g = grid();
        TrackPositionUpdate back = update(0, 10_000, 19, false, true, true, g);
        assertEquals(9_800, BeatLag.timeAt(back, 200 * MS));
        assertTrue(BeatLag.continues(back, update(200, 9_800, 19, false, true, true, g)));
        assertFalse(BeatLag.continues(back, update(200, 10_200, 20, false, true, false, g)), "forward again from the same place is a jump");
    }

    @Test
    void aGridOneBeatOffIsNotTakenForALag() throws Exception {
        // QS 2026-12-26: TimeFinder is right (a status comes before the next beat), but the grid's bar count is one beat
        // behind the player's for the whole track. Without a fresh anchor that TimeFinder kept, nothing is corrected.
        useGrid(gridOneBeatOff());
        BeatLag lag = new BeatLag();
        assertEquals(0, run(20 * BEAT_MS + 250, 30_000, lag), 2);
        assertEquals(0, lag.corrections());

        forgetTimeFinderPosition();
        lag = new BeatLag();
        assertEquals(0, run(20 * BEAT_MS + 250, 10_000, 60 * BEAT_MS + 50, 30_000, lag), 2, "a jump beat-link gets right");
        assertEquals(0, lag.corrections());
    }

    @Test
    void aNewCorrectionNeedsAFreshAnchorThatTimeFinderKept() {
        BeatGrid g = grid();
        // Beat 20 is fourth in the bar, 21 first, 22 second.
        BeatLag lag = new BeatLag();
        lag.see(update(0, 20 * BEAT_MS, 20, false, true, false, g)); // anchored on beat 20
        lag.see(update(200, 20 * BEAT_MS + 200, 20, false, true, false, g)); // carried on
        lag.onBeat(update(450, 21 * BEAT_MS, 21, true, true, false, g), 450 * MS, 2, false);
        assertFalse(lag.correcting(), "TimeFinder moved on from its anchor: the packet's bar alone proves nothing");
        lag.onBeat(update(950, 22 * BEAT_MS, 22, true, true, false, g), 950 * MS, 3, false);
        assertFalse(lag.correcting());

        lag = new BeatLag();
        lag.see(update(0, 20 * BEAT_MS + 100, 20, false, true, false, g));
        lag.see(update(150, 20 * BEAT_MS, 20, false, false, false, g)); // jogged back to beat 20 while paused: an anchor
        lag.onBeat(update(10_150, 20 * BEAT_MS, 20, true, true, false, g), 10_150 * MS, 1, false);
        assertTrue(lag.correcting(), "played again 10 s later, the beat packet came before a status: kept on beat 20");

        lag = new BeatLag();
        lag.see(update(0, 20 * BEAT_MS, 20, false, true, false, g));
        lag.onBeat(update(50, 20 * BEAT_MS, 20, true, true, false, g), 50 * MS, 1, false);
        assertTrue(lag.correcting(), "anchored on beat 20 and kept it on the next beat packet");
        lag.onBeat(update(550, 21 * BEAT_MS, 21, true, true, false, g), 550 * MS, 2, false);
        assertTrue(lag.correcting(), "a running correction is confirmed on every beat");
        assertEquals(1, lag.corrections());
    }

    @Test
    void anUpdateThatIsNotTimeFindersOneForThisBeatIsIgnored() {
        BeatGrid g = grid();
        BeatLag lag = new BeatLag();
        TrackPositionUpdate u = update(50, 20 * BEAT_MS, 20, true, true, false, g);
        lag.onBeat(u, 49 * MS, 1, false);
        assertFalse(lag.correcting(), "TimeFinder's newest update is from another beat packet");
        lag.onBeat(u, 50 * MS, 1, false);
        assertTrue(lag.correcting());
    }

    @Test
    void anOlderUpdateSeenLateDoesNotEndTheCorrection() {
        BeatGrid g = grid();
        BeatLag lag = new BeatLag();
        lag.see(update(0, 20 * BEAT_MS, 20, false, true, false, g));
        lag.onBeat(update(50, 20 * BEAT_MS, 20, true, true, false, g), 50 * MS, 1, false);
        assertTrue(lag.correcting());
        // The position poll read an update before the beat thread replaced it and hands it over afterwards.
        lag.see(update(40, 19 * BEAT_MS, 19, false, true, false, g));
        assertTrue(lag.correcting(), "older than the last update: ignored");
    }
}
