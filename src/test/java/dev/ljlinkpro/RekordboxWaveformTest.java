package dev.ljlinkpro;

import io.kaitai.struct.ByteBufferKaitaiStream;
import org.deepsymmetry.cratedigger.pdb.RekordboxAnlz;
import org.junit.jupiter.api.Test;

import java.nio.ByteBuffer;

import static dev.ljlinkpro.RekordboxWaveform.BLUE;
import static dev.ljlinkpro.RekordboxWaveform.RGB;
import static dev.ljlinkpro.RekordboxWaveform.THREE_BAND;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The waveform math of ADR-047 on synthetic tag data: channel orders, tables, pooling and fallbacks. */
class RekordboxWaveformTest {
    private static final RekordboxWaveform.Tags EMPTY = RekordboxWaveform.Tags.EMPTY;

    private static byte[] bytes(int... v) {
        byte[] b = new byte[v.length];
        for (int i = 0; i < v.length; i++) {
            b[i] = (byte) v[i];
        }
        return b;
    }

    private static int[] u(byte[] b, int from, int count) {
        int[] out = new int[count];
        for (int i = 0; i < count; i++) {
            out[i] = b[from + i] & 0xff;
        }
        return out;
    }

    /** The drawn entry {@code i} of a detail or column {@code i} of an overview (after the 4-byte header). */
    private static int[] entry(byte[] data, int i, int size) {
        return u(data, RekordboxWaveform.HEADER + i * size, size);
    }

    private static int rgb(int r, int g, int b) {
        return r << 16 | g << 8 | b;
    }

    private static final byte[] WORKED_PWV4 = bytes(
            100, 120, 30, 110, 90, 40,
            90, 100, 20, 100, 70, 30,
            80, 110, 40, 70, 60, 20);

    @Test
    void levelTable() {
        assertArrayEquals(new int[] {0, 36, 72, 109, 145, 182, 218, 255}, RekordboxWaveform.LEVEL_3BIT);
        // 0xAF50 = 101 011 110 10100 00: R 5, G 3, B 6, height 20.
        byte[] d = RekordboxWaveform.detail(EMPTY.with(RekordboxWaveform.Tag.PWV5, bytes(0xAF, 0x50)), RGB);
        assertArrayEquals(new int[] {2, 1, 0, 0}, u(d, 0, 4), "header: kind RGB, format 1");
        assertArrayEquals(new int[] {20, 182, 109, 218}, entry(d, 0, 4), "linear, no brightening");
        assertEquals(8, d.length);
    }

    @Test
    void pwv5ChannelOrderIsRgb() {
        // Only G = 7 (bits 12-10) and only B = 7 (bits 9-7), height 31: green stays green, blue stays blue.
        byte[] g = RekordboxWaveform.detail(EMPTY.with(RekordboxWaveform.Tag.PWV5, bytes(0x1C, 0x7C)), RGB);
        assertArrayEquals(new int[] {31, 0, 255, 0}, entry(g, 0, 4));
        byte[] b = RekordboxWaveform.detail(EMPTY.with(RekordboxWaveform.Tag.PWV5, bytes(0x03, 0xFC)), RGB);
        assertArrayEquals(new int[] {31, 0, 0, 255}, entry(b, 0, 4));
        byte[] r = RekordboxWaveform.detail(EMPTY.with(RekordboxWaveform.Tag.PWV5, bytes(0xE0, 0x7C)), RGB);
        assertArrayEquals(new int[] {31, 255, 0, 0}, entry(r, 0, 4));
    }

    @Test
    void pwv4ChannelOrderIsD3D4D5() {
        int[] e = RekordboxWaveform.pwv4Entry(bytes(0, 0, 0, 110, 90, 40), 0);
        assertArrayEquals(new int[] {255, 208, 92}, new int[] {e[3], e[4], e[5]}, "front: R = d3, G = d4, B = d5");
        // Only d3 set: red, not blue.
        int[] red = RekordboxWaveform.pwv4Entry(bytes(0, 0, 0, 100, 0, 0), 0);
        assertArrayEquals(new int[] {255, 0, 0}, new int[] {red[3], red[4], red[5]});
    }

