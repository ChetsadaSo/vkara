import { describe, expect, it } from 'vitest';

import { recoveryPhaseLabel } from '@/lib/recovery-phase-label';

describe('recoveryPhaseLabel', () => {
    it('uses Thai copy when lang is th', () => {
        expect(recoveryPhaseLabel('retrying', 'th')).toBe('กำลังกู้คืนอัตโนมัติ…');
        expect(recoveryPhaseLabel('reporting', 'th')).toBe('กำลังรายงานปัญหา…');
        expect(recoveryPhaseLabel('redirecting', 'th')).toBe('กำลังพากลับ…');
    });

    it('uses English copy when lang is en', () => {
        expect(recoveryPhaseLabel('retrying', 'en')).toBe('Recovering automatically…');
        expect(recoveryPhaseLabel('reporting', 'en')).toBe('Reporting the issue…');
        expect(recoveryPhaseLabel('redirecting', 'en')).toBe('Taking you back…');
    });

    it('falls back to English for missing or unknown lang', () => {
        expect(recoveryPhaseLabel('retrying', undefined)).toBe('Recovering automatically…');
        expect(recoveryPhaseLabel('retrying', '')).toBe('Recovering automatically…');
        expect(recoveryPhaseLabel('retrying', 'fr')).toBe('Recovering automatically…');
    });
});
