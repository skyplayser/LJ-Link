package dev.ljlinkpro;

import org.deepsymmetry.beatlink.CdjStatus;
import org.deepsymmetry.beatlink.data.DataReference;
import org.deepsymmetry.beatlink.data.WaveformDetail;
import org.deepsymmetry.beatlink.data.WaveformFinder.WaveformStyle;
import org.deepsymmetry.beatlink.data.WaveformPreview;
import org.junit.jupiter.api.Test;

import java.awt.Color;
import java.nio.ByteBuffer;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** The legacy 4-byte format (/detail, /waveform, VJ-Link), decoded from the raw bytes only (ADR-047). */
class WaveformEncoderTest {
    private static final DataReference REF = new DataReference(1, CdjStatus.TrackSourceSlot.USB_SLOT, 1);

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

    private static byte[] detail(WaveformStyle style, int... data) {
        return WaveformEncoder.encodeDetail(new WaveformDetail(REF, ByteBuffer.wrap(bytes(data)), style));
    }

    private static byte[] preview(WaveformStyle style, int... data) {
        return WaveformEncoder.encodePreview(new WaveformPreview(REF, ByteBuffer.wrap(bytes(data)), style));
    }

    @Test
    void rgbDetailHasAFixedScaleAndLinearColours() {
        // 0xAF50: R 5, G 3, B 6, height 20 → 20 of 31 = 165 of 255.
        assertArrayEquals(new int[] {165, 182, 109, 218}, u(detail(WaveformStyle.RGB, 0xAF, 0x50), 0, 4));
        // Height 31 is full scale, whatever the rest of the track does.
        assertArrayEquals(new int[] {255, 0, 0, 0}, u(detail(WaveformStyle.RGB, 0x00, 0x7C, 0x00, 0x04), 0, 4));
        assertArrayEquals(new int[] {8, 0, 0, 0}, u(detail(WaveformStyle.RGB, 0x00, 0x7C, 0x00, 0x04), 4, 4));
    }

    @Test
    void rgbDetailKeepsGreenAndBlue() {
        // Only green, then only blue, then only red: beat-link's segmentColor would swap the first two.
        byte[] d = detail(WaveformStyle.RGB, 0x1C, 0x7C, 0x03, 0xFC, 0xE0, 0x7C);
        assertArrayEquals(new int[] {255, 0, 255, 0}, u(d, 0, 4));
        assertArrayEquals(new int[] {255, 0, 0, 255}, u(d, 4, 4));
        assertArrayEquals(new int[] {255, 255, 0, 0}, u(d, 8, 4));
    }

    @Test
    void blueDetailUsesTheBluePalette() {
        assertArrayEquals(new int[] {165, 115, 174, 255}, u(detail(WaveformStyle.BLUE, 0xB4), 0, 4));
    }

    @Test
    void threeBandDetailIsLowMidHigh() {
        byte[] d = detail(WaveformStyle.THREE_BAND, 128, 0, 0, 0, 128, 0, 0, 0, 128, 100, 64, 40);
        assertArrayEquals(new int[] {255, 0, 0, 0}, u(d, 0, 4));
        assertArrayEquals(new int[] {0, 255, 0, 0}, u(d, 4, 4));
        assertArrayEquals(new int[] {0, 0, 255, 0}, u(d, 8, 4));
        // (25, 16, 7) of 31.
        assertArrayEquals(new int[] {206, 132, 58, 0}, u(d, 12, 4));
    }

    @Test
    void rgbPreviewHasRedFromD3() {
        // One entry: stretched to full height, the front colour R = d3, G = d4, B = d5 (formerly red and blue swapped).
        assertArrayEquals(new int[] {255, 255, 208, 92}, u(preview(WaveformStyle.RGB, 0, 0, 0, 110, 90, 40), 0, 4));
        // A silent entry next to it: a white baseline (height 1 of 40).
        byte[] p = preview(WaveformStyle.RGB, 0, 0, 0, 110, 90, 40, 0, 0, 0, 0, 0, 0);
        assertArrayEquals(new int[] {6, 255, 255, 255}, u(p, 4, 4));
    }

    @Test
    void bluePreviewKeepsBeatLinksTwoBlues() {
        byte[] p = preview(WaveformStyle.BLUE, 31, 5, 10, 2);
        Color intense = WaveformPreview.INTENSE_COLOR;
        Color normal = WaveformPreview.NORMAL_COLOR;
        assertArrayEquals(new int[] {255, intense.getRed(), intense.getGreen(), intense.getBlue()}, u(p, 0, 4));
        assertArrayEquals(new int[] {82, normal.getRed(), normal.getGreen(), normal.getBlue()}, u(p, 4, 4));
    }

    @Test
    void threeBandPreviewIsTheCumulativeStack() {
        // One entry (60, 40, 30): norm 60 + 40 + curve(30) = 117; stack in tenths A 720, AB 960, ABC 1164 of 1170.
        byte[] p = preview(WaveformStyle.THREE_BAND, 60, 40, 30);
        assertArrayEquals(new int[] {156, 209, 253, 0}, u(p, 0, 4), "low, low + mid, everything");
    }

    @Test
    void emptyDataGivesNothing() {
        assertNull(WaveformEncoder.encodeDetail(new WaveformDetail(REF, ByteBuffer.wrap(new byte[0]), WaveformStyle.RGB)));
        assertNull(WaveformEncoder.encodePreview(new WaveformPreview(REF, ByteBuffer.wrap(new byte[0]), WaveformStyle.RGB)));
        assertEquals("threeband", WaveformEncoder.styleName(WaveformStyle.THREE_BAND));
        assertEquals("color", WaveformEncoder.styleName(WaveformStyle.RGB));
    }
}
