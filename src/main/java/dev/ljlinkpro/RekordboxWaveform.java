package dev.ljlinkpro;

import org.deepsymmetry.cratedigger.pdb.RekordboxAnlz;

import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.List;

/**
 * The waveforms of rekordbox tracks, decoded from the raw bytes of the analysis tags (ADR-047). Only the bytes of the
 * tags are used, never beat-link's interpretation of channels or bands, so the result is the same before and after
 * changes there.
 * <ul>
 * <li>{@code PWV3} (.EXT, 1 byte, 150 per second): height {@code b & 31}, blue index {@code b >> 5}.</li>
 * <li>{@code PWV5} (.EXT, 2 bytes big-endian, 150 per second): bits 15-13 red, 12-10 green, 9-7 blue, 6-2 height.</li>
 * <li>{@code PWV4} (.EXT, 6 bytes, 1200 per track): bytes 0-2 feed the blue index, bytes 3, 4, 5 are red, green and
 * blue (measured on 399 tracks: R = d3, G = d4, B = d5), byte 5 is the front height, the largest of 3-5 the back
 * height. Read signed; a negative byte counts as 0.</li>
 * <li>{@code PWV7} (.2EX, 3 bytes, one per PWV5 entry) and {@code PWV6} (.2EX, 3 bytes, 1200 per track): low, mid,
 * high (measured, the same order for both). PWV7 is unsigned with 128 as full scale; PWV6 is read signed.</li>
 * </ul>
 * {@link #detail} and {@link #overview} return a 4-byte header {@code [kind, 1, 0, 0]} followed by the entries the
 * browser draws: the detail per tag entry, the overview already pooled per pixel column.
 */
final class RekordboxWaveform {
    private RekordboxWaveform() {}

    /** Kinds of drawn data (byte 0 of the header); 0 = nothing to draw. */
    static final int BLUE = 1;
    static final int RGB = 2;
    static final int THREE_BAND = 3;
    /** Version of the entry formats (byte 1 of the header). */
    static final int FORMAT = 1;
    static final int HEADER = 4;
    static final int DETAIL_ENTRY = 4;
    static final int OVERVIEW_COLUMN = 8;
    /** Height scale of the two-layer overview columns (back and front heights are 0..40). */
    static final int OVERVIEW_ROWS = 40;
    static final int DEFAULT_COLUMNS = 400;
    static final int MAX_COLUMNS = 8192;

    /** The analysis tags LJ Link reads: the file they are in and the size of one entry. */
    enum Tag {
        PWV3(".EXT", 1), PWV5(".EXT", 2), PWV4(".EXT", 6), PWV7(".2EX", 3), PWV6(".2EX", 3);

        final String file;
        final int size;

        Tag(String file, int size) {
            this.file = file;
            this.size = size;
        }

        /** True for the tags of the detail waveform (PWV3, PWV5, PWV7), false for those of the overview (PWV4, PWV6). */
        boolean detail() {
            return this == PWV3 || this == PWV5 || this == PWV7;
        }
    }

    /** The raw entries of each tag of one track (whole entries only), or null where a tag is missing. */
    record Tags(byte[] pwv3, byte[] pwv5, byte[] pwv7, byte[] pwv4, byte[] pwv6) {
        static final Tags EMPTY = new Tags(null, null, null, null, null);

        byte[] get(Tag t) {
            return switch (t) {
                case PWV3 -> pwv3;
                case PWV5 -> pwv5;
                case PWV7 -> pwv7;
                case PWV4 -> pwv4;
                case PWV6 -> pwv6;
            };
        }

        Tags with(Tag t, byte[] entries) {
            return new Tags(t == Tag.PWV3 ? entries : pwv3, t == Tag.PWV5 ? entries : pwv5, t == Tag.PWV7 ? entries : pwv7,
                    t == Tag.PWV4 ? entries : pwv4, t == Tag.PWV6 ? entries : pwv6);
        }

        boolean hasDetail() {
            return pwv3 != null || pwv5 != null || pwv7 != null;
        }

        boolean hasOverview() {
            return pwv4 != null || pwv6 != null;
        }

