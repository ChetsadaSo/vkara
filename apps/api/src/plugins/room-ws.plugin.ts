import { Elysia } from 'elysia';
import type { ElysiaWS } from 'elysia/ws';
import { isCorsOriginAllowed, resolveWsUpgradeCorsHeaders } from '@vkara/env/server';

import { createRoomService, type RoomService } from '@/modules/room/room-service';
import { captureUnexpected } from '@/sentry';
import { RoomError, type ServerMessage } from '@vkara/room';
import { wsClientMessageSchema } from '@vkara/validators/ws/client-message';
import { wsLogger, createContextLogger } from '@/utils/logger';

const pluginLogger = createContextLogger('RoomWsPlugin');

export type RoomWsPluginOptions = {
    roomService: RoomService;
    wsConnections: Map<string, ElysiaWS>;
    sendToClient: (ws: ElysiaWS, message: ServerMessage) => void;
    /** Same value as API `CORS_ORIGINS` — WebSocket upgrades validate `Origin` separately. */
    corsOrigins?: string;
    /** Best-effort lookup of an already-established guest cookie. */
    resolveGuestIdentity?: (request: Request) => Promise<string | null>;
};

function handleWsError(
    ws: ElysiaWS,
    sendToClient: RoomWsPluginOptions['sendToClient'],
    error: unknown,
) {
    if (error instanceof RoomError) {
        sendToClient(ws, {
            type: 'errorWithCode',
            code: error.code,
            message: error.message,
        });
        // INTERNAL_ERROR is a real bug — still open an Issue.
        captureUnexpected(error, {
            tags: { area: 'ws', op: 'message' },
            extras: { clientId: ws.id, roomErrorCode: error.code },
        });
        return;
    }

    sendToClient(ws, { type: 'error', message: 'An unexpected error occurred' });
    pluginLogger.error('Unexpected WebSocket error', {
        error,
        clientId: ws.id,
    });
    captureUnexpected(error, {
        tags: { area: 'ws', op: 'message' },
        extras: { clientId: ws.id },
    });
}

export const createRoomWsPlugin = ({
    roomService,
    wsConnections,
    sendToClient,
    corsOrigins,
    resolveGuestIdentity,
}: RoomWsPluginOptions) =>
    new Elysia({ name: 'room-ws' }).ws('/ws', {
        body: wsClientMessageSchema,
        beforeHandle({ request, set }) {
            const origin = request.headers.get('origin');
            if (!isCorsOriginAllowed(origin, corsOrigins)) {
                set.status = 403;
                throw new Error('Forbidden: origin not allowed');
            }
        },
        upgrade({ request, set }) {
            Object.assign(
                set.headers,
                resolveWsUpgradeCorsHeaders(request.headers.get('origin'), corsOrigins),
            );
        },
        async open(ws) {
            if (resolveGuestIdentity) {
                try {
                    const request = (ws.data as { request?: Request }).request;
                    const identityId = request
                        ? await resolveGuestIdentity(request)
                        : null;
                    roomService.bindGuestIdentity(ws, identityId);
                } catch (error) {
                    // Identity is optional for live rooms; a database outage must not block WS.
                    pluginLogger.warn('Could not bind optional guest identity', {
                        clientId: ws.id,
                        error,
                    });
                    roomService.bindGuestIdentity(ws, null);
                }
            }
            wsLogger.info('WebSocket connected', {
                clientId: ws.id,
                remoteAddress: ws.remoteAddress,
            });
            wsConnections.set(ws.id, ws);
            sendToClient(ws, { type: 'pong' });
        },
        async close(ws) {
            let roomId: string | null = null;
            try {
                roomId = await roomService.leaveCurrentRoom(ws);
            } catch (error) {
                wsLogger.error('Error during client disconnect cleanup', {
                    clientId: ws.id,
                    error,
                });
                captureUnexpected(error, {
                    tags: { area: 'ws', op: 'disconnect' },
                    extras: { clientId: ws.id },
                });
            } finally {
                roomService.clearWsDeviceState(ws);
                wsConnections.delete(ws.id);
            }

            wsLogger.info('WebSocket disconnected', {
                clientId: ws.id,
                roomId,
            });
        },
        async message(ws, message) {
            try {
                await roomService.handleMessage(ws, message);
            } catch (error) {
                handleWsError(ws, sendToClient, error);
            }
        },
    });

export { createRoomService };
