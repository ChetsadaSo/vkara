package com.surerod.kararod.car;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.text.TextUtils;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.media.MediaBrowserServiceCompat;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.MultiFormatWriter;
import com.google.zxing.common.BitMatrix;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

import android.support.v4.media.MediaBrowserCompat;
import android.support.v4.media.MediaDescriptionCompat;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;

import org.webrtc.PeerConnectionFactory;
import org.webrtc.audio.AudioDeviceModule;
import org.webrtc.audio.JavaAudioDeviceModule;

/**
 * Native audio transport for the optional SureRod Music car mode.
 *
 * The web player remains the room UI. This service owns the Android MediaSession,
 * audio focus and foreground playback lifecycle so Android Auto can keep the
 * audio alive after the phone display is turned off.
 */
public final class CarMusicService extends MediaBrowserServiceCompat {
    private static final String TAG = "SureRodCarMusic";
    private static final String CHANNEL_ID = "surerod_music_playback";
    private static final int NOTIFICATION_ID = 2401;
    private static final long STATUS_POLL_MS = 5_000L;
    private static final String WS_URL = "wss://karaoke.surerod.com/ws";
    private static final String ORIGIN = "https://karaoke.surerod.com";
    private static final String BRIDGE_BASE_URL = "https://karaoke.surerod.com/api/music-bridge";
    private static final String AUDIO_STREAM_URL = "https://music.surerod.com/live/stream.m3u8";
    private static final MediaType JSON_MEDIA_TYPE = MediaType.get("application/json; charset=utf-8");

    public static final String ACTION_START = "com.surerod.kararod.car.START";
    public static final String ACTION_PLAY = "com.surerod.kararod.car.PLAY";
    public static final String ACTION_PAUSE = "com.surerod.kararod.car.PAUSE";
    public static final String ACTION_NEXT = "com.surerod.kararod.car.NEXT";
    public static final String ACTION_STOP = "com.surerod.kararod.car.STOP";
    public static final String EXTRA_ROOM_ID = "roomId";
    public static final String EXTRA_PASSWORD = "password";
    public static final String EXTRA_SHARE_URL = "shareUrl";

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService networkExecutor = Executors.newSingleThreadExecutor();
    private final Runnable statusPoll = new Runnable() {
        @Override
        public void run() {
            syncBridgeAndPlayback();
            mainHandler.postDelayed(this, STATUS_POLL_MS);
        }
    };
    private final Runnable reconnectSocket = new Runnable() {
        @Override
        public void run() {
            if (!destroyed && !TextUtils.isEmpty(roomId)) connectSocket();
        }
    };
    private final Runnable heartbeat = new Runnable() {
        @Override
        public void run() {
            if (!destroyed && socket != null) {
                sendSocket(baseMessage("ping"));
                mainHandler.postDelayed(this, 25_000L);
            }
        }
    };

    private OkHttpClient httpClient;
    private WebSocket socket;
    private ExoPlayer player;
    private MediaSessionCompat mediaSession;
    private PeerConnectionFactory webRtcFactory;
    private AudioDeviceModule audioDeviceModule;
    private WhepAudioReceiver whepReceiver;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private Bitmap qrBitmap;
    private RoomSnapshot room = RoomSnapshot.empty();
    private Track track;
    private String roomId;
    private String password;
    private String shareUrl;
    private String deviceId;
    private String preparedAudioUrl;
    private String preparedWhepUrl;
    private String lastHlsUrl;
    private boolean destroyed;
    private boolean foregroundStarted;
    private boolean webRtcPlaying;
    private boolean audioFocusHeld;

    @Override
    public void onCreate() {
        super.onCreate();
        deviceId = "car-" + UUID.randomUUID();
        httpClient = new OkHttpClient.Builder()
                .connectTimeout(12, TimeUnit.SECONDS)
                .readTimeout(12, TimeUnit.SECONDS)
                .writeTimeout(12, TimeUnit.SECONDS)
                .build();
        createNotificationChannel();
        createMediaSession();
        createPlayer();
        createWebRtcFactory();
        mainHandler.post(statusPoll);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        ensureForeground();
        if (intent == null) return START_STICKY;

        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_PLAY.equals(action)) {
            playFromUserAction();
            return START_STICKY;
        }
        if (ACTION_PAUSE.equals(action)) {
            pauseFromUserAction();
            return START_STICKY;
        }
        if (ACTION_NEXT.equals(action)) {
            sendNextIfAllowed();
            return START_STICKY;
        }