        /** "PWV3 ×n · PWV5 ×n · …" for the tags present, "none" without any (for the deck's detail view). */
        String describe() {
            List<String> parts = new ArrayList<>();
            for (Tag t : Tag.values()) {
                byte[] e = get(t);
                if (e != null) {
                    parts.add(t.name() + " ×" + e.length / t.size);
                }
            }
            return parts.isEmpty() ? "none" : String.join(" · ", parts);
        }
    }

    /** "blue", "rgb" or "3band" (the page's colour setting) as a kind; anything else counts as RGB. */
    static int kind(String mode) {
        if ("blue".equals(mode)) {
            return BLUE;
        }
        return "3band".equals(mode) ? THREE_BAND : RGB;
    }

    /** The number of overview columns the page asks for: its canvas width in device pixels, 1..8192, 400 if unreadable. */
    static int columns(String w) {
        try {
            return Math.max(1, Math.min(MAX_COLUMNS, Integer.parseInt(w == null ? "" : w.trim())));
        } catch (NumberFormatException e) {
            return DEFAULT_COLUMNS;
        }
    }

    /** The remaining bytes of {@code data} (not consumed), cut to whole entries; null when there is no whole entry. */
    static byte[] entries(ByteBuffer data, int size) {
        if (data == null || size <= 0) {
            return null;
        }
        ByteBuffer b = data.duplicate();
        int n = b.remaining() / size;
        if (n == 0) {
            return null;
        }
        byte[] out = new byte[n * size];
        b.get(out);
        return out;
    }

    /** The entries of an analysis tag, or null when the section is not that tag or its entries have another size. */
    static byte[] entriesOf(RekordboxAnlz.TaggedSection s, Tag t) {
        if (s == null || t == null) {
            return null;
        }
        Object body = s.body();
        long size;
        byte[] raw;
        if (t == Tag.PWV3 && body instanceof RekordboxAnlz.WaveScrollTag w) {
            size = w.lenEntryBytes();
            raw = w.entries();
        } else if (t == Tag.PWV5 && body instanceof RekordboxAnlz.WaveColorScrollTag w) {
            size = w.lenEntryBytes();
            raw = w.entries();
        } else if (t == Tag.PWV4 && body instanceof RekordboxAnlz.WaveColorPreviewTag w) {
            size = w.lenEntryBytes();
            raw = w.entries();
        } else if (t == Tag.PWV7 && body instanceof RekordboxAnlz.Wave3bandScrollTag w) {
            size = w.lenEntryBytes();
            raw = w.entries();
        } else if (t == Tag.PWV6 && body instanceof RekordboxAnlz.Wave3bandPreviewTag w) {
            size = w.lenEntryBytes();
            raw = w.entries();
        } else {
            return null;
        }
        if (size != t.size || raw == null) {
            return null;
        }
        return entries(ByteBuffer.wrap(raw), t.size);
    }

    /* ---------- Tables (LJ Link's look) ---------- */

    /** A 3-bit colour value expanded linearly: 255 v / 7, rounded down. */
    static final int[] LEVEL_3BIT = new int[8];
    /** The high band of PWV7 on the 0..31 scale: a raised cosine over 0..128, rounded up. It keeps the noise floor of the
     * highs small and lets hi-hats reach full scale. */
    static final int[] HIGH_CURVE31 = new int[129];
    /** The same curve on the 0..128 scale, rounded, for the PWV6 overview stack. */
    static final int[] HIGH_CURVE128 = new int[129];
    /** Blue look, RGB565: the detail colour by the PWV3 blue index … */
    static final int[] BLUE_DETAIL_565 = {0x09F1, 0x0AF7, 0x037F, 0x0D5E, 0x55BE, 0x757F, 0x757F, 0xCF3F};
    /** … and the back and front colours of the overview by the PWV4 blue index. */
    static final int[] BLUE_BACK_565 = {0x0A4E, 0x0B11, 0x0377, 0x0C55, 0x5C95, 0x6C97, 0x6C97, 0x9D77};
    static final int[] BLUE_FRONT_565 = {0x1313, 0x1417, 0x0C9F, 0x15DD, 0x7E1C, 0x961F, 0x961F, 0xD75F};
    /** The blue tables as RGB888 (0xRRGGBB). */
    private static final int[] BLUE_DETAIL = new int[8];
    private static final int[] BLUE_BACK = new int[8];
    private static final int[] BLUE_FRONT = new int[8];

