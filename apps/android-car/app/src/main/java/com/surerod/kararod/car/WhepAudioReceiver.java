package com.surerod.kararod.car;

import androidx.annotation.NonNull;

import org.webrtc.AudioTrack;
import org.webrtc.DataChannel;
import org.webrtc.IceCandidate;
import org.webrtc.MediaConstraints;
import org.webrtc.MediaStream;
import org.webrtc.MediaStreamTrack;
import org.webrtc.PeerConnection;
import org.webrtc.PeerConnectionFactory;
import org.webrtc.RtpReceiver;
import org.webrtc.RtpTransceiver;
import org.webrtc.SdpObserver;
import org.webrtc.SessionDescription;

import java.io.IOException;
import java.net.MalformedURLException;
import java.net.URL;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

import okhttp3.Call;
import okhttp3.Callback;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/** Receives the audio-only MediaMTX room through the WHEP protocol. */
public final class WhepAudioReceiver {
    public interface Listener {
        void onConnected();
        void onTrackReady();
        void onError(Throwable error);
    }

    private static final MediaType SDP_MEDIA_TYPE = MediaType.get("application/sdp");
    private static final long ICE_WAIT_MS = 3_000L;

    private final PeerConnectionFactory factory;
    private final OkHttpClient httpClient;
    private final String endpoint;
    private final Listener listener;
    private final ScheduledExecutorService scheduler = new ScheduledThreadPoolExecutor(1);

    private PeerConnection peer;
    private AudioTrack audioTrack;
    private SessionDescription localOffer;
    private String sessionUrl;
    private boolean closed;
    private boolean offerPosted;
    private boolean enabled = true;
    private boolean connectedNotified;

    public WhepAudioReceiver(
            PeerConnectionFactory factory,
            OkHttpClient httpClient,
            String endpoint,
            Listener listener
    ) {
        this.factory = factory;
        this.httpClient = httpClient;
        this.endpoint = CarModeContract.buildWhepUrl(endpoint);
        this.listener = listener;
    }

    public void start() {
        if (closed) return;

        PeerConnection.RTCConfiguration configuration = new PeerConnection.RTCConfiguration(
                Collections.singletonList(
                        PeerConnection.IceServer.builder("stun:stun.l.google.com:19302")
                                .createIceServer()
                )
        );
        peer = factory.createPeerConnection(configuration, new PeerObserver());
        if (peer == null) {
            fail(new IllegalStateException("WebRTC peer creation failed"));
            return;
        }

        peer.addTransceiver(
                MediaStreamTrack.MediaType.MEDIA_TYPE_AUDIO,
                new RtpTransceiver.RtpTransceiverInit(RtpTransceiver.RtpTransceiverDirection.RECV_ONLY)
        );
        peer.createOffer(new OfferObserver(), new MediaConstraints());
    }

    public void setEnabled(boolean value) {
        enabled = value;
        if (audioTrack != null) audioTrack.setEnabled(value);
    }

    public void close() {
        if (closed) return;
        closed = true;
        scheduler.shutdownNow();
        if (peer != null) {
            peer.close();
            peer = null;
        }
        deleteSession();
        audioTrack = null;
    }

    private void waitForIce() {
        long deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(ICE_WAIT_MS);
        scheduler.execute(() -> waitForIceUntil(deadline));
    }

    private void waitForIceUntil(long deadline) {
        if (closed || offerPosted || peer == null || localOffer == null) return;
        if (peer.iceGatheringState() == PeerConnection.IceGatheringState.COMPLETE
                || System.nanoTime() >= deadline) {
            offerPosted = true;
            postOffer(localOffer.description);
            return;
        }
        scheduler.schedule(() -> waitForIceUntil(deadline), 50L, TimeUnit.MILLISECONDS);
    }

