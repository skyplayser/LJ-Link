package dev.ljlinkpro;

import java.util.concurrent.TimeUnit;

import org.deepsymmetry.beatlink.data.BeatGrid;
import org.deepsymmetry.beatlink.data.TrackPositionUpdate;

/**
 * Corrects a lag of exactly one beat that beat-link's {@code TimeFinder} (8.0.0) can keep for a player without precise
 * positions (NXS2 and older) until the next track (ADR-047).
 * <p>
 * Between beats TimeFinder carries the position on with the pitch and only corrects it when it is two beats or more away
 * from the beat number in the player's status; after a jump, when it first sees a playing player, or when the player
 * was moved while paused, it puts the position at the start of the reported beat. On a beat packet it takes the next
 * beat only if its last stored position (not the carried-on one) is at least a fifth into the current beat, otherwise
 * it counts the packet as "out of order" and keeps the beat. When the next beat packet follows such an anchor before
 * another status (a needle search or beat jump landing late in a beat, a jog while paused, a loop at high tempo), the
 * position lands on the previous beat, and from then on every beat packet confirms the previous beat and every status
 * accepts it (one beat is less than two): one beat behind until the next jump or track.
 * <p>
 * The beat packet itself tells the beat within the bar (1-4), and the beat grid knows it for every beat. A new correction
 * starts only when TimeFinder has just anchored (the first update for this player or track, or an update that does not
 * continue the last one, since the last beat packet and while playing within the last two beats) and the beat packet
 * left it on the anchored beat, which is exactly how
 * the lag comes about; and only if the anchored beat's place in the bar differs from the packet while the next beat
 * matches. Then that beat's length is added until TimeFinder moves on by itself in another way (a jump or a new track:
 * its next update does not continue the last one) or a beat packet shows it right again; a running correction is
 * confirmed on every beat packet. A beat grid whose bar count differs from the player's for the whole track (edited,
 * unsaved, outdated) therefore does not shift a right position. Not while looping (a loop of three beats would look the
 * same), and only for packets with a meaningful beat within the bar.
 */
final class BeatLag {
    /** beat-link rounds to whole milliseconds twice; a continued update is within this of the carried-on one. */
    static final long CONTINUE_TOLERANCE_MS = 3;
    /** How many beats (at the player's tempo) an anchor counts as fresh. */
    static final int FRESH_ANCHOR_BEATS = 2;

    private TrackPositionUpdate last;
    /** The update before {@link #last}, for a beat update the position poll saw before {@link #onBeat} did. */
    private TrackPositionUpdate previous;
    /** TimeFinder's latest anchor seen by the poll (an update that did not continue the one before), or null. */
    private TrackPositionUpdate anchor;
    private long offsetMs;
    private long corrections;

    /**
     * TimeFinder has just taken a beat packet (BeatFinder notifies it before every other listener).
     *
     * @param u           TimeFinder's newest update for the player
     * @param beatNanos   the timestamp of the beat packet; TimeFinder gives its update for that packet the same one
     * @param packetInBar the beat within the bar of the packet (1-4, 0 unknown)
     * @param looping     whether the player's latest status says it plays a loop
     */
    synchronized void onBeat(TrackPositionUpdate u, long beatNanos, int packetInBar, boolean looping) {
        if (u == null || !u.fromBeat || u.timestamp != beatNanos) {
            return; // a status was faster, or this is not TimeFinder's update for this packet; the next beat decides
        }
        TrackPositionUpdate prev = u == last ? previous : last;
        if (u != last) {
            previous = last;
            last = u;
        }
        BeatGrid g = u.beatGrid;
        int b = u.beatNumber;
        long off = 0;
        if (!u.precise && !looping && g != null && packetInBar >= 1 && packetInBar <= 4 && b >= 1 && b < g.beatCount
                && g.getBeatWithinBar(b) != packetInBar && g.getBeatWithinBar(b + 1) == packetInBar) {
            long beatMs = g.getTimeWithinTrack(b + 1) - g.getTimeWithinTrack(b);
            if (offsetMs != 0 || freshAnchor(prev, u, beatMs)) {
                off = beatMs;
                if (offsetMs == 0) {
                    corrections++;
                }
            }
        }
        offsetMs = off;
        anchor = null; // an anchor only counts for the first beat packet after it
    }

    /**
     * Whether TimeFinder anchored just before beat update {@code u} and the packet left it on the anchored beat: the first
     * update for this player or track; an anchor seen by the poll since the last beat packet, on the same beat number,
     * and (while playing) within the last {@link #FRESH_ANCHOR_BEATS} beats (an anchor while paused, after a jog, stays
     * TimeFinder's stored position until play starts); or a beat update more than a beat away from where the last seen
     * update would be by now (an anchor the 20 ms poll did not see yet).
     */
    private boolean freshAnchor(TrackPositionUpdate prev, TrackPositionUpdate u, long beatMs) {
        if (prev == null || prev.beatGrid != u.beatGrid) {
            return true;
        }
        if (anchor != null && anchor.beatGrid == u.beatGrid && anchor.beatNumber == u.beatNumber
                && u.timestamp >= anchor.timestamp) {
            double pitch = u.pitch > 0.01 ? u.pitch : 1.0;
            long windowNanos = Math.round(FRESH_ANCHOR_BEATS * beatMs / pitch * 1_000_000L);
            if (!anchor.playing || u.timestamp - anchor.timestamp <= windowNanos) {
                return true;
            }
        }
        return Math.abs(u.milliseconds - timeAt(prev, u.timestamp)) > beatMs;
    }

    /** TimeFinder's newest update, seen by the position poll; an update that does not continue the last one ends a correction. */
    synchronized void see(TrackPositionUpdate u) {
        if (u == last) {
            return;
        }
        if (u != null && last != null && u.timestamp < last.timestamp) {
            return; // read before a newer one was handed over by the other thread
        }
        if (u == null || last == null || u.beatGrid != last.beatGrid || (!u.fromBeat && !continues(last, u))) {
            offsetMs = 0;
            anchor = u == null || u.fromBeat ? null : u;
        }
        previous = last;
        last = u;
    }

    /** {@code timeFinderMs} (TimeFinder's position, or -1) with the correction. */
    synchronized long apply(long timeFinderMs) {
        return timeFinderMs < 0 ? timeFinderMs : timeFinderMs + offsetMs;
    }

    /** True while a lag is being corrected. */
    synchronized boolean correcting() {
        return offsetMs != 0;
    }

    /** How often a lag was found (for the problem report). */
    synchronized long corrections() {
        return corrections;
    }

    /** The position of {@code u} at {@code nowNanos}, carried on with its pitch and direction as TimeFinder does. */
    static long timeAt(TrackPositionUpdate u, long nowNanos) {
        if (!u.playing) {
            return u.milliseconds;
        }
        long moved = Math.round(u.pitch * TimeUnit.NANOSECONDS.toMillis(nowNanos - u.timestamp));
        return u.reverse ? u.milliseconds - moved : u.milliseconds + moved;
    }

    /** Whether {@code next} just carries {@code prev} on (TimeFinder's position from a status that needed no correction). */
    static boolean continues(TrackPositionUpdate prev, TrackPositionUpdate next) {
        long carried = timeAt(prev, next.timestamp);
        if (prev.playing && prev.reverse) {
            carried = Math.max(carried, 0);
        }
        return Math.abs(next.milliseconds - carried) <= CONTINUE_TOLERANCE_MS;
    }
}
