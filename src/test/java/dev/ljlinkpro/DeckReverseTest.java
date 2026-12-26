package dev.ljlinkpro;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** The measured speed of a deck that plays backwards (reverse) points backwards, also for players without exact positions. */
class DeckReverseTest {
    private static final long MS = 1_000_000L;

    private static Deck playingBackwards(boolean coarse) {
        Deck d = new Deck(1);
        d.playing = true;
        d.speed = 1.0;
        d.reverse = true;
        d.coarsePosition = coarse;
        for (int i = 0; i <= 20; i++) {
            d.samplePosition(60_000 - i * 20L, i * 20 * MS); // TimeFinder carries a reversing player backwards
        }
        return d;
    }

    @Test
    void aCoarsePlayerInReverseMovesBackwards() {
        // NXS2 and older: the speed used to be the pitch (+1.0) while the position ran backwards, so the browser carried
        // the playhead forward and snapped it back every fraction of a second.
        assertEquals(-1.0, playingBackwards(true).velocity, 1e-9);
    }

    @Test
    void anExactPlayerInReverseMovesBackwardsAtThePitch() {
        assertEquals(-1.0, playingBackwards(false).velocity, 1e-9);
    }

    @Test
    void forwardIsUnchanged() {
        Deck d = new Deck(1);
        d.playing = true;
        d.speed = 1.02;
        d.coarsePosition = true;
        for (int i = 0; i <= 20; i++) {
            d.samplePosition(60_000 + Math.round(i * 20 * 1.02), i * 20 * MS);
        }
        assertEquals(1.02, d.velocity, 1e-9);
    }

    @Test
    void aGapIsBridgedBackwardsInReverse() {
        Deck d = new Deck(1);
        d.playing = true;
        d.speed = 1.0;
        d.reverse = true;
        d.velocity = 0;
        assertEquals(-1.0, ProDjLinkSource.holdRate(d), 1e-9, "no measured speed yet: the pitch with the direction");
        d.reverse = false;
        assertEquals(1.0, ProDjLinkSource.holdRate(d), 1e-9);
        d.velocity = -0.98;
        assertEquals(-0.98, ProDjLinkSource.holdRate(d), 1e-9, "the measured speed when there is one");
        d.playing = false;
        assertEquals(0, ProDjLinkSource.holdRate(d), 1e-9);
    }
}