    static {
        for (int v = 0; v < 8; v++) {
            LEVEL_3BIT[v] = 255 * v / 7;
            BLUE_DETAIL[v] = rgb565to888(BLUE_DETAIL_565[v]);
            BLUE_BACK[v] = rgb565to888(BLUE_BACK_565[v]);
            BLUE_FRONT[v] = rgb565to888(BLUE_FRONT_565[v]);
        }
        for (int i = 0; i <= 128; i++) {
            double c = 0.5 - 0.5 * Math.cos(Math.PI * i / 128);
            HIGH_CURVE31[i] = (int) Math.ceil(31 * c);
            HIGH_CURVE128[i] = (int) Math.round(128 * c);
        }
    }

    /** RGB565 to 0xRRGGBB, each field widened by repeating its top bits (31 → 255, 63 → 255). */
    static int rgb565to888(int c) {
        int r5 = c >> 11 & 31;
        int g6 = c >> 5 & 63;
        int b5 = c & 31;
        return (r5 << 3 | r5 >> 2) << 16 | (g6 << 2 | g6 >> 4) << 8 | (b5 << 3 | b5 >> 2);
    }

    /** A PWV7 low or mid byte on the 0..31 scale: 31 x / 128 rounded up, 128 and above = full scale. */
    static int lowMid(int x) {
        return (Math.min(x, 128) * 31 + 127) >> 7;
    }

    /** A PWV7 high byte on the 0..31 scale ({@link #HIGH_CURVE31}). */
    static int high(int x) {
        return HIGH_CURVE31[Math.min(x, 128)];
    }

    /** A signed byte as read by the overviews: negative counts as 0. */
    private static int signed(byte b) {
        return Math.max(0, b);
    }

    private static int word(byte[] pwv5, int i) {
        return (pwv5[2 * i] & 0xff) << 8 | pwv5[2 * i + 1] & 0xff;
    }

    /* ---------- Detail ---------- */

    /** What the detail of this track is drawn from for the wanted kind (0 = nothing), see the fallbacks in ADR-047. */
    static int detailKind(Tags t, int wanted) {
        if (t == null) {
            return 0;
        }
        boolean p3 = t.pwv3() != null;
        boolean p5 = t.pwv5() != null;
        boolean p7 = t.pwv7() != null;
        if (wanted == THREE_BAND) {
            return p7 ? THREE_BAND : p5 ? RGB : p3 ? BLUE : 0;
        }
        if (wanted == BLUE) {
            return p3 || p5 ? BLUE : p7 ? THREE_BAND : 0;
        }
        return p5 ? RGB : p3 ? BLUE : p7 ? THREE_BAND : 0;
    }

