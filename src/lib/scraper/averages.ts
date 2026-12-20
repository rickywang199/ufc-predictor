//----------------------------------------------------------------------------------------------------
// Pure averaging of a fighter's PerFightStats rows into AvgStrikingStats / AvgGrapplingStats shapes.
// No DB access here so it can be unit tested; the writer is rebuildAllAverages in pipeline.ts.
//----------------------------------------------------------------------------------------------------

// Counts: plain mean over every fight. Percentages: mean over fights where the pct exists
// (null means 0 attempts that fight, which shouldn't drag accuracy down to 0).
const STRIKING_COUNTS = [
    "kd", "sigStr", "totalStr",
    "headStr", "bodyStr", "legStr",
    "distanceStr", "clinchStr", "groundStr",
    "sigStrAbs", "headAbs", "bodyAbs", "legAbs", "kdReceived",
] as const;
const STRIKING_PCTS = ["sigStrPct", "sigStrAbsorbedPct"] as const;

const GRAPPLING_COUNTS = [
    "td", "subAtt", "reversals", "controlTimeSec",
    "tdAbsorbed", "subAttReceived", "reversalsGiven", "timeControlled",
] as const;
const GRAPPLING_PCTS = ["tdPct", "tdDefPct"] as const;

type StrikingLine = Record<(typeof STRIKING_COUNTS)[number], number> &
    Record<(typeof STRIKING_PCTS)[number], number | null>;
type GrapplingLine = Record<(typeof GRAPPLING_COUNTS)[number], number> &
    Record<(typeof GRAPPLING_PCTS)[number], number | null>;

export interface FightStatLine {
    perStrikingStats: StrikingLine;
    perGrapplingStats: GrapplingLine;
}

type Avg<K extends string, V> = { [P in K as `avg${Capitalize<P>}`]: V };

// Pcts are null when no fight had an attempt (e.g. a pure striker's tdPct): blank, not a misleading 0%.
export type AvgStriking = Avg<(typeof STRIKING_COUNTS)[number], number> &
    Avg<(typeof STRIKING_PCTS)[number], number | null>;
export type AvgGrappling = Avg<(typeof GRAPPLING_COUNTS)[number], number> &
    Avg<(typeof GRAPPLING_PCTS)[number], number | null>;

const avgKey = <K extends string>(k: K) => `avg${k[0].toUpperCase()}${k.slice(1)}` as `avg${Capitalize<K>}`;

// Averages are stored to 3 decimal places (e.g. 0.667, 45.333).
const DECIMALS = 3;
const round = (n: number) => Math.round(n * 10 ** DECIMALS) / 10 ** DECIMALS;

function mean(values: number[]): number | null {
    return values.length === 0 ? null : round(values.reduce((a, b) => a + b, 0) / values.length);
}

function averageBlock(
    lines: Record<string, number | null>[],
    counts: readonly string[],
    pcts: readonly string[],
): Record<string, number | null> {
    const out: Record<string, number | null> = {};
    for (const k of counts) out[avgKey(k)] = mean(lines.map((l) => l[k] ?? 0));
    for (const k of pcts) {
        out[avgKey(k)] = mean(lines.map((l) => l[k]).filter((v): v is number => v !== null));
    }
    return out;
}

export function averageFighterStats(fights: FightStatLine[]): { striking: AvgStriking; grappling: AvgGrappling } | null {
    if (fights.length === 0) return null;

    const s = averageBlock(fights.map((f) => f.perStrikingStats), STRIKING_COUNTS, STRIKING_PCTS);
    const g = averageBlock(fights.map((f) => f.perGrapplingStats), GRAPPLING_COUNTS, GRAPPLING_PCTS);

    return { striking: s as AvgStriking, grappling: g as AvgGrappling };
}

// A PerFightStats row as loaded by rebuildAllAverages: the stat lines plus the owning Fighter.id.
export interface PerFightRow extends FightStatLine {
    fighter: { id: string };
}

//----------------------------------------------------------------------------------------------------
// Groups per-fight rows by fighter and builds the three createMany payloads, with each
// AvgFighterStats row linked to its own striking/grappling rows through ids from makeId.
//----------------------------------------------------------------------------------------------------
export function buildAverageRows(rows: PerFightRow[], makeId: () => string) {
    // AvgFighterStats.fighterId points at Fighter.id (the cuid), not ufcStatsId.
    const byFighter = new Map<string, FightStatLine[]>();
    for (const row of rows) {
        const lines = byFighter.get(row.fighter.id) ?? [];
        lines.push(row);
        byFighter.set(row.fighter.id, lines);
    }

    const striking: (AvgStriking & { id: string })[] = [];
    const grappling: (AvgGrappling & { id: string })[] = [];
    const fighterStats: { fighterId: string; avgStrikingStatsId: string; avgGrapplingStatsId: string }[] = [];
    for (const [fighterId, lines] of byFighter) {
        const avg = averageFighterStats(lines);
        if (!avg) continue;
        const strikingId = makeId();
        const grapplingId = makeId();
        striking.push({ id: strikingId, ...avg.striking });
        grappling.push({ id: grapplingId, ...avg.grappling });
        fighterStats.push({ fighterId, avgStrikingStatsId: strikingId, avgGrapplingStatsId: grapplingId });
    }
    return { striking, grappling, fighterStats };
}
