package dev.ljlinkpro;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The rekordbox waveform tags a deck keeps per track (ADR-047), and their versions for the page. */
class DeckRekordboxTest {
    private static final byte[] PWV7 = {10, 20, 30};
    private static final byte[] PWV4 = {0, 0, 0, 10, 10, 10};

    @Test
    void aNewTrackIsFetchedOnceAndDropsTheOldTags() {
        Deck d = new Deck(1);
        assertTrue(d.rekordboxTrack("a"), "a new track: fetch its tags");
        assertFalse(d.rekordboxTrack("a"), "the same track again (another event of it): no second fetch");
        d.putRekordboxTag("a", RekordboxWaveform.Tag.PWV7, PWV7);
        assertArrayEquals(PWV7, d.rb.pwv7());
        int track = d.rbTrack;
        assertTrue(d.rekordboxTrack("b"));
        assertNull(d.rb, "the previous track's tags are gone at once");
        assertEquals(track + 1, d.rbTrack);
        d.putRekordboxTag("b", RekordboxWaveform.Tag.PWV7, PWV7);
        assertFalse(d.rekordboxTrack(null), "no track: nothing to fetch");
        assertNull(d.rb);
        assertEquals(track + 2, d.rbTrack);
    }

    @Test
    void tagsOfAnotherTrackAreIgnored() {
        Deck d = new Deck(1);
        d.rekordboxTrack("a");
        int dv = d.rbDetailVersion;
        int ov = d.rbOverviewVersion;
        d.putRekordboxTag("old", RekordboxWaveform.Tag.PWV7, PWV7);
        d.putRekordboxTag(null, RekordboxWaveform.Tag.PWV7, PWV7);
        assertNull(d.rb);
        assertEquals(dv, d.rbDetailVersion);
        d.putRekordboxTag("a", RekordboxWaveform.Tag.PWV4, PWV4);
        assertEquals(ov + 1, d.rbOverviewVersion);
        assertEquals(dv, d.rbDetailVersion, "an overview tag does not make the page load the detail again");
        assertTrue(d.rb.hasOverview());
        assertFalse(d.rb.hasDetail());
    }

    @Test
    void eachTagRaisesTheVersionOfItsPart() {
        Deck d = new Deck(1);
        d.rekordboxTrack("a");
        int dv = d.rbDetailVersion;
        int ov = d.rbOverviewVersion;
        for (RekordboxWaveform.Tag t : RekordboxWaveform.Tag.values()) {
            d.putRekordboxTag("a", t, new byte[t.size]);
        }
        assertEquals(dv + 3, d.rbDetailVersion, "PWV3, PWV5, PWV7");
        assertEquals(ov + 2, d.rbOverviewVersion, "PWV4, PWV6");
        d.rekordboxTrack("b");
        assertEquals(dv + 4, d.rbDetailVersion, "another track: both parts again");
        assertEquals(ov + 3, d.rbOverviewVersion);
    }

    @Test
    void droppingATagRaisesTheVersion() {
        Deck d = new Deck(1);
        d.rekordboxTrack("a");
        d.putRekordboxTag("a", RekordboxWaveform.Tag.PWV4, PWV4);
        d.putRekordboxTag("a", RekordboxWaveform.Tag.PWV7, PWV7);
        int dv = d.rbDetailVersion;
        int ov = d.rbOverviewVersion;
        d.dropRekordboxTag(RekordboxWaveform.Tag.PWV5);
        assertEquals(dv, d.rbDetailVersion, "nothing to drop");
        d.dropRekordboxTag(RekordboxWaveform.Tag.PWV4);
        assertEquals(ov + 1, d.rbOverviewVersion);
        assertEquals(dv, d.rbDetailVersion);
        assertNull(d.rb.pwv4());
        d.dropRekordboxTag(RekordboxWaveform.Tag.PWV7);
        assertEquals(dv + 1, d.rbDetailVersion);
    }

    @Test
    void clearTrackForgetsTheTrack() {
        Deck d = new Deck(1);
        d.rekordboxTrack("a");
        d.putRekordboxTag("a", RekordboxWaveform.Tag.PWV7, PWV7);
        int track = d.rbTrack;
        d.clearTrack();
        assertNull(d.rb);
        assertEquals(track + 1, d.rbTrack);
        assertTrue(d.rekordboxTrack("a"), "the same track loaded again is fetched again");
    }

    @Test
    void jsonSaysWhatIsThere() {
        Deck d = new Deck(1);
        assertTrue(d.toJson(false).containsKey("rb"));
        assertNull(d.toJson(false).get("rb"));
        d.rekordboxTrack("a");
        d.putRekordboxTag("a", RekordboxWaveform.Tag.PWV7, PWV7);
        Map<?, ?> rb = (Map<?, ?>) d.toJson(false).get("rb");
        assertNotNull(rb);
        assertEquals(d.rbTrack, rb.get("t"));
        assertEquals(d.rbDetailVersion, rb.get("dv"));
        assertEquals(d.rbOverviewVersion, rb.get("ov"));
        assertEquals(true, rb.get("detail"));
        assertEquals(false, rb.get("overview"));
        assertEquals(java.util.List.of("t", "dv", "ov", "detail", "overview"), java.util.List.copyOf(rb.keySet()));
    }

    @Test
    void hubHandsTheTagsToTheEndpoints() {
        Hub hub = new Hub(1_000_000_000L, false);
        Deck d = hub.scope("pioneer", "pioneer", true, "Pro DJ Link").deck(2);
        assertNull(hub.rekordbox(d.number));
        d.rekordboxTrack("a");
        d.putRekordboxTag("a", RekordboxWaveform.Tag.PWV4, PWV4);
        assertArrayEquals(PWV4, hub.rekordbox(d.number).pwv4());
        assertNull(hub.rekordbox(99));
    }
}