    @Test
    void pwv4EntryWorkedExamples() {
        // {back height, front height, index, front RGB, back RGB}
        assertArrayEquals(new int[] {34, 12, 6, 255, 208, 92, 191, 156, 69}, RekordboxWaveform.pwv4Entry(WORKED_PWV4, 0));
        assertArrayEquals(new int[] {31, 9, 6, 255, 178, 76, 191, 133, 57}, RekordboxWaveform.pwv4Entry(WORKED_PWV4, 1));
        assertArrayEquals(new int[] {22, 6, 5, 255, 218, 72, 191, 163, 54}, RekordboxWaveform.pwv4Entry(WORKED_PWV4, 2));
        assertArrayEquals(new int[9], RekordboxWaveform.pwv4Entry(bytes(0, 0, 0, 0, 0, 0), 0), "all zero: height 0");
        // Tiny but not zero: at least 1.
        int[] tiny = RekordboxWaveform.pwv4Entry(bytes(0, 0, 0, 1, 0, 0), 0);
        assertEquals(1, tiny[0]);
        assertEquals(1, tiny[1]);
        // Bytes >= 128 are read signed and count as 0.
        int[] signed = RekordboxWaveform.pwv4Entry(bytes(0, 0, 0, 200, 64, 0), 0);
        assertArrayEquals(new int[] {0, 255, 0}, new int[] {signed[3], signed[4], signed[5]});
        // Only d1 set, to a byte >= 128 (common in real files): not an all-zero entry, so heights 1, no colour, index 7.
        assertArrayEquals(new int[] {1, 1, 7, 0, 0, 0, 0, 0, 0}, RekordboxWaveform.pwv4Entry(bytes(0, 200, 0, 0, 0, 0), 0));
    }

    @Test
    void anEntryWithOnlyAHighByteCountsInTheColumnMean() {
        // Column of 2: one loud entry (hb 34, hf 12) and one whose only byte is >= 128 (hb 1, hf 1): means 18 and 7.
        byte[] p = new byte[12];
        System.arraycopy(WORKED_PWV4, 0, p, 0, 6);
        System.arraycopy(bytes(0, 0x80, 0, 0, 0, 0), 0, p, 6, 6);
        byte[] o = RekordboxWaveform.overview(EMPTY.with(RekordboxWaveform.Tag.PWV4, p), RGB, 1);
        // Stretched by 40 / 34: 40 * 18 / 34 = 21 and 40 * 7 / 34 = 8.
        assertArrayEquals(new int[] {21, 8, 191, 156, 69, 255, 208, 92}, entry(o, 0, 8));
        // A column of such entries alone is silence: the white baseline.
        byte[] s = RekordboxWaveform.overview(EMPTY.with(RekordboxWaveform.Tag.PWV4, p), RGB, 2);
        assertArrayEquals(new int[] {1, 0, 255, 255, 255, 0, 0, 0}, entry(s, 1, 8));
    }

    @Test
    void blueIndex() {
        assertEquals(7, RekordboxWaveform.pwv4Entry(bytes(50, 40, 60, 100, 50, 20), 0)[2], "d2 above max(d0, d1)");
        assertEquals(7, RekordboxWaveform.pwv4Entry(bytes(0, 0, 30, 100, 50, 20), 0)[2], "max(d0, d1) = 0");
        assertEquals(7, RekordboxWaveform.pwv4Entry(bytes(50, 40, 0, 100, 50, 20), 0)[2], "d2 = 0 gives 8, which is 7");
        assertEquals(4, RekordboxWaveform.pwv4Entry(bytes(80, 10, 40, 100, 50, 20), 0)[2], "8 * 40 / 80");
        assertEquals(0, RekordboxWaveform.pwv4Entry(bytes(80, 10, 80, 100, 50, 20), 0)[2]);
    }

