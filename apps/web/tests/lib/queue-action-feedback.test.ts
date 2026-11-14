import { afterEach, describe, expect, it, vi } from 'vitest';

import type { KaraokeQueueItem } from '@vkara/room';
import {
    cancelPendingQueueRemove,
    confirmPendingQueueRemove,
    registerPendingQueueRemove,
} from '@/lib/queue-action-feedback';
import { useActionFeedbackStore } from '@/store/action-feedback-store';

const item = {
    id: 'song-1',
    queueItemId: 'queue-1',
} as KaraokeQueueItem;

function room(videoQueue: KaraokeQueueItem[]) {
    return { videoQueue };
}

describe('pending queue removal feedback', () => {
    afterEach(() => {
        cancelPendingQueueRemove();
        useActionFeedbackStore.getState().dismiss();
    });

    it('waits for the server room update before showing success', () => {
        const show = vi.spyOn(useActionFeedbackStore.getState(), 'show');
        registerPendingQueueRemove({
            reference: { queueItemId: item.queueItemId },
            title: 'Removed',
            description: 'song-1',
            variant: 'success',
            duration: 2000,
        });

        expect(show).not.toHaveBeenCalled();

        confirmPendingQueueRemove(room([item]), room([]));

        expect(show).toHaveBeenCalledWith({
            title: 'Removed',
            description: 'song-1',
            variant: 'success',
            duration: 2000,
        });
        show.mockRestore();
    });

    it('does not show success while the item is still in the queue', () => {
        const show = vi.spyOn(useActionFeedbackStore.getState(), 'show');
        registerPendingQueueRemove({
            reference: { queueItemId: item.queueItemId },
            title: 'Removed',
            variant: 'success',
            duration: 2000,
        });

        confirmPendingQueueRemove(room([item]), room([item]));

        expect(show).not.toHaveBeenCalled();
        show.mockRestore();
    });
});
