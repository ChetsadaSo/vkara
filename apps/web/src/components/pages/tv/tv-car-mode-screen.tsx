'use client';

import { useEffect, useState } from 'react';
import { Settings } from 'lucide-react';
import { QRCode } from 'react-qrcode-logo';

import type { AppLocale } from '@/lib/locale-path';
import { generateShareableUrl } from '@/lib/room-share';
import { getTvCarModeQrSize } from '@/lib/tv-player-qr';
import { resolveRoomPasswordForShare } from '@vkara/room';
import { useScopedI18n } from '@/locales/client';
import { Button } from '@/components/ui/button';

type TvCarModeScreenProps = {
    roomId: string;
    roomPassword?: string | null;
    locale: AppLocale;
    onOpenSettingsAction: () => void;
};

export function TvCarModeScreen({
    roomId,
    roomPassword,
    locale,
    onOpenSettingsAction,
}: TvCarModeScreenProps) {
    const t = useScopedI18n('youtubePage');
    const shareUrl = generateShareableUrl({
        roomId,
        password: resolveRoomPasswordForShare(roomPassword ?? undefined),
        locale,
    });
    const [viewport, setViewport] = useState({ width: 0, height: 0 });

    useEffect(() => {
        const updateViewport = () => {
            setViewport({ width: window.innerWidth, height: window.innerHeight });
        };

        updateViewport();
        window.addEventListener('resize', updateViewport);
        return () => window.removeEventListener('resize', updateViewport);
    }, []);

    const qrSize = getTvCarModeQrSize(viewport);

    return (
        <div className="absolute inset-0 flex items-center justify-center overflow-auto bg-[#09090b] px-4 py-4 text-white sm:px-6 sm:py-6">
            <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-4 top-4 z-10 h-12 w-12 rounded-full text-white hover:bg-white/10 hover:text-white"
                onClick={onOpenSettingsAction}
                aria-label={t('settings')}
            >
                <Settings className="h-6 w-6" aria-hidden />
            </Button>

            <div className="flex max-w-2xl flex-col items-center text-center">
                <div className="rounded-[1.5rem] bg-white p-3 shadow-[0_24px_80px_rgb(0_0_0_/_0.45)] sm:rounded-[2rem] sm:p-4">
                    <QRCode
                        value={shareUrl}
                        size={qrSize}
                        qrStyle="dots"
                        eyeRadius={7}
                        quietZone={6}
                        ecLevel="M"
                        bgColor="#ffffff"
                        fgColor="#09090b"
                    />
                </div>
                <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:mt-6 sm:text-6xl">
                    {t('tvCarModeTitle')}
                </h1>
                <p className="mt-2 max-w-xl text-base leading-relaxed text-zinc-300 sm:mt-4 sm:text-2xl">
                    {t('tvCarModeSubtitle')}
                </p>
                <p className="mt-3 font-mono text-2xl font-semibold tracking-[0.35em] sm:mt-5 sm:text-5xl">
                    {roomId}
                </p>
            </div>
        </div>
    );
}