    @Test
    void overviewColumnMeanTallestColourAndStretch() {
        byte[] p = new byte[36];
        System.arraycopy(WORKED_PWV4, 0, p, 0, 18);
        System.arraycopy(bytes(0, 0, 0, 115, 0, 0), 0, p, 18, 6);
        assertEquals(36, RekordboxWaveform.pwv4MaxHeight(p));
        byte[] o = RekordboxWaveform.overview(EMPTY.with(RekordboxWaveform.Tag.PWV4, p), RGB, 2);
        assertEquals(4 + 2 * 8, o.length);
        assertArrayEquals(new int[] {2, 1, 0, 0}, u(o, 0, 4));
        // Column 0: mean 29 and 9, stretched by 40 / 36; the colours of the tallest entry (the first).
        assertArrayEquals(new int[] {32, 10, 191, 156, 69, 255, 208, 92}, entry(o, 0, 8));
        // Column 1: (36 + 0 + 0) / 3 = 12 and (1 + 0 + 0) / 3 = 0, stretched; red from the only loud entry.
        assertArrayEquals(new int[] {13, 0, 191, 0, 0, 255, 0, 0}, entry(o, 1, 8));
    }

    @Test
    void overviewIsNotStretchedWhenTheTrackReachesFullHeight() {
        byte[] p = new byte[12];
        System.arraycopy(bytes(0, 0, 0, 127, 0, 0), 0, p, 0, 6);
        System.arraycopy(bytes(0, 0, 0, 0, 0, 63), 0, p, 6, 6);
        byte[] o = RekordboxWaveform.overview(EMPTY.with(RekordboxWaveform.Tag.PWV4, p), RGB, 2);
        assertEquals(40, entry(o, 0, 8)[0]);
        assertEquals(19, entry(o, 1, 8)[0]);
        assertEquals(19, entry(o, 1, 8)[1], "the front never exceeds the back");
    }

    @Test
    void silenceBaseline() {
        byte[] p = new byte[12];
        System.arraycopy(bytes(0, 0, 0, 20, 10, 5), 0, p, 6, 6); // max height 6: other columns are stretched
        byte[] rgb = RekordboxWaveform.overview(EMPTY.with(RekordboxWaveform.Tag.PWV4, p), RGB, 2);
        assertArrayEquals(new int[] {1, 0, 255, 255, 255}, u(rgb, 4, 5), "white baseline, not stretched");
        assertEquals(40, entry(rgb, 1, 8)[0], "the loud column is stretched to 40");
        byte[] blue = RekordboxWaveform.overview(EMPTY.with(RekordboxWaveform.Tag.PWV4, p), BLUE, 2);
        assertArrayEquals(new int[] {1, 0, 156, 174, 189}, u(blue, 4, 5), "BLUE: the back colour of index 7 (0x9D77)");
        assertEquals(rgb(156, 174, 189), RekordboxWaveform.rgb565to888(0x9D77));
    }

    @Test
    void blueOverviewTables() {
        byte[] o = RekordboxWaveform.overview(EMPTY.with(RekordboxWaveform.Tag.PWV4, WORKED_PWV4), BLUE, 1);
        assertArrayEquals(new int[] {1, 1, 0, 0}, u(o, 0, 4));
        // Index 6 (the tallest entry): back 0x6C97, front 0x961F; heights as in RGB (mean 29 and 9, max 34).
        assertArrayEquals(new int[] {34, 10, 107, 146, 189, 148, 195, 255}, entry(o, 0, 8));
        assertEquals(rgb(107, 146, 189), RekordboxWaveform.rgb565to888(0x6C97));
        assertEquals(rgb(148, 195, 255), RekordboxWaveform.rgb565to888(0x961F));
        assertEquals(0xFFFFFF, RekordboxWaveform.rgb565to888(0xFFFF));
    }

