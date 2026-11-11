import { parseEventDetails, parseFightStats, eventIdFromUrl, EventMeta, FightDetail } from "./event";
import { parsePerFightStats, FightStats } from "./stat";
import { PrismaClient } from "@prisma/client";
import { FighterClass, generateAlphabeticalUrlFighter, parseFighterDetails, processSingleFighterTott } from "./fighter";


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
    let skippedFighters = 0
    const batchSize = 5
    for (let i = 0; i < fighterDetails.length; i += batchSize) {
        const batch = fighterDetails.slice(i, i + batchSize)
        const results = await Promise.allSettled(batch.map(f => processSingleFighterTott(f[3])))
        const fighters = results.filter((r):
        r is PromiseFulfilledResult<FighterClass> => r.status === 'fulfilled').map(r => r.value)
        for (const r of results) {
            if (r.status === 'rejected') {
                console.warn(`Skipping fighter: ${r.reason}`)
                skippedFighters++
            }
        }
        await insertFightersIntoDB(fighters)
        console.log(`Inserted batch of ${fighters.length} fighters into the database.`)
        allFighters.push(...fighters)
        await new Promise(resolve => setTimeout(resolve, 1000))
    }
    console.log(`insertAllFighters summary: ${allFighters.length} upserted, ${skippedFighters} skipped (scrape failed)`)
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
// Returns the number of fights skipped (e.g. FK failure from a missing Fighter row).
//--------------------------------------------------------------------------------------------------
export async function insertFightsIntoDB(event: EventMeta, fights: FightDetail[]): Promise<number> {
    let skipped = 0;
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
            skipped++;
            continue;
        }
    }
    return skipped;
}
//----------------------------------------------------------------------------------------------------
// Top-level driver for insertFightsIntoDB: scrape the event listing, then for each event scrape its
// fights and insert them. Fights are only fetched for events actually processed.
//----------------------------------------------------------------------------------------------------
export async function insertAllFights() {
    const events = await parseEventDetails();
    const batchSize = 3;
    let skippedEvents = 0;
    let skippedFights = 0;
    for (let i = 0; i < events.length; i += batchSize) {
        const batch = events.slice(i, i + batchSize);
        const results = await Promise.allSettled(batch.map(event => parseFightStats(event.eventUrl)));
        // results[j] corresponds to batch[j] (allSettled preserves order) — keep the
        // index so each event's metadata stays paired with its own fights.
        let insertedCount = 0;
        for (let j = 0; j < results.length; j++) {
            const r = results[j];
            if (r.status === 'fulfilled') {
                skippedFights += await insertFightsIntoDB(batch[j], r.value);
                insertedCount++;
            } else {
                console.warn(`Skipping event ${batch[j].eventName} (${batch[j].eventUrl}): ${r.reason}`);
                skippedEvents++;
            }
        }
        console.log(`Inserted batch of ${insertedCount} events into the database.`);
        await new Promise(resolve => setTimeout(resolve, 1000));
    }
    console.log(`insertAllFights summary: ${skippedEvents} events skipped (scrape failed), ${skippedFights} fights skipped (DB insert failed)`);
}

//----------------------------------------------------------------------------------------------------
//insert all the per-fight stats for every fight in a specific event into the database
//----------------------------------------------------------------------------------------------------
// Both fighters' rows are written in one transaction so a failure on either (e.g. a
// missing Fighter row) can't leave the fight half-inserted with only one stats row.
// Returns false if the pair was skipped.
export async function insertPerFightStatsIntoDB(fighter1Stats: FightStats, fighter2Stats: FightStats): Promise<boolean> {
    try {
        await prisma.$transaction([
        prisma.perFightStats.upsert({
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
        }),
        prisma.perFightStats.upsert({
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
        }),
        ]);
        return true;
    } catch (err) {
        console.warn(`Skipping fight stats for fight ${fighter1Stats.fightId}: ${err instanceof Error ? err.message : err}`);
        return false;
    }
}


export async function insertAllPerFightStats (){
    const events = await parseEventDetails();
    const batchSize = 1;
    let skippedEvents = 0;
    let skippedPairs = 0;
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
                    if (!await insertPerFightStatsIntoDB(fighter1Stats, fighter2Stats)) skippedPairs++;
                }
                insertedCount++;
            } else {
                console.warn(`Skipping event ${batch[j].eventName} (${batch[j].eventUrl}): ${r.reason}`);
                skippedEvents++;
            }
        }
        console.log(`Inserted batch of ${insertedCount} events into the database.`);
        await new Promise(resolve => setTimeout(resolve, 1000));
    }
    console.log(`insertAllPerFightStats summary: ${skippedEvents} events skipped (scrape failed), ${skippedPairs} fights' stats skipped (DB insert failed)`);
}

//----------------------------------------------------------------------------------
// Scrapes each fighter's profile and upserts it. One failure doesn't stop the rest.
// Returns the ufcStatsIds whose scrape or insert failed.
//----------------------------------------------------------------------------------
async function scrapeAndUpsertFighters(ufcStatsIds: string[]): Promise<string[]> {
    const failed: string[] = [];
    for (const ufcStatsId of new Set(ufcStatsIds)) {
        const url = `http://ufcstats.com/fighter-details/${ufcStatsId}`;
        try {
            const fighter = await processSingleFighterTott(url);
            await insertFightersIntoDB([fighter]);
        } catch (error) {
            console.warn(`Failed to process fighter ${ufcStatsId}:`, error);
            failed.push(ufcStatsId);
        }
    }
    return failed;
}

