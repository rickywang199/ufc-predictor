import { insertAllFighters, insertAllFights, syncNewFights } from "./pipeline";
import { closeBrowser } from "./utils";

const fn = process.argv[2];

const runners: Record<string, () => Promise<void>> = {
  insertAllFighters: async () => {
        await insertAllFighters();
        console.log("All fighters inserted into the database successfully.");
  },
  insertAllFights: async () => {
        await insertAllFights();
        console.log("All fights inserted into the database successfully.");
  },
  syncNewFights: async () => {
    await syncNewFights();
    console.log("FightResult table is now up-to-date")
  }
};

const run = runners[fn];

if (!run) {
  console.error(`Unknown function: ${fn}`);
  process.exit(1);
}

// The browser is reused across fetches, so close it once the runner finishes so the process exits.
run().finally(closeBrowser);