    @Test
    void blueDetail() {
        // 0xB4 = 101 10100: index 5 (0x757F), height 20.
        byte[] d = RekordboxWaveform.detail(EMPTY.with(RekordboxWaveform.Tag.PWV3, bytes(0xB4)), BLUE);
        assertArrayEquals(new int[] {1, 1, 0, 0}, u(d, 0, 4));
        assertArrayEquals(new int[] {20, 115, 174, 255}, entry(d, 0, 4));
        // Without PWV3: from PWV5 0xAF50, index max(5, 3, 6) = 6 (0x757F as well), height 20.
        byte[] fromRgb = RekordboxWaveform.detail(EMPTY.with(RekordboxWaveform.Tag.PWV5, bytes(0xAF, 0x50)), BLUE);
        assertEquals(BLUE, fromRgb[0]);
        int c = RekordboxWaveform.rgb565to888(RekordboxWaveform.BLUE_DETAIL_565[6]);
        assertArrayEquals(new int[] {20, c >> 16, c >> 8 & 255, c & 255}, entry(fromRgb, 0, 4));
        // Index 7 (0xCF3F): the whitest blue.
        byte[] white = RekordboxWaveform.detail(EMPTY.with(RekordboxWaveform.Tag.PWV3, bytes(0xFF)), BLUE);
        assertArrayEquals(new int[] {31, 206, 231, 255}, entry(white, 0, 4));
    }

    @Test
    void threeBandQuantisation() {
        int[][] lowMid = {{0, 0}, {1, 1}, {64, 16}, {100, 25}, {127, 31}, {128, 31}, {200, 31}};
        for (int[] c : lowMid) {
            assertEquals(c[1], RekordboxWaveform.lowMid(c[0]), "lowMid(" + c[0] + ")");
        }
        int[] at = {0, 8, 16, 24, 32, 40, 48, 64, 80, 96, 112, 120, 128};
        int[] expected = {0, 1, 2, 3, 5, 7, 10, 16, 22, 27, 30, 31, 31};
        for (int i = 0; i < at.length; i++) {
            assertEquals(expected[i], RekordboxWaveform.HIGH_CURVE31[at[i]], "HIGH_CURVE31[" + at[i] + "]");
        }
        for (int i = 1; i <= 128; i++) {
            assertTrue(RekordboxWaveform.HIGH_CURVE31[i] >= RekordboxWaveform.HIGH_CURVE31[i - 1], "monotone at " + i);
            assertTrue(RekordboxWaveform.HIGH_CURVE128[i] >= RekordboxWaveform.HIGH_CURVE128[i - 1], "monotone at " + i);
        }
        assertEquals(31, RekordboxWaveform.high(255), "above 128 is full scale");
        int[][] worked = {
                {100, 64, 40, 25, 16, 7}, {10, 90, 120, 3, 22, 31}, {127, 127, 127, 31, 31, 31}, {0, 0, 0, 0, 0, 0},
                {30, 110, 10, 8, 27, 1}, {60, 20, 90, 15, 5, 25}};
        for (int[] w : worked) {
            byte[] d = RekordboxWaveform.detail(EMPTY.with(RekordboxWaveform.Tag.PWV7, bytes(w[0], w[1], w[2])), THREE_BAND);
            assertArrayEquals(new int[] {w[3], w[4], w[5], 0}, entry(d, 0, 4), "PWV7 " + w[0] + "," + w[1] + "," + w[2]);
        }
    }

    @Test
    void pwv7ByteOrderLowMidHigh() {
        byte[] d = RekordboxWaveform.detail(EMPTY.with(RekordboxWaveform.Tag.PWV7, bytes(128, 0, 0, 0, 128, 0, 0, 0, 128)),
                THREE_BAND);
        assertArrayEquals(new int[] {3, 1, 0, 0}, u(d, 0, 4));
        assertArrayEquals(new int[] {31, 0, 0, 0}, entry(d, 0, 4), "byte 0 is the low band");
        assertArrayEquals(new int[] {0, 31, 0, 0}, entry(d, 1, 4), "byte 1 is the mid band");
        assertArrayEquals(new int[] {0, 0, 31, 0}, entry(d, 2, 4), "byte 2 is the high band");
        double[] b = RekordboxWaveform.bands(bytes(128, 64, 0), 0);
        assertEquals(1.0, b[0], 1e-9);
        assertEquals(16 / 31.0, b[1], 1e-9);
        assertEquals(0.0, b[2], 1e-9);
    }

