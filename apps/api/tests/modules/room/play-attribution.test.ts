import { describe, expect, it, vi } from 'vitest';

import { createPlayAttributionRecorder } from '@/modules/room/play-attribution';

describe('play attribution', () => {
    it('records one event for a queue item and ignores replayed notifications', async () => {
        const recordPlay = vi.fn().mockResolvedValue(undefined);
        const recorder = createPlayAttributionRecorder({ recordPlay });
        const event = {
            identityId: 'guest-1',
            roomId: '4821',
            queueItemId: 'queue-1',
            video: {
                videoId: 'video-1',
                provider: 'youtube' as const,
                title: 'เพลงทดสอบ',
                channelName: 'Artist',
                thumbnailUrl: null,
                durationSeconds: 180,
            },
        };

        await expect(recorder.record(event)).resolves.toBe(true);
        await expect(recorder.record(event)).resolves.toBe(false);

        expect(recordPlay).toHaveBeenCalledTimes(1);
        expect(recordPlay).toHaveBeenCalledWith(
            'guest-1',
            event.video,
            '4821',
            'queue-1',
        );
    });

    it('does not mark an event as recorded when persistence fails', async () => {
        const recordPlay = vi
            .fn()
            .mockRejectedValueOnce(new Error('database unavailable'))
            .mockResolvedValueOnce(undefined);
        const recorder = createPlayAttributionRecorder({ recordPlay });
        const event = {
            identityId: 'guest-1',
            roomId: '4821',
            queueItemId: 'queue-2',
            video: {
                videoId: 'video-2',
                provider: 'youtube' as const,
                title: 'เพลงสำรอง',
                channelName: null,
                thumbnailUrl: null,
                durationSeconds: null,
            },
        };

        await expect(recorder.record(event)).resolves.toBe(false);
        await expect(recorder.record(event)).resolves.toBe(true);
        expect(recordPlay).toHaveBeenCalledTimes(2);
    });
});
