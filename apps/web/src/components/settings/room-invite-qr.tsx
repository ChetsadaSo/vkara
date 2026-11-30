'use client';

import { QRCode } from 'react-qrcode-logo';

import { useScopedI18n } from '@/locales/client';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';

type RoomInviteQrProps = {
    shareableUrl: string;
    roomId: string;
};

const QR_SIZE = 180;
const DIALOG_QR_SIZE = 280;

function RoomQrMark({ value, size }: { value: string; size: number }) {
    return (
        <QRCode
            value={value}
            size={size}
            qrStyle="dots"
            eyeRadius={5}
            quietZone={size >= 240 ? 4 : 2}
            ecLevel="L"
        />
    );
}

export function RoomInviteQr({ shareableUrl, roomId }: RoomInviteQrProps) {
    const t = useScopedI18n('roomSettings');

    return (
        <Dialog>
            <DialogTrigger asChild>
                <button
                    type="button"
                    aria-label={t('openQrCode')}
                    className="group flex min-h-11 min-w-11 items-center justify-center rounded-xl border-0 bg-transparent p-1 outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                    <span className="rounded-lg bg-white p-1 transition-shadow group-hover:shadow-md">
                        <RoomQrMark value={shareableUrl} size={QR_SIZE} />
                    </span>
                    <span className="sr-only">{t('openQrCode')}</span>
                </button>
            </DialogTrigger>
            <DialogContent className="w-[calc(100%-2rem)] max-w-md">
                <DialogHeader>
                    <DialogTitle>{t('qrCode')}</DialogTitle>
                    <DialogDescription>{t('qrCodeHint')}</DialogDescription>
                </DialogHeader>
                <div className="flex flex-col items-center gap-4">
                    <div className="max-w-full rounded-xl bg-white p-2">
                        <RoomQrMark value={shareableUrl} size={DIALOG_QR_SIZE} />
                    </div>
                    <p className="font-mono text-2xl font-semibold tabular-nums">{roomId}</p>
                </div>
            </DialogContent>
        </Dialog>
    );
}
