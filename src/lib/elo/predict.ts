import { PrismaClient } from "@prisma/client";
import { expectedScore } from "./elo_math";

const prisma = new PrismaClient();

// Predicts an upcoming fight from the current ELO ratings written by replayElo.
// Unlike calibrate (which scores past fights from their leak-free pre-fight
// snapshots), this reads Fighter.totalElo — the rating as of the last replay —
// because an upcoming fight has no FightResults row yet.

export type Rating = {
    name: string;
    totalElo: number;
    strikingElo: number | null;
    grapplingElo: number | null;
};

export type Prediction = {
    a: Rating;
    b: Rating;
    eloDiff: number;        // a - b, total
    probA: number;          // P(a wins), from total ELO
    strikingProbA: number | null;   // same math on the striking phase, null if unrated
    grapplingProbA: number | null;
    confidence: string;
};

// Heuristic bands on the total-ELO gap. These label how far apart the fighters
// are, not a measured hit rate — run `calibrate` for the actual calibration of
// these probabilities against past fights.
export function confidenceLabel(eloDiff: number): string {
    const gap = Math.abs(eloDiff);
    if (gap >= 200) return "high";
    if (gap >= 100) return "moderate";
    if (gap >= 50) return "low";
    return "coin flip";
}

// Pure: everything derivable from two ratings, no I/O.
export function predictFight(a: Rating, b: Rating): Prediction {
    return {
        a,
        b,
        eloDiff: a.totalElo - b.totalElo,
        probA: expectedScore(a.totalElo, b.totalElo),
        strikingProbA:
            a.strikingElo !== null && b.strikingElo !== null
                ? expectedScore(a.strikingElo, b.strikingElo)
                : null,
        grapplingProbA:
            a.grapplingElo !== null && b.grapplingElo !== null
                ? expectedScore(a.grapplingElo, b.grapplingElo)
                : null,
        confidence: confidenceLabel(a.totalElo - b.totalElo),
    };
}

// Resolves a query against first/last/full name. Throws on no match, ambiguous
// match, or a fighter who has no rating yet (never seen by the replay).
async function findRating(query: string): Promise<Rating> {
    const q = query.trim();
    // A multi-word query is treated as "<first...> <last>" so a full name can
    // disambiguate two fighters who share a surname; a single word matches
    // either name on its own.
    const space = q.lastIndexOf(" ");
    const where =
        space === -1
            ? {
                  OR: [
                      { fighterFirstName: { contains: q, mode: "insensitive" as const } },
                      { fighterLastName: { contains: q, mode: "insensitive" as const } },
                  ],
              }
            : {
                  fighterFirstName: { contains: q.slice(0, space).trim(), mode: "insensitive" as const },
                  fighterLastName: { contains: q.slice(space + 1).trim(), mode: "insensitive" as const },
              };

    const matches = await prisma.fighter.findMany({
        where,
        select: {
            fighterFirstName: true,
            fighterLastName: true,
            totalElo: true,
            strikingElo: true,
            grapplingElo: true,
        },
    });

    const named = matches.map((f) => ({
        name: `${f.fighterFirstName} ${f.fighterLastName}`,
        totalElo: f.totalElo,
        strikingElo: f.strikingElo,
        grapplingElo: f.grapplingElo,
    }));

    // A full-name exact hit wins over partial hits ("jon jones" vs. "Jon Jones").
    const exact = named.filter((f) => f.name.toLowerCase() === q.toLowerCase());
    const pool = exact.length ? exact : named;

    if (!pool.length) throw new Error(`No fighter matching "${query}"`);
    if (pool.length > 1) {
        const list = pool.map((f) => `  ${f.name}`).join("\n");
        throw new Error(`"${query}" is ambiguous, ${pool.length} matches:\n${list}`);
    }

    const f = pool[0];
    if (f.totalElo === null) {
        throw new Error(`${f.name} has no ELO rating yet — run replayElo first`);
    }
    return { ...f, totalElo: f.totalElo };
}

// Decimal probability -> American moneyline, the format the odds comparison uses.
function moneyline(p: number): string {
    if (p <= 0 || p >= 1) return "n/a";
    const odds = p > 0.5 ? -100 * (p / (1 - p)) : 100 * ((1 - p) / p);
    return `${odds > 0 ? "+" : ""}${odds.toFixed(0)}`;
}

const pct = (p: number) => `${(p * 100).toFixed(1)}%`;

export async function predict() {
    const [nameA, nameB] = [process.argv[3], process.argv[4]];
    if (!nameA || !nameB) {
        console.error('Usage: npm run elo -- predict "<fighter a>" "<fighter b>"');
        process.exit(1);
    }

    const [a, b] = await Promise.all([findRating(nameA), findRating(nameB)]);
    const p = predictFight(a, b);

    console.log(`\n${a.name}  vs  ${b.name}\n`);
    console.table([
        { rating: "total", [a.name]: a.totalElo, [b.name]: b.totalElo, diff: p.eloDiff },
        { rating: "striking", [a.name]: a.strikingElo, [b.name]: b.strikingElo, diff: dash(a.strikingElo, b.strikingElo) },
        { rating: "grappling", [a.name]: a.grapplingElo, [b.name]: b.grapplingElo, diff: dash(a.grapplingElo, b.grapplingElo) },
    ]);

    const favored = p.probA >= 0.5 ? a : b;
    const favProb = Math.max(p.probA, 1 - p.probA);

    console.log(`${a.name.padEnd(24)} ${pct(p.probA)}   (${moneyline(p.probA)})`);
    console.log(`${b.name.padEnd(24)} ${pct(1 - p.probA)}   (${moneyline(1 - p.probA)})`);
    console.log(`\nLean: ${favored.name} at ${pct(favProb)} — confidence ${p.confidence}`);

    if (p.strikingProbA !== null) {
        console.log(`  striking phase  : ${a.name} ${pct(p.strikingProbA)}`);
    }
    if (p.grapplingProbA !== null) {
        console.log(`  grappling phase : ${a.name} ${pct(p.grapplingProbA)}`);
    }
    console.log();
}

// Phase ratings are nullable (a fighter with no scored stats in that phase).
function dash(x: number | null, y: number | null): number | string {
    return x !== null && y !== null ? x - y : "-";
}
