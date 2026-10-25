export const MAX_REFERENCE_NOTES = 2_000;
export const MAX_REFERENCE_DURATION_MS = 15 * 60 * 1_000;
export const MIN_PITCH_CONFIDENCE = 0.5;

const MAX_LATENCY_MS = 1_000;
const TIMING_GRACE_MS = 80;
const TIMING_FALLOFF_MS = 300;

export type ReferenceMelodySource = 'rights-confirmed-midi' | 'rights-confirmed-manual';

export type MelodyNote = {
    startMs: number;
    endMs: number;
    midi: number;
};

export type ReferenceMelody = {
    version: 1;
    id: string;
    videoId: string;
    durationMs: number;
    source: ReferenceMelodySource;
    rightsConfirmed: true;
    notes: MelodyNote[];
};

export type PitchSample = {
    atMs: number;
    frequencyHz: number;
    confidence: number;
};

export type SingingScore = {
    overall: number;
    pitchAccuracy: number;
    timingAccuracy: number;
    matchedNotes: number;
    totalNotes: number;
    durationMs: number;
};

export type SingingScoreOptions = {
    latencyMs?: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function isBoundedString(value: unknown, maxLength: number): value is string {
    return typeof value === 'string' && value.length > 0 && value.length <= maxLength;
}

function isFiniteInteger(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value);
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function parseMelodyNote(value: unknown, durationMs: number): MelodyNote | null {
    if (!isRecord(value)) return null;
    const startMs = value.startMs;
    const endMs = value.endMs;
    const midi = value.midi;
    if (!isFiniteInteger(startMs) || !isFiniteInteger(endMs) || !isFiniteInteger(midi)) {
        return null;
    }
    if (startMs < 0 || endMs <= startMs || endMs > durationMs || midi < 0 || midi > 127) {
        return null;
    }
    return { startMs, endMs, midi };
}

/** Parse and bound an operator-provided reference melody. Invalid input fails closed. */
export function parseReferenceMelody(input: unknown): ReferenceMelody | null {
    if (!isRecord(input)) return null;
    if (input.version !== 1 || input.rightsConfirmed !== true) return null;
    if (!isBoundedString(input.id, 128) || !isBoundedString(input.videoId, 128)) return null;
    if (!/^[a-zA-Z0-9_-]+$/.test(input.videoId)) return null;
    if (
        !isFiniteInteger(input.durationMs) ||
        input.durationMs <= 0 ||
        input.durationMs > MAX_REFERENCE_DURATION_MS
    ) {
        return null;
    }
    if (!Array.isArray(input.notes) || input.notes.length === 0 || input.notes.length > MAX_REFERENCE_NOTES) {
        return null;
    }
    if (input.source !== 'rights-confirmed-midi' && input.source !== 'rights-confirmed-manual') {
        return null;
    }

    const notes = input.notes
        .map((note) => parseMelodyNote(note, input.durationMs))
        .filter((note): note is MelodyNote => note !== null)
        .sort((left, right) => left.startMs - right.startMs || left.endMs - right.endMs);

    if (notes.length !== input.notes.length) return null;

    return {
        version: 1,
        id: input.id,
        videoId: input.videoId,
        durationMs: input.durationMs,
        source: input.source,
        rightsConfirmed: true,
        notes,
    };
}

export function frequencyToMidi(frequencyHz: number): number | null {
    if (!Number.isFinite(frequencyHz) || frequencyHz <= 0) return null;
    return 69 + 12 * Math.log2(frequencyHz / 440);
}

function validSample(sample: PitchSample, latencyMs: number): PitchSample | null {
    if (
        !Number.isFinite(sample.atMs) ||
        !Number.isFinite(sample.frequencyHz) ||
        !Number.isFinite(sample.confidence) ||
        sample.frequencyHz <= 0 ||
        sample.confidence < MIN_PITCH_CONFIDENCE
    ) {
        return null;
    }
    return {
        atMs: sample.atMs - latencyMs,
        frequencyHz: sample.frequencyHz,
        confidence: sample.confidence,
    };
}

function notePitchScore(note: MelodyNote, samples: PitchSample[]): number {
    const pitchScores = samples
        .filter((sample) => sample.atMs >= note.startMs && sample.atMs < note.endMs)
        .map((sample) => {
            const midi = frequencyToMidi(sample.frequencyHz);
            if (midi === null) return 0;
            const centsError = Math.abs(midi - note.midi) * 100;
            return clamp(1 - centsError / 100, 0, 1);
        });

    if (pitchScores.length === 0) return 0;
    return pitchScores.reduce((total, score) => total + score, 0) / pitchScores.length;
}

function noteTimingScore(note: MelodyNote, samples: PitchSample[]): number {
    const onset = samples.find(
        (sample) => sample.atMs >= note.startMs && sample.atMs < note.endMs,
    );
    if (!onset) return 0;

    const errorMs = Math.abs(onset.atMs - note.startMs);
    if (errorMs <= TIMING_GRACE_MS) return 1;
    return clamp(1 - (errorMs - TIMING_GRACE_MS) / TIMING_FALLOFF_MS, 0, 1);
}

function toPercent(ratio: number): number {
    return Math.round(clamp(Number.isFinite(ratio) ? ratio : 0, 0, 1) * 100);
}

export function scoreSinging(
    reference: ReferenceMelody,
    samples: readonly PitchSample[],
    options: SingingScoreOptions = {},
): SingingScore {
    const latencyMs = clamp(
        Number.isFinite(options.latencyMs ?? 0) ? options.latencyMs ?? 0 : 0,
        0,
        MAX_LATENCY_MS,
    );
    const validSamples = samples
        .map((sample) => validSample(sample, latencyMs))
        .filter((sample): sample is PitchSample => sample !== null)
        .sort((left, right) => left.atMs - right.atMs);

    let pitchTotal = 0;
    let timingTotal = 0;
    let matchedNotes = 0;

    for (const note of reference.notes) {
        const noteSamples = validSamples.filter(
            (sample) => sample.atMs >= note.startMs && sample.atMs < note.endMs,
        );
        const hasPitch = noteSamples.some(
            (sample) => sample.atMs >= note.startMs && sample.atMs < note.endMs,
        );
        if (hasPitch) matchedNotes += 1;
        pitchTotal += notePitchScore(note, validSamples);
        timingTotal += noteTimingScore(note, noteSamples);
    }

    const totalNotes = reference.notes.length;
    const pitchRatio = totalNotes === 0 ? 0 : pitchTotal / totalNotes;
    const timingRatio = totalNotes === 0 ? 0 : timingTotal / totalNotes;

    return {
        overall: toPercent(pitchRatio * 0.7 + timingRatio * 0.3),
        pitchAccuracy: toPercent(pitchRatio),
        timingAccuracy: toPercent(timingRatio),
        matchedNotes,
        totalNotes,
        durationMs: reference.durationMs,
    };
}
