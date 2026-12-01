package com.surerod.kararod.car;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class CarModeContractTest {
    @Test
    public void queuePayloadUsesTheActiveRoomTrack() {
        String payload = CarModeContract.buildQueuePayload(
                "r65K0sEalew",
                "ตราบธุรีดิน - ปู่จ๋านลองไมค์ [เนื้อเพลง]",
                "ปู่จ๋าน ลองไมค์",
                275,
                "https://www.youtube.com/watch?v=r65K0sEalew",
                "https://i.ytimg.com/vi/r65K0sEalew/hqdefault.jpg"
        );

        assertTrue(payload.contains("\"url\":\"https://www.youtube.com/watch?v=r65K0sEalew\""));
        assertTrue(payload.contains("\"title\":\"ตราบธุรีดิน - ปู่จ๋านลองไมค์ [เนื้อเพลง]\""));
        assertTrue(payload.contains("\"duration\":275"));
        assertTrue("payload must be valid JSON", payload.startsWith("{\"url\""));
        assertFalse("the bridge derives videoId from url", payload.contains("\"videoId\""));
    }

    @Test
    public void carArtworkTitleIncludesRoomAndTrack() {
        assertEquals(
                "คารารถ · ห้อง 8243 · ตราบธุรีดิน - ปู่จ๋านลองไมค์ [เนื้อเพลง]",
                CarModeContract.buildArtworkTitle("8243", "ตราบธุรีดิน - ปู่จ๋านลองไมค์ [เนื้อเพลง]")
        );
    }

    @Test
    public void privateAgentStreamBecomesThePublicHlsAssetUrl() {
        assertEquals(
                "https://music-vm-agent.surerod.com/public/brave/hls/stream-1234567890123456/index.m3u8",
                CarModeContract.buildPublicHlsUrl(
                        "stream-1234567890123456",
                        "https://music-vm-agent.surerod.com/live/stream.m3u8"
                )
        );
    }

    @Test
    public void carPlaybackUsesTheConfiguredWhepEndpointOrTheProductionDefault() {
        assertEquals(
                "https://rtc.example/room/whep",
                CarModeContract.buildWhepUrl("https://rtc.example/room/whep")
        );
        assertEquals(
                "https://rtc.surerod.com/room/whep",
                CarModeContract.buildWhepUrl("not-a-url")
        );
    }
}