    /**
     * The detail waveform for the wanted kind, or null when the track has none: the header, then 4 bytes per tag entry
     * (150 per second).
     * <ul>
     * <li>BLUE: height 0..31 and the colour of the blue index (from PWV3; without it from PWV5 with the index
     * max(R, G, B) of the 3-bit values).</li>
     * <li>RGB: height 0..31 and the three 3-bit values expanded by {@link #LEVEL_3BIT}.</li>
     * <li>THREE_BAND: low, mid, high on 0..31 ({@link #lowMid}, {@link #high}), then 0.</li>
     * </ul>
     */
    static byte[] detail(Tags t, int wanted) {
        int kind = detailKind(t, wanted);
        if (kind == 0) {
            return null;
        }
        byte[] out;
        if (kind == THREE_BAND) {
            byte[] p = t.pwv7();
            int n = p.length / 3;
            out = header(kind, n * DETAIL_ENTRY);
            for (int i = 0; i < n; i++) {
                int o = HEADER + i * DETAIL_ENTRY;
                out[o] = (byte) lowMid(p[3 * i] & 0xff);
                out[o + 1] = (byte) lowMid(p[3 * i + 1] & 0xff);
                out[o + 2] = (byte) high(p[3 * i + 2] & 0xff);
            }
        } else if (kind == RGB) {
            byte[] p = t.pwv5();
            int n = p.length / 2;
            out = header(kind, n * DETAIL_ENTRY);
            for (int i = 0; i < n; i++) {
                int v = word(p, i);
                int o = HEADER + i * DETAIL_ENTRY;
                out[o] = (byte) (v >> 2 & 31);
                out[o + 1] = (byte) LEVEL_3BIT[v >> 13 & 7];
                out[o + 2] = (byte) LEVEL_3BIT[v >> 10 & 7];
                out[o + 3] = (byte) LEVEL_3BIT[v >> 7 & 7];
            }
        } else if (t.pwv3() != null) {
            byte[] p = t.pwv3();
            out = header(kind, p.length * DETAIL_ENTRY);
            for (int i = 0; i < p.length; i++) {
                int b = p[i] & 0xff;
                putBlue(out, HEADER + i * DETAIL_ENTRY, b & 31, b >> 5 & 7);
            }
        } else {
            byte[] p = t.pwv5();
            int n = p.length / 2;
            out = header(kind, n * DETAIL_ENTRY);
            for (int i = 0; i < n; i++) {
                int v = word(p, i);
                int index = Math.max(v >> 13 & 7, Math.max(v >> 10 & 7, v >> 7 & 7));
                putBlue(out, HEADER + i * DETAIL_ENTRY, v >> 2 & 31, index);
            }
        }
        return out;
    }

    private static void putBlue(byte[] out, int o, int height, int index) {
        int c = BLUE_DETAIL[index];
        out[o] = (byte) height;
        out[o + 1] = (byte) (c >> 16);
        out[o + 2] = (byte) (c >> 8);
        out[o + 3] = (byte) c;
    }

    private static byte[] header(int kind, int bytes) {
        byte[] out = new byte[HEADER + bytes];
        out[0] = (byte) kind;
        out[1] = FORMAT;
        return out;
    }

    /* ---------- Overview ---------- */

    /** What the overview of this track is drawn from for the wanted kind (0 = nothing), see the fallbacks in ADR-047. */
    static int overviewKind(Tags t, int wanted) {
        if (t == null) {
            return 0;
        }
        if (wanted == THREE_BAND) {
            return t.pwv6() != null ? THREE_BAND : t.pwv4() != null ? RGB : 0;
        }
        return t.pwv4() == null ? 0 : wanted == BLUE ? BLUE : RGB;
    }

    /** First entry of overview column {@code k} of {@code w} over {@code n} entries. */
    static int colFrom(int k, int n, int w) {
        int from = roundDiv((long) k * n, w);
        int to = roundDiv((long) (k + 1) * n, w);
        return to > from ? from : narrow(k, n, w);
    }

    /** The entry after the last one of overview column {@code k}. */
    static int colTo(int k, int n, int w) {
        int from = roundDiv((long) k * n, w);
        int to = roundDiv((long) (k + 1) * n, w);
        return to > from ? to : narrow(k, n, w) + 1;
    }

    /** a / b rounded half up (a, b >= 0). */
    private static int roundDiv(long a, int b) {
        return (int) ((2 * a + b) / (2L * b));
    }

    /** A column narrower than one entry: the entry under its centre. */
    private static int narrow(int k, int n, int w) {
        return (int) Math.min(n - 1, (2L * k + 1) * n / (2L * w));
    }