    @Test
    void pwv6Stack() {
        assertEquals(17, RekordboxWaveform.HIGH_CURVE128[30]);
        assertEquals(42, RekordboxWaveform.HIGH_CURVE128[50]);
        assertEquals(2, RekordboxWaveform.HIGH_CURVE128[10]);
        assertEquals(128, RekordboxWaveform.HIGH_CURVE128[127]);
        assertEquals(128, RekordboxWaveform.HIGH_CURVE128[128]);
        byte[] p = bytes(60, 40, 30, 80, 20, 50, 40, 60, 10);
        // Stack in tenths: ABC 1204 (clipped), AB 960, A 720, over norm 1000.
        assertArrayEquals(new int[] {255, 244, 183}, RekordboxWaveform.pwv6Column(p, 0, 3, 1000));
        // The unweighted largest sum: 80 + 20 + curve(50) = 142, at most 128.
        assertEquals(1280, RekordboxWaveform.pwv6Norm(p));
        assertEquals(10 * (10 + 20 + 2), RekordboxWaveform.pwv6Norm(bytes(10, 20, 10)));
        assertEquals(10, RekordboxWaveform.pwv6Norm(bytes(0, 0, 0)), "at least 1");
        assertEquals(10 * 20, RekordboxWaveform.pwv6Norm(bytes(200, 20, 0)), "a byte >= 128 counts as 0");
        byte[] o = RekordboxWaveform.overview(EMPTY.with(RekordboxWaveform.Tag.PWV6, p), THREE_BAND, 1);
        assertArrayEquals(new int[] {3, 1, 0, 0}, u(o, 0, 4));
        assertArrayEquals(new int[] {239, 191, 143, 0, 0, 0, 0, 0}, entry(o, 0, 8), "the same stack over norm 1280");
    }

    @Test
    void columnRanges() {
        for (int k = 0; k < 400; k++) {
            assertEquals(3 * k, RekordboxWaveform.colFrom(k, 1200, 400));
            assertEquals(3 * k + 3, RekordboxWaveform.colTo(k, 1200, 400));
        }
        for (int k = 0; k < 1200; k++) {
            assertEquals(k, RekordboxWaveform.colFrom(k, 1200, 1200));
            assertEquals(k + 1, RekordboxWaveform.colTo(k, 1200, 1200));
            assertEquals(k / 2, RekordboxWaveform.colFrom(k, 600, 1200), "w = 2n: each entry twice, in order");
            assertEquals(k / 2 + 1, RekordboxWaveform.colTo(k, 600, 1200));
        }
        assertRanges(10, 3, new int[] {0, 3, 3, 7, 7, 10});
        assertRanges(4, 6, new int[] {0, 1, 1, 2, 1, 2, 2, 3, 3, 4, 3, 4});
        int[][] sizes = {{1200, 1}, {1200, 7}, {1200, 333}, {1200, 1199}, {1200, 1201}, {1200, 2501}, {1200, 8192}, {5, 13}};
        for (int[] s : sizes) {
            int n = s[0];
            int w = s[1];
            boolean[] seen = new boolean[n];
            int lastFrom = 0;
            for (int k = 0; k < w; k++) {
                int from = RekordboxWaveform.colFrom(k, n, w);
                int to = RekordboxWaveform.colTo(k, n, w);
                assertTrue(from < to && from >= 0 && to <= n, "column " + k + " of " + w);
                assertTrue(from >= lastFrom, "monotone");
                lastFrom = from;
                for (int i = from; i < to; i++) {
                    seen[i] = true;
                }
            }
            for (int i = 0; i < n; i++) {
                assertTrue(seen[i], "entry " + i + " covered for w = " + w);
            }
        }
    }

