import { z } from 'zod';

import { queueItemInputSchema } from '../youtube/queue-item';
import { youtubeVideoSchema } from '../youtube/video';

const messageBaseSchema = z.object({
    id: z.string(),
    timestamp: z.number(),
    requiresAck: z.boolean().optional(),
    /** Client-generated anonymous device id (see apps/web/src/lib/device-id). Optional for backward compat. */
    deviceId: z.string().optional(),
});

const captionTrackSchema = z.object({
    languageCode: z.string(),
    displayName: z.string(),
    kind: z.string().optional(),
});

export const queueModeSchema = z.enum(['fifo', 'fair']);

const singingScorePercentSchema = z.number().finite().min(0).max(100);
const SINGING_SCORE_MAX_NOTES = 2_000;
const SINGING_SCORE_MAX_DURATION_MS = 15 * 60 * 1_000;
const singingScoreCountSchema = z
    .number()
    .finite()
    .int()
    .nonnegative()
    .max(SINGING_SCORE_MAX_NOTES)
    .refine(Number.isSafeInteger, 'score counts must be safe integers');
const singingScoreDurationSchema = z
    .number()
    .finite()
    .int()
    .positive()
    .max(SINGING_SCORE_MAX_DURATION_MS)
    .refine(Number.isSafeInteger, 'score durations must be safe integers');
const singingScoreRevisionSchema = z
    .number()
    .finite()
    .int()
    .nonnegative()
    .refine(Number.isSafeInteger, 'playback revisions must be safe integers');
const singingScoreSummarySchema = z
    .object({
        mode: z.enum(['reference', 'performance']),
        overall: singingScorePercentSchema,
        pitchAccuracy: singingScorePercentSchema,
        timingAccuracy: singingScorePercentSchema,
        matchedNotes: singingScoreCountSchema,
        totalNotes: singingScoreCountSchema,
        durationMs: singingScoreDurationSchema,
        coveredDurationMs: z
            .number()
            .finite()
            .int()
            .nonnegative()
            .max(SINGING_SCORE_MAX_DURATION_MS)
            .refine(Number.isSafeInteger, 'score durations must be safe integers'),
    })
    .strict();
const singingScoreStatusSchema = z.enum(['recording', 'completed', 'idle', 'error']);
const singingScoreErrorSchema = z.enum(['microphone_denied', 'microphone_unsupported']);

const queueReferenceString = z.string().trim().min(1).max(128).optional();
const queueItemIdsSchema = z
    .array(z.string().trim().min(1).max(128))
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, 'queue item IDs must be unique');

export const tvRoomRestoreSchema = z.object({
    videoQueue: z.array(queueItemInputSchema).max(200),
    playingNow: queueItemInputSchema.nullable(),
    queueMode: queueModeSchema.optional(),
    isPlaying: z.boolean(),
    currentTime: z.number(),
    volume: z.number(),
    showQRInPlayer: z.boolean(),
    carMode: z.boolean().optional(),
    captionsEnabled: z.boolean(),
    captionsLanguage: z.string(),
    captionTracks: z.array(captionTrackSchema),
    captionTracksVideoId: z.string().nullable(),
    tiktokPhotoIndex: z.number(),
    tiktokPhotoMaxIndex: z.number(),
});

/**
 * Display-name schema shared between create/join/rejoin/setDisplayName.
 * Trim whitespace then cap length; `optional()` only for join/create messages.
 * The runtime guard in apps/api/src/modules/room/room-service.ts drops empty results
 * (so a whitespace-only `displayName` is treated as "use the auto-generated fallback").
 */
export const displayNameSchema = z.string().trim().max(40);

const withBase = <T extends z.ZodRawShape>(shape: T) => messageBaseSchema.extend(shape);

