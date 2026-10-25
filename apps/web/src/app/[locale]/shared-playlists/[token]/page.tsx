import { notFound } from 'next/navigation';

import { SharedPlaylistPage } from '@/components/shared-playlist-page';
import { isAppLocale } from '@/lib/locale-path';
import { setStaticParamsLocale } from '@/locales/server';

type PageProps = {
    params: Promise<{ locale: string; token: string }>;
};

export default async function Page({ params }: PageProps) {
    const { locale, token } = await params;
    if (!isAppLocale(locale)) {
        notFound();
    }
    setStaticParamsLocale(locale);

    return <SharedPlaylistPage token={token} />;
}
