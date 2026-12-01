package dev.ljlinkpro;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The page side of ADR-047: the colour setting, its texts and the drawing of the server's decoding. */
class WaveformWebTest {

    /** The data-value of the buttons of #seg-mode in index.html, in order. */
    static List<String> modeButtons() throws IOException {
        String html = KeepAwakeWebTest.resource("index.html");
        int start = html.indexOf("id=\"seg-mode\"");
        assertTrue(start > 0, "#seg-mode");
        String seg = html.substring(start, html.indexOf("</div>", start));
        List<String> values = new ArrayList<>();
        Matcher m = Pattern.compile("data-value=\"([^\"]+)\"").matcher(seg);
        while (m.find()) {
            values.add(m.group(1));
        }
        return values;
    }

    /** The body of a top-level function of app.js (up to the next top-level function). */
    private static String function(String app, String name) {
        int start = app.indexOf("\nfunction " + name + "(");
        assertTrue(start >= 0, name);
        int end = app.indexOf("\nfunction ", start + 1);
        return app.substring(start, end < 0 ? app.length() : end);
    }

    @Test
    void theSettingOffersBlueRgbAndThreeBand() throws IOException {
        assertEquals(List.of("blue", "rgb", "3band"), modeButtons());
        String html = KeepAwakeWebTest.resource("index.html");
        assertTrue(html.contains(">3-Band</button>"));
        String hint = "Blue is the classic look. RGB colors lows red, mids green and highs blue. 3-Band shows lows blue, "
                + "mids amber and highs white; tracks without 3-band analysis are shown in RGB.";
        assertTrue(html.contains(hint), "hint in index.html");
        String i18n = KeepAwakeWebTest.resource("i18n.js");
        assertTrue(i18n.contains("\"" + hint + "\": \"Blau ist die klassische Ansicht."), "German hint");
        assertTrue(i18n.contains("\"Waveform tags\": \"Waveform-Tags\""), "German row of the deck details");
        assertTrue(i18n.contains("\"Blue\": \"Blau\""));
        assertFalse(i18n.contains("RGB shows the colors of the player"), "the old hint is gone");
    }

    @Test
    void thePageDrawsTheServersDecoding() throws IOException {
        String app = KeepAwakeWebTest.resource("app.js");
        assertTrue(app.contains("\"/wave/\" + part") || app.contains("/wave/detail"), "loads /wave/detail");
        assertTrue(app.contains("loadRb(d, \"detail\"") && app.contains("loadRb(d, \"overview\""));
        assertTrue(app.contains("const SET_COLORS = [null, \"#0055e1\", \"#ffa600\", \"#b4690a\", \"#ffffff\", \"#d2dcfa\", "
                + "\"#fff0d7\", \"#f5ebd7\"];"), "the seven colours of ADR-047 in index order low | mid << 1 | high << 2");
        assertTrue(app.contains("const RB_BLUE = 1, RB_RGB = 2, RB_3BAND = 3;"), "the kinds of RekordboxWaveform");
        assertEquals(RekordboxWaveform.BLUE, 1);
        assertEquals(RekordboxWaveform.RGB, 2);
        assertEquals(RekordboxWaveform.THREE_BAND, 3);
        assertTrue(app.contains("cdj3000: \"Full support: title, waveform (also 3-band) and exact position.\""));
        String detail = function(app, "drawDetail");
        assertTrue(detail.contains("d.data.detailStyle === \"threeband\""), "the legacy three-band painter stays");
        assertFalse(detail.contains("rgb(${"), "no colour string built per pixel column");
        assertTrue(detail.contains("if (!rbd) ctx.globalAlpha = x < headX ? 0.5 : 1;"), "legacy data keeps its dimming");
        assertTrue(detail.contains("if (rbd && headX > 0) {") && detail.contains("destination-out"),
                "rekordbox data: the played part dimmed in one step");
        assertTrue(detail.contains("d.rbDetailV !== rb.dv"), "the detail is loaded again only when a detail tag changes");
        String overview = function(app, "drawOverview");
        assertTrue(overview.contains("paintRbOverview(") && overview.contains("d.rbOverW !== w"), "pooled per canvas width");
        assertTrue(overview.contains("d.rbOverV !== rb.ov"), "the overview is loaded again only when an overview tag changes");
        assertTrue(overview.contains("d.data.previewStyle === \"threeband\""), "the legacy overview stays");
        assertFalse(function(app, "paintRbOverview").contains("rgb(${"));
        assertFalse(function(app, "barColor").contains("rgb(${"));
    }

    /** The 3-band level between the lowest and the tallest band as drawDetail computes it (the same text in Java). */
    private static double median(double hl, double hm, double hh) {
        return Math.max(Math.min(hl, hm), Math.min(Math.max(hl, hm), hh));
    }

    @Test
    void everyThreeBandRingGetsTheExactSetOfBands() throws IOException {
        String detail = function(KeepAwakeWebTest.resource("app.js"), "drawDetail");
        assertTrue(detail.contains("const med = Math.max(Math.min(hl, hm), Math.min(Math.max(hl, hm), hh));"));
        assertFalse(detail.contains("- top - low"), "no median as sum minus max minus min: rounding moves it off the band");
        // The level is one of the three heights itself, for every order and tie, so the comparisons that pick a ring's
        // colour (bands with height >= level) are exact: the ring is never coloured by a wrong or empty set.
        for (double amp : new double[] {1, 7, 20, 27.5, 33, 45, 57.3, 64, 99.75, 120}) {
            for (int ql = 0; ql <= 31; ql++) {
                for (int qm = 0; qm <= 31; qm++) {
                    for (int qh = 0; qh <= 31; qh++) {
                        double hl = Math.max(1, (ql / 31.0) * amp);
                        double hm = Math.max(1, (qm / 31.0) * amp);
                        double hh = Math.max(1, (qh / 31.0) * amp);
                        double[] sorted = {hl, hm, hh};
                        java.util.Arrays.sort(sorted);
                        double med = median(hl, hm, hh);
                        assertEquals(sorted[1], med, 0.0);
                        int set = (hl >= med ? 1 : 0) | (hm >= med ? 2 : 0) | (hh >= med ? 4 : 0);
                        // Every band except one strictly below the middle level reaches the middle ring.
                        assertEquals(sorted[0] < sorted[1] ? 2 : 3, Integer.bitCount(set));
                    }
                }
            }
        }
    }
}
