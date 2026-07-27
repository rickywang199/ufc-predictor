import { fetchPage, closeBrowser } from "./utils";
import { parseFighterDetails, processSingleFighterTott } from "./fighter";
import { parseEventDetails, parseFightStats } from "./event";
import { parsePerFightFighterStats } from "./stat";
import { combineAllFighterStats, insertFightersIntoDB, insertFightsIntoDB, insertPerFightStatsIntoDB } from "./pipeline";
import { PerFightStats } from "@prisma/client";


// Reads the first CLI argument to determine which function to run
// Usage: npx tsx src/lib/scraper/test.ts <name>
// e.g.   npx tsx src/lib/scraper/test.ts stats
const fn = process.argv[2];

// Each key maps to a named runner function you can invoke from the CLI
const runners: Record<string, () => Promise<void>> = {
  // Fetches a page and dumps the raw HTML — useful for checking if fetchPage works
    fetchPage: async () => {
        const $ = await fetchPage('http://ufcstats.com/statistics/events/completed');
        console.log($.html());
    },

    eventDetails: async () => {
        const events = await parseEventDetails();
        console.log(events);
    },

    fightDetails: async () => {
        const fightDetails = await parseFightStats('http://ufcstats.com/event-details/bba678d312590087');
        console.log(fightDetails);
    },

  // Scrapes basic fighter details for all fighters starting with 'a'
    fighters: async () => {
        const results = await parseFighterDetails(['http://ufcstats.com/statistics/fighters?char=a&page=all']);
        console.log(results.slice(0, 10));
    },

  // Scrapes fighter tale-of-the-tape (physical stats) for the first 10 'a' fighters
    fighterTott: async () => {
        const results = await parseFighterDetails(['http://ufcstats.com/statistics/fighters?char=a&page=all']);
        for (const fighter of results.slice(0, 50)) {
            const tott = await processSingleFighterTott(fighter);
            console.log(tott);
        }
    },

  // Scrapes all completed events and logs how long it takes
    events: async () => {
        const url = "http://ufcstats.com/statistics/events/completed?page=all";
        console.time("parseEventDetails");
        console.log(await parseEventDetails(url));
        console.timeEnd("parseEventDetails");
    },

  // Scrapes per-fight stats for every fight in a specific event
    stats: async () => {
        console.log(await parsePerFightFighterStats('http://ufcstats.com/event-details/48544433372ecfa6'));
    },

    // Combines fighter stats for a single event by passing its URL directly, bypassing the full listing scrape
    combineStatsTestOne: async () => {
        console.log(await combineAllFighterStats(['http://ufcstats.com/event-details/48544433372ecfa6']));
    },

    combineStatsTestFew: async () => {
        console.log(await combineAllFighterStats([
            'http://ufcstats.com/event-details/48544433372ecfa6',
            'http://ufcstats.com/event-details/66766984842c13dc',
            'http://ufcstats.com/event-details/221b2a3070c7ce3e',
            'http://ufcstats.com/event-details/dab0e6cb8c932162',
            'http://ufcstats.com/event-details/a780d16cf7eed44d'
        ]));
    },
    
    combineStatsTestAll: async () => {
        console.log(await combineAllFighterStats());
    },

    insertFightersIntoDBTest: async () => {
        const fighterDetails = await parseFighterDetails(['http://ufcstats.com/statistics/fighters?char=a&page=all']);
        for (const fighter of fighterDetails.slice(0, 25)) {
            const fighterTott = await processSingleFighterTott(fighter);
            await insertFightersIntoDB([fighterTott]);
        }
        // console.log(fighterTott)
    },

    insertFightsIntoDBTest: async () => {
        const events = await parseEventDetails();
        for (const event of events.slice(0, 5)) {
            const fights = await parseFightStats(event.eventUrl);
            await insertFightsIntoDB(event, fights);
        }
    },

    insertPerFightStatsIntoDB: async() => {
        const events = await parseEventDetails();
        for (const event of events.slice (0, 3)) {
            const perFightStats = await parsePerFightFighterStats(event.eventUrl);
            for (const [fighter1stats, fighter2stats] of perFightStats){
                await insertPerFightStatsIntoDB(fighter1stats,fighter2stats);
            }
        }
    }

} 

const run = runners[fn];

// If the argument doesn't match any runner, list the available options and exit
if (!run) {
  console.error(`Unknown function "${fn}". Available: ${Object.keys(runners).join(', ')}`);
  process.exit(1);
}

// The browser is now reused across fetches, so close it once the runner finishes
// (and on error) so the process can exit cleanly.
run().finally(closeBrowser);
