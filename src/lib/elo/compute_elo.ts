import { prisma } from "../db";

const K  = 32; // K-factor for Elo rating updates

const BASE_ELO = 1500; // Base Elo rating for new fighters


//reads all fights from the database and replays them in order to compute Elo ratings for all fighters
//from the beginning of time to the present
export async function replayElo(){
    const fights = await prisma.fightResults.findMany({
        orderBy: {
            fightDate: 'asc'
        }
    });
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
        const expectedScore1 = 1 / (1 + Math.pow(10, (fighter2Elo - fighter1Elo) / 400));
        const expectedScore2 = 1 - expectedScore1;
        const newElo1 = Math.round(fighter1Elo + K * (actualScore1 - expectedScore1));
        const newElo2 = Math.round(fighter2Elo + K * (actualScore2 - expectedScore2));
        fighterEloMap.set(fight.ufcStatsId1, newElo1);
        fighterEloMap.set(fight.ufcStatsId2, newElo2);
    }
    const BATCH = 500;
    for (let i = 0; i < snapshotElo.length; i += BATCH) {
        const batch = snapshotElo.slice(i, i + BATCH);
        await prisma.$transaction(
            batch.map(fight => prisma.fightResults.update({
                where: { id: fight.id },
                data: {
                    fighter1PreElo: fight.fighter1PreElo,
                    fighter2PreElo: fight.fighter2PreElo
                }
            }))
        );
    }
    const finalEloUpdates = [...fighterEloMap.entries()]
    for (let i = 0; i < finalEloUpdates.length; i += BATCH) {
        const batch = finalEloUpdates.slice(i, i + BATCH);
        await prisma.$transaction(
            batch.map(([fighterId, elo]) => prisma.fighter.update({
                where: { ufcStatsId: fighterId },
                data: { totalElo: elo }
            }))
        );
    }
}