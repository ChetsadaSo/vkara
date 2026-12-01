export function resolveWhepSessionUrl(
    location: string,
    requestUrl: string,
    pageUrl: string,
): string | null {
    try {
        const request = new URL(requestUrl, pageUrl);
        const session = new URL(location, request);
        return session.origin === request.origin ? session.href : null;
    } catch {
        return null;
    }
}

/**
 * Minimal WHEP receiver for SureRod Music's one-way audio stream.
 *
 * The browser owns the MediaStream and the audio element. This class only
 * performs the SDP handshake and watches inbound RTP packets so a connected
 * session is not mistaken for audible playback.
 */
export class WhepAudioReader {
    private readonly peer: RTCPeerConnection;
    private readonly abort = new AbortController();
    private sessionUrl = '';
    private closed = false;
    private packetTimer: number | null = null;
    private connected = false;
    private rejectReady: ((error: Error) => void) | null = null;

    constructor(
        private readonly url: string,
        private readonly handlers: {
            onTrack: (event: RTCTrackEvent) => void;
            onError: () => void;
        },
    ) {
        if (typeof RTCPeerConnection === 'undefined') {
            throw new Error('WebRTC is not supported');
        }

        this.peer = new RTCPeerConnection();
        this.peer.addEventListener('track', (event) => {
            if (!this.closed) this.handlers.onTrack(event);
        });
        this.peer.addEventListener('connectionstatechange', () => {
            if (
                !this.closed &&
                this.connected &&
                ['failed', 'disconnected'].includes(this.peer.connectionState)
            ) {
                this.fail();
            }
        });
    }

    async connect(): Promise<void> {
        const timeout = window.setTimeout(() => this.fail(), 15_000);
        try {
            this.peer.addTransceiver('audio', { direction: 'recvonly' });
            await this.peer.setLocalDescription(await this.peer.createOffer());
            await this.gatherIce();
            if (this.closed || !this.peer.localDescription?.sdp) {
                throw new Error('Reader closed');
            }

            const response = await fetch(this.url, {
                method: 'POST',
                signal: this.abort.signal,
                headers: {
                    accept: 'application/sdp',
                    'content-type': 'application/sdp',
                },
                body: this.peer.localDescription.sdp,
            });
            const location = response.headers.get('location');
            const sessionUrl = location
                ? resolveWhepSessionUrl(location, this.url, window.location.href)
                : null;
            if (sessionUrl) {
                this.sessionUrl = sessionUrl;
            }
            if (this.closed) {
                this.deleteSession();
                throw new Error('Reader closed');
            }
            if (!response.ok) throw new Error(`WHEP ${response.status}`);

            await this.peer.setRemoteDescription({ type: 'answer', sdp: await response.text() });
            await this.waitForConnection();
            this.connected = true;
            this.startPacketWatch();
        } catch (error) {
            this.close();
            throw error;
        } finally {
            window.clearTimeout(timeout);
        }
    }

    close(): void {
        if (this.closed) return;
        this.closed = true;
        this.abort.abort();
        this.rejectReady?.(new Error('Reader closed'));
        this.rejectReady = null;
        if (this.packetTimer) window.clearInterval(this.packetTimer);
        this.packetTimer = null;
        this.peer.close();
        this.deleteSession();
    }

    private startPacketWatch(): void {
        let packets = -1;
        let lastPacketAt = Date.now();
        let checking = false;
        this.packetTimer = window.setInterval(async () => {
            if (this.closed || checking) return;
            checking = true;
            try {
                const stats = await this.peer.getStats();
                let total = 0;
                stats.forEach((stat) => {
                    if (stat.type === 'inbound-rtp' && stat.kind === 'audio') {
                        total += stat.packetsReceived || 0;
                    }
                });
                if (total > packets) {
                    packets = total;
                    lastPacketAt = Date.now();
                } else if (Date.now() - lastPacketAt > 12_000) {
                    this.fail();
                }
            } catch {
                this.fail();
            } finally {
                checking = false;
            }
        }, 4_000);
    }

    private fail(): void {
        if (this.closed) return;
        this.close();
        this.handlers.onError();
    }

    private deleteSession(): void {
        if (!this.sessionUrl) return;
        const url = this.sessionUrl;
        this.sessionUrl = '';
        void fetch(url, { method: 'DELETE', keepalive: true }).catch(() => undefined);
    }

    private gatherIce(): Promise<void> {
        if (this.peer.iceGatheringState === 'complete') return Promise.resolve();

        return new Promise((resolve) => {
            const done = () => {
                window.clearTimeout(timer);
                this.peer.removeEventListener('icegatheringstatechange', changed);
                this.abort.signal.removeEventListener('abort', done);
                resolve();
            };
            const changed = () => {
                if (this.peer.iceGatheringState === 'complete') done();
            };
            const timer = window.setTimeout(done, 3_000);
            this.peer.addEventListener('icegatheringstatechange', changed);
            this.abort.signal.addEventListener('abort', done, { once: true });
        });
    }

    private waitForConnection(): Promise<void> {
        return new Promise((resolve, reject) => {
            const done = () => {
                this.peer.removeEventListener('connectionstatechange', changed);
                this.rejectReady = null;
            };
            const changed = () => {
                if (this.closed || ['failed', 'closed'].includes(this.peer.connectionState)) {
                    done();
                    reject(new Error('WebRTC failed'));
                } else if (this.peer.connectionState === 'connected') {
                    done();
                    resolve();
                }
            };
            this.rejectReady = (error) => {
                done();
                reject(error);
            };
            this.peer.addEventListener('connectionstatechange', changed);
            changed();
        });
    }
}
