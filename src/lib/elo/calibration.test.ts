import { describe, it, expect } from "vitest";
import { bucketize, brierScore, logLoss, accuracy, type Sample } from "./calibration";

describe("bucketize", () => {
    it("places predictions in the correct 10% bins", () => {
        const s: Sample[] = [
            { predicted: 0.05, actual: 0 },
            { predicted: 0.15, actual: 1 },
            { predicted: 0.95, actual: 1 },
        ];
        const b = bucketize(s, 10);
        expect(b[0].count).toBe(1); // 0.0-0.1
        expect(b[1].count).toBe(1); // 0.1-0.2
        expect(b[9].count).toBe(1); // 0.9-1.0
    });

    it("puts predicted=1.0 in the last bin (not out of range)", () => {
        const b = bucketize([{ predicted: 1, actual: 1 }], 10);
        expect(b[9].count).toBe(1);
    });

    it("computes predictedAvg and actualRate per bin", () => {
        const s: Sample[] = [
            { predicted: 0.72, actual: 1 },
            { predicted: 0.78, actual: 0 },
        ];
        const b = bucketize(s, 10);
        expect(b[7].predictedAvg).toBeCloseTo(0.75);
        expect(b[7].actualRate).toBeCloseTo(0.5);
    });
});

describe("brierScore", () => {
    it("is 0 for perfect predictions", () => {
        expect(brierScore([{ predicted: 1, actual: 1 }, { predicted: 0, actual: 0 }])).toBe(0);
    });
    it("is 0.25 for coin-flip predictions", () => {
        expect(brierScore([{ predicted: 0.5, actual: 1 }, { predicted: 0.5, actual: 0 }])).toBeCloseTo(0.25);
    });
});

describe("logLoss", () => {
    it("is near 0 for confident correct predictions", () => {
        expect(logLoss([{ predicted: 0.999, actual: 1 }])).toBeLessThan(0.01);
    });
    it("is ~0.693 (ln 2) for coin flips", () => {
        expect(logLoss([{ predicted: 0.5, actual: 1 }])).toBeCloseTo(Math.log(2), 5);
    });
    it("does not return Infinity for a confidently wrong prediction (clamped)", () => {
        expect(Number.isFinite(logLoss([{ predicted: 1, actual: 0 }]))).toBe(true);
    });
});

describe("accuracy", () => {
    it("rounds predictions at 0.5 and compares to outcome", () => {
        const s: Sample[] = [
            { predicted: 0.8, actual: 1 }, // correct
            { predicted: 0.3, actual: 0 }, // correct
            { predicted: 0.6, actual: 0 }, // wrong
        ];
        expect(accuracy(s)).toBeCloseTo(2 / 3);
    });
});
