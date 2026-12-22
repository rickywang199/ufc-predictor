// Exact rating values (hand-calculated, K = 64) and what replayElo sends to the database.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const db = vi.hoisted(() => ({
    fightResults: { findMany: vi.fn() },
    $executeRaw: vi.fn(),
}));
vi.mock("@prisma/client", () => ({
    PrismaClient: class {
        constructor() {
            return db;
        }
    },
}));

import { replayElo } from "./compute_elo";
import { calibrate } from "./calibrate";
import { replay, type FightInput } from "./replay";

const fight = (id: string, a: string, b: string, status: string): FightInput => ({
    id, ufcStatsId1: a, ufcStatsId2: b, fighterStatus1: status, perFightStats: [],
});

beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "table").mockImplementation(() => {});
});
afterEach(() => {
    vi.restoreAllMocks();
});

describe("replay ratings", () => {
    it("moves an even matchup by 32 points", () => {
        const { total } = replay([fight("f1", "A", "B", "WON")]);
        expect([total.get("A"), total.get("B")]).toEqual([1532, 1468]);
    });

    it("gives the favourite less for a second win", () => {
        // expected = 1 / (1 + 10^(-32/400)) = 0.5459, so A gains 64 * 0.4541 = 29.06
        const { total } = replay([fight("f1", "A", "B", "WON"), fight("f2", "A", "C", "WON")]);
        expect([total.get("A"), total.get("C")]).toEqual([1561, 1471]);
    });

    it("pulls ratings together on a draw", () => {
        // A 1532 expected 0.5909 against B 1468: 64 * -0.0909 = -5.8
        const { total } = replay([fight("f1", "A", "B", "WON"), fight("f2", "A", "B", "DRAW")]);
        expect([total.get("A"), total.get("B")]).toEqual([1526, 1474]);
    });
});

describe("replayElo", () => {
    it("reads fights oldest first and writes pre-fight snapshots, then final ratings", async () => {
        db.fightResults.findMany.mockResolvedValue([
            fight("f1", "A", "B", "WON"),
            fight("f2", "C", "A", "LOST"),
        ]);
        await replayElo();

        expect(db.fightResults.findMany.mock.calls[0][0].orderBy).toEqual({ fightDate: "asc" });
        const [snapshots, finals] = db.$executeRaw.mock.calls.map(([, ...values]) => values);
        expect(snapshots).toEqual([
            ["f1", "f2"],
            [1500, 1500], [1500, 1532], // total: fighter 1, fighter 2
            [1500, 1500], [1500, 1500], // striking
            [1500, 1500], [1500, 1500], // grappling
        ]);
        expect(finals).toEqual([
            ["A", "B", "C"],
            [1561, 1468, 1471],
            [null, null, null], // no per-fight stats, so no striking or grappling rating
            [null, null, null],
        ]);
    });

    it("writes every fight when there is more than one batch", async () => {
        const fights = Array.from({ length: 1001 }, (_, i) => fight(`f${i}`, "A", "B", "DRAW"));
        db.fightResults.findMany.mockResolvedValue(fights);
        await replayElo();
        const written = db.$executeRaw.mock.calls.slice(0, -1).flatMap(([, ids]) => ids);
        expect(written).toEqual(fights.map((f) => f.id));
    });
});

describe("calibrate", () => {
    it("scores each fight from both corners so listing order cannot bias it", async () => {
        db.fightResults.findMany.mockResolvedValue([
            { fighter1PreElo: 1900, fighter2PreElo: 1500, fighterStatus1: "WON" },
        ]);
        await calibrate();
        // 400 points = 10:1 odds: predicted 0.909 (won) and 0.091 (lost)
        expect(vi.mocked(console.table).mock.calls[0][0]).toEqual([
            { bucket: "0.0-0.1", predicted: "0.091", actual: "0.000", gap: "-0.091", n: 1 },
            { bucket: "0.9-1.0", predicted: "0.909", actual: "1.000", gap: "0.091", n: 1 },
        ]);
    });
});