const wsClientMessageShapeSchema = z.discriminatedUnion('type', [
    withBase({ type: z.literal('ping') }),
    withBase({
        type: z.literal('createRoom'),
        password: z.string().optional(),
        preferredRoomId: z.string().optional(),
        restore: tvRoomRestoreSchema.optional(),
        isTvClient: z.boolean().optional(),
        displayName: displayNameSchema.optional(),
        isAgent: z.boolean().optional(),
    }),
    withBase({
        type: z.literal('joinRoom'),
        roomId: z.string(),
        password: z.string().optional(),
        joinToken: z.string().optional(),
        isTvClient: z.boolean().optional(),
        displayName: displayNameSchema.optional(),
        isAgent: z.boolean().optional(),
    }),
    withBase({
        type: z.literal('reJoinRoom'),
        roomId: z.string(),
        password: z.string().optional(),
        joinToken: z.string().optional(),
        isTvClient: z.boolean().optional(),
        displayName: displayNameSchema.optional(),
        isAgent: z.boolean().optional(),
    }),
    withBase({ type: z.literal('leaveRoom') }),
    withBase({ type: z.literal('mintJoinToken') }),
    withBase({ type: z.literal('closeRoom') }),
    withBase({ type: z.literal('lockRoom') }),
    withBase({ type: z.literal('unlockRoom') }),
    withBase({ type: z.literal('claimHost') }),
    // `targetDeviceId` must not be named `deviceId` — base messages already use
    // `deviceId` for the acting client identity (see room-service handleMessage).
    withBase({
        type: z.literal('kickParticipant'),
        targetDeviceId: z.string().min(1).max(128),
    }),
    withBase({
        type: z.literal('promoteParticipant'),
        targetDeviceId: z.string().min(1).max(128),
    }),
    withBase({
        type: z.literal('demoteParticipant'),
        targetDeviceId: z.string().min(1).max(128),
    }),
    withBase({ type: z.literal('setDisplayName'), displayName: displayNameSchema }),
    withBase({ type: z.literal('sendMessage'), message: z.string() }),
    withBase({
        type: z.literal('addVideo'),
        video: youtubeVideoSchema,
        singerName: displayNameSchema.optional(),
    }),
    withBase({
        type: z.literal('removeVideoFromQueue'),
        queueItemId: queueReferenceString,
        videoId: queueReferenceString,
    }),
    withBase({
        type: z.literal('playNow'),
        video: youtubeVideoSchema,
        singerName: displayNameSchema.optional(),
    }),
    withBase({
        type: z.literal('nextVideo'),
        /** Optional stale-transition guard used by car-mode's bridge mirror. */
        expectedPlayingVideoId: z.string().trim().min(1).max(128).optional(),
    }),
    withBase({ type: z.literal('setVolume'), volume: z.number() }),
    withBase({ type: z.literal('setShowQRInPlayer'), show: z.boolean() }),
    withBase({ type: z.literal('setCarMode'), enabled: z.boolean() }),
    withBase({ type: z.literal('setCaptionsEnabled'), enabled: z.boolean() }),
    withBase({ type: z.literal('setCaptionsLanguage'), languageCode: z.string() }),
    withBase({
        type: z.literal('syncCaptionTracks'),
        videoId: z.string(),
        tracks: z.array(captionTrackSchema),
    }),
    withBase({ type: z.literal('replay') }),
    withBase({ type: z.literal('play') }),
    withBase({ type: z.literal('pause') }),
    withBase({ type: z.literal('seek'), time: z.number() }),
    withBase({
        type: z.literal('syncPlaybackPosition'),
        time: z.number(),
        /** Must match `room.playingNow.id` so stale TV embed time cannot bleed after next/playNow. */
        videoId: z.string(),
        force: z.boolean().optional(),
    }),
    withBase({
        type: z.literal('videoFinished'),
        /** Optional stale-transition guard used when an embed reports ENDED more than once. */
        expectedPlayingVideoId: z.string().trim().min(1).max(128).optional(),
    }),
    withBase({ type: z.literal('skipUnplayableVideo'), videoId: z.string() }),
    withBase({
        type: z.literal('moveToTop'),
        queueItemId: queueReferenceString,
        videoId: queueReferenceString,
    }),
    withBase({
        type: z.literal('moveQueueItem'),
        queueItemId: queueReferenceString,
        videoId: queueReferenceString,
        toIndex: z.number().int().nonnegative().max(200),
    }),
    withBase({ type: z.literal('reorderQueue'), queueItemIds: queueItemIdsSchema }),
    withBase({ type: z.literal('setQueueMode'), mode: queueModeSchema }),
    withBase({ type: z.literal('shuffleQueue') }),
    withBase({ type: z.literal('clearQueue') }),
    withBase({ type: z.literal('clearHistory') }),
    withBase({
        type: z.literal('publishSingingScore'),
        videoId: z.string().trim().min(1).max(128),
        playbackRevision: singingScoreRevisionSchema,
        tvScoreCapability: z.string().trim().min(1).max(128),
        status: singingScoreStatusSchema,
        result: singingScoreSummarySchema.optional(),
        error: singingScoreErrorSchema.optional(),
    }).strict(),
    withBase({
        type: z.literal('addVideoAndMoveToTop'),
        video: youtubeVideoSchema,
        singerName: displayNameSchema.optional(),
    }),
    withBase({ type: z.literal('importPlaylist'), playlistUrlOrId: z.string() }),
    withBase({
        type: z.literal('tiktokNavigatePhoto'),
        index: z.number().int().nonnegative(),
        videoId: z.string(),
    }),
    withBase({
        type: z.literal('syncTikTokPhotoIndex'),
        index: z.number().int().nonnegative(),
        maxIndex: z.number().int().nonnegative(),
        videoId: z.string(),
    }),
]);

/** Cross-field queue-reference validation stays outside the discriminated object shapes. */
export const wsClientMessageSchema = wsClientMessageShapeSchema.superRefine(
    (message, context) => {
        if (
            (message.type === 'removeVideoFromQueue' ||
                message.type === 'moveToTop' ||
                message.type === 'moveQueueItem') &&
            !message.queueItemId &&
            !message.videoId
        ) {
            context.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'queueItemId or videoId is required',
                path: ['queueItemId'],
            });
        }

        if (message.type === 'publishSingingScore') {
            if (message.status === 'completed' && !message.result) {
                context.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: 'completed score result is required',
                    path: ['result'],
                });
            }
            if (message.status !== 'completed' && message.result) {
                context.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: 'score result is only valid when completed',
                    path: ['result'],
                });
            }
            if (message.status === 'error' && !message.error) {
                context.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: 'score error is required',
                    path: ['error'],
                });
            }
            if (message.status !== 'error' && message.error) {
                context.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: 'score error is only valid when status is error',
                    path: ['error'],
                });
            }
            if (
                message.result &&
                message.result.coveredDurationMs > message.result.durationMs
            ) {
                context.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: 'covered duration cannot exceed song duration',
                    path: ['result', 'coveredDurationMs'],
                });
            }
            if (
                message.result?.mode === 'performance' &&
                (message.result.matchedNotes !== 0 || message.result.totalNotes !== 0)
            ) {
                context.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: 'performance score cannot contain matched notes',
                    path: ['result', 'matchedNotes'],
                });
            }
        }
    },
);

export type ClientMessage = z.infer<typeof wsClientMessageSchema>;
export type TvRoomRestoreState = z.infer<typeof tvRoomRestoreSchema>;
