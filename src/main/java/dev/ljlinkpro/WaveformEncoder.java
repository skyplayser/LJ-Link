package dev.ljlinkpro;

import org.deepsymmetry.beatlink.data.WaveformDetail;
import org.deepsymmetry.beatlink.data.WaveformFinder.WaveformStyle;
import org.deepsymmetry.beatlink.data.WaveformPreview;

import java.awt.Color;
import java.nio.ByteBuffer;

/**
 * Reduces a beat-link waveform to the style-independent legacy format: 4 bytes per segment (height 0-255, red, green,
 * blue; or three layer heights for "threeband"). The endpoints {@code /api/deck/{n}/waveform} and {@code /detail}, older
 * pages and VJ-Link use it. The bytes are decoded by {@link RekordboxWaveform} from the raw tag data
 * ({@code getData()} and {@code style} only), never by beat-link's segment methods. Rekordbox decks are drawn by the
 * page from {@link RekordboxWaveform} directly (ADR-047).
 */
final class WaveformEncoder {
    private WaveformEncoder() {}

    /** "threeband" entries are three layer heights; "color" entries are height plus RGB. */
    static String styleName(WaveformStyle style) {
        return style == WaveformStyle.THREE_BAND ? "threeband" : "color";
    }

    /**
     * Overview, one entry per segment. RGB (PWV4): the back height with the front colour (R = d3, G = d4, B = d5), the
     * heights stretched as in {@link RekordboxWaveform#overview}; a silent segment is a white baseline. BLUE (the
     * expanded PWAV, 2 bytes a segment): height scaled to the track's tallest segment, beat-link's two blues. THREE_BAND
     * (PWV6): the cumulative layers low, low + mid, everything.
     */
    static byte[] encodePreview(WaveformPreview pv) {
        ByteBuffer data = pv.getData();
        return switch (pv.style) {
            case RGB -> previewRgb(RekordboxWaveform.entries(data, RekordboxWaveform.Tag.PWV4.size));
            case THREE_BAND -> previewThreeBand(RekordboxWaveform.entries(data, RekordboxWaveform.Tag.PWV6.size));
            case BLUE -> previewBlue(RekordboxWaveform.entries(data, 2));
        };
    }

    private static byte[] previewRgb(byte[] pwv4) {
        if (pwv4 == null) {
            return null;
        }
        int n = pwv4.length / 6;
        byte[] cols = RekordboxWaveform.overview(RekordboxWaveform.Tags.EMPTY.with(RekordboxWaveform.Tag.PWV4, pwv4),
                RekordboxWaveform.RGB, n);
        byte[] out = new byte[n * 4];
        for (int i = 0; i < n; i++) {
            int c = RekordboxWaveform.HEADER + i * RekordboxWaveform.OVERVIEW_COLUMN;
            int hb = cols[c] & 0xff;
            int hf = cols[c + 1] & 0xff;
            // The front colour; a silent segment (no front) keeps its white back colour, so its baseline stays visible.
            int colour = hf == 0 ? c + 2 : c + 5;
            out[i * 4] = (byte) ((hb * 255 + RekordboxWaveform.OVERVIEW_ROWS / 2) / RekordboxWaveform.OVERVIEW_ROWS);
            out[i * 4 + 1] = cols[colour];
            out[i * 4 + 2] = cols[colour + 1];
            out[i * 4 + 3] = cols[colour + 2];
        }
        return out;
    }

    private static byte[] previewThreeBand(byte[] pwv6) {
        if (pwv6 == null) {
            return null;
        }
        int n = pwv6.length / 3;
        byte[] cols = RekordboxWaveform.overview(RekordboxWaveform.Tags.EMPTY.with(RekordboxWaveform.Tag.PWV6, pwv6),
                RekordboxWaveform.THREE_BAND, n);
        byte[] out = new byte[n * 4];
        for (int i = 0; i < n; i++) {
            int c = RekordboxWaveform.HEADER + i * RekordboxWaveform.OVERVIEW_COLUMN;
            // The legacy painter draws byte 2 outermost: low, low + mid, the whole stack.
            out[i * 4] = cols[c + 2];
            out[i * 4 + 1] = cols[c + 1];
            out[i * 4 + 2] = cols[c];
        }
        return out;
    }

    private static byte[] previewBlue(byte[] data) {
        if (data == null) {
            return null;
        }
        int n = data.length / 2;
        int max = 1;
        for (int i = 0; i < n; i++) {
            max = Math.max(max, data[2 * i] & 0x1f);
        }
        byte[] out = new byte[n * 4];
        for (int i = 0; i < n; i++) {
            Color c = (data[2 * i + 1] & 0x07) >= 5 ? WaveformPreview.INTENSE_COLOR : WaveformPreview.NORMAL_COLOR;
            out[i * 4] = (byte) Math.min(255, (data[2 * i] & 0x1f) * 255 / max);
            out[i * 4 + 1] = (byte) c.getRed();
            out[i * 4 + 2] = (byte) c.getGreen();
            out[i * 4 + 3] = (byte) c.getBlue();
        }
        return out;
    }

    /**
     * Detail waveform, one entry per frame (150 per second): height 0-255 and the colour of {@link RekordboxWaveform#detail}
     * (RGB from PWV5, the blue palette from PWV3), or the three bands low, mid, high of PWV7 for "threeband". Heights use
     * the fixed full scale 31 (no per-track normalisation).
     */
    static byte[] encodeDetail(WaveformDetail d) {
        RekordboxWaveform.Tag tag = switch (d.style) {
            case RGB -> RekordboxWaveform.Tag.PWV5;
            case BLUE -> RekordboxWaveform.Tag.PWV3;
            case THREE_BAND -> RekordboxWaveform.Tag.PWV7;
        };
        int kind = switch (d.style) {
            case RGB -> RekordboxWaveform.RGB;
            case BLUE -> RekordboxWaveform.BLUE;
            case THREE_BAND -> RekordboxWaveform.THREE_BAND;
        };
        byte[] entries = RekordboxWaveform.entries(d.getData(), tag.size);
        byte[] full = RekordboxWaveform.detail(RekordboxWaveform.Tags.EMPTY.with(tag, entries), kind);
        if (full == null) {
            return null;
        }
        boolean threeBand = full[0] == RekordboxWaveform.THREE_BAND;
        byte[] out = new byte[full.length - RekordboxWaveform.HEADER];
        for (int o = 0; o < out.length; o += 4) {
            int f = RekordboxWaveform.HEADER + o;
            out[o] = scale31(full[f]);
            if (threeBand) {
                out[o + 1] = scale31(full[f + 1]);
                out[o + 2] = scale31(full[f + 2]);
            } else {
                out[o + 1] = full[f + 1];
                out[o + 2] = full[f + 2];
                out[o + 3] = full[f + 3];
            }
        }
        return out;
    }

    /** 0..31 to 0..255, rounded. */
    private static byte scale31(byte q) {
        return (byte) (((q & 0xff) * 255 + 15) / 31);
    }
}