    private static void assertRanges(int n, int w, int[] expected) {
        for (int k = 0; k < w; k++) {
            assertEquals(expected[2 * k], RekordboxWaveform.colFrom(k, n, w), "from of column " + k);
            assertEquals(expected[2 * k + 1], RekordboxWaveform.colTo(k, n, w), "to of column " + k);
        }
    }

    @Test
    void fallbacks() {
        byte[] e7 = bytes(1, 2, 3);
        byte[] e5 = bytes(0xAF, 0x50);
        byte[] e3 = bytes(0xB4);
        byte[] e4 = bytes(0, 0, 0, 10, 10, 10);
        byte[] e6 = bytes(1, 2, 3);
        RekordboxWaveform.Tags all = EMPTY.with(RekordboxWaveform.Tag.PWV7, e7).with(RekordboxWaveform.Tag.PWV5, e5)
                .with(RekordboxWaveform.Tag.PWV3, e3);
        assertEquals(THREE_BAND, RekordboxWaveform.detailKind(all, THREE_BAND));
        assertEquals(RGB, RekordboxWaveform.detailKind(all, RGB));
        assertEquals(BLUE, RekordboxWaveform.detailKind(all, BLUE));
        assertEquals(RGB, RekordboxWaveform.detailKind(EMPTY.with(RekordboxWaveform.Tag.PWV5, e5), THREE_BAND));
        assertEquals(BLUE, RekordboxWaveform.detailKind(EMPTY.with(RekordboxWaveform.Tag.PWV3, e3), THREE_BAND));
        assertEquals(BLUE, RekordboxWaveform.detailKind(EMPTY.with(RekordboxWaveform.Tag.PWV3, e3), RGB));
        assertEquals(BLUE, RekordboxWaveform.detailKind(EMPTY.with(RekordboxWaveform.Tag.PWV5, e5), BLUE));
        assertEquals(THREE_BAND, RekordboxWaveform.detailKind(EMPTY.with(RekordboxWaveform.Tag.PWV7, e7), RGB));
        assertEquals(THREE_BAND, RekordboxWaveform.detailKind(EMPTY.with(RekordboxWaveform.Tag.PWV7, e7), BLUE));
        assertEquals(0, RekordboxWaveform.detailKind(EMPTY, RGB));
        assertEquals(0, RekordboxWaveform.detailKind(null, RGB));
        assertNull(RekordboxWaveform.detail(EMPTY, RGB));
        assertNull(RekordboxWaveform.detail(null, BLUE));

        RekordboxWaveform.Tags both = EMPTY.with(RekordboxWaveform.Tag.PWV6, e6).with(RekordboxWaveform.Tag.PWV4, e4);
        assertEquals(THREE_BAND, RekordboxWaveform.overviewKind(both, THREE_BAND));
        assertEquals(RGB, RekordboxWaveform.overviewKind(both, RGB));
        assertEquals(BLUE, RekordboxWaveform.overviewKind(both, BLUE));
        assertEquals(RGB, RekordboxWaveform.overviewKind(EMPTY.with(RekordboxWaveform.Tag.PWV4, e4), THREE_BAND));
        assertEquals(0, RekordboxWaveform.overviewKind(EMPTY.with(RekordboxWaveform.Tag.PWV6, e6), RGB));
        assertNull(RekordboxWaveform.overview(EMPTY.with(RekordboxWaveform.Tag.PWV6, e6), RGB, 400));
        assertNull(RekordboxWaveform.overview(EMPTY, THREE_BAND, 400));

        assertEquals(4 + 4 * 3, RekordboxWaveform.detail(EMPTY.with(RekordboxWaveform.Tag.PWV3, bytes(1, 2, 3)), BLUE).length);
        assertEquals(4 + 8 * 400, RekordboxWaveform.overview(both, RGB, 400).length);
        assertEquals(4 + 8 * 3000, RekordboxWaveform.overview(both, THREE_BAND, 3000).length);

        assertEquals(400, RekordboxWaveform.columns("x"));
        assertEquals(400, RekordboxWaveform.columns(null));
        assertEquals(8192, RekordboxWaveform.columns("99999"));
        assertEquals(1, RekordboxWaveform.columns("0"));
        assertEquals(1366, RekordboxWaveform.columns("1366"));
        assertEquals(BLUE, RekordboxWaveform.kind("blue"));
        assertEquals(RGB, RekordboxWaveform.kind("rgb"));
        assertEquals(THREE_BAND, RekordboxWaveform.kind("3band"));
        assertEquals(RGB, RekordboxWaveform.kind(null));
        assertEquals(RGB, RekordboxWaveform.kind("other"));
    }

