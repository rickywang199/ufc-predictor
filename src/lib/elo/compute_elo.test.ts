import { describe, it, expect } from "vitest";
import {
    expectedScore,
    updateElo,
    strikingOutcome,
    grapplingOutcome,
    type GrapplingLine,
} from "./elo_math";
import { replay, type FightInput } from "./replay";

const noGrappling: GrapplingLine = { td: 0, subAtt: 0, reversals: 0, controlTimeSec: 0 };

// Fixture builder: a fight with optional per-fighter striking/grappling stats.
function fight(over: {
    id: string;
    a: string;
    b: string;
    status: string;
    aStr?: { kd?: number; sigStr?: number };
    bStr?: { kd?: number; sigStr?: number };
    aGr?: Partial<GrapplingLine>;
    bGr?: Partial<GrapplingLine>;
    noStats?: boolean;
}): FightInput {
    const line = (
        ufcStatsId: string,
        s?: { kd?: number; sigStr?: number },
        g?: Partial<GrapplingLine>
    ) => ({
        ufcStatsId,
        perStrikingStats: { kd: s?.kd ?? 0, sigStr: s?.sigStr ?? 0 },
        perGrapplingStats: {
            td: g?.td ?? 0,
            subAtt: g?.subAtt ?? 0,
            reversals: g?.reversals ?? 0,
            controlTimeSec: g?.controlTimeSec ?? 0,
        },
    });
    return {
        id: over.id,
        ufcStatsId1: over.a,
        ufcStatsId2: over.b,
        fighterStatus1: over.status,
        perFightStats: over.noStats
            ? []
            : [line(over.a, over.aStr, over.aGr), line(over.b, over.bStr, over.bGr)],
    };
}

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

describe("strikingOutcome", () => {
    it("awards the win to whoever landed more significant strikes", () => {
        expect(strikingOutcome({ kd: 0, sigStr: 50 }, { kd: 0, sigStr: 30 })).toBe(1);
        expect(strikingOutcome({ kd: 0, sigStr: 30 }, { kd: 0, sigStr: 50 })).toBe(0);
    });

    it("is a tie (0.5) when striking output is equal", () => {
        expect(strikingOutcome({ kd: 0, sigStr: 40 }, { kd: 0, sigStr: 40 })).toBe(0.5);
    });

    it("weights a knockdown as 50 sig-strike-equivalents", () => {
        // A: 20 + 1*50 = 70,  B: 60 + 0 = 60  -> A wins despite fewer strikes
        expect(strikingOutcome({ kd: 1, sigStr: 20 }, { kd: 0, sigStr: 60 })).toBe(1);
        // exact boundary: A: 10 + 1*50 = 60,  B: 60  -> tie
        expect(strikingOutcome({ kd: 1, sigStr: 10 }, { kd: 0, sigStr: 60 })).toBe(0.5);
    });
});

describe("grapplingOutcome", () => {
    it("returns null when neither fighter grappled (no signal)", () => {
        expect(grapplingOutcome(noGrappling, noGrappling)).toBeNull();
    });

    it("awards the win to more control time", () => {
        expect(
            grapplingOutcome({ ...noGrappling, controlTimeSec: 200 }, { ...noGrappling, controlTimeSec: 50 })
        ).toBe(1);
    });

    it("weights a takedown as 60 seconds of control", () => {
        // A: 1 td = 60,  B: 30s control -> A wins
        expect(grapplingOutcome({ ...noGrappling, td: 1 }, { ...noGrappling, controlTimeSec: 30 })).toBe(1);
    });

    it("weights subAtt and reversals equally (30 each)", () => {
        expect(
            grapplingOutcome({ ...noGrappling, subAtt: 1 }, { ...noGrappling, reversals: 1 })
        ).toBe(0.5);
    });

    it("is a tie when composites are equal but non-zero", () => {
        expect(
            grapplingOutcome({ ...noGrappling, controlTimeSec: 100 }, { ...noGrappling, controlTimeSec: 100 })
        ).toBe(0.5);
    });
});

describe("replay", () => {
    it("seeds debutants at 1500 and moves them on a win (zero-sum)", () => {
        const { total } = replay([fight({ id: "f1", a: "A", b: "B", status: "WON" })]);
        expect(total.get("A")!).toBeGreaterThan(1500);
        expect(total.get("B")!).toBeLessThan(1500);
        // even matchup -> winner's gain equals loser's loss
        expect(total.get("A")! - 1500).toBe(1500 - total.get("B")!);
    });

    it("processes fights in array order: fight 2's snapshot reflects fight 1's result", () => {
        const { total, snapshots } = replay([
            fight({ id: "f1", a: "A", b: "B", status: "WON" }), // A beats B, A rises
            fight({ id: "f2", a: "A", b: "C", status: "WON" }), // A (elevated) vs debutant C
        ]);
        const aAfterFight1 = total.get("A"); // will change again after f2, so grab snapshot instead
        // f2 snapshot must show A's POST-fight-1 rating going in, not 1500
        expect(snapshots[1].id).toBe("f2");
        expect(snapshots[1].fighter1PreElo).toBeGreaterThan(1500);
        expect(snapshots[1].fighter2PreElo).toBe(1500); // C is a debutant here
        expect(aAfterFight1).toBeDefined();
    });

    it("snapshots pre-fight ratings BEFORE applying the update", () => {
        const { snapshots } = replay([fight({ id: "f1", a: "A", b: "B", status: "WON" })]);
        // first-ever fight: both go in at the base rating
        expect(snapshots[0].fighter1PreElo).toBe(1500);
        expect(snapshots[0].fighter2PreElo).toBe(1500);
    });

    it("NO_CONTEST changes nobody's rating but still records a snapshot", () => {
        const { total, striking, grappling, snapshots } = replay([
            fight({ id: "f1", a: "A", b: "B", status: "NO_CONTEST" }),
        ]);
        expect(total.size).toBe(0);
        expect(striking.size).toBe(0);
        expect(grappling.size).toBe(0);
        expect(snapshots).toHaveLength(1);
        expect(snapshots[0].fighter1PreElo).toBe(1500);
    });

    it("a fight with no per-fight stats still updates total but skips striking/grappling", () => {
        const { total, striking, grappling } = replay([
            fight({ id: "f1", a: "A", b: "B", status: "WON", noStats: true }),
        ]);
        expect(total.has("A")).toBe(true);
        expect(striking.size).toBe(0);
        expect(grappling.size).toBe(0);
    });

    it("skips the grappling update when neither fighter grappled, but still updates striking", () => {
        const { striking, grappling } = replay([
            fight({
                id: "f1", a: "A", b: "B", status: "WON",
                aStr: { sigStr: 40 }, bStr: { sigStr: 10 }, // striking signal exists
                // no grappling stats -> both composites zero
            }),
        ]);
        expect(striking.get("A")!).toBeGreaterThan(1500); // A out-struck B
        expect(grappling.size).toBe(0); // no grappling signal
    });

    it("awards striking ELO to the fighter who landed more, independent of the fight result", () => {
        // B WINS the fight, but A out-strikes B -> A gains striking ELO, B gains total ELO
        const { total, striking } = replay([
            fight({
                id: "f1", a: "A", b: "B", status: "LOST", // A lost the fight
                aStr: { sigStr: 80 }, bStr: { sigStr: 20 }, // but A out-struck B
            }),
        ]);
        expect(total.get("A")!).toBeLessThan(1500);     // lost the fight
        expect(striking.get("A")!).toBeGreaterThan(1500); // won the striking
    });
});
