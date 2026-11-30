import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ElysiaWS } from 'elysia/ws';

const { roomState, redisState, sentMessages, publishToRoom } = vi.hoisted(() => ({
    roomState: { current: null as Record<string, unknown> | null },
    redisState: new Map<string, Record<string, string>>(),
    sentMessages: [] as Array<{ type: string; message: Record<string, unknown> }>,
    publishToRoom: vi.fn(),
}));

vi.mock('@/redis', () => ({
    redis: {
        exists: vi.fn(async (key: string) => (key.startsWith('room:') && roomState.current ? 1 : 0)),
        hgetall: vi.fn(async (key: string) => redisState.get(key) ?? {}),
        hset: vi.fn(async (key: string, ...values: string[]) => {
            const hash = redisState.get(key) ?? {};
            for (let index = 0; index < values.length; index += 2) {
                const field = values[index];
                const value = values[index + 1];
                if (field && value !== undefined) hash[field] = value;
            }
            redisState.set(key, hash);
            return values.length / 2;
        }),
        hdel: vi.fn(async (key: string, ...fields: string[]) => {
            const hash = redisState.get(key);
            if (!hash) return 0;
            for (const field of fields) delete hash[field];
            return fields.length;
        }),
    },
}));

vi.mock('@/utils/room-store', () => ({
    loadRoom: vi.fn(async () => roomState.current),
    mutateRoom: vi.fn(async (_roomId: string, mutator: (room: Record<string, unknown>) => void) => {
        if (!roomState.current) throw new Error('room not initialized');
        mutator(roomState.current);
        return roomState.current;
    }),
    requireRoom: vi.fn(async () => {
        if (!roomState.current) throw new Error('room not initialized');
        return roomState.current;
    }),
    writeRoom: vi.fn(async (_roomId: string, room: Record<string, unknown>) => {
        roomState.current = room;
    }),
}));

vi.mock('@/modules/room/room-broadcast', () => ({ publishToRoom }));

import { createRoomService } from '@/modules/room/room-service';

function fakeWs(id: string): ElysiaWS & { unsubscribe: ReturnType<typeof vi.fn> } {
    return {
        id,
        subscribe: vi.fn(),
        unsubscribe: vi.fn(),
        send: vi.fn(),
    } as unknown as ElysiaWS & { unsubscribe: ReturnType<typeof vi.fn> };
}

describe('TV singing score connection state', () => {
    beforeEach(() => {
        roomState.current = null;
        redisState.clear();
        sentMessages.length = 0;
        publishToRoom.mockClear();
    });

    it('treats a disconnect after room closure as an idempotent cleanup', async () => {
        const connectionId = 'connection-after-close';
        const ws = fakeWs(connectionId);
        redisState.set(`client:${connectionId}`, {
            roomId: '4821',
            deviceId: 'device-after-close',
        });
        const roomService = createRoomService({
            wsConnections: new Map([[connectionId, ws]]),
            sendToClient: vi.fn(),
        });

        await expect(roomService.leaveCurrentRoom(ws)).resolves.toBe('4821');
        expect(ws.unsubscribe).toHaveBeenCalledWith('4821');
        expect(redisState.get(`client:${connectionId}`)).toEqual({});
    });

    it('keeps the TV score capability when Elysia wraps later messages', async () => {
        const connectionId = 'connection-tv-1';
        const openWs = fakeWs(connectionId);
        const wsConnections = new Map([[connectionId, openWs]]);
        const roomService = createRoomService({
            wsConnections,
            sendToClient: (_ws, message) => {
                sentMessages.push({ type: message.type, message: message as unknown as Record<string, unknown> });
            },
        });

        await roomService.handleMessage(fakeWs(connectionId), {
            type: 'createRoom',
            id: 'create-1',
            timestamp: 1,
            deviceId: 'tv-device-1',
            isTvClient: true,
        });

        const roomJoined = sentMessages.find((entry) => entry.type === 'roomJoined');
        const capability = roomJoined?.message.tvScoreCapability;
        expect(capability).toEqual(expect.any(String));

        await roomService.handleMessage(fakeWs(connectionId), {
            type: 'publishSingingScore',
            id: 'score-1',
            timestamp: 2,
            videoId: 'not-playing-yet',
            playbackRevision: 0,
            tvScoreCapability: capability as string,
            status: 'idle',
        });

        expect(publishToRoom).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({
                type: 'singingScoreUpdated',
                status: 'idle',
                videoId: 'not-playing-yet',
                playbackRevision: 0,
            }),
        );
    });

    it('binds the client device id on the first room message after guest identity setup', async () => {
        const connectionId = 'connection-device-1';
        const deviceId = 'browser-device-1';
        const ws = fakeWs(connectionId);
        const roomService = createRoomService({
            wsConnections: new Map([[connectionId, ws]]),
            sendToClient: (_ws, message) => {
                sentMessages.push({ type: message.type, message: message as unknown as Record<string, unknown> });
            },
        });

        roomService.bindGuestIdentity(ws, null);
        await roomService.handleMessage(ws, {
            type: 'createRoom',
            id: 'create-device-1',
            timestamp: 3,
            deviceId,
        });

        const roomJoined = sentMessages.find((entry) => entry.type === 'roomJoined');
        const room = roomJoined?.message.room as { hostDeviceId?: string; participants?: Record<string, unknown> };
        expect(room.hostDeviceId).toBe(deviceId);
        expect(room.participants?.[deviceId]).toBeDefined();
    });
});
