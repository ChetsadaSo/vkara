'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { CircleHelp, ListMusic, Monitor, QrCode, Search, Smartphone, Users } from 'lucide-react';

import { useScopedI18n } from '@/locales/client';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const GUIDE_SEEN_KEY = 'kararod-getting-started-v1';

type GuideRole = 'tv' | 'phone';

type GettingStartedGuideProps = {
    defaultRole?: GuideRole;
    className?: string;
};

function GuideStep({
    number,
    icon,
    children,
}: {
    number: number;
    icon: ReactNode;
    children: ReactNode;
}) {
    return (
        <li className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary">
                {number}
            </span>
            <div className="flex min-w-0 items-start gap-2 pt-0.5">
                <span className="mt-0.5 text-muted-foreground" aria-hidden>
                    {icon}
                </span>
                <span className="text-sm leading-6 text-foreground">{children}</span>
            </div>
        </li>
    );
}

export function GettingStartedGuide({
    defaultRole = 'phone',
    className,
}: GettingStartedGuideProps) {
    const t = useScopedI18n('gettingStarted');
    const [open, setOpen] = useState(false);
    const [role, setRole] = useState<GuideRole>(defaultRole);

    useEffect(() => {
        try {
            if (window.localStorage.getItem(GUIDE_SEEN_KEY) !== '1') {
                setOpen(true);
            }
        } catch {
            // Private browsing can deny storage; the guide remains available manually.
        }
    }, []);

    const dismiss = () => {
        try {
            window.localStorage.setItem(GUIDE_SEEN_KEY, '1');
        } catch {
            // The dialog still closes when storage is unavailable.
        }
        setOpen(false);
    };

    const isTv = role === 'tv';

    return (
        <>
            <Button
                type="button"
                variant="ghost"
                size="sm"
                className={cn('gap-1.5 text-muted-foreground', className)}
                onClick={() => setOpen(true)}
            >
                <CircleHelp className="h-4 w-4" />
                {t('open')}
            </Button>

            <Dialog
                open={open}
                onOpenChange={(nextOpen) => {
                    if (nextOpen) {
                        setOpen(true);
                    } else {
                        dismiss();
                    }
                }}
            >
                <DialogContent className="max-h-[min(90dvh,720px)] overflow-y-auto sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle className="text-xl sm:text-2xl">{t('title')}</DialogTitle>
                        <DialogDescription>{t('description')}</DialogDescription>
                    </DialogHeader>

                    <div
                        className="grid gap-2 rounded-xl bg-muted/50 p-1 sm:grid-cols-2"
                        role="group"
                        aria-label={t('roleLabel')}
                    >
                        <button
                            type="button"
                            aria-pressed={isTv}
                            onClick={() => setRole('tv')}
                            className={cn(
                                'flex min-h-12 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                isTv
                                    ? 'bg-background text-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <Monitor className="h-4 w-4" />
                            {t('tvTab')}
                        </button>
                        <button
                            type="button"
                            aria-pressed={!isTv}
                            onClick={() => setRole('phone')}
                            className={cn(
                                'flex min-h-12 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                !isTv
                                    ? 'bg-background text-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <Smartphone className="h-4 w-4" />
                            {t('phoneTab')}
                        </button>
                    </div>

                    <section className="rounded-2xl border border-border/70 bg-card p-4 sm:p-5">
                        <div className="mb-4 flex items-start gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                {isTv ? (
                                    <Monitor className="h-5 w-5" />
                                ) : (
                                    <Smartphone className="h-5 w-5" />
                                )}
                            </span>
                            <div>
                                <h2 className="font-semibold text-foreground">
                                    {isTv ? t('tvTitle') : t('phoneTitle')}
                                </h2>
                                <p className="mt-1 text-sm leading-5 text-muted-foreground">
                                    {isTv ? t('tvDescription') : t('phoneDescription')}
                                </p>
                            </div>
                        </div>

                        <ol className="space-y-3">
                            {isTv ? (
                                <>
                                    <GuideStep number={1} icon={<Monitor className="h-4 w-4" />}>
                                        {t('tvStep1')}
                                    </GuideStep>
                                    <GuideStep number={2} icon={<QrCode className="h-4 w-4" />}>
                                        {t('tvStep2')}
                                    </GuideStep>
                                    <GuideStep number={3} icon={<Users className="h-4 w-4" />}>
                                        {t('tvStep3')}
                                    </GuideStep>
                                </>
                            ) : (
                                <>
                                    <GuideStep number={1} icon={<QrCode className="h-4 w-4" />}>
                                        {t('phoneStep1')}
                                    </GuideStep>
                                    <GuideStep number={2} icon={<Search className="h-4 w-4" />}>
                                        {t('phoneStep2')}
                                    </GuideStep>
                                    <GuideStep number={3} icon={<ListMusic className="h-4 w-4" />}>
                                        {t('phoneStep3')}
                                    </GuideStep>
                                </>
                            )}
                        </ol>
                    </section>

                    <section className="grid gap-3 sm:grid-cols-2">
                        <div className="rounded-xl border border-border/70 p-4">
                            <div className="flex items-center gap-2 font-semibold text-foreground">
                                <Users className="h-4 w-4 text-primary" />
                                {t('peopleTitle')}
                            </div>
                            <p className="mt-2 text-sm leading-5 text-muted-foreground">
                                {t('peopleDescription')}
                            </p>
                        </div>
                        <div className="rounded-xl border border-border/70 p-4">
                            <div className="flex items-center gap-2 font-semibold text-foreground">
                                <Smartphone className="h-4 w-4 text-primary" />
                                {t('tipTitle')}
                            </div>
                            <p className="mt-2 text-sm leading-5 text-muted-foreground">
                                {t('tipDescription')}
                            </p>
                        </div>
                    </section>

                    <div className="flex justify-end pt-1">
                        <Button type="button" onClick={dismiss} className="min-w-28">
                            {t('close')}
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