//----------------------------------------------------
// syncs the fightResult database table up to date
//----------------------------------------------------
// Walks events newest-first and stops at the first FULLY seeded event. An event that is
// only partially seeded (a fight skipped last run because its fighter's scrape failed) is
// re-processed instead of stopping the sync, so transient failures heal on the next run.
// Gaps below the first fully-seeded event aren't reached — use insertAllFights for those.
export async function syncNewFightsAndFighters(){
    const events = await parseEventDetails();
    const failedFighters: string[] = [];
    let skippedFights = 0;
    for (const event of events){
        const fights = await parseFightStats(event.eventUrl)
        if (fights.length === 0) continue;
        const seeded = await prisma.fightResults.findMany({
            where: { ufcFightId: { in: fights.map(f => f.fightId) } },
            select: { ufcFightId: true },
        });
        if (seeded.length === fights.length) {
            console.log(`Reached fully-seeded event "${event.eventName}" — stopping.`);
            break;   // everything below is older and already in the DB
        }
        const seededIds = new Set(seeded.map(s => s.ufcFightId));
        const missing = fights.filter(f => !seededIds.has(f.fightId));
        console.log(`Event "${event.eventName}": ${missing.length}/${fights.length} fights missing`);
        // Only scrape fighters for fights that still need inserting.
        failedFighters.push(...await scrapeAndUpsertFighters(missing.flatMap(f => [f.fighter1Id, f.fighter2Id])));
        skippedFights += await insertFightsIntoDB(event, fights);
    }
    console.log(`syncNewFightsAndFighters summary: ${failedFighters.length} fighter scrapes failed, ${skippedFights} fights skipped`);
    if (failedFighters.length > 0) console.log(`  failed fighter ids: ${failedFighters.join(', ')}`);
}

//---------------------------------------------------------
//syncs the perFightStats database table up to date
//---------------------------------------------------------
// Same stop rule as syncNewFightsAndFighters: stop at the first event whose fights all
// have both stats rows; partially-seeded events are re-processed (upserts are idempotent).
export async function syncNewPerFightStats() {
    const events = await parseEventDetails();
    let skippedPairs = 0;
    for (const event of events) {
        const pairs = await parsePerFightStats(event.eventUrl);
        if (pairs.length === 0) continue;
        const statsRows = await prisma.perFightStats.count({
            where: { ufcFightId: { in: pairs.map(([f1]) => f1.fightId) } },
        });
        if (statsRows === pairs.length * 2) {
            console.log(`Reached fully-seeded stats for "${event.eventName}" — stopping.`);
            break;
        }
        console.log(`Event "${event.eventName}": ${statsRows}/${pairs.length * 2} stats rows present`);
        for (const [fighter1Stats, fighter2Stats] of pairs) {
            if (!await insertPerFightStatsIntoDB(fighter1Stats, fighter2Stats)) skippedPairs++;
        }
    }
    console.log(`syncNewPerFightStats summary: ${skippedPairs} fights' stats skipped`);
}

//--------------------------------------------------------------------------------------------------
// Re-runs fighters -> fights -> stats for ONE event. Use it on a gap that syncAll can't reach
// (it stops at the first fully-seeded event) when a full seedAll would be overkill.
// All writes are upserts, so running it on a healthy event is harmless.
//--------------------------------------------------------------------------------------------------
export async function repairEvent(eventUrl: string) {
    const eventId = eventIdFromUrl(eventUrl);
    if (!eventId) throw new Error(`Not a ufcstats event URL: ${eventUrl}`);

    // EventMeta (name/date/location) only exists on the listing page, so look the event up there.
    const event = (await parseEventDetails()).find(e => eventIdFromUrl(e.eventUrl) === eventId);
    if (!event) throw new Error(`Event ${eventId} not found on the ufcstats completed-events listing`);
    console.log(`Repairing "${event.eventName}" (${event.date.toISOString().slice(0, 10)})`);

    // 1. Fighters: only the ones the FK needs that aren't in the table yet.
    const fights = await parseFightStats(event.eventUrl);
    const fighterIds = [...new Set(fights.flatMap(f => [f.fighter1Id, f.fighter2Id]))];
    const existing = await prisma.fighter.findMany({
        where: { ufcStatsId: { in: fighterIds } },
        select: { ufcStatsId: true },
    });
    const existingIds = new Set(existing.map(f => f.ufcStatsId));
    const missingFighters = fighterIds.filter(id => !existingIds.has(id));
    console.log(`  fighters: ${missingFighters.length}/${fighterIds.length} missing`);
    const failedFighters = await scrapeAndUpsertFighters(missingFighters);

    // 2. Fights
    const skippedFights = await insertFightsIntoDB(event, fights);

    // 3. Per-fight stats
    const pairs = await parsePerFightStats(event.eventUrl);
    let skippedPairs = 0;
    for (const [fighter1Stats, fighter2Stats] of pairs) {
        if (!await insertPerFightStatsIntoDB(fighter1Stats, fighter2Stats)) skippedPairs++;
    }

    // Report from the DB, not from what we attempted.
    const fightIds = fights.map(f => f.fightId);
    const fightsInDb = await prisma.fightResults.count({ where: { ufcFightId: { in: fightIds } } });
    const statsInDb = await prisma.perFightStats.count({ where: { ufcFightId: { in: fightIds } } });
    console.log(`repairEvent summary for "${event.eventName}":`);
    console.log(`  fights in DB: ${fightsInDb}/${fights.length} (${skippedFights} skipped)`);
    console.log(`  stats rows in DB: ${statsInDb}/${fights.length * 2} (${skippedPairs} fights' stats skipped)`);
    if (failedFighters.length > 0) console.log(`  failed fighter ids: ${failedFighters.join(', ')}`);
}
