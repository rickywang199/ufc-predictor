import { PrismaClient } from "@prisma/client";
import { expectedScore, updateElo, BASE_ELO } from "./elo_math";

// Standalone script client (not the server-only Next.js singleton in ../db).
const prisma = new PrismaClient();

//reads all fights from the database and replays them in order to compute Elo ratings for all fighters
//from the beginning of time to the present
export async function replayElo(){
    const start = Date.now();

    const fights = await prisma.fightResults.findMany({
        orderBy: {
            fightDate: 'asc'
        }
    });
    console.log(`Loaded ${fights.length} fights, replaying...`);

    const fighterEloMap: Map<string, number> = new Map();
    const getElo = (fighterId: string) => (fighterEloMap.get(fighterId) ?? BASE_ELO);
    const snapshotElo: { id: string, fighter1PreElo: number, fighter2PreElo: number}[] = [];
    for (const fight of fights) {
        const fighter1Elo = getElo(fight.ufcStatsId1);
        const fighter2Elo = getElo(fight.ufcStatsId2);
        snapshotElo.push({
            id: fight.id,
            fighter1PreElo: fighter1Elo,
            fighter2PreElo: fighter2Elo
        });
        let actualScore1: number;
        if (fight.fighterStatus1 === "WON") {
            actualScore1 = 1;
        } else if (fight.fighterStatus1 === "LOST") {
            actualScore1 = 0;
        } else if (fight.fighterStatus1 === "DRAW") {
            actualScore1 = 0.5; // Draw
        }
        else{
            continue; // Skip if the fight result is not valid
        }
        const actualScore2 = 1 - actualScore1;
        const expectedScore1 = expectedScore(fighter1Elo, fighter2Elo);
        const expectedScore2 = 1 - expectedScore1;
        const newElo1 = updateElo(fighter1Elo, actualScore1, expectedScore1);
        const newElo2 = updateElo(fighter2Elo, actualScore2, expectedScore2);
        fighterEloMap.set(fight.ufcStatsId1, newElo1);
        fighterEloMap.set(fight.ufcStatsId2, newElo2);
    }
    console.log(`Replay complete: ${fighterEloMap.size} fighters rated`);

    // Bulk writes: one UPDATE ... FROM unnest(...) per chunk instead of one
    // UPDATE per row. Collapses thousands of round-trips into a handful.
    const BATCH = 1000;

    // Write pre-fight snapshots onto FightResults.
    for (let i = 0; i < snapshotElo.length; i += BATCH) {
        const batch = snapshotElo.slice(i, i + BATCH);
        const ids = batch.map(f => f.id);
        const e1s = batch.map(f => f.fighter1PreElo);
        const e2s = batch.map(f => f.fighter2PreElo);
        await prisma.$executeRaw`
            UPDATE "FightResults" AS f
            SET "fighter1PreElo" = v.e1,
                "fighter2PreElo" = v.e2
            FROM unnest(${ids}::text[], ${e1s}::int[], ${e2s}::int[]) AS v(id, e1, e2)
            WHERE f.id = v.id
        `;
        console.log(`  snapshots ${Math.min(i + BATCH, snapshotElo.length)}/${snapshotElo.length}`);
    }

    // Write final ratings onto Fighter.
    const finalEloUpdates = [...fighterEloMap.entries()];
    for (let i = 0; i < finalEloUpdates.length; i += BATCH) {
        const batch = finalEloUpdates.slice(i, i + BATCH);
        const fids = batch.map(([id]) => id);
        const elos = batch.map(([, elo]) => elo);
        await prisma.$executeRaw`
            UPDATE "Fighter" AS f
            SET "totalElo" = v.elo
            FROM unnest(${fids}::text[], ${elos}::int[]) AS v(id, elo)
            WHERE f."ufcStatsId" = v.id
        `;
        console.log(`  fighters ${Math.min(i + BATCH, finalEloUpdates.length)}/${finalEloUpdates.length}`);
    }

    console.log(`Done in ${((Date.now() - start) / 1000).toFixed(1)}s`);
    console.log("Top 10 by totalElo:");
    console.table(
        [...fighterEloMap.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 10)
            .map(([ufcStatsId, elo]) => ({ ufcStatsId, elo }))
    );
}