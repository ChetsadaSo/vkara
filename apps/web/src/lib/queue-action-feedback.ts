import { useActionFeedbackStore, type ActionFeedbackVariant } from '@/store/action-feedback-store';

import { isVideoInRoom, type QueueItemReference, type RoomQueueSlice } from '@/lib/room-queue';

type PendingQueueAdd = {
    videoId: string;
    title: string;
    description?: string;
    variant: ActionFeedbackVariant;
    duration: number;
};

type PendingQueueRemove = {
    reference: QueueItemReference;
    title: string;
    description?: string;
    variant: ActionFeedbackVariant;
    duration: number;
};

let pending: PendingQueueAdd | null = null;
let pendingTimer: ReturnType<typeof setTimeout> | null = null;
let pendingRemove: PendingQueueRemove | null = null;
let pendingRemoveTimer: ReturnType<typeof setTimeout> | null = null;

const PENDING_TTL_MS = 4500;

function clearPendingTimer() {
    if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingTimer = null;
    }
}

function clearPendingRemoveTimer() {
    if (pendingRemoveTimer) {
        clearTimeout(pendingRemoveTimer);
        pendingRemoveTimer = null;
    }
}

export function registerPendingQueueAdd(input: PendingQueueAdd) {
    clearPendingTimer();
    pending = input;
    pendingTimer = setTimeout(() => {
        pending = null;
        pendingTimer = null;
    }, PENDING_TTL_MS);
}

export function confirmPendingQueueAdd(prevRoom: RoomQueueSlice, nextRoom: RoomQueueSlice) {
    if (!pending) return;

    const entry = pending;
    const wasInRoom = isVideoInRoom(prevRoom, entry.videoId);
    const nowInRoom = isVideoInRoom(nextRoom, entry.videoId);

    if (!wasInRoom && nowInRoom) {
        pending = null;
        clearPendingTimer();
        useActionFeedbackStore.getState().show({
            title: entry.title,
            description: entry.description,
            variant: entry.variant,
            duration: entry.duration,
        });
    }
}

export function registerPendingQueueRemove(input: PendingQueueRemove) {
    clearPendingRemoveTimer();
    pendingRemove = input;
    pendingRemoveTimer = setTimeout(() => {
        pendingRemove = null;
        pendingRemoveTimer = null;
    }, PENDING_TTL_MS);
}

function hasQueueReference(room: RoomQueueSlice, reference: QueueItemReference): boolean {
    if (!room) return false;
    return room.videoQueue.some((item) =>
        reference.queueItemId
            ? item.queueItemId === reference.queueItemId
            : item.id === reference.videoId,
    );
}

export function confirmPendingQueueRemove(prevRoom: RoomQueueSlice, nextRoom: RoomQueueSlice) {
    if (!pendingRemove) return;

    const entry = pendingRemove;
    if (
        hasQueueReference(prevRoom, entry.reference) &&
        !hasQueueReference(nextRoom, entry.reference)
    ) {
        pendingRemove = null;
        clearPendingRemoveTimer();
        useActionFeedbackStore.getState().show({
            title: entry.title,
            description: entry.description,
            variant: entry.variant,
            duration: entry.duration,
        });
    }
}

export function cancelPendingQueueRemove() {
    pendingRemove = null;
    clearPendingRemoveTimer();
}

export function cancelPendingQueueAdd(options?: { dismissVisible?: boolean }) {
    pending = null;
    clearPendingTimer();
    if (options?.dismissVisible) {
        useActionFeedbackStore.getState().dismiss();
    }
}
