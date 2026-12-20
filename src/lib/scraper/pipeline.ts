import { parseEventDetails, parseFightStats, EventMeta, FightDetail } from "./event";
import { parsePerFightStats, FightStats } from "./stat";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { FighterClass, generateAlphabeticalUrlFighter, parseFighterDetails, processSingleFighterTott } from "./fighter";
import { buildAverageRows } from "./averages";


const prisma = new PrismaClient();
//---------------------------------------------------------------------------
//inserting all fighters into the database
//---------------------------------------------------------------------------
export async function insertFightersIntoDB(fighters: FighterClass[]) {
    for (const fighter of fighters) {
        // Mononym fighters (e.g. "Rongzhu") have a single-token name: keep first name
        // empty and put the name in last (matches existing rows). Multi-token names keep
        // the first token as first name and join the rest so nothing is dropped.
        const nameParts = fighter.fighterName.trim().split(/\s+/);
        const firstName = nameParts.length > 1 ? nameParts[0] : '';
        const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : nameParts[0];
        const [wins, losses, draws] = fighter.fighterRecord.replace('Record: ', '').replace(/\(.*\)/, '').split('-').map(Number);
        const ncMatch = fighter.fighterRecord.match(/\((\d+)?\s*NC\)/i);
        const noContests = ncMatch ? Number(ncMatch[1] ?? 1) : 0;
        const heightInInches = fighter.fighterHeight ? parseInt(fighter.fighterHeight.split("' ")[0]) * 12 + parseInt(fighter.fighterHeight.split("' ")[1]) : null;
        const weightInPounds = fighter.fighterWeight;
        const reachInInches = fighter.fighterReach;
        const stance = fighter.fighterStance;
        const dateOfBirth = fighter.fighterDateOfBirth;
        const ufcStatsProfileUrl = fighter.fighterURL;
        const fighterId = ufcStatsProfileUrl.split('/fighter-details/')[1].trim();
        console.log(`Inserting fighter: ${firstName} ${lastName}, ID: ${fighterId}`);
        await prisma.fighter.upsert({
            where: { ufcStatsId: fighterId },
            update: {
                fighterFirstName: firstName,
                fighterLastName: lastName,
                winRecord: wins,
                lossRecord: losses,
                drawRecord: draws,
                noContestRecord: noContests,
                fighterHeight: heightInInches,
                fighterWeight: weightInPounds,
                fighterArmReach: reachInInches,
                fighterStance: stance,
                fighterDOB: dateOfBirth
            },
            create: {
                ufcStatsId: fighterId,
                fighterFirstName: firstName,
                fighterLastName: lastName,
                winRecord: wins,
                lossRecord: losses,
                drawRecord: draws,
                noContestRecord: noContests,
                fighterHeight: heightInInches,
                fighterWeight: weightInPounds,
                fighterArmReach: reachInInches,
                fighterStance: stance,
                fighterDOB: dateOfBirth
            }
        });
    }
    return fighters
}
//---------------------------------------------------------------------------
//top-level driver for insertFightersIntoDB: scrape the alphabetical listing, 
// then for each fighter scrape their details and insert them.
//---------------------------------------------------------------------------
export async function insertAllFighters(){
    const listOfAlphabeticalUrls = generateAlphabeticalUrlFighter()
    const fighterDetails = await parseFighterDetails(listOfAlphabeticalUrls)
    const allFighters: FighterClass[] = []
    const batchSize = 5
    for (let i = 0; i < fighterDetails.length; i += batchSize) {
        const batch = fighterDetails.slice(i, i + batchSize)
        const results = await Promise.allSettled(batch.map(f => processSingleFighterTott(f[3])))
        const fighters = results.filter((r): 
        r is PromiseFulfilledResult<FighterClass> => r.status === 'fulfilled').map(r => r.value)
        for (const r of results) {
            if (r.status === 'rejected') console.warn(`Skipping fighter: ${r.reason}`)
        }
        await insertFightersIntoDB(fighters)
        console.log(`Inserted batch of ${fighters.length} fighters into the database.`)
        allFighters.push(...fighters)
        await new Promise(resolve => setTimeout(resolve, 1000))
    }
    return allFighters
}
//---------------------------------------------------------------------------------------------------------
// eventUrls: optional list of specific event URLs to process directly, skipping the listing page scrape.
// If omitted, scrapes all completed events from the listing page.
//---------------------------------------------------------------------------------------------------------
export async function combineAllFighterStats(eventUrls?: string[]): Promise<Map<string, FightStats[]>>{
    const fighterStatsMap: Map<string, FightStats[]> = new Map();
    // If specific event URLs are provided, wrap them in the EventDetail shape directly.
    // Otherwise, scrape the full listing page to get all events.
    const events = eventUrls ? eventUrls.map(url => ({ eventUrl: url })) : await parseEventDetails()
    for (const event of events){
        const fightDetails = await parsePerFightStats(event.eventUrl)
        for (const [fighter1Stats, fighter2Stats] of fightDetails){
            if (!fighterStatsMap.has(fighter1Stats.fighterName)) {
                fighterStatsMap.set(fighter1Stats.fighterName, [fighter1Stats]);
            } else {
                fighterStatsMap.get(fighter1Stats.fighterName)!.push(fighter1Stats);
            }
            if (!fighterStatsMap.has(fighter2Stats.fighterName)) {
                fighterStatsMap.set(fighter2Stats.fighterName, [fighter2Stats]);
            } else {
                fighterStatsMap.get(fighter2Stats.fighterName)!.push(fighter2Stats);
            }
        }
    }
    return fighterStatsMap
}
//--------------------------------------------------------------------------------------------------
// Inserts one event's fights into FightResults, linking fighter1Id/fighter2Id to the Fighter table.
// Takes a single event's metadata plus its fights; the caller (insertAllFights) loops over events.
//--------------------------------------------------------------------------------------------------
export async function insertFightsIntoDB(event: EventMeta, fights: FightDetail[]) {
    for (const fight of fights) {
        const ufcFightId = fight.fightId;
        const fighter1Id = fight.fighter1Id;
        const fighter2Id = fight.fighter2Id;
        const fighter1Status = fight.fighter1Result;
        const fighter2Status = fight.fighter2Result;
        const eventName = event.eventName;
        const eventUrl = event.eventUrl;
        const eventLocation = event.location;
        const fightBout = fight.fightName;
        const fightDate = event.date;
        const fightWeightClass = fight.fightWeightClass;
        const methodOfVictory = fight.methodOfVictory;
        const fightDescription = fight.fightDescription;
        const roundsLasted = fight.roundsLasted;
        const roundsScheduled = fight.roundsScheduled;
        console.log(`Inserting fight: ${fightBout}, ID: ${ufcFightId}`);
        // A fight can reference a fighter that isn't seeded yet — that trips the
        // FK constraint. Warn and skip so one missing fighter doesn't halt the run.
        try {
            await prisma.fightResults.upsert({
                where: { ufcFightId: ufcFightId },
                update: {
                    ufcStatsId1: fighter1Id,
                    ufcStatsId2: fighter2Id,
                    fighterStatus1: fighter1Status,
                    fighterStatus2: fighter2Status,
                    eventName: eventName,
                    eventURL: eventUrl,
                    eventLocation: eventLocation,
                    fightBout: fightBout,
                    fightDate: fightDate,
                    fightWeightClass: fightWeightClass,
                    methodOfVictory: methodOfVictory,
                    fightDetails: fightDescription,
                    roundsLasted: roundsLasted,
                    roundsScheduled: roundsScheduled
                },
                create: {
                    ufcFightId: ufcFightId,
                    ufcStatsId1: fighter1Id,
                    ufcStatsId2: fighter2Id,
                    fighterStatus1: fighter1Status,
                    fighterStatus2: fighter2Status,
                    eventName: eventName,
                    eventURL: eventUrl,
                    eventLocation: eventLocation,
                    fightBout: fightBout,
                    fightDate: fightDate,
                    fightWeightClass: fightWeightClass,
                    methodOfVictory: methodOfVictory,
                    fightDetails: fightDescription,
                    roundsLasted: roundsLasted,
                    roundsScheduled: roundsScheduled
                }
            });
        } catch (err) {
            console.warn(`Skipping fight ${fightBout} (${ufcFightId}): ${err instanceof Error ? err.message : err}`);
            continue;
        }
    }
}
//----------------------------------------------------------------------------------------------------
// Top-level driver for insertFightsIntoDB: scrape the event listing, then for each event scrape its
// fights and insert them. Fights are only fetched for events actually processed.
//----------------------------------------------------------------------------------------------------
export async function insertAllFights() {
    const events = await parseEventDetails();
    const batchSize = 3;
    for (let i = 0; i < events.length; i += batchSize) {
        const batch = events.slice(i, i + batchSize);
        const results = await Promise.allSettled(batch.map(event => parseFightStats(event.eventUrl)));
        // results[j] corresponds to batch[j] (allSettled preserves order) — keep the
        // index so each event's metadata stays paired with its own fights.
        let insertedCount = 0;
        for (let j = 0; j < results.length; j++) {
            const r = results[j];
            if (r.status === 'fulfilled') {
                await insertFightsIntoDB(batch[j], r.value);
                insertedCount++;
            } else {
                console.warn(`Skipping event ${batch[j].eventName} (${batch[j].eventUrl}): ${r.reason}`);
            }
        }
        console.log(`Inserted batch of ${insertedCount} events into the database.`);
        await new Promise(resolve => setTimeout(resolve, 1000));
    }
}