    private void postOffer(String offerSdp) {
        Request request = new Request.Builder()
                .url(endpoint)
                .header("Accept", "application/sdp")
                .post(RequestBody.create(offerSdp, SDP_MEDIA_TYPE))
                .build();
        httpClient.newCall(request).enqueue(new Callback() {
            @Override
            public void onFailure(@NonNull Call call, @NonNull IOException error) {
                fail(error);
            }

            @Override
            public void onResponse(@NonNull Call call, @NonNull Response response) {
                try (Response responseToClose = response) {
                    String location = response.header("Location");
                    if (location != null) sessionUrl = sameOriginLocation(location);
                    if (!response.isSuccessful() || response.body() == null) {
                        fail(new IOException("WHEP " + response.code()));
                        return;
                    }
                    String answerSdp;
                    try {
                        answerSdp = response.body().string();
                    } catch (IOException error) {
                        fail(error);
                        return;
                    }
                    if (closed || peer == null) return;
                    peer.setRemoteDescription(
                            new SdpObserver() {
                                @Override public void onCreateSuccess(SessionDescription ignored) {}
                                @Override public void onSetSuccess() {}
                                @Override public void onCreateFailure(String error) {}
                                @Override public void onSetFailure(String error) {
                                    fail(new IOException("WHEP answer rejected: " + error));
                                }
                            },
                            new SessionDescription(SessionDescription.Type.ANSWER, answerSdp)
                    );
                }
            }
        });
    }

    private String sameOriginLocation(String location) {
        try {
            URL base = new URL(endpoint);
            URL candidate = new URL(base, location);
            if (base.getProtocol().equals(candidate.getProtocol())
                    && base.getHost().equalsIgnoreCase(candidate.getHost())
                    && base.getPort() == candidate.getPort()) {
                return candidate.toString();
            }
        } catch (MalformedURLException ignored) {
            // A malformed Location cannot be used for cleanup.
        }
        return null;
    }

    private void deleteSession() {
        String currentSessionUrl = sessionUrl;
        sessionUrl = null;
        if (currentSessionUrl == null) return;
        Request request = new Request.Builder().url(currentSessionUrl).delete().build();
        httpClient.newCall(request).enqueue(new Callback() {
            @Override public void onFailure(@NonNull Call call, @NonNull IOException error) {}
            @Override public void onResponse(@NonNull Call call, @NonNull Response response) {
                response.close();
            }
        });
    }

    private void handleAudioTrack(AudioTrack nextTrack) {
        if (closed) return;
        audioTrack = nextTrack;
        audioTrack.setEnabled(enabled);
        listener.onTrackReady();
    }

    private void fail(Throwable error) {
        if (closed) return;
        close();
        listener.onError(error);
    }

    private final class OfferObserver implements SdpObserver {
        @Override
        public void onCreateSuccess(SessionDescription offer) {
            if (closed || peer == null) return;
            localOffer = offer;
            peer.setLocalDescription(new SdpObserver() {
                @Override public void onCreateSuccess(SessionDescription ignored) {}
                @Override public void onSetSuccess() { waitForIce(); }
                @Override public void onCreateFailure(String error) { fail(new IOException(error)); }
                @Override public void onSetFailure(String error) { fail(new IOException(error)); }
            }, offer);
        }

        @Override public void onSetSuccess() {}
        @Override public void onCreateFailure(String error) { fail(new IOException(error)); }
        @Override public void onSetFailure(String error) { fail(new IOException(error)); }
    }

    private final class PeerObserver implements PeerConnection.Observer {
        @Override
        public void onIceConnectionChange(PeerConnection.IceConnectionState state) {
            if (closed) return;
            if (state == PeerConnection.IceConnectionState.CONNECTED
                    || state == PeerConnection.IceConnectionState.COMPLETED) {
                if (!connectedNotified) {
                    connectedNotified = true;
                    listener.onConnected();
                }
            } else if (state == PeerConnection.IceConnectionState.FAILED
                    || state == PeerConnection.IceConnectionState.DISCONNECTED) {
                fail(new IOException("WebRTC " + state));
            }
        }

        @Override
        public void onTrack(RtpTransceiver transceiver) {
            MediaStreamTrack track = transceiver.getReceiver().track();
            if (track instanceof AudioTrack) handleAudioTrack((AudioTrack) track);
        }

        @Override
        public void onAddTrack(RtpReceiver receiver, MediaStream[] mediaStreams) {
            MediaStreamTrack track = receiver.track();
            if (track instanceof AudioTrack) handleAudioTrack((AudioTrack) track);
        }

        @Override public void onSignalingChange(PeerConnection.SignalingState state) {}
        @Override public void onIceConnectionReceivingChange(boolean receiving) {}
        @Override public void onIceGatheringChange(PeerConnection.IceGatheringState state) {}
        @Override public void onIceCandidate(IceCandidate candidate) {}
        @Override public void onIceCandidatesRemoved(IceCandidate[] candidates) {}
        @Override public void onAddStream(MediaStream stream) {}
        @Override public void onRemoveStream(MediaStream stream) {}
        @Override public void onDataChannel(DataChannel channel) {}
        @Override public void onRenegotiationNeeded() {}
    }
}
