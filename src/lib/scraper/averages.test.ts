import { describe, it, expect } from "vitest";
import { averageFighterStats, buildAverageRows, type FightStatLine, type PerFightRow } from "./averages";

type Striking = FightStatLine["perStrikingStats"];
type Grappling = FightStatLine["perGrapplingStats"];

// Fixture builder: an all-zero fight line with the given overrides.
function line(s: Partial<Striking> = {}, g: Partial<Grappling> = {}): FightStatLine {
    return {
        perStrikingStats: {
            kd: 0, sigStr: 0, sigStrPct: null, totalStr: 0,
            headStr: 0, bodyStr: 0, legStr: 0,
            distanceStr: 0, clinchStr: 0, groundStr: 0,
            sigStrAbsorbedPct: null, sigStrAbs: 0, headAbs: 0, bodyAbs: 0, legAbs: 0, kdReceived: 0,
            ...s,
        },
        perGrapplingStats: {
            td: 0, tdPct: null, subAtt: 0, reversals: 0, controlTimeSec: 0,
            tdAbsorbed: 0, tdDefPct: null, subAttReceived: 0, reversalsGiven: 0, timeControlled: 0,
            ...g,
        },
    };
}

// A PerFightStats row for buildAverageRows: a fight line owned by fighterId.
function row(fighterId: string, s: Partial<Striking> = {}, g: Partial<Grappling> = {}): PerFightRow {
    return { ...line(s, g), fighter: { id: fighterId } };
}

// Deterministic id generator so tests can assert on the links between rows.
function counterIds() {
    let n = 0;
    return () => `id-${++n}`;
}

// Every column set to a different value, so a field mapped to the wrong avg column shows up.
const DISTINCT_STRIKING: Striking = {
    kd: 1, sigStr: 2, sigStrPct: 0.03, totalStr: 4,
    headStr: 5, bodyStr: 6, legStr: 7,
    distanceStr: 8, clinchStr: 9, groundStr: 10,
    sigStrAbsorbedPct: 0.11, sigStrAbs: 12, headAbs: 13, bodyAbs: 14, legAbs: 15, kdReceived: 16,
};
const DISTINCT_GRAPPLING: Grappling = {
    td: 17, tdPct: 0.18, subAtt: 19, reversals: 20, controlTimeSec: 21,
    tdAbsorbed: 22, tdDefPct: 0.23, subAttReceived: 24, reversalsGiven: 25, timeControlled: 26,
};