    /**
     * The overview pooled to {@code w} columns, or null when the track has none: the header, then 8 bytes per column.
     * Every column takes all entries it covers (w below the number of entries), or the entry under it (w above).
     * <ul>
     * <li>BLUE and RGB (PWV4, two layers): back height, front height (0..40), back R, G, B, front R, G, B. The heights
     * are the mean of the column's entries, the colours those of the entry with the tallest back height (the first on
     * a tie), the heights stretched so the tallest single entry of the track reaches 40; a silent column is a white
     * baseline of height 1 (BLUE: the back colour of index 7).</li>
     * <li>THREE_BAND (PWV6, stacked): the heights 0..255 of the whole stack, of low + mid and of low ({@link #pwv6Column}),
     * then five zero bytes.</li>
     * </ul>
     */
    static byte[] overview(Tags t, int wanted, int w) {
        int kind = overviewKind(t, wanted);
        if (kind == 0 || w < 1) {
            return null;
        }
        byte[] out = header(kind, w * OVERVIEW_COLUMN);
        if (kind == THREE_BAND) {
            byte[] p = t.pwv6();
            int n = p.length / 3;
            if (n == 0) {
                return null;
            }
            int norm = pwv6Norm(p);
            for (int k = 0; k < w; k++) {
                int[] c = pwv6Column(p, colFrom(k, n, w), colTo(k, n, w), norm);
                int o = HEADER + k * OVERVIEW_COLUMN;
                out[o] = (byte) c[0];
                out[o + 1] = (byte) c[1];
                out[o + 2] = (byte) c[2];
            }
            return out;
        }
        byte[] p = t.pwv4();
        int n = p.length / 6;
        if (n == 0) {
            return null;
        }
        int[][] entries = new int[n][];
        int maxh = 0;
        for (int i = 0; i < n; i++) {
            entries[i] = pwv4Entry(p, i);
            maxh = Math.max(maxh, entries[i][0]);
        }
        for (int k = 0; k < w; k++) {
            int[] c = pwv4Column(entries, colFrom(k, n, w), colTo(k, n, w), maxh);
            int o = HEADER + k * OVERVIEW_COLUMN;
            out[o] = (byte) c[0];
            out[o + 1] = (byte) c[1];
            int idx = c[2];
            int back = kind == BLUE ? BLUE_BACK[idx] : c[6] << 16 | c[7] << 8 | c[8];
            int front = kind == BLUE ? BLUE_FRONT[idx] : c[3] << 16 | c[4] << 8 | c[5];
            out[o + 2] = (byte) (back >> 16);
            out[o + 3] = (byte) (back >> 8);
            out[o + 4] = (byte) back;
            out[o + 5] = (byte) (front >> 16);
            out[o + 6] = (byte) (front >> 8);
            out[o + 7] = (byte) front;
        }
        return out;
    }

    /**
     * One PWV4 entry: {back height, front height, blue index, front R, G, B, back R, G, B}.
     * <ul>
     * <li>Colours: the front is d3, d4, d5 scaled so the largest is 255; the back is 75 % of the front (beat-link's
     * documented two-layer preview draws the back at 191 of 255).</li>
     * <li>Heights on 0..40: back 40 max(d3, d4, d5) / 127, front 40 d5 / 127; at least 1, at most 40. Only an entry
     * whose six raw bytes are all 0 has height 0 (a byte of 128 or more counts as 0 in the values, not here).</li>
     * <li>Blue index: 8 (max(d0, d1) - d2) / max(d0, d1), 7 when that is outside 0..7 or max(d0, d1) is 0.</li>
     * </ul>
     */
    static int[] pwv4Entry(byte[] e, int i) {
        int o = 6 * i;
        int[] r = new int[9];
        if ((e[o] | e[o + 1] | e[o + 2] | e[o + 3] | e[o + 4] | e[o + 5]) == 0) {
            return r;
        }
        int d0 = signed(e[o]), d1 = signed(e[o + 1]), d2 = signed(e[o + 2]);
        int d3 = signed(e[o + 3]), d4 = signed(e[o + 4]), d5 = signed(e[o + 5]);
        int big = Math.max(d3, Math.max(d4, d5));
        int small = Math.max(d0, d1);
        int idx = small > 0 ? 8 * (small - d2) / small : 7;
        r[2] = idx < 0 || idx > 7 ? 7 : idx;
        int[] d = {d3, d4, d5};
        for (int c = 0; c < 3; c++) {
            r[3 + c] = big > 0 ? 255 * d[c] / big : 0;
            r[6 + c] = r[3 + c] * 75 / 100;
        }
        r[0] = layerHeight(big);
        r[1] = layerHeight(d5);
        return r;
    }