        String requestedRoomId = intent.getStringExtra(EXTRA_ROOM_ID);
        if (!TextUtils.isEmpty(requestedRoomId)) {
            configureRoom(
                    requestedRoomId.trim(),
                    intent.getStringExtra(EXTRA_PASSWORD),
                    intent.getStringExtra(EXTRA_SHARE_URL)
            );
        }
        return START_STICKY;
    }

    private void configureRoom(String requestedRoomId, String requestedPassword, String requestedShareUrl) {
        boolean changed = !requestedRoomId.equals(roomId)
                || !safeEquals(password, requestedPassword);
        roomId = requestedRoomId;
        password = blankToNull(requestedPassword);
        shareUrl = blankToNull(requestedShareUrl);
        if (shareUrl == null) {
            shareUrl = "https://karaoke.surerod.com/th?roomId=" + Uri.encode(roomId);
        }
        if (changed) {
            closeSocket();
            room = RoomSnapshot.empty();
            track = null;
            preparedAudioUrl = null;
            closeWhepReceiver();
            player.pause();
        }
        generateQrArtwork();
        connectSocket();
        updateMediaMetadata();
    }

    private void createMediaSession() {
        mediaSession = new MediaSessionCompat(this, TAG);
        mediaSession.setFlags(
                MediaSessionCompat.FLAG_HANDLES_MEDIA_BUTTONS
                        | MediaSessionCompat.FLAG_HANDLES_TRANSPORT_CONTROLS
        );
        mediaSession.setCallback(new MediaSessionCompat.Callback() {
            @Override
            public void onPlay() {
                playFromUserAction();
            }

            @Override
            public void onPause() {
                pauseFromUserAction();
            }

            @Override
            public void onSkipToNext() {
                sendNextIfAllowed();
            }

            @Override
            public void onStop() {
                pauseFromUserAction();
            }
        });
        mediaSession.setActive(true);
        setSessionToken(mediaSession.getSessionToken());
        updatePlaybackState();
    }

    private void createPlayer() {
        player = new ExoPlayer.Builder(this).build();
        AudioAttributes audioAttributes = new AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                .build();
        player.setAudioAttributes(audioAttributes, true);
        player.setHandleAudioBecomingNoisy(true);
        player.addListener(new Player.Listener() {
            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                updatePlaybackState();
                updateNotification();
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                updatePlaybackState();
            }

            @Override
            public void onPlayerError(@NonNull PlaybackException error) {
                Log.w(TAG, "audio stream error: " + error.errorCode, error);
                preparedAudioUrl = null;
                player.stop();
                mainHandler.postDelayed(() -> {
                    if (!destroyed && room.carMode && room.isPlaying && track != null) {
                        syncBridgeAndPlayback();
                    }
                }, 1_000L);
            }
        });
    }

    private void playFromUserAction() {
        if (track == null) {
            syncBridgeAndPlayback();
            return;
        }
        ensureForeground();
        if (whepReceiver != null) {
            requestAudioFocus();
            whepReceiver.setEnabled(true);
            webRtcPlaying = true;
        } else {
            requestAudioFocus();
            player.play();
        }
        updatePlaybackState();
        updateNotification();
    }

    private void pauseFromUserAction() {
        if (whepReceiver != null) {
            whepReceiver.setEnabled(false);
            webRtcPlaying = false;
        } else {
            player.pause();
        }
        abandonAudioFocus();
        updatePlaybackState();
        updateNotification();
    }

    private void sendNextIfAllowed() {
        if (roomId == null || !room.isHost) return;
        JSONObject message = baseMessage("nextVideo");
        sendSocket(message);
    }

    private void connectSocket() {
        if (destroyed || TextUtils.isEmpty(roomId)) return;
        if (socket != null) return;

        Request request = new Request.Builder()
                .url(WS_URL)
                .header("Origin", ORIGIN)
                .build();
        socket = httpClient.newWebSocket(request, new WebSocketListener() {
            @Override
            public void onOpen(@NonNull WebSocket webSocket, @NonNull Response response) {
                sendJoin(webSocket);
                mainHandler.removeCallbacks(heartbeat);
                mainHandler.postDelayed(heartbeat, 25_000L);
            }

            @Override
            public void onMessage(@NonNull WebSocket webSocket, @NonNull String text) {
                handleServerMessage(text);
            }

            @Override
            public void onClosing(@NonNull WebSocket webSocket, int code, @NonNull String reason) {
                webSocket.close(1000, "closing");
            }

            @Override
            public void onClosed(@NonNull WebSocket webSocket, int code, @NonNull String reason) {
                if (socket == webSocket) socket = null;
                mainHandler.removeCallbacks(heartbeat);
                scheduleReconnect();
            }

            @Override
            public void onFailure(@NonNull WebSocket webSocket, @NonNull Throwable error, @Nullable Response response) {
                Log.w(TAG, "room websocket failed: " + error.getMessage());
                if (socket == webSocket) socket = null;
                mainHandler.removeCallbacks(heartbeat);
                scheduleReconnect();
            }
        });
    }

    private void sendJoin(WebSocket webSocket) {
        JSONObject message = baseMessage("joinRoom");
        try {
            message.put("roomId", roomId);
            if (password != null) message.put("password", password);
            message.put("isTvClient", false);
            message.put("isAgent", true);
            message.put("displayName", "SureRod Music");
            message.put("deviceId", deviceId);
        } catch (JSONException error) {
            Log.w(TAG, "cannot build join message", error);
        }
        webSocket.send(message.toString());
    }

    private JSONObject baseMessage(String type) {
        JSONObject message = new JSONObject();
        try {
            message.put("type", type);
            message.put("id", UUID.randomUUID().toString());
            message.put("timestamp", System.currentTimeMillis());
            message.put("requiresAck", true);
            message.put("deviceId", deviceId);
        } catch (JSONException error) {
            Log.w(TAG, "cannot build websocket message", error);
        }
        return message;
    }

    private void sendSocket(JSONObject message) {
        WebSocket currentSocket = socket;
        if (currentSocket != null) currentSocket.send(message.toString());
    }

    private void handleServerMessage(String rawMessage) {
        try {
            JSONObject message = new JSONObject(rawMessage);
            String type = message.optString("type", "");
            if ("roomJoined".equals(type) || "roomUpdate".equals(type)) {
                RoomSnapshot nextRoom = RoomSnapshot.fromJson(message.optJSONObject("room"), deviceId);
                mainHandler.post(() -> applyRoom(nextRoom));
            } else if ("roomClosed".equals(type) || "roomNotFound".equals(type)) {
                mainHandler.post(() -> {
                    room = RoomSnapshot.empty();
                    track = null;
                    player.pause();
                    updateMediaMetadata();
                    updateNotification();
                });
            }
        } catch (JSONException error) {
            Log.w(TAG, "invalid room message", error);
        }
    }

    private void applyRoom(RoomSnapshot nextRoom) {
        room = nextRoom;
        Track nextTrack = nextRoom.track;
        boolean trackChanged = !sameTrack(track, nextTrack);
        track = nextTrack;
        if (trackChanged) {
            preparedAudioUrl = null;
            closeWhepReceiver();
            player.stop();
            updateMediaMetadata();
            generateQrArtwork();
        }
        updatePlaybackState();
        updateNotification();
        if (room.carMode && track != null) {
            syncBridgeAndPlayback();
        } else {
            closeWhepReceiver();
            player.pause();
        }
    }

    private void syncBridgeAndPlayback() {
        if (destroyed || TextUtils.isEmpty(roomId) || !room.carMode || track == null) return;
        final Track expectedTrack = track;
        networkExecutor.execute(() -> {
            BridgeStatus status = fetchBridgeStatus();
            if (status == null) return;

            if (expectedTrack.videoId.equals(status.videoId)) {
                mainHandler.post(() -> applyBridgePlayback(status));
                return;
            }

            if (!isTrackQueued(expectedTrack, status)) {
                enqueueTrack(expectedTrack);
            }
        });
    }

    private BridgeStatus fetchBridgeStatus() {
        Request request = new Request.Builder()
                .url(BRIDGE_BASE_URL + "/brave/status")
                .header("Accept", "application/json")
                .build();
        try (Response response = httpClient.newCall(request).execute()) {
            if (!response.isSuccessful() || response.body() == null) return null;
            JSONObject root = new JSONObject(response.body().string());
            JSONObject data = root.optJSONObject("data");
            if (data == null) return null;
            JSONObject current = data.optJSONObject("current");
            String currentVideoId = current == null ? null : nullable(current.optString("videoId", null));
            JSONArray queue = data.optJSONArray("queue");
            List<String> queued = new ArrayList<>();
            if (queue != null) {
                for (int index = 0; index < queue.length(); index++) {
                    JSONObject item = queue.optJSONObject(index);
                    if (item != null) {
                        String id = nullable(item.optString("videoId", null));
                        if (id != null) queued.add(id);
                    }
                }
            }
            String audioUrl = data.optString("audioUrl", AUDIO_STREAM_URL);
            String streamId = nullable(data.optString("streamId", null));
            String resolvedAudioUrl = resolveAudioUrl(audioUrl, streamId);
            String webrtcUrl = nullable(data.optString("webrtcUrl", null));
            if (webrtcUrl == null && "webrtc".equals(data.optString("transport", ""))) {
                webrtcUrl = CarModeContract.buildWhepUrl(null);
            }
            if (webrtcUrl == null && audioUrl.contains("music-vm-agent.surerod.com")) {
                webrtcUrl = CarModeContract.buildWhepUrl(null);
            }
            return new BridgeStatus(
                    currentVideoId,
                    queued,
                    resolvedAudioUrl,
                    webrtcUrl == null ? null : CarModeContract.buildWhepUrl(webrtcUrl)
            );
        } catch (IOException | JSONException error) {
            Log.w(TAG, "bridge status unavailable: " + error.getMessage());
            return null;
        }
    }

    private boolean isTrackQueued(Track expectedTrack, BridgeStatus status) {
        if (expectedTrack.videoId.equals(status.videoId) || status.queuedVideoIds.contains(expectedTrack.videoId)) {
            return true;
        }
        Request request = new Request.Builder()
                .url(BRIDGE_BASE_URL + "/queue")
                .header("Accept", "application/json")
                .build();
        try (Response response = httpClient.newCall(request).execute()) {
            if (!response.isSuccessful() || response.body() == null) return false;
            JSONObject root = new JSONObject(response.body().string());
            JSONObject data = root.optJSONObject("data");
            if (data == null) return false;
            JSONObject current = data.optJSONObject("current");
            if (current != null && expectedTrack.videoId.equals(current.optString("videoId", null))) return true;
            JSONArray queue = data.optJSONArray("queue");
            if (queue == null) return false;
            for (int index = 0; index < queue.length(); index++) {
                JSONObject item = queue.optJSONObject(index);
                if (item != null && expectedTrack.videoId.equals(item.optString("videoId", null))) return true;
            }
        } catch (IOException | JSONException error) {
            Log.w(TAG, "bridge queue status unavailable: " + error.getMessage());
        }
        return false;
    }

    private void enqueueTrack(Track expectedTrack) {
        String payload = CarModeContract.buildQueuePayload(
                expectedTrack.videoId,
                expectedTrack.title,
                expectedTrack.artist,
                expectedTrack.durationSeconds,
                expectedTrack.url,
                expectedTrack.thumbnailUrl
        );
        Request request = new Request.Builder()
                .url(BRIDGE_BASE_URL + "/queue")
                .header("Content-Type", "application/json")
                .post(RequestBody.create(payload, JSON_MEDIA_TYPE))
                .build();
        try (Response response = httpClient.newCall(request).execute()) {
            if (!response.isSuccessful()) {
                Log.w(TAG, "bridge queue rejected: HTTP " + response.code());
            }
        } catch (IOException error) {
            Log.w(TAG, "bridge queue unavailable: " + error.getMessage());
        }
    }

    private void applyBridgePlayback(BridgeStatus status) {
        if (track == null || !room.carMode) return;
        lastHlsUrl = status.audioUrl;
        if (status.webrtcUrl != null && webRtcFactory != null) {
            player.pause();
            if (!safeEquals(preparedWhepUrl, status.webrtcUrl)) {
                closeWhepReceiver();
                preparedWhepUrl = status.webrtcUrl;
                whepReceiver = new WhepAudioReceiver(
                        webRtcFactory,
                        httpClient,
                        status.webrtcUrl,
                        new WhepAudioReceiver.Listener() {
                            @Override
                            public void onConnected() {
                                mainHandler.post(CarMusicService.this::onWhepConnected);
                            }

                            @Override
                            public void onTrackReady() {
                                mainHandler.post(CarMusicService.this::onWhepTrackReady);
                            }

                            @Override
                            public void onError(Throwable error) {
                                mainHandler.post(() -> onWhepError(error));
                            }
                        }
                );
                whepReceiver.start();
            }
            if (room.isPlaying) {
                requestAudioFocus();
                whepReceiver.setEnabled(true);
            } else {
                whepReceiver.setEnabled(false);
                webRtcPlaying = false;
            }
            updatePlaybackState();
            updateNotification();
            return;
        }

        closeWhepReceiver();
        applyHlsPlayback(status.audioUrl);
    }

    private void applyHlsPlayback(String audioUrl) {
        if (track == null || !room.carMode || TextUtils.isEmpty(audioUrl)) return;
        String resolvedAudioUrl = audioUrl;
        if (!safeEquals(preparedAudioUrl, resolvedAudioUrl)) {
            preparedAudioUrl = resolvedAudioUrl;
            player.setMediaItem(MediaItem.fromUri(resolvedAudioUrl));
            player.prepare();
        }
        if (room.isPlaying) {
            requestAudioFocus();
            ensureForeground();
            player.play();
        } else {
            player.pause();
        }
        updatePlaybackState();
        updateNotification();
    }

    private void onWhepConnected() {
        if (destroyed || whepReceiver == null || !room.carMode || track == null) return;
        if (room.isPlaying) {
            requestAudioFocus();
            whepReceiver.setEnabled(true);
            webRtcPlaying = true;
            ensureForeground();
        }
        updatePlaybackState();
        updateNotification();
    }

    private void onWhepTrackReady() {
        if (destroyed || whepReceiver == null || !room.carMode || track == null) return;
        if (room.isPlaying) {
            requestAudioFocus();
            whepReceiver.setEnabled(true);
            webRtcPlaying = true;
            ensureForeground();
        }
        updatePlaybackState();
        updateNotification();
    }

    private void onWhepError(Throwable error) {
        if (destroyed) return;
        Log.w(TAG, "WHEP audio unavailable; falling back to HLS", error);
        closeWhepReceiver();
        if (room.carMode && track != null && !TextUtils.isEmpty(lastHlsUrl)) {
            applyHlsPlayback(lastHlsUrl);
        }
    }

    private void closeWhepReceiver() {
        if (whepReceiver != null) whepReceiver.close();
        whepReceiver = null;
        preparedWhepUrl = null;
        webRtcPlaying = false;
    }

    private void createWebRtcFactory() {
        PeerConnectionFactory.initialize(
                PeerConnectionFactory.InitializationOptions.builder(this)
                        .createInitializationOptions()
        );
        audioDeviceModule = JavaAudioDeviceModule.builder(this)
                .setUseHardwareAcousticEchoCanceler(false)
                .setUseHardwareNoiseSuppressor(false)
                .createAudioDeviceModule();
        webRtcFactory = PeerConnectionFactory.builder()
                .setAudioDeviceModule(audioDeviceModule)
                .createPeerConnectionFactory();
        audioManager = getSystemService(AudioManager.class);
        if (audioManager != null) {
            audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(new android.media.AudioAttributes.Builder()
                            .setUsage(android.media.AudioAttributes.USAGE_MEDIA)
                            .setContentType(android.media.AudioAttributes.CONTENT_TYPE_MUSIC)
                            .build())
                    .setOnAudioFocusChangeListener(change -> {
                        if (change == AudioManager.AUDIOFOCUS_LOSS
                                || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
                            audioFocusHeld = false;
                            mainHandler.post(this::pauseFromUserAction);
                        }
                    })
                    .build();
        }
    }

    private void requestAudioFocus() {
        if (!audioFocusHeld && audioManager != null && audioFocusRequest != null) {
            audioFocusHeld = audioManager.requestAudioFocus(audioFocusRequest)
                    == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        }
    }

    private void abandonAudioFocus() {
        if (audioFocusHeld && audioManager != null && audioFocusRequest != null) {
            audioManager.abandonAudioFocusRequest(audioFocusRequest);
        }
        audioFocusHeld = false;
    }

    private String resolveAudioUrl(String audioUrl, String streamId) {
        if (TextUtils.isEmpty(audioUrl)) return AUDIO_STREAM_URL;
        String publicHlsUrl = CarModeContract.buildPublicHlsUrl(streamId, audioUrl);
        if (!safeEquals(publicHlsUrl, audioUrl)) return publicHlsUrl;
        if (audioUrl.contains("music-vm-agent.surerod.com")) return AUDIO_STREAM_URL;
        return audioUrl;
    }

    private void updateMediaMetadata() {
        if (mediaSession == null) return;
        MediaMetadataCompat.Builder metadata = new MediaMetadataCompat.Builder()
                .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, "คารารถ")
                .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, track == null ? "SureRod Music" : track.artist)
                .putString(MediaMetadataCompat.METADATA_KEY_TITLE,
                        track == null
                                ? "SureRod Music"
                                : CarModeContract.buildArtworkTitle(roomId, track.title));
        if (track != null) {
            metadata.putString(MediaMetadataCompat.METADATA_KEY_DISPLAY_TITLE, track.title);
            metadata.putString(MediaMetadataCompat.METADATA_KEY_DISPLAY_SUBTITLE, track.artist);
        }
        if (qrBitmap != null) {
            metadata.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, qrBitmap);
            metadata.putBitmap(MediaMetadataCompat.METADATA_KEY_ART, qrBitmap);
        }
        mediaSession.setMetadata(metadata.build());
    }

    private void updatePlaybackState() {
        if (mediaSession == null) return;
        int state = webRtcPlaying || player != null && player.isPlaying()
                ? PlaybackStateCompat.STATE_PLAYING
                : PlaybackStateCompat.STATE_PAUSED;
        long position = player == null ? PlaybackStateCompat.PLAYBACK_POSITION_UNKNOWN : player.getCurrentPosition();
        PlaybackStateCompat playbackState = new PlaybackStateCompat.Builder()
                .setActions(
                        PlaybackStateCompat.ACTION_PLAY
                                | PlaybackStateCompat.ACTION_PAUSE
                                | PlaybackStateCompat.ACTION_PLAY_PAUSE
                                | PlaybackStateCompat.ACTION_SKIP_TO_NEXT
                                | PlaybackStateCompat.ACTION_STOP
                )
                .setState(state, position, 1.0f)
                .build();
        mediaSession.setPlaybackState(playbackState);
    }

    private void updateNotification() {
        if (foregroundStarted) startForeground(NOTIFICATION_ID, buildNotification());
    }

    private void ensureForeground() {
        if (foregroundStarted) {
            updateNotification();
            return;
        }
        startForeground(NOTIFICATION_ID, buildNotification());
        foregroundStarted = true;
    }

    private Notification buildNotification() {
        String title = track == null ? "SureRod Music" : track.title;
        String subtitle = roomId == null ? "พร้อมใช้งาน" : "ห้อง " + roomId;
        boolean playing = webRtcPlaying || player != null && player.isPlaying();
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play)
                .setContentTitle(title)
                .setContentText(subtitle)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(activityPendingIntent());
        if (qrBitmap != null) builder.setLargeIcon(qrBitmap);
        builder.setStyle(new androidx.media.app.NotificationCompat.MediaStyle()
                .setMediaSession(mediaSession.getSessionToken())
                .setShowActionsInCompactView(0, 1));
        builder.addAction(new NotificationCompat.Action(
                playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                playing ? "หยุดชั่วคราว" : "เล่น",
                servicePendingIntent(playing ? ACTION_PAUSE : ACTION_PLAY)
        ));
        builder.addAction(new NotificationCompat.Action(
                android.R.drawable.ic_media_next,
                "ถัดไป",
                servicePendingIntent(ACTION_NEXT)
        ));
        return builder.build();
    }

    private PendingIntent activityPendingIntent() {
        Intent intent = new Intent(this, CarMusicActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        return PendingIntent.getActivity(
                this,
                100,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private PendingIntent servicePendingIntent(String action) {
        Intent intent = new Intent(this, CarMusicService.class).setAction(action);
        return PendingIntent.getService(
                this,
                action.hashCode(),
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void createNotificationChannel() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        manager.createNotificationChannel(new NotificationChannel(
                CHANNEL_ID,
                "SureRod Music playback",
                NotificationManager.IMPORTANCE_LOW
        ));
    }

    private void generateQrArtwork() {
        if (TextUtils.isEmpty(shareUrl)) return;
        networkExecutor.execute(() -> {
            try {
                BitMatrix matrix = new MultiFormatWriter().encode(shareUrl, BarcodeFormat.QR_CODE, 512, 512);
                Bitmap bitmap = Bitmap.createBitmap(512, 512, Bitmap.Config.ARGB_8888);
                for (int x = 0; x < 512; x++) {
                    for (int y = 0; y < 512; y++) {
                        bitmap.setPixel(x, y, matrix.get(x, y) ? Color.BLACK : Color.WHITE);
                    }
                }
                mainHandler.post(() -> {
                    if (destroyed) {
                        bitmap.recycle();
                        return;
                    }
                    if (qrBitmap != null) qrBitmap.recycle();
                    qrBitmap = bitmap;
                    updateMediaMetadata();
                    updateNotification();
                });
            } catch (Exception error) {
                Log.w(TAG, "cannot generate QR artwork", error);
            }
        });
    }

    private void scheduleReconnect() {
        if (destroyed) return;
        mainHandler.removeCallbacks(reconnectSocket);
        mainHandler.removeCallbacks(heartbeat);
        mainHandler.postDelayed(reconnectSocket, 2_000L);
    }

    private void closeSocket() {
        mainHandler.removeCallbacks(reconnectSocket);
        mainHandler.removeCallbacks(heartbeat);
        if (socket != null) {
            socket.close(1000, "room changed");
            socket = null;
        }
    }

    @Override
    public BrowserRoot onGetRoot(
            @NonNull String clientPackageName,
            int clientUid,
            @Nullable android.os.Bundle rootHints
    ) {
        return new BrowserRoot("surerod-root", null);
    }

    @Override
    public void onLoadChildren(
            @NonNull String parentId,
            @NonNull Result<List<MediaBrowserCompat.MediaItem>> result
    ) {
        if (!"surerod-root".equals(parentId)) {
            result.sendResult(Collections.emptyList());
            return;
        }
        String title = track == null ? "SureRod Music" : track.title;
        MediaDescriptionCompat description = new MediaDescriptionCompat.Builder()
                .setMediaId("surerod-current")
                .setTitle(title)
                .setSubtitle(roomId == null ? "เปิดห้องจากคารารถ" : "ห้อง " + roomId)
                .setDescription(track == null ? "คารารถ" : track.artist)
                .setIconBitmap(qrBitmap)
                .build();
        result.sendResult(Collections.singletonList(new MediaBrowserCompat.MediaItem(
                description,
                MediaBrowserCompat.MediaItem.FLAG_PLAYABLE
        )));
    }

    @Override
    public void onDestroy() {
        destroyed = true;
        mainHandler.removeCallbacks(statusPoll);
        mainHandler.removeCallbacks(reconnectSocket);
        mainHandler.removeCallbacks(heartbeat);
        closeSocket();
        closeWhepReceiver();
        if (player != null) player.release();
        if (webRtcFactory != null) webRtcFactory.dispose();
        if (audioDeviceModule != null) audioDeviceModule.release();
        abandonAudioFocus();
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
        }
        if (qrBitmap != null) qrBitmap.recycle();
        networkExecutor.shutdownNow();
        if (httpClient != null) httpClient.dispatcher().cancelAll();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return super.onBind(intent);
    }

    private static boolean sameTrack(Track first, Track second) {
        return first == second || (first != null && second != null && first.videoId.equals(second.videoId));
    }

    private static boolean safeEquals(String first, String second) {
        return first == null ? second == null : first.equals(second);
    }

    private static String blankToNull(String value) {
        return value == null || value.trim().isEmpty() ? null : value.trim();
    }

    private static String nullable(String value) {
        return blankToNull(value);
    }

    private static final class BridgeStatus {
        final String videoId;
        final List<String> queuedVideoIds;
        final String audioUrl;
        final String webrtcUrl;

        BridgeStatus(String videoId, List<String> queuedVideoIds, String audioUrl, String webrtcUrl) {
            this.videoId = videoId;
            this.queuedVideoIds = queuedVideoIds;
            this.audioUrl = audioUrl;
            this.webrtcUrl = webrtcUrl;
        }
    }

    private static final class Track {
        final String videoId;
        final String title;
        final String artist;
        final int durationSeconds;
        final String url;
        final String thumbnailUrl;

        Track(String videoId, String title, String artist, int durationSeconds, String url, String thumbnailUrl) {
            this.videoId = videoId;
            this.title = title;
            this.artist = artist;
            this.durationSeconds = durationSeconds;
            this.url = url;
            this.thumbnailUrl = thumbnailUrl;
        }

        static Track fromJson(JSONObject value) {
            if (value == null) return null;
            String videoId = nullable(value.optString("id", null));
            if (videoId == null) videoId = nullable(value.optString("videoId", null));
            if (videoId == null) return null;
            String title = nullable(value.optString("title", null));
            if (title == null) title = videoId;
            String artist = "YouTube";
            JSONArray channels = value.optJSONArray("channels");
            if (channels != null && channels.length() > 0) {
                JSONObject channel = channels.optJSONObject(0);
                if (channel != null) artist = nullableOr(channel.optString("name", null), artist);
            }
            artist = nullableOr(value.optString("artist", null), artist);
            int duration = value.optInt("duration", 0);
            String url = nullable(value.optString("url", null));
            if (url == null) url = "https://www.youtube.com/watch?v=" + Uri.encode(videoId);
            String thumbnail = null;
            JSONArray thumbnails = value.optJSONArray("thumbnails");
            if (thumbnails != null && thumbnails.length() > 0) {
                for (int index = thumbnails.length() - 1; index >= 0; index--) {
                    JSONObject item = thumbnails.optJSONObject(index);
                    if (item != null) {
                        thumbnail = nullable(item.optString("url", null));
                        if (thumbnail != null) break;
                    }
                }
            }
            return new Track(videoId, title, artist, duration, url, thumbnail);
        }
    }

    private static final class RoomSnapshot {
        final boolean carMode;
        final boolean isPlaying;
        final boolean isHost;
        final Track track;

        RoomSnapshot(boolean carMode, boolean isPlaying, boolean isHost, Track track) {
            this.carMode = carMode;
            this.isPlaying = isPlaying;
            this.isHost = isHost;
            this.track = track;
        }

        static RoomSnapshot empty() {
            return new RoomSnapshot(false, false, false, null);
        }

        static RoomSnapshot fromJson(JSONObject value, String deviceId) {
            if (value == null) return empty();
            Track track = Track.fromJson(value.optJSONObject("playingNow"));
            String hostDeviceId = nullable(value.optString("hostDeviceId", null));
            boolean isHost = deviceId != null && deviceId.equals(hostDeviceId);
            return new RoomSnapshot(
                    value.optBoolean("carMode", false),
                    value.optBoolean("isPlaying", false),
                    isHost,
                    track
            );
        }
    }

    private static String nullableOr(String value, String fallback) {
        String candidate = nullable(value);
        return candidate == null ? fallback : candidate;
    }
}