//----------------------------------------------------------------------------------------------------
//insert all the per-fight stats for every fight in a specific event into the database
//----------------------------------------------------------------------------------------------------
export async function insertPerFightStatsIntoDB(fighter1Stats: FightStats, fighter2Stats: FightStats) {
    try {
        await prisma.perFightStats.upsert({
            where: { ufcStatsId_ufcFightId:{
                        ufcStatsId : fighter1Stats.fighterId,
                        ufcFightId : fighter1Stats.fightId
                        }},
            update: {
                perStrikingStats: {update: fighter1Stats.strikingStats},
                perGrapplingStats: {update: fighter1Stats.grapplingStats}
            },
            create: {
                fighter: {connect: {ufcStatsId: fighter1Stats.fighterId}},
                fightResult: {connect: {ufcFightId: fighter1Stats.fightId}},
                perStrikingStats: {create: fighter1Stats.strikingStats},
                perGrapplingStats: {create: fighter1Stats.grapplingStats}
            }
        });
        await prisma.perFightStats.upsert({
            where: { ufcStatsId_ufcFightId:{
                        ufcStatsId : fighter2Stats.fighterId,
                        ufcFightId : fighter2Stats.fightId
                        }},
            update: {
                perStrikingStats: {update: fighter2Stats.strikingStats},
                perGrapplingStats: {update: fighter2Stats.grapplingStats}
            },
            create: {
                fighter: {connect: {ufcStatsId: fighter2Stats.fighterId}},
                fightResult: {connect: {ufcFightId: fighter2Stats.fightId}},
                perStrikingStats: {create: fighter2Stats.strikingStats},
                perGrapplingStats: {create: fighter2Stats.grapplingStats}
            }
        });
    } catch (err) {
        console.warn(`Skipping fight stats for fight ${fighter1Stats.fightId}: ${err instanceof Error ? err.message : err}`);
    }
}