    private static int layerHeight(int v) {
        int h = OVERVIEW_ROWS * v / 127;
        return h == 0 ? 1 : Math.min(h, OVERVIEW_ROWS);
    }

    /** The tallest back height of any single PWV4 entry of the track (the reference of the stretch). */
    static int pwv4MaxHeight(byte[] pwv4) {
        int max = 0;
        for (int i = 0; i < pwv4.length / 6; i++) {
            max = Math.max(max, pwv4Entry(pwv4, i)[0]);
        }
        return max;
    }

    /** One two-layer column over entries [from, to): {back height, front height, index, front RGB, back RGB}. */
    private static int[] pwv4Column(int[][] entries, int from, int to, int maxh) {
        int[] best = entries[from];
        int sumBack = 0;
        int sumFront = 0;
        for (int i = from; i < to; i++) {
            int[] e = entries[i];
            sumBack += e[0];
            sumFront += e[1];
            if (e[0] > best[0]) {
                best = e;
            }
        }
        int j = to - from;
        int hb = (sumBack + j / 2) / j;
        int hf = (sumFront + j / 2) / j;
        int[] c = best.clone();
        boolean dark = c[3] == 0 && c[4] == 0 && c[5] == 0 && c[6] == 0 && c[7] == 0 && c[8] == 0;
        if (dark && hb <= 1 && hf <= 1) {
            // Silence: a 1-px white baseline.
            hb = 1;
            hf = 0;
            c[2] = 7;
            c[3] = c[4] = c[5] = 0;
            c[6] = c[7] = c[8] = 255;
        } else if (maxh > 0 && maxh < OVERVIEW_ROWS) {
            hb = OVERVIEW_ROWS * hb / maxh;
            hf = OVERVIEW_ROWS * hf / maxh;
        }
        c[0] = Math.min(hb, OVERVIEW_ROWS);
        c[1] = Math.min(hf, c[0]);
        return c;
    }

    /** A PWV6 byte: read signed, a negative one counts as 0. */
    private static int band(byte b) {
        return signed(b);
    }

    /** The norm of the PWV6 stack in tenths: the largest unweighted low + mid + curve(high) of the track, 1..128, x 10. */
    static int pwv6Norm(byte[] pwv6) {
        int norm = 1;
        for (int i = 0; i + 2 < pwv6.length; i += 3) {
            norm = Math.max(norm, band(pwv6[i]) + band(pwv6[i + 1]) + HIGH_CURVE128[band(pwv6[i + 2])]);
        }
        return Math.min(norm, 128) * 10;
    }

    /**
     * One PWV6 column over entries [from, to): the heights 0..255 of the whole stack, of low + mid and of low. The stack
     * weighs low 1.2, mid 0.6 and curve(high) 1.2 (in tenths) and takes the mean of the column's entries; it is scaled by
     * the unweighted {@link #pwv6Norm}, so the loudest columns clip at the top.
     */
    static int[] pwv6Column(byte[] pwv6, int from, int to, int norm) {
        int lo = 0;
        int mi = 0;
        int hi = 0;
        for (int i = from; i < to; i++) {
            lo += 12 * band(pwv6[3 * i]);
            mi += 6 * band(pwv6[3 * i + 1]);
            hi += 12 * HIGH_CURVE128[band(pwv6[3 * i + 2])];
        }
        int j = to - from;
        int abc = (lo + mi + hi + j / 2) / j;
        int ab = (lo + mi + j / 2) / j;
        int a = (lo + j / 2) / j;
        return new int[] {Math.min(255, abc * 255 / norm), Math.min(255, ab * 255 / norm), Math.min(255, a * 255 / norm)};
    }

    /** Bass, mids and highs (0..1) of PWV7 entry {@code i}, for VJ-Link. */
    static double[] bands(byte[] pwv7, int i) {
        return new double[] {lowMid(pwv7[3 * i] & 0xff) / 31.0, lowMid(pwv7[3 * i + 1] & 0xff) / 31.0,
                high(pwv7[3 * i + 2] & 0xff) / 31.0};
    }
}
