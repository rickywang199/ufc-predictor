// Pure calibration metrics — no I/O. Given (predicted probability, actual outcome)
// samples, report how well-calibrated and how accurate the predictions are.

export type Sample = { predicted: number; actual: 0 | 1 }; // predicted in (0,1)

export type Bucket = {
    lo: number;          // bin lower bound (inclusive)
    hi: number;          // bin upper bound (exclusive, except the last)
    count: number;
    predictedAvg: number; // mean predicted probability in the bin
    actualRate: number;   // fraction of actual wins in the bin
};

export type CalibrationReport = {
    n: number;
    buckets: Bucket[];
    brier: number;    // mean squared error of probabilities (lower = better, 0..1)
    logLoss: number;  // cross-entropy (lower = better)
    accuracy: number; // fraction where rounding the prediction matches the outcome
};

// Group samples into `bins` equal-width probability buckets.
export function bucketize(samples: Sample[], bins = 10): Bucket[] {
    const groups: Sample[][] = Array.from({ length: bins }, () => []);
    for (const s of samples) {
        const idx = Math.min(bins - 1, Math.floor(s.predicted * bins));
        groups[idx].push(s);
    }
    return groups.map((g, i) => {
        const count = g.length;
        const predictedAvg = count ? g.reduce((sum, s) => sum + s.predicted, 0) / count : 0;
        const actualRate = count ? g.reduce((sum, s) => sum + s.actual, 0) / count : 0;
        return { lo: i / bins, hi: (i + 1) / bins, count, predictedAvg, actualRate };
    });
}

export function brierScore(samples: Sample[]): number {
    if (!samples.length) return 0;
    return samples.reduce((sum, s) => sum + (s.predicted - s.actual) ** 2, 0) / samples.length;
}

export function logLoss(samples: Sample[]): number {
    if (!samples.length) return 0;
    const eps = 1e-15; // clamp to avoid log(0)
    return (
        -samples.reduce((sum, s) => {
            const p = Math.min(1 - eps, Math.max(eps, s.predicted));
            return sum + (s.actual === 1 ? Math.log(p) : Math.log(1 - p));
        }, 0) / samples.length
    );
}

export function accuracy(samples: Sample[]): number {
    if (!samples.length) return 0;
    const correct = samples.filter((s) => (s.predicted >= 0.5 ? 1 : 0) === s.actual).length;
    return correct / samples.length;
}

export function calibrationReport(samples: Sample[], bins = 10): CalibrationReport {
    return {
        n: samples.length,
        buckets: bucketize(samples, bins),
        brier: brierScore(samples),
        logLoss: logLoss(samples),
        accuracy: accuracy(samples),
    };
}