describe("averageFighterStats", () => {
    it("returns null for a fighter with no fights", () => {
        expect(averageFighterStats([])).toBeNull();
    });

    it("maps every per-fight column to its own avg column (single fight = its own values)", () => {
        const avg = averageFighterStats([line(DISTINCT_STRIKING, DISTINCT_GRAPPLING)])!;
        expect(avg.striking).toEqual({
            avgKd: 1, avgSigStr: 2, avgSigStrPct: 0.03, avgTotalStr: 4,
            avgHeadStr: 5, avgBodyStr: 6, avgLegStr: 7,
            avgDistanceStr: 8, avgClinchStr: 9, avgGroundStr: 10,
            avgSigStrAbsorbedPct: 0.11, avgSigStrAbs: 12, avgHeadAbs: 13, avgBodyAbs: 14, avgLegAbs: 15,
            avgKdReceived: 16,
        });
        expect(avg.grappling).toEqual({
            avgTd: 17, avgTdPct: 0.18, avgSubAtt: 19, avgReversals: 20, avgControlTimeSec: 21,
            avgTdAbsorbed: 22, avgTdDefPct: 0.23, avgSubAttReceived: 24, avgReversalsGiven: 25,
            avgTimeControlled: 26,
        });
    });

    it("averages counts over every fight", () => {
        const avg = averageFighterStats([
            line({ sigStr: 40, kd: 1 }, { td: 3, controlTimeSec: 120 }),
            line({ sigStr: 20, kd: 0 }, { td: 0, controlTimeSec: 0 }),
        ])!;
        expect(avg.striking.avgSigStr).toBe(30);
        expect(avg.striking.avgKd).toBe(0.5);
        expect(avg.grappling.avgTd).toBe(1.5);
        expect(avg.grappling.avgControlTimeSec).toBe(60);
    });

    it("rounds counts to 3 decimal places", () => {
        const avg = averageFighterStats([line({ sigStr: 1 }), line({ sigStr: 2 }), line({ sigStr: 2 })])!;
        expect(avg.striking.avgSigStr).toBe(1.667); // 5/3
        const down = averageFighterStats([line({ kd: 1 }), line(), line()])!;
        expect(down.striking.avgKd).toBe(0.333); // 1/3
    });

    it("rounds percentages to 3 decimal places", () => {
        const avg = averageFighterStats([
            line({ sigStrPct: 0.55 }, { tdPct: 1 }),
            line({ sigStrPct: 0.46 }, { tdPct: 0 }),
            line({ sigStrPct: 0.6 }, { tdPct: 0 }),
        ])!;
        expect(avg.striking.avgSigStrPct).toBe(0.537); // 1.61/3 = 0.53666...
        expect(avg.grappling.avgTdPct).toBe(0.333);
    });

    it("leaves whole and short decimal averages unchanged", () => {
        const avg = averageFighterStats([line({ sigStr: 40 }, { tdPct: 0.25 }), line({ sigStr: 21 }, { tdPct: 0.5 })])!;
        expect(avg.striking.avgSigStr).toBe(30.5);
        expect(avg.grappling.avgTdPct).toBe(0.375);
    });

    it("never stores more than 3 decimal places in any column", () => {
        const avg = averageFighterStats([
            line({ ...DISTINCT_STRIKING, sigStr: 7, sigStrPct: 0.71 }, { ...DISTINCT_GRAPPLING, controlTimeSec: 100 }),
            line({ sigStr: 3, sigStrPct: 0.33 }, { controlTimeSec: 41 }),
            line({ sigStr: 1, sigStrPct: 0.19 }, { controlTimeSec: 13 }),
        ])!;
        for (const v of [...Object.values(avg.striking), ...Object.values(avg.grappling)]) {
            if (v === null) continue;
            expect(Math.round(v * 1000) / 1000).toBe(v);
        }
    });

    it("counts a fight with 0 of a stat in the mean", () => {
        const avg = averageFighterStats([line({}, { subAtt: 3 }), line(), line()])!;
        expect(avg.grappling.avgSubAtt).toBe(1);
    });

    it("averages percentages only over fights where they exist", () => {
        const avg = averageFighterStats([
            line({ sigStrPct: 0.6 }, { tdPct: 0.5 }),
            line({ sigStrPct: 0.4 }, { tdPct: null }),
            line({ sigStrPct: null }, { tdPct: null }),
        ])!;
        expect(avg.striking.avgSigStrPct).toBeCloseTo(0.5);
        expect(avg.grappling.avgTdPct).toBe(0.5);
    });

    it("treats a real 0% as data, not as missing", () => {
        const avg = averageFighterStats([line({}, { tdPct: 0 }), line({}, { tdPct: 0.5 })])!;
        expect(avg.grappling.avgTdPct).toBe(0.25);
    });

    it("averages each percentage over its own set of fights", () => {
        const avg = averageFighterStats([
            line({ sigStrPct: 0.5, sigStrAbsorbedPct: null }, { tdPct: null, tdDefPct: 1 }),
            line({ sigStrPct: null, sigStrAbsorbedPct: 0.3 }, { tdPct: 0.2, tdDefPct: 0.5 }),
        ])!;
        expect(avg.striking.avgSigStrPct).toBe(0.5);
        expect(avg.striking.avgSigStrAbsorbedPct).toBe(0.3);
        expect(avg.grappling.avgTdPct).toBe(0.2);
        expect(avg.grappling.avgTdDefPct).toBe(0.75);
    });

    it("leaves pcts null (blank, not 0%) when no fight recorded one", () => {
        const avg = averageFighterStats([line({ sigStr: 10 }), line()])!;
        expect(avg.striking.avgSigStrPct).toBeNull();
        expect(avg.striking.avgSigStrAbsorbedPct).toBeNull();
        expect(avg.grappling.avgTdPct).toBeNull();
        expect(avg.grappling.avgTdDefPct).toBeNull();
        // counts are still averaged normally
        expect(avg.striking.avgSigStr).toBe(5);
    });

    it("gives the same result whatever order the fights come in", () => {
        const fights = [
            line({ sigStr: 10, sigStrPct: 0.2 }, { td: 1 }),
            line({ sigStr: 30, sigStrPct: null }, { td: 4 }),
            line({ sigStr: 50, sigStrPct: 0.8 }, { td: 0 }),
        ];
        expect(averageFighterStats([...fights].reverse())).toEqual(averageFighterStats(fights));
    });

    it("does not modify the input rows", () => {
        const fights = [line(DISTINCT_STRIKING, DISTINCT_GRAPPLING), line()];
        const before = structuredClone(fights);
        averageFighterStats(fights);
        expect(fights).toEqual(before);
    });

    it("ignores extra fields on the rows (e.g. Prisma ids)", () => {
        const withIds = {
            perStrikingStats: { id: "s1", ...line().perStrikingStats },
            perGrapplingStats: { id: "g1", ...line().perGrapplingStats },
        };
        const avg = averageFighterStats([withIds])!;
        expect(avg.striking).not.toHaveProperty("id");
        expect(avg.striking).not.toHaveProperty("avgId");
        expect(avg.grappling).not.toHaveProperty("avgId");
    });

    it("produces every Avg column the schema expects", () => {
        const avg = averageFighterStats([line()])!;
        expect(Object.keys(avg.striking).sort()).toEqual([
            "avgBodyAbs", "avgBodyStr", "avgClinchStr", "avgDistanceStr", "avgGroundStr",
            "avgHeadAbs", "avgHeadStr", "avgKd", "avgKdReceived", "avgLegAbs", "avgLegStr",
            "avgSigStr", "avgSigStrAbs", "avgSigStrAbsorbedPct", "avgSigStrPct", "avgTotalStr",
        ]);
        expect(Object.keys(avg.grappling).sort()).toEqual([
            "avgControlTimeSec", "avgReversals", "avgReversalsGiven", "avgSubAtt", "avgSubAttReceived",
            "avgTd", "avgTdAbsorbed", "avgTdDefPct", "avgTdPct", "avgTimeControlled",
        ]);
    });
});

