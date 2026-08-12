import { PrismaClient } from "@prisma/client";
import { replay } from "./replay";

// Standalone script client (not the server-only Next.js singleton in ../db).
const prisma = new PrismaClient();

// Reads all fights, replays them chronologically to compute total/striking/grappling
// ELO, and writes pre-fight snapshots (FightResults) and final ratings (Fighter).
export async function replayElo() {
    const start = Date.now();

    const fights = await prisma.fightResults.findMany({
        orderBy: { fightDate: "asc" },
        include: {
            perFightStats: {
                include: { perStrikingStats: true, perGrapplingStats: true },
            },
        },
    });
    console.log(`Loaded ${fights.length} fights, replaying...`);

    const { total, striking, grappling, snapshots } = replay(fights);
    console.log(
        `Replay complete: total=${total.size}, striking=${striking.size}, grappling=${grappling.size} fighters rated`
    );

    // ---- Persist: bulk UPDATE ... FROM unnest(...) per chunk ----
    const BATCH = 1000;

    // Pre-fight snapshots onto FightResults (all six columns).
    for (let i = 0; i < snapshots.length; i += BATCH) {
        const b = snapshots.slice(i, i + BATCH);
        const ids = b.map((s) => s.id);
        const t1s = b.map((s) => s.fighter1PreElo);
        const t2s = b.map((s) => s.fighter2PreElo);
        const s1s = b.map((s) => s.fighter1PreStrikingElo);
        const s2s = b.map((s) => s.fighter2PreStrikingElo);
        const g1s = b.map((s) => s.fighter1PreGrapplingElo);
        const g2s = b.map((s) => s.fighter2PreGrapplingElo);
        await prisma.$executeRaw`
            UPDATE "FightResults" AS f
            SET "fighter1PreElo" = v.t1,
                "fighter2PreElo" = v.t2,
                "fighter1PreStrikingElo" = v.s1,
                "fighter2PreStrikingElo" = v.s2,
                "fighter1PreGrapplingElo" = v.g1,
                "fighter2PreGrapplingElo" = v.g2
            FROM unnest(
                ${ids}::text[], ${t1s}::int[], ${t2s}::int[],
                ${s1s}::int[], ${s2s}::int[], ${g1s}::int[], ${g2s}::int[]
            ) AS v(id, t1, t2, s1, s2, g1, g2)
            WHERE f.id = v.id
        `;
        console.log(`  snapshots ${Math.min(i + BATCH, snapshots.length)}/${snapshots.length}`);
    }

    // Final ratings onto Fighter. Union of all fighters seen in any phase.
    const allIds = new Set<string>([...total.keys(), ...striking.keys(), ...grappling.keys()]);
    const finals = [...allIds].map((id) => ({
        id,
        total: total.get(id) ?? null,
        striking: striking.get(id) ?? null,
        grappling: grappling.get(id) ?? null,
    }));
    for (let i = 0; i < finals.length; i += BATCH) {
        const b = finals.slice(i, i + BATCH);
        const ids = b.map((f) => f.id);
        const totals = b.map((f) => f.total);
        const strikings = b.map((f) => f.striking);
        const grapplings = b.map((f) => f.grappling);
        await prisma.$executeRaw`
            UPDATE "Fighter" AS f
            SET "totalElo" = v.total,
                "strikingElo" = v.striking,
                "grapplingElo" = v.grappling
            FROM unnest(
                ${ids}::text[], ${totals}::int[], ${strikings}::int[], ${grapplings}::int[]
            ) AS v(id, total, striking, grappling)
            WHERE f."ufcStatsId" = v.id
        `;
        console.log(`  fighters ${Math.min(i + BATCH, finals.length)}/${finals.length}`);
    }

    console.log(`Done in ${((Date.now() - start) / 1000).toFixed(1)}s`);
}