    @Test
    void tagsBookkeeping() {
        RekordboxWaveform.Tags t = EMPTY.with(RekordboxWaveform.Tag.PWV7, bytes(1, 2, 3, 4, 5, 6))
                .with(RekordboxWaveform.Tag.PWV4, new byte[12]);
        assertTrue(t.hasDetail());
        assertTrue(t.hasOverview());
        assertEquals("PWV4 ×2 · PWV7 ×2", t.describe());
        assertEquals("none", EMPTY.describe());
        assertNull(t.with(RekordboxWaveform.Tag.PWV7, null).pwv7());
        assertArrayEquals(bytes(1, 2, 3), RekordboxWaveform.entries(ByteBuffer.wrap(bytes(1, 2, 3, 4)), 3), "whole entries only");
        assertNull(RekordboxWaveform.entries(ByteBuffer.wrap(bytes(1, 2)), 3));
        ByteBuffer consumed = ByteBuffer.wrap(bytes(9, 8, 7, 6));
        RekordboxWaveform.entries(consumed, 2);
        assertEquals(4, consumed.remaining(), "the buffer is not consumed");
    }

    /** A tagged section as it is in an analysis file: fourcc, header length, tag length, then the body. */
    private static RekordboxAnlz.TaggedSection section(String fourcc, int headerLength, int entrySize, byte[] entries) {
        int count = entries.length / entrySize;
        ByteBuffer b = ByteBuffer.allocate(headerLength + entries.length);
        b.put(fourcc.getBytes(java.nio.charset.StandardCharsets.US_ASCII));
        b.putInt(headerLength);
        b.putInt(headerLength + entries.length);
        b.putInt(entrySize);
        b.putInt(count);
        if (headerLength == 24) {
            b.putInt(0x960000); // the extra u4 of PWV3, PWV4, PWV5 and PWV7
        }
        b.put(entries);
        return new RekordboxAnlz.TaggedSection(new ByteBufferKaitaiStream(b.array()));
    }

    @Test
    void entriesOfTaggedSection() {
        byte[] three = bytes(10, 20, 30, 40, 50, 60);
        assertArrayEquals(three, RekordboxWaveform.entriesOf(section("PWV7", 24, 3, three), RekordboxWaveform.Tag.PWV7));
        assertArrayEquals(three, RekordboxWaveform.entriesOf(section("PWV6", 20, 3, three), RekordboxWaveform.Tag.PWV6));
        assertArrayEquals(three, RekordboxWaveform.entriesOf(section("PWV3", 24, 1, three), RekordboxWaveform.Tag.PWV3));
        assertArrayEquals(three, RekordboxWaveform.entriesOf(section("PWV5", 24, 2, three), RekordboxWaveform.Tag.PWV5));
        assertArrayEquals(three, RekordboxWaveform.entriesOf(section("PWV4", 24, 6, three), RekordboxWaveform.Tag.PWV4));
        assertNull(RekordboxWaveform.entriesOf(section("PWV7", 24, 2, three), RekordboxWaveform.Tag.PWV7), "wrong entry size");
        assertNull(RekordboxWaveform.entriesOf(section("PWV6", 20, 3, three), RekordboxWaveform.Tag.PWV7), "another tag");
        assertNull(RekordboxWaveform.entriesOf(section("PWV3", 24, 1, new byte[0]), RekordboxWaveform.Tag.PWV3), "no entries");
        assertNull(RekordboxWaveform.entriesOf(null, RekordboxWaveform.Tag.PWV3));
    }
}
