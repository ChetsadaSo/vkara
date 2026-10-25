export type PitchEstimate = {
    frequencyHz: number;
    confidence: number;
};

const MIN_FREQUENCY_HZ = 70;
const MAX_FREQUENCY_HZ = 1_000;
const MIN_RMS = 0.012;
const MIN_CONFIDENCE = 0.6;

function correlationAtLag(buffer: ArrayLike<number>, lag: number, energy: number): number {
    let numerator = 0;
    let shiftedEnergy = 0;
    for (let index = 0; index < buffer.length - lag; index += 1) {
        const current = buffer[index] ?? 0;
        const shifted = buffer[index + lag] ?? 0;
        numerator += current * shifted;
        shiftedEnergy += shifted * shifted;
    }
    if (energy <= 0 || shiftedEnergy <= 0) return 0;
    return numerator / Math.sqrt(energy * shiftedEnergy);
}

/** Estimate one dominant voice fundamental from an analyser buffer. */
export function estimatePitch(
    buffer: ArrayLike<number>,
    sampleRate: number,
): PitchEstimate | null {
    if (!Number.isFinite(sampleRate) || sampleRate <= 0 || buffer.length < 128) return null;

    let mean = 0;
    for (let index = 0; index < buffer.length; index += 1) {
        mean += buffer[index] ?? 0;
    }
    mean /= buffer.length;

    const centered = new Float32Array(buffer.length);
    let energy = 0;
    for (let index = 0; index < buffer.length; index += 1) {
        const value = (buffer[index] ?? 0) - mean;
        centered[index] = value;
        energy += value * value;
    }
    const rms = Math.sqrt(energy / buffer.length);
    if (rms < MIN_RMS) return null;

    const minLag = Math.max(2, Math.floor(sampleRate / MAX_FREQUENCY_HZ));
    const maxLag = Math.min(buffer.length - 2, Math.ceil(sampleRate / MIN_FREQUENCY_HZ));
    if (minLag >= maxLag) return null;

    let bestLag = minLag;
    let bestCorrelation = -1;
    for (let lag = minLag; lag <= maxLag; lag += 1) {
        const correlation = correlationAtLag(centered, lag, energy);
        if (correlation > bestCorrelation) {
            bestCorrelation = correlation;
            bestLag = lag;
        }
    }
    if (!Number.isFinite(bestCorrelation) || bestCorrelation < MIN_CONFIDENCE) return null;

    const left = bestLag > minLag ? correlationAtLag(centered, bestLag - 1, energy) : bestCorrelation;
    const right = bestLag < maxLag ? correlationAtLag(centered, bestLag + 1, energy) : bestCorrelation;
    const denominator = left - 2 * bestCorrelation + right;
    const correction = denominator === 0 ? 0 : 0.5 * ((left - right) / denominator);
    const period = bestLag + Math.max(-0.5, Math.min(0.5, correction));
    const frequencyHz = sampleRate / period;

    if (!Number.isFinite(frequencyHz) || frequencyHz < MIN_FREQUENCY_HZ || frequencyHz > MAX_FREQUENCY_HZ) {
        return null;
    }
    return { frequencyHz, confidence: bestCorrelation };
}
