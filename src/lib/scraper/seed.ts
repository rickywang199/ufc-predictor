import * as pipeline from "./pipeline"
import { closeBrowser } from "./utils";

const fn = process.argv[2];

const runners: Record<string, () => Promise<void>> = {
  insertAllFighters: async () => {
        await pipeline.insertAllFighters();
        console.log("All fighters inserted into the database successfully.");
  },
  insertAllFights: async () => {
        await pipeline.insertAllFights();
        console.log("All fights inserted into the database successfully.");
  },
  insertAllPerFightStats: async () => {
    await pipeline.insertAllPerFightStats();
    console.log("All Per Fight Stats have been inserted into the database successfully")
  },
  syncNewFightsAndFighters: async () => {
    await pipeline.syncNewFightsAndFighters();
    console.log("FightResult table and Fighter table is now up to date")
  },
  syncNewPerFightStats: async () => {
    await pipeline.syncNewPerFightStats();
    console.log("PerFightStats table are now up to date")
  }

};

const run = runners[fn];

if (!run) {
  console.error(`Unknown function: ${fn}`);
  process.exit(1);
}

// The browser is reused across fetches, so close it once the runner finishes so the process exits.
run().finally(closeBrowser);