describe("buildAverageRows", () => {
    it("returns empty payloads when there are no per-fight rows", () => {
        expect(buildAverageRows([], counterIds())).toEqual({ striking: [], grappling: [], fighterStats: [] });
    });

    it("makes one row per fighter, averaging only that fighter's fights", () => {
        const { striking, grappling, fighterStats } = buildAverageRows(
            [
                row("alice", { sigStr: 10 }, { td: 2 }),
                row("bob", { sigStr: 100 }, { td: 0 }),
                row("alice", { sigStr: 30 }, { td: 4 }),
            ],
            counterIds(),
        );
        expect(fighterStats).toHaveLength(2);
        expect(striking).toHaveLength(2);
        expect(grappling).toHaveLength(2);

        const byFighter = (fighterId: string) => {
            const link = fighterStats.find((f) => f.fighterId === fighterId)!;
            return {
                s: striking.find((r) => r.id === link.avgStrikingStatsId)!,
                g: grappling.find((r) => r.id === link.avgGrapplingStatsId)!,
            };
        };
        expect(byFighter("alice").s.avgSigStr).toBe(20);
        expect(byFighter("alice").g.avgTd).toBe(3);
        expect(byFighter("bob").s.avgSigStr).toBe(100);
        expect(byFighter("bob").g.avgTd).toBe(0);
    });

    it("links each AvgFighterStats row to its own striking and grappling rows", () => {
        const { striking, grappling, fighterStats } = buildAverageRows(
            [row("alice"), row("bob"), row("carol")],
            counterIds(),
        );
        fighterStats.forEach((f, i) => {
            expect(f.avgStrikingStatsId).toBe(striking[i].id);
            expect(f.avgGrapplingStatsId).toBe(grappling[i].id);
        });
        const allIds = [...striking.map((r) => r.id), ...grappling.map((r) => r.id)];
        expect(new Set(allIds).size).toBe(allIds.length);
    });

    it("uses Fighter.id for fighterId and two generated ids per fighter", () => {
        let calls = 0;
        const { fighterStats } = buildAverageRows([row("cuid-1"), row("cuid-1"), row("cuid-2")], () => `id-${++calls}`);
        expect(fighterStats).toEqual([
            { fighterId: "cuid-1", avgStrikingStatsId: "id-1", avgGrapplingStatsId: "id-2" },
            { fighterId: "cuid-2", avgStrikingStatsId: "id-3", avgGrapplingStatsId: "id-4" },
        ]);
        expect(calls).toBe(4);
    });

    it("only puts schema columns plus id in the createMany data", () => {
        const { striking, grappling } = buildAverageRows([row("alice")], counterIds());
        expect(striking[0]).not.toHaveProperty("fighter");
        expect(striking[0]).not.toHaveProperty("perStrikingStats");
        expect(Object.keys(striking[0])).toHaveLength(16 + 1);
        expect(Object.keys(grappling[0])).toHaveLength(10 + 1);
    });

    it("keeps blank pcts as null in the rows written to the database", () => {
        const { striking, grappling } = buildAverageRows([row("striker", { sigStr: 5 }, { td: 0 })], counterIds());
        expect(grappling[0].avgTdPct).toBeNull();
        expect(striking[0].avgSigStrPct).toBeNull();
    });
});
