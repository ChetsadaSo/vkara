import { vi } from 'vitest';

const fakeRedis = vi.hoisted(() => {
    let storedRoom = '';
    let execCount = 0;

    return {
        seed(value: string) {
            storedRoom = value;
            execCount = 0;
        },
        get: vi.fn(async () => storedRoom),
        watch: vi.fn(async () => 'OK'),
        unwatch: vi.fn(async () => 'OK'),
        multi: vi.fn(() => {
            let pendingValue = '';
            return {
                set(_key: string, value: string) {
                    pendingValue = value;
                    return this;
                },
                async exec() {
                    if (execCount++ === 0) {
                        return null;
                    }
                    storedRoom = pendingValue;
                    return [['OK']];
                },
            };
        }),
        read() {
            return storedRoom;
        },
    };
});

vi.mock('@/redis', () => ({ redis: fakeRedis }));

import { createTestRoom } from '@vkara/room/test-fixtures';
import { describe, expect, it } from 'vitest';

import { mutateRoom } from '@/utils/room-store';

describe('mutateRoom concurrent queue updates', () => {
    it('retries a conflicting write so distinct adds are both preserved', async () => {
        const room = createTestRoom({ id: '1234', videoQueue: [] });
        fakeRedis.seed(JSON.stringify(room));

        await Promise.all([
            mutateRoom('1234', (current) => {
                current.videoQueue.push({ id: 'song-a' } as never);
            }),
            mutateRoom('1234', (current) => {
                current.videoQueue.push({ id: 'song-b' } as never);
            }),
        ]);

        const stored = JSON.parse(fakeRedis.read()) as ReturnType<typeof createTestRoom>;
        expect(stored.videoQueue.map((item) => item.id).sort()).toEqual(['song-a', 'song-b']);
    });
});