export async function insertAllPerFightStats (){
    const events = await parseEventDetails();
    const batchSize = 1;
    for (let i = 0; i < events.length; i += batchSize) {
        const batch = events.slice(i, i + batchSize);
        const results = await Promise.allSettled(batch.map(event => parsePerFightStats(event.eventUrl)));
        // results[j] corresponds to batch[j] (allSettled preserves order) — keep the
        // index so each event's metadata stays paired with its own fights.
        let insertedCount = 0;
        for (let j = 0; j < results.length; j++) {
            const r = results[j];
            if (r.status === 'fulfilled') {
                // r.value is every fight pair in the event; insert each pair's two fighters.
                for (const [fighter1Stats, fighter2Stats] of r.value) {
                    await insertPerFightStatsIntoDB(fighter1Stats, fighter2Stats);
                }
                insertedCount++;
            } else {
                console.warn(`Skipping event ${batch[j].eventName} (${batch[j].eventUrl}): ${r.reason}`);
            }
        }
        console.log(`Inserted batch of ${insertedCount} events into the database.`);
        await new Promise(resolve => setTimeout(resolve, 1000));
    }
}

//----------------------------------------------------
// syncs the fightResult database table up to date
//----------------------------------------------------
export async function syncNewFightsAndFighters(){
    const events = await parseEventDetails();
    for (const event of events){
        const fights = await parseFightStats(event.eventUrl)
        if (fights.length === 0) continue;
        // is this event already seeded? check its first fight
        const exists = await prisma.fightResults.findUnique({
            where: { ufcFightId: fights[0].fightId },
        });
        if (exists) {
            console.log(`Reached already-seeded event "${event.eventName}" — stopping.`);
            break;   // everything below is older and already in the DB
        }
        for (const fight of fights){
            for(const ufcStatsId of [fight.fighter1Id,fight.fighter2Id]){    
                const url = `http://ufcstats.com/fighter-details/${ufcStatsId}`;
                try{
                    const fighter = await processSingleFighterTott(url)
                    await insertFightersIntoDB([fighter])  
                    }
                catch (error){
                    console.log('Failed to process fighter Tott', error)
                    }
                }
            }
        await insertFightsIntoDB(event, fights);
    }
}

//---------------------------------------------------------
//syncs the perFightStats database table up to date
//---------------------------------------------------------
export async function syncNewPerFightStats() {
    const events = await parseEventDetails();
    for (const event of events) {
        const pairs = await parsePerFightStats(event.eventUrl);
        if (pairs.length === 0) continue;
        const [f1] = pairs[0];
        const exists = await prisma.perFightStats.findUnique({
            where: { ufcStatsId_ufcFightId: { ufcStatsId: f1.fighterId, ufcFightId: f1.fightId } },
        });
        if (exists) {
            console.log(`Reached already-seeded stats for "${event.eventName}" — stopping.`);
            break;
        }
        for (const [fighter1Stats, fighter2Stats] of pairs) {
            await insertPerFightStatsIntoDB(fighter1Stats, fighter2Stats);
        }
    }
}

