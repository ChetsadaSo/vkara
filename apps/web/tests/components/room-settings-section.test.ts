import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

Object.assign(globalThis, { React });

vi.mock('react-qrcode-logo', () => ({
    QRCode: ({ value }: { value: string }) =>
        React.createElement('canvas', { 'data-qr-value': value }),
}));

vi.mock('lucide-react', () => ({
    Bot: 'svg',
    Copy: 'svg',
    Eye: 'svg',
    EyeOff: 'svg',
}));

vi.mock('@/components/settings/settings-section', () => ({
    SettingsActions: ({ children }: { children?: React.ReactNode }) =>
        React.createElement('div', { 'data-settings-actions': true }, children),
    SettingsBlock: ({ children }: { children?: React.ReactNode }) =>
        React.createElement('div', { 'data-settings-block': true }, children),
    SettingsGroup: ({ children }: { children?: React.ReactNode }) =>
        React.createElement('div', { 'data-settings-group': true }, children),
    SettingsSection: ({ children }: { children?: React.ReactNode }) =>
        React.createElement('section', null, children),
    SettingsSubheader: ({ children }: { children?: React.ReactNode }) =>
        React.createElement('h2', null, children),
}));

vi.mock('@/components/settings/settings-row', () => ({
    SettingsRow: ({ control }: { control: React.ReactNode }) =>
        React.createElement('div', null, control),
}));

vi.mock('@/components/qr-scanner', () => ({
    QRScanner: ({ buttonClassName }: { buttonClassName?: string }) =>
        React.createElement('button', { className: buttonClassName }),
}));
vi.mock('@/components/tooltip-button', () => ({
    TooltipButton: ({ buttonText, className }: { buttonText?: string; className?: string }) =>
        React.createElement('button', { className }, buttonText),
}));
vi.mock('@/components/ui/button', () => ({ Button: 'button' }));
vi.mock('@/components/ui/input', () => ({ Input: 'input' }));
vi.mock('@/components/ui/label', () => ({ Label: 'label' }));
vi.mock('@/components/ui/dialog', () => ({
    Dialog: ({ children }: { children?: React.ReactNode }) =>
        React.createElement('div', null, children),
    DialogContent: ({ children }: { children?: React.ReactNode }) =>
        React.createElement('section', null, children),
    DialogDescription: ({ children }: { children?: React.ReactNode }) =>
        React.createElement('p', null, children),
    DialogHeader: ({ children }: { children?: React.ReactNode }) =>
        React.createElement('header', null, children),
    DialogTitle: ({ children }: { children?: React.ReactNode }) =>
        React.createElement('h2', null, children),
    DialogTrigger: ({ children }: { children?: React.ReactNode }) => children,
}));
vi.mock('@/components/ui/input-otp', () => ({
    InputOTP: 'input',
    InputOTPGroup: 'span',
    InputOTPSlot: 'span',
}));
vi.mock('@/components/ui/select', () => ({
    Select: ({ children }: { children?: React.ReactNode }) =>
        React.createElement('div', null, children),
    SelectContent: 'div',
    SelectItem: 'div',
    SelectTrigger: 'button',
    SelectValue: 'span',
}));
vi.mock('@/components/room/room-lock-controls', () => ({ RoomLockControls: 'div' }));
vi.mock('@/components/room/room-participants-row', () => ({ RoomParticipantsRow: 'div' }));

vi.mock('@/locales/client', () => ({
    useCurrentLocale: () => 'th',
    useI18n: () => (key: string) => key,
    useScopedI18n: (scope: string) => (key: string) => `${scope}.${key}`,
}));
vi.mock('@/hooks/use-join-room', () => ({
    useJoinRoom: () => ({
        joinRoom: vi.fn(),
        joinFromScan: vi.fn(),
        joinRoomId: '',
        setJoinRoomId: vi.fn(),
        joinRoomPassword: '',
        setJoinRoomPassword: vi.fn(),
    }),
}));
vi.mock('@/providers/websocket-provider', () => ({
    useWebSocket: () => ({
        ensureConnectedAndSend: vi.fn(),
        connectionStatus: 'OPEN',
    }),
}));
vi.mock('@/store/roomSettingsStore', () => ({
    useRoomSettingsStore: () => ({
        roomPassword: '',
        showPassword: false,
        setRoomPassword: vi.fn(),
        setShowPassword: vi.fn(),
    }),
}));
vi.mock('@/store/youtubeStore', () => ({
    useYouTubeStore: () => ({
        wsId: 'ws-1',
        room: {
            id: '1234',
            creatorId: 'ws-1',
            hasPassword: false,
            showQRInPlayer: true,
            participants: {},
            hostDeviceId: 'device-1',
        },
        setRoom: vi.fn(),
        enterTvLobby: vi.fn(),
    }),
}));
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }));
vi.mock('@/lib/session-toast', () => ({ toastSessionNotReady: vi.fn() }));
vi.mock('@/lib/room-share', () => ({
    generateShareableUrl: ({ roomId }: { roomId: string }) =>
        `https://example.test/?roomId=${roomId}`,
}));
vi.mock('@/lib/agent-invite-instructions', () => ({
    buildAgentInviteInstructions: vi.fn(() => ''),
}));
vi.mock('@/lib/copy-text-to-clipboard', () => ({ copyTextToClipboard: vi.fn() }));
vi.mock('@/lib/device-id', () => ({ getOrCreateDeviceId: () => 'device-1' }));
vi.mock('@/lib/mint-join-token-from-ws', () => ({ mintJoinTokenFromWs: vi.fn() }));
vi.mock('@/lib/room-field-autofill', () => ({
    roomCodeFieldProps: {},
    roomCodeOtpSlotClassName: '',
    roomSecretFieldProps: {},
}));
vi.mock('@vkara/room', () => ({
    ROOM_ID_LENGTH: 4,
    isValidRoomId: (value: string) => value.length === 4,
    resolveRoomPasswordForShare: (value?: string) => value,
}));
vi.mock('@/store/roomRejoinSecretStore', () => ({
    selectRejoinPassword: () => () => null,
    useRoomRejoinSecretStore: () => null,
}));

import { RoomSettingsSection } from '@/components/settings/room-settings-section';

describe('RoomSettingsSection invite QR', () => {
    it('makes the invite QR tappable so it can be opened larger', () => {
        const markup = renderToStaticMarkup(
            React.createElement(RoomSettingsSection, { isRemoteLayout: true }),
        );

        expect(markup).toMatch(
            /<button[^>]+aria-label="roomSettings\.openQrCode"[^>]*>[\s\S]*data-qr-value=/,
        );
    });
});
