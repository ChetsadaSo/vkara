'use client';

import { Settings } from 'lucide-react';
import { QRCode } from 'react-qrcode-logo';

import type { AppLocale } from '@/lib/locale-path';
import { generateShareableUrl } from '@/lib/room-share';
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

    return (
        <div className="absolute inset-0 flex items-center justify-center overflow-hidden bg-[#09090b] px-6 py-8 text-white">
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
                <div className="rounded-[2rem] bg-white p-5 shadow-[0_24px_80px_rgb(0_0_0_/_0.45)] sm:p-7">
                    <QRCode
                        value={shareUrl}
                        size={300}
                        qrStyle="dots"
                        eyeRadius={7}
                        quietZone={6}
                        ecLevel="M"
                        bgColor="#ffffff"
                        fgColor="#09090b"
                    />
                </div>
                <h1 className="mt-7 text-4xl font-semibold tracking-tight sm:text-6xl">
                    {t('tvCarModeTitle')}
                </h1>
                <p className="mt-4 max-w-xl text-lg leading-relaxed text-zinc-300 sm:text-2xl">
                    {t('tvCarModeSubtitle')}
                </p>
                <p className="mt-5 font-mono text-3xl font-semibold tracking-[0.35em] sm:text-5xl">
                    {roomId}
                </p>
            </div>
        </div>
    );
}