//----------------------------------------------------------------------------------------------------
// Rebuilds AvgFighterStats / AvgStrikingStats / AvgGrapplingStats from every PerFightStats row.
// Averages are derived data, so like replayElo this is always a full rebuild: wipe the three
// tables and recreate them in one transaction. Run it after the per-fight stats are up to date.
//----------------------------------------------------------------------------------------------------
export async function rebuildAllAverages() {
    const rows = await prisma.perFightStats.findMany({
        include: {
            fighter: { select: { id: true } },
            perStrikingStats: true,
            perGrapplingStats: true,
        },
    });

    const { striking, grappling, fighterStats } = buildAverageRows(rows, randomUUID);

    // AvgFighterStats references the other two, so delete it first and create it last.
    await prisma.$transaction([
        prisma.avgFighterStats.deleteMany(),
        prisma.avgStrikingStats.deleteMany(),
        prisma.avgGrapplingStats.deleteMany(),
        prisma.avgStrikingStats.createMany({ data: striking }),
        prisma.avgGrapplingStats.createMany({ data: grappling }),
        prisma.avgFighterStats.createMany({ data: fighterStats }),
    ]);
    console.log(`Rebuilt averages for ${fighterStats.length} fighters from ${rows.length} per-fight rows.`);
}

//----------------------------------------------------------------------------------------------------
// One-off backfill for the old tdDefPct bug in parsePerFightStats: when the opponent's TD% was 0%
// (attempted takedowns, landed none) the scraper stored tdDefPct = 0 instead of 1 (perfect defense).
// The opponent's tdPct is already in the DB, so the fix is an UPDATE, no re-scrape needed.
//
// Dry run by default: prints how many rows would change. Pass apply=true to write, which also
// rebuilds the averages so avgTdDefPct picks up the fix. Safe to re-run: fixed rows no longer match.
//----------------------------------------------------------------------------------------------------
export async function backfillTdDefPct(apply = false) {
    // Rows the bug produced: my tdDefPct is 0 but the opponent's tdPct in the same fight is 0.
    const [{ broken }] = await prisma.$queryRaw<{ broken: bigint }[]>`
        SELECT COUNT(*) AS broken
        FROM "PerFightStats" me
        JOIN "PerGrapplingStats" g  ON g."id"  = me."perGrapplingStatsId"
        JOIN "PerFightStats"     opp ON opp."ufcFightId" = me."ufcFightId" AND opp."ufcStatsId" <> me."ufcStatsId"
        JOIN "PerGrapplingStats" og ON og."id" = opp."perGrapplingStatsId"
        WHERE og."tdPct" = 0 AND g."tdDefPct" = 0`;

    // Sanity check: every row whose tdDefPct disagrees with 1 - opponent tdPct (null-aware).
    // This should equal `broken`; if it's larger, something other than this bug is off too.
    const [{ mismatched }] = await prisma.$queryRaw<{ mismatched: bigint }[]>`
        SELECT COUNT(*) AS mismatched
        FROM "PerFightStats" me
        JOIN "PerGrapplingStats" g  ON g."id"  = me."perGrapplingStatsId"
        JOIN "PerFightStats"     opp ON opp."ufcFightId" = me."ufcFightId" AND opp."ufcStatsId" <> me."ufcStatsId"
        JOIN "PerGrapplingStats" og ON og."id" = opp."perGrapplingStatsId"
        WHERE g."tdDefPct" IS DISTINCT FROM ROUND((1 - og."tdPct")::numeric, 2)::float8`;

    console.log(`tdDefPct rows stored as 0 where the opponent went 0% on takedowns: ${broken}`);
    console.log(`tdDefPct rows that disagree with 1 - opponent tdPct (should match above): ${mismatched}`);

    if (!apply) {
        console.log("Dry run, nothing written. Re-run with --apply to fix these rows and rebuild averages.");
        return;
    }

    const updated = await prisma.$executeRaw`
        UPDATE "PerGrapplingStats" g
        SET "tdDefPct" = 1
        FROM "PerFightStats" me
        JOIN "PerFightStats"     opp ON opp."ufcFightId" = me."ufcFightId" AND opp."ufcStatsId" <> me."ufcStatsId"
        JOIN "PerGrapplingStats" og ON og."id" = opp."perGrapplingStatsId"
        WHERE g."id" = me."perGrapplingStatsId"
          AND og."tdPct" = 0 AND g."tdDefPct" = 0`;
    console.log(`Updated ${updated} PerGrapplingStats rows to tdDefPct = 1.`);

    await rebuildAllAverages();
}
