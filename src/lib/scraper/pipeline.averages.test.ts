import { describe, it, expect, vi, beforeEach } from "vitest";

// Fake Prisma client: each delete/create returns a labelled op so the test can check what went
// into the transaction and in what order, without touching a real database.
const db = vi.hoisted(() => {
    const table = (name: string) => ({
        deleteMany: vi.fn(() => ({ op: "delete", table: name })),
        createMany: vi.fn((args: { data: unknown[] }) => ({ op: "create", table: name, data: args.data })),
    });
    return {
        perFightStats: { findMany: vi.fn() },
        avgFighterStats: table("AvgFighterStats"),
        avgStrikingStats: table("AvgStrikingStats"),
        avgGrapplingStats: table("AvgGrapplingStats"),
        $transaction: vi.fn(async (ops: unknown[]) => ops),
    };
});

vi.mock("@prisma/client", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@prisma/client")>()),
    PrismaClient: class {
        constructor() {
            return db;
        }
    },
}));

import { rebuildAllAverages } from "./pipeline";

type Op = { op: string; table: string; data?: Record<string, unknown>[] };

function statsRow(fighterId: string, sigStr: number, tdPct: number | null) {
    return {
        id: `pfs-${fighterId}-${sigStr}`,
        ufcStatsId: `ufc-${fighterId}`,
        ufcFightId: "fight",
        fighter: { id: fighterId },
        perStrikingStats: {
            id: "s", kd: 0, sigStr, sigStrPct: 0.5, totalStr: sigStr,
            headStr: 0, bodyStr: 0, legStr: 0, distanceStr: 0, clinchStr: 0, groundStr: 0,
            sigStrAbsorbedPct: 0.4, sigStrAbs: 0, headAbs: 0, bodyAbs: 0, legAbs: 0, kdReceived: 0,
        },
        perGrapplingStats: {
            id: "g", td: 0, tdPct, subAtt: 0, reversals: 0, controlTimeSec: 0,
            tdAbsorbed: 0, tdDefPct: null, subAttReceived: 0, reversalsGiven: 0, timeControlled: 0,
        },
    };
}

async function runWith(rows: ReturnType<typeof statsRow>[]): Promise<Op[]> {
    db.perFightStats.findMany.mockResolvedValue(rows);
    await rebuildAllAverages();
    return db.$transaction.mock.calls[0][0] as Op[];
}

describe("rebuildAllAverages", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("loads per-fight stats with the fighter id and both stat blocks", async () => {
        await runWith([]);
        expect(db.perFightStats.findMany).toHaveBeenCalledWith({
            include: {
                fighter: { select: { id: true } },
                perStrikingStats: true,
                perGrapplingStats: true,
            },
        });
    });

    it("wipes then recreates the three tables in one transaction, in foreign-key order", async () => {
        const ops = await runWith([statsRow("alice", 10, 0.5)]);
        expect(db.$transaction).toHaveBeenCalledTimes(1);
        expect(ops.map((o) => `${o.op} ${o.table}`)).toEqual([
            "delete AvgFighterStats",
            "delete AvgStrikingStats",
            "delete AvgGrapplingStats",
            "create AvgStrikingStats",
            "create AvgGrapplingStats",
            "create AvgFighterStats",
        ]);
    });

    it("writes one linked row set per fighter with the averaged values", async () => {
        const ops = await runWith([
            statsRow("alice", 10, 0.5),
            statsRow("alice", 30, null),
            statsRow("bob", 100, null),
        ]);
        const created = (table: string) => ops.find((o) => o.op === "create" && o.table === table)!.data!;
        const striking = created("AvgStrikingStats");
        const grappling = created("AvgGrapplingStats");
        const fighters = created("AvgFighterStats");

        expect(fighters.map((f) => f.fighterId)).toEqual(["alice", "bob"]);
        for (const f of fighters) {
            expect(striking.some((s) => s.id === f.avgStrikingStatsId)).toBe(true);
            expect(grappling.some((g) => g.id === f.avgGrapplingStatsId)).toBe(true);
        }

        const aliceLink = fighters[0];
        const bobLink = fighters[1];
        expect(striking.find((s) => s.id === aliceLink.avgStrikingStatsId)!.avgSigStr).toBe(20);
        expect(grappling.find((g) => g.id === aliceLink.avgGrapplingStatsId)!.avgTdPct).toBe(0.5);
        // bob never attempted a takedown: blank, not 0%
        expect(grappling.find((g) => g.id === bobLink.avgGrapplingStatsId)!.avgTdPct).toBeNull();
    });

    it("still clears the tables when there are no per-fight stats", async () => {
        const ops = await runWith([]);
        expect(ops.filter((o) => o.op === "delete")).toHaveLength(3);
        expect(ops.filter((o) => o.op === "create").every((o) => o.data!.length === 0)).toBe(true);
    });

    it("throws a failed transaction instead of swallowing it", async () => {
        db.perFightStats.findMany.mockResolvedValue([statsRow("alice", 10, 0.5)]);
        db.$transaction.mockRejectedValueOnce(new Error("db down"));
        await expect(rebuildAllAverages()).rejects.toThrow("db down");
    });
});
