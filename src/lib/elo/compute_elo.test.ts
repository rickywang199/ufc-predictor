import { describe, it, expect } from "vitest";
import { expectedScore, updateElo } from "./elo_math";

describe("expectedScore", () => {
    it("returns 0.5 for equal ratings", () => {
        expect(expectedScore(1500, 1500)).toBe(0.5);
    });

    it("favors the higher-rated fighter", () => {
        expect(expectedScore(1900, 1500)).toBeGreaterThan(0.9);
        expect(expectedScore(1500, 1900)).toBeLessThan(0.1);
    });

    it("gives ~0.91 for a 400-point advantage (10x odds)", () => {
        expect(expectedScore(1900, 1500)).toBeCloseTo(0.909, 2);
    });

    it("is symmetric: both sides sum to 1", () => {
        expect(expectedScore(1700, 1400) + expectedScore(1400, 1700)).toBeCloseTo(1);
    });

    it("is bounded in (0, 1)", () => {
        const e = expectedScore(2500, 1000);
        expect(e).toBeGreaterThan(0);
        expect(e).toBeLessThan(1);
    });
});

describe("updateElo", () => {
    it("raises rating on a win, lowers on a loss", () => {
        const e = expectedScore(1500, 1500);
        expect(updateElo(1500, 1, e)).toBeGreaterThan(1500);
        expect(updateElo(1500, 0, e)).toBeLessThan(1500);
    });

    it("leaves rating unchanged when result matches expectation", () => {
        // even matchup, drawn result -> actual (0.5) equals expected (0.5)
        expect(updateElo(1500, 0.5, 0.5)).toBe(1500);
    });

    it("is zero-sum: winner's gain equals loser's loss for even matchups", () => {
        const e1 = expectedScore(1500, 1500);
        const e2 = 1 - e1;
        const winnerGain = updateElo(1500, 1, e1) - 1500;
        const loserLoss = 1500 - updateElo(1500, 0, e2);
        expect(winnerGain).toBe(loserLoss);
    });

    it("rewards an upset more than an expected win", () => {
        const favoriteExp = expectedScore(1900, 1500); // ~0.91
        const underdogExp = expectedScore(1500, 1900); // ~0.09
        const favoriteGain = updateElo(1900, 1, favoriteExp) - 1900;
        const underdogGain = updateElo(1500, 1, underdogExp) - 1500;
        expect(underdogGain).toBeGreaterThan(favoriteGain);
    });

    it("returns an integer (rounded) rating", () => {
        const result = updateElo(1500, 1, expectedScore(1500, 1487));
        expect(Number.isInteger(result)).toBe(true);
    });
});
