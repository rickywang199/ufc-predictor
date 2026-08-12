// Pure ELO replay — no I/O, no Prisma. Takes fights (already sorted oldest->newest)
// and returns the three rating maps plus the pre-fight snapshots. Fully unit-testable.

import {
    expectedScore,
    updateElo,
    strikingOutcome,
    grapplingOutcome,
    BASE_ELO,
    type StrikingLine,
    type GrapplingLine,
} from "./elo_math";

// The minimal shape replay needs from a fight. Prisma's richer result is structurally
// compatible (it just carries extra fields).
export type FightInput = {
    id: string;
    ufcStatsId1: string;
    ufcStatsId2: string;
    fighterStatus1: string; // "WON" | "LOST" | "DRAW" | "NO_CONTEST"
    perFightStats: {
        ufcStatsId: string;
        perStrikingStats: StrikingLine;
        perGrapplingStats: GrapplingLine;
    }[];
};

export type Snapshot = {
    id: string;
    fighter1PreElo: number;
    fighter2PreElo: number;
    fighter1PreStrikingElo: number;
    fighter2PreStrikingElo: number;
    fighter1PreGrapplingElo: number;
    fighter2PreGrapplingElo: number;
};

export type ReplayResult = {
    total: Map<string, number>;
    striking: Map<string, number>;
    grappling: Map<string, number>;
    snapshots: Snapshot[];
};

// Replays fights in the order given (caller is responsible for chronological sort),
// updating total / striking / grappling ratings and recording pre-fight snapshots.
export function replay(fights: FightInput[]): ReplayResult {
    const total = new Map<string, number>();
    const striking = new Map<string, number>();
    const grappling = new Map<string, number>();
    const get = (m: Map<string, number>, id: string) => m.get(id) ?? BASE_ELO;

    // Update one rating map for both fighters given fighter 1's actual score.
    const apply = (m: Map<string, number>, id1: string, id2: string, r1: number, r2: number, actual1: number) => {
        const e1 = expectedScore(r1, r2);
        m.set(id1, updateElo(r1, actual1, e1));
        m.set(id2, updateElo(r2, 1 - actual1, 1 - e1));
    };

    const snapshots: Snapshot[] = [];

    for (const fight of fights) {
        const id1 = fight.ufcStatsId1;
        const id2 = fight.ufcStatsId2;

        // Snapshot pre-fight ratings for all three types BEFORE any update (leak-free).
        const t1 = get(total, id1), t2 = get(total, id2);
        const s1 = get(striking, id1), s2 = get(striking, id2);
        const g1 = get(grappling, id1), g2 = get(grappling, id2);
        snapshots.push({
            id: fight.id,
            fighter1PreElo: t1,
            fighter2PreElo: t2,
            fighter1PreStrikingElo: s1,
            fighter2PreStrikingElo: s2,
            fighter1PreGrapplingElo: g1,
            fighter2PreGrapplingElo: g2,
        });

        // Total ELO from win/loss/draw.
        let actual1: number;
        if (fight.fighterStatus1 === "WON") actual1 = 1;
        else if (fight.fighterStatus1 === "LOST") actual1 = 0;
        else if (fight.fighterStatus1 === "DRAW") actual1 = 0.5;
        else continue; // NO_CONTEST / invalid: no update for any phase

        apply(total, id1, id2, t1, t2, actual1);

        // Striking & grappling need per-fight stats for both fighters.
        const p1 = fight.perFightStats.find((p) => p.ufcStatsId === id1);
        const p2 = fight.perFightStats.find((p) => p.ufcStatsId === id2);
        if (!p1 || !p2) continue;

        apply(striking, id1, id2, s1, s2, strikingOutcome(p1.perStrikingStats, p2.perStrikingStats));

        const grappleScore1 = grapplingOutcome(p1.perGrapplingStats, p2.perGrapplingStats);
        if (grappleScore1 !== null) {
            apply(grappling, id1, id2, g1, g2, grappleScore1);
        }
    }

    return { total, striking, grappling, snapshots };
}
