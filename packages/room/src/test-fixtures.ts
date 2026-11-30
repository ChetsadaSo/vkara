import type { PersistedRoom } from './persisted-room';
import type { Room } from './websocket';

/** Full persisted room defaults for tests (`Omit<Room, 'clients'>`). */
export function createTestPersistedRoom(overrides: Partial<PersistedRoom> = {}): PersistedRoom {
    return {
        id: '1234',
        videoQueue: [],
        historyQueue: [],
        queueMode: 'fifo',
        volume: 100,
        showQRInPlayer: true,
        carMode: false,
        captionsEnabled: false,
        captionsLanguage: 'vi',
        captionTracks: [],
        captionTracksVideoId: null,
        playbackRevision: 0,
        playingNow: null,
        lastActivity: 0,
        creatorId: 'c1',
        isPlaying: false,
        currentTime: 0,
        tiktokPhotoIndex: 0,
        tiktokPhotoMaxIndex: 0,
        locked: false,
        participants: {},
        hostDeviceId: '',
        ...overrides,
    };
}

/** Full server room defaults for tests (includes `clients`). */
export function createTestRoom(overrides: Partial<Room> = {}): Room {
    const { clients, ...persistedOverrides } = overrides;
    return {
        ...createTestPersistedRoom(persistedOverrides),
        clients: clients ?? [],
    };
}
