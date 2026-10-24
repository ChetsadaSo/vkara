import { z } from 'zod';

import { youtubeVideoSchema } from './video';

const boundedOptionalString = (max: number) => z.string().trim().min(1).max(max).optional();

/** Video payload accepted during room restore; server normalization owns defaults/identity. */
export const queueItemInputSchema = youtubeVideoSchema.extend({
    queueItemId: boundedOptionalString(128),
    singerName: boundedOptionalString(40),
    singerDeviceId: boundedOptionalString(128),
    priority: z.boolean().optional(),
});

export type QueueItemInput = z.infer<typeof queueItemInputSchema>;
