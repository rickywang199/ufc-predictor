import * as pipeline from "./pipeline"
import { replayElo } from "../elo/compute_elo";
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
  },
  // Full rebuild from scratch. Order is forced by the foreign keys: fighters
  // before fights, both before stats. ELO runs last because the replay reads
  // fights AND per-fight stats — running it earlier would compute the
  // striking/grappling ratings from missing data without erroring.
  seedAll: async () => {
    await runners.insertAllFighters();
    await runners.insertAllFights();
    await runners.insertAllPerFightStats();
    await replayElo();
    console.log("Full seed complete: fighters -> fights -> stats -> elo");
  },
  // Incremental version of seedAll, for after a new event. Use this rather than
  // the individual sync runners, which leave ELO stale.
  syncAll: async () => {
    await runners.syncNewFightsAndFighters();
    await runners.syncNewPerFightStats();
    await replayElo();
    console.log("Sync complete: new fights, stats, and elo replayed");
  }
};

const run = runners[fn];

if (!run) {
  console.error(`Unknown function: ${fn}`);
  process.exit(1);
}

// The browser is reused across fetches, so close it once the runner finishes so the process exits.
run().finally(closeBrowser);
