export type RecoveryPhase = 'reporting' | 'retrying' | 'redirecting';

const EN_LABELS: Record<RecoveryPhase, string> = {
    reporting: 'Reporting the issue…',
    retrying: 'Recovering automatically…',
    redirecting: 'Taking you back…',
};

const TH_LABELS: Record<RecoveryPhase, string> = {
    reporting: 'กำลังรายงานปัญหา…',
    retrying: 'กำลังกู้คืนอัตโนมัติ…',
    redirecting: 'กำลังพากลับ…',
};

/**
 * Sr-only recovery copy without next-intl / Intl.PluralRules.
 * Keep strings in sync with `error.boundary.*` in locales/en.ts and locales/th.ts.
 */
export function recoveryPhaseLabel(phase: RecoveryPhase, lang?: string | null): string {
    return (lang === 'th' ? TH_LABELS : EN_LABELS)[phase];
}

export function documentRecoveryPhaseLabel(phase: RecoveryPhase): string {
    const lang = typeof document !== 'undefined' ? document.documentElement.lang : undefined;
    return recoveryPhaseLabel(phase, lang);
}
