import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// One FightResults row, flattened to just what the integrity checks need.
export type FightIntegrityRow = {
    ufcFightId: string;
    fightBout: string;
    eventName: string;
    fightDate: Date;
    roundsLasted: number | null;
    roundsScheduled: number | null;
    fighter1PreElo: number | null;
    statsRows: number;   // how many PerFightStats rows point at this fight
};

// ufcstats has no stat tables for some early-UFC fights (the scraper logs "no stat table
// (unrecorded fight)"), so a pre-2000 fight with zero stats rows is expected, not a gap.
// Every such fight in the DB is from 1994-1998; modern fights still must have both rows.
export const STATS_REQUIRED_FROM = new Date('2000-01-01');

export type IntegrityIssues = {
    badStats: FightIntegrityRow[];   // != 2 PerFightStats rows (0 = stats never synced, 1 = half-inserted)
    unrecordedStats: FightIntegrityRow[];  // info only: pre-2000, 0 rows, ufcstats never recorded them
    nullElo: FightIntegrityRow[];    // replay hasn't run since the fight was inserted
    badRounds: FightIntegrityRow[];  // roundsLasted > roundsScheduled (round parsing bug)
};

// Pure: no DB access, so it's unit-testable.
export function findIntegrityIssues(fights: FightIntegrityRow[]): IntegrityIssues {
    const isUnrecorded = (f: FightIntegrityRow) => f.statsRows === 0 && f.fightDate < STATS_REQUIRED_FROM;
    return {
        badStats: fights.filter(f => f.statsRows !== 2 && !isUnrecorded(f)),
        unrecordedStats: fights.filter(isUnrecorded),
        nullElo: fights.filter(f => f.fighter1PreElo === null),
        badRounds: fights.filter(f =>
            f.roundsLasted != null && f.roundsScheduled != null && f.roundsLasted > f.roundsScheduled),
    };
}

const SAMPLE = 5;

function report(label: string, rows: FightIntegrityRow[]) {
    const mark = rows.length === 0 ? "ok  " : "FAIL";
    console.log(`  [${mark}] ${label}: ${rows.length}`);
    for (const f of rows.slice(0, SAMPLE)) {
        console.log(`         ${f.ufcFightId}  ${f.fightBout}  (${f.eventName})  stats=${f.statsRows}`);
    }
    if (rows.length > SAMPLE) console.log(`         ...and ${rows.length - SAMPLE} more`);
}

// Post-sync integrity check. Note it can only see fights that made it into
// FightResults — a fight skipped entirely (missing Fighter row) shows up in the
// sync runners' skip summary instead, not here.
// Returns the total number of issues found.
export async function verifyDatabase(): Promise<number> {
    const rows = await prisma.fightResults.findMany({
        select: {
            ufcFightId: true,
            fightBout: true,
            eventName: true,
            fightDate: true,
            roundsLasted: true,
            roundsScheduled: true,
            fighter1PreElo: true,
            _count: { select: { perFightStats: true } },
        },
    });
    const fights: FightIntegrityRow[] = rows.map(({ _count, ...f }) => ({ ...f, statsRows: _count.perFightStats }));

    const issues = findIntegrityIssues(fights);
    console.log(`Integrity check over ${fights.length} fights:`);
    report("fights without exactly 2 stats rows", issues.badStats);
    report("fights with null pre-fight Elo", issues.nullElo);
    report("fights with roundsLasted > roundsScheduled", issues.badRounds);
    console.log(`  [info] pre-${STATS_REQUIRED_FROM.getUTCFullYear()} fights unrecorded by ufcstats (no stats, expected): ${issues.unrecordedStats.length}`);

    return issues.badStats.length + issues.nullElo.length + issues.badRounds.length;
}
