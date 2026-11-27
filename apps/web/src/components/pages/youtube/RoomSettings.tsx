'use client';

import { useEffect } from 'react';

import { CreatorCredit } from '@/components/creator-credit';
import { DeviceSettingsSection } from '@/components/settings/device-settings-section';
import { RoomSettingsSection } from '@/components/settings/room-settings-section';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useEffectiveLayoutMode } from '@/hooks/use-viewport-layout';
import { useRoomSettingsStore } from '@/store/roomSettingsStore';
import { useScopedI18n } from '@/locales/client';

import { RemoteScrollInsetSpacer } from './remote-chrome';

export function RoomSettings() {
    const { effectiveLayoutMode } = useEffectiveLayoutMode();
    const isRemoteLayout = effectiveLayoutMode === 'remote';
    const resetState = useRoomSettingsStore((state) => state.resetState);
    const t = useScopedI18n('settingsSections');

    useEffect(() => {
        return () => {
            resetState();
        };
    }, [resetState]);

    return (
        <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
            <header className="min-w-0 shrink-0 border-b bg-background/95 px-safe-offset pb-3 pt-safe-offset backdrop-blur">
                <h1 className="px-1 text-lg font-semibold tracking-tight">{t('pageTitle')}</h1>
                <p className="mt-1 px-1 text-sm text-muted-foreground">{t('pageDescription')}</p>
            </header>

            <ScrollArea className="min-h-0 min-w-0 flex-1" hideScrollbar>
                <div className="w-full min-w-0 space-y-6 px-safe-offset py-4">
                    <RoomSettingsSection isRemoteLayout={isRemoteLayout} />
                    <DeviceSettingsSection />
                    <CreatorCredit />
                    <RemoteScrollInsetSpacer />
                </div>
            </ScrollArea>
        </div>
    );
}
