import { parseEventDetails, parseFightStats, EventDetail } from "./event";
import { parseFighterStats, FightStats } from "./stat";
import { PrismaClient } from "@prisma/client";
import { FighterClass, generateAlphabeticalUrlFighter, parseFighterDetails, processSingleFighterTott } from "./fighter";


const prisma = new PrismaClient();

//  1. Scrape + insert fighters
//   - Use parseFightDetails + parseFighterTott to get fighter info
//   - Insert into Fighter table
//   - This has to come first since everything else FK references Fighter

//   2. Scrape + insert events + fight results
//   - Use parseEventDetails to get event/fight data
//   - Insert into FightResults (links fighter1Id + fighter2Id → needs fighters from step 1)

//   3. Scrape + insert per-fight stats
//   - Use parseFighterStats to get raw fight stats
//   - Insert PerStrikingStats + PerGrapplingStats first (no FK dependencies)
//   - Then insert PerFightStats linking them to Fighter + FightResults

//   4. Compute + insert averages
//   - Query all PerFightStats for each fighter
//   - Compute averages
//   - Insert AvgStrikingStats + AvgGrapplingStats first, then AvgFighterStats


//inserting fighters into the database
//will use parseFighterDetials and ParseFighterTott to get the fighter details and then insert them into the database
//insert them into the fighter Table and use the UFCStats profile URL as the stable key



//inserting all fighters into the database
export async function insertFightersIntoDB(fighters: FighterClass[]) {
    for (const fighter of fighters) {
        const [firstName, lastName] = fighter.fighterName.split(' ');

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


export async function insertAllFighters(){
    const listOfAlphabeticalUrls = generateAlphabeticalUrlFighter()
    const fighterDetails = await parseFighterDetails(listOfAlphabeticalUrls)
    const allFighters: FighterClass[] = []
    const batchSize = 5

    for (let i = 0; i < fighterDetails.length; i += batchSize) {
        const batch = fighterDetails.slice(i, i + batchSize)
        const results = await Promise.allSettled(batch.map(f => processSingleFighterTott(f)))
        const fighters = results
            .filter((r): r is PromiseFulfilledResult<FighterClass> => r.status === 'fulfilled')
            .map(r => r.value)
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




// eventUrls: optional list of specific event URLs to process directly, skipping the listing page scrape.
// If omitted, scrapes all completed events from the listing page.
export async function combineAllFighterStats(eventUrls?: string[]): Promise<Map<string, FightStats[]>>{

    const fighterStatsMap: Map<string, FightStats[]> = new Map();

    // If specific event URLs are provided, wrap them in the EventDetail shape directly.
    // Otherwise, scrape the full listing page to get all events.
    const events = eventUrls ? eventUrls.map(url => ({ eventUrl: url })) : await parseEventDetails()
    for (const event of events){
        const fightDetails = await parseFighterStats(event.eventUrl)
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


// Inserts all fight results for a given list of events into the database.
// calls parseEventDetails to get the event and fight data, then inserts into FightResults table, linking fighter1Id and fighter2Id to the Fighter table.
export async function insertFightsIntoDB(eventDetails: EventDetail[]) {
    // eventDetail : [eventName, eventUrl, date, location, fightDetails]
    for (const event of eventDetails) {
        //fightDetails: [fightName, fightId, fighter1Result, fighter2Result, 
        // fightWeightClass, methodOfVictory, roundsLasted, roundsScheduled]
        for (const fight of event.fightDetails) {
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
            const roundsLasted = fight.roundsLasted;
            const roundsScheduled = fight.roundsScheduled;

            console.log(`Inserting fight: ${fightBout}, ID: ${ufcFightId}`);
            
            await prisma.fightResults.upsert({
                where: { ufcFightId: ufcFightId },
                update: {
                    fighter1Id: fighter1Id,
                    fighter2Id: fighter2Id,
                    fighterStatus1: fighter1Status,
                    fighterStatus2: fighter2Status,
                    eventName: eventName,
                    eventURL: eventUrl,
                    eventLocation: eventLocation,
                    fightBout: fightBout,
                    fightDate: fightDate,
                    fightWeightClass: fightWeightClass,
                    methodOfVictory: methodOfVictory,
                    roundsLasted: roundsLasted,
                    roundsScheduled: roundsScheduled
                },
                create: {
                    ufcFightId: ufcFightId,
                    fighter1Id: fighter1Id,
                    fighter2Id: fighter2Id,
                    fighterStatus1: fighter1Status,
                    fighterStatus2: fighter2Status,
                    eventName: eventName,
                    eventURL: eventUrl,
                    eventLocation: eventLocation,
                    fightBout: fightBout,
                    fightDate: fightDate,
                    fightWeightClass: fightWeightClass,
                    methodOfVictory: methodOfVictory,
                    roundsLasted: roundsLasted,
                    roundsScheduled: roundsScheduled
                }
            });
        }
    }


}