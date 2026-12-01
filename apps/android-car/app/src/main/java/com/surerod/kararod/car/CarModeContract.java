package com.surerod.kararod.car;

import java.net.URI;

/** Small, platform-independent helpers shared by the native car transport. */
public final class CarModeContract {
    private static final String DEFAULT_WHEP_URL = "https://rtc.surerod.com/room/whep";

    private CarModeContract() {}

    public static String buildArtworkTitle(String roomId, String title) {
        return "คารารถ · ห้อง " + safe(roomId) + " · " + safe(title);
    }

    public static String buildPublicHlsUrl(String streamId, String agentAudioUrl) {
        if (streamId != null
                && streamId.matches("[A-Za-z0-9-]{20,80}")
                && agentAudioUrl != null
                && agentAudioUrl.contains("music-vm-agent.surerod.com")) {
            return "https://music-vm-agent.surerod.com/public/brave/hls/"
                    + streamId
                    + "/index.m3u8";
        }
        return agentAudioUrl;
    }

    public static String buildWhepUrl(String candidate) {
        if (candidate != null) {
            String trimmed = candidate.trim();
            try {
                URI parsed = URI.create(trimmed);
                if ("https".equalsIgnoreCase(parsed.getScheme())
                        && parsed.getHost() != null
                        && parsed.getPath() != null
                        && parsed.getPath().endsWith("/whep")) {
                    return trimmed;
                }
            } catch (IllegalArgumentException ignored) {
                // Use the production endpoint when the bridge sends no usable WHEP URL.
            }
        }
        return DEFAULT_WHEP_URL;
    }

    public static String buildQueuePayload(
            String videoId,
            String title,
            String artist,
            int duration,
            String url,
            String thumbnailUrl
    ) {
        StringBuilder json = new StringBuilder("{");
        appendString(json, "url", url);
        appendString(json, "title", title);
        appendString(json, "artist", artist);
        if (duration > 0) {
            json.append(",\"duration\":").append(duration);
        }
        appendString(json, "thumbnailUrl", thumbnailUrl);
        return json.append('}').toString();
    }

    private static String safe(String value) {
        return value == null || value.trim().isEmpty() ? "SureRod" : value.trim();
    }

    private static void appendString(StringBuilder json, String key, String value) {
        if (value == null || value.trim().isEmpty()) return;
        if (json.length() > 1) json.append(',');
        json.append('"').append(escape(key)).append("\":\"")
                .append(escape(value)).append('"');
    }

    private static String escape(String value) {
        StringBuilder escaped = new StringBuilder(value.length());
        for (int index = 0; index < value.length(); index++) {
            char character = value.charAt(index);
            switch (character) {
                case '\\': escaped.append("\\\\"); break;
                case '"': escaped.append("\\\""); break;
                case '\n': escaped.append("\\n"); break;
                case '\r': escaped.append("\\r"); break;
                case '\t': escaped.append("\\t"); break;
                default: escaped.append(character);
            }
        }
        return escaped.toString();
    }
}
