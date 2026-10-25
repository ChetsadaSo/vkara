'use client';

import { Music2, Upload, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import { env } from '@/env';
import { useScopedI18n } from '@/locales/client';
import { parseEnvFlagValue } from '@vkara/env';
import {
    cancelVocalSeparation,
    fetchVocalSeparationJob,
    fetchVocalSeparationTrack,
    type VocalSeparationJob,
    type VocalSeparationStatus,
    uploadVocalSeparation,
} from '@/services/vocal-separation-api';
import { Button } from '@/components/ui/button';

type ActiveJob = {
    job: VocalSeparationJob;
    accessToken: string;
};

function isPollingStatus(status: VocalSeparationStatus): boolean {
    return status === 'queued' || status === 'processing';
}

export function VocalSeparationPanel() {
    const t = useScopedI18n('vocalSeparation');
    const [file, setFile] = useState<File | null>(null);
    const [rightsConfirmed, setRightsConfirmed] = useState(false);
    const [activeJob, setActiveJob] = useState<ActiveJob | null>(null);
    const [track, setTrack] = useState<'vocals' | 'accompaniment'>('vocals');
    const [audioUrl, setAudioUrl] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!activeJob || !isPollingStatus(activeJob.job.status)) return;
        let cancelled = false;
        const poll = async () => {
            try {
                const response = await fetchVocalSeparationJob(
                    activeJob.job.id,
                    activeJob.accessToken,
                );
                if (!cancelled) setActiveJob((current) => (current ? { ...current, job: response.job } : current));
            } catch {
                if (!cancelled) setError(t('uploadFailed'));
            }
        };
        const timer = window.setInterval(() => void poll(), 2500);
        void poll();
        return () => {
            cancelled = true;
            window.clearInterval(timer);
        };
    }, [activeJob, t]);

    useEffect(() => {
        if (!activeJob || activeJob.job.status !== 'completed') return;
        let cancelled = false;
        setAudioUrl(null);
        void fetchVocalSeparationTrack(activeJob.job.id, activeJob.accessToken, track)
            .then((blob) => {
                if (cancelled) return;
                setAudioUrl(URL.createObjectURL(blob));
            })
            .catch(() => {
                if (!cancelled) setError(t('uploadFailed'));
            });
        return () => {
            cancelled = true;
        };
    }, [activeJob, t, track]);

    useEffect(() => {
        return () => {
            if (audioUrl) URL.revokeObjectURL(audioUrl);
        };
    }, [audioUrl]);

    if (!parseEnvFlagValue(env.NEXT_PUBLIC_VKARA_VOCAL_SEPARATION, false)) return null;

    const handleSubmit = async () => {
        if (!file || !rightsConfirmed || busy) return;
        setBusy(true);
        setError(null);
        setAudioUrl(null);
        try {
            const response = await uploadVocalSeparation(file, rightsConfirmed);
            setActiveJob({ job: response.job, accessToken: response.accessToken });
        } catch (uploadError) {
            setError(uploadError instanceof Error ? uploadError.message : t('uploadFailed'));
        } finally {
            setBusy(false);
        }
    };

    const handleCancel = async () => {
        if (!activeJob || busy) return;
        setBusy(true);
        try {
            const response = await cancelVocalSeparation(activeJob.job.id, activeJob.accessToken);
            setActiveJob({ ...activeJob, job: response.job });
        } catch {
            setError(t('uploadFailed'));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="border-t px-4 py-3.5">
            <div className="space-y-3">
                <div className="flex items-start gap-3">
                    <Music2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <div>
                        <p className="text-sm font-medium">{t('title')}</p>
                        <p className="text-xs text-muted-foreground">{t('description')}</p>
                    </div>
                </div>
                <label className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed px-3 py-2 text-xs">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{file?.name || t('chooseFile')}</span>
                    <input
                        type="file"
                        className="sr-only"
                        accept=".mp3,.wav,.flac,audio/mpeg,audio/wav,audio/flac"
                        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                    />
                </label>
                <label className="flex items-start gap-2 text-xs text-muted-foreground">
                    <input
                        type="checkbox"
                        checked={rightsConfirmed}
                        onChange={(event) => setRightsConfirmed(event.target.checked)}
                        className="mt-0.5"
                    />
                    <span>{t('rights')}</span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        size="sm"
                        className="h-8 px-2 text-xs"
                        disabled={!file || !rightsConfirmed || busy || Boolean(activeJob && isPollingStatus(activeJob.job.status))}
                        onClick={() => void handleSubmit()}
                    >
                        {busy ? t('processing') : t('process')}
                    </Button>
                    {activeJob && isPollingStatus(activeJob.job.status) ? (
                        <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs" onClick={() => void handleCancel()}>
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('cancel')}
                        </Button>
                    ) : null}
                </div>
                {activeJob?.job.status === 'queued' ? (
                    <p className="text-xs text-muted-foreground">{t('queued')}</p>
                ) : null}
                {activeJob?.job.status === 'processing' ? (
                    <p className="text-xs text-muted-foreground">{t('processing')}</p>
                ) : null}
                {activeJob?.job.status === 'failed' ? (
                    <p className="text-xs text-destructive">{t('failed')}</p>
                ) : null}
                {activeJob?.job.status === 'cancelled' ? (
                    <p className="text-xs text-muted-foreground">{t('cancel')}</p>
                ) : null}
                {activeJob?.job.status === 'completed' ? (
                    <div className="space-y-2 rounded-md border bg-background/50 p-2">
                        <div className="flex flex-wrap gap-1.5">
                            <Button
                                type="button"
                                variant={track === 'vocals' ? 'default' : 'outline'}
                                size="sm"
                                className="h-7 px-2 text-[11px]"
                                onClick={() => setTrack('vocals')}
                            >
                                {t('vocals')}
                            </Button>
                            <Button
                                type="button"
                                variant={track === 'accompaniment' ? 'default' : 'outline'}
                                size="sm"
                                className="h-7 px-2 text-[11px]"
                                onClick={() => setTrack('accompaniment')}
                            >
                                {t('accompaniment')}
                            </Button>
                        </div>
                        {audioUrl ? <audio controls src={audioUrl} className="w-full" aria-label={t('playTrack')} /> : null}
                    </div>
                ) : null}
                {error ? <p className="text-xs text-destructive">{error}</p> : null}
            </div>
        </div>
    );
}
