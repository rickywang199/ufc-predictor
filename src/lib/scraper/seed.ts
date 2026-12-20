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
  rebuildAllAverages: async () => {
    await pipeline.rebuildAllAverages();
    console.log("Avg fighter/striking/grappling stats rebuilt")
  },
  // One-off fix for tdDefPct stored as 0 on perfect-defense fights. Dry run unless --apply is passed.
  backfillTdDefPct: async () => {
    await pipeline.backfillTdDefPct(process.argv.includes("--apply"));
  },
  // Full rebuild from scratch. Order is forced by the foreign keys: fighters
  // before fights, both before stats. Averages and elo both read per-fight
  // stats, so they run after it; elo last since the replay reads fights and
  // per-fight stats to write the pre-fight ratings.
  seedAll: async () => {
    await runners.insertAllFighters();
    await runners.insertAllFights();
    await runners.insertAllPerFightStats();
    await runners.rebuildAllAverages();
    await replayElo();
    console.log("Full seed complete: fighters -> fights -> stats -> averages -> elo");
  },
  // Incremental version of seedAll, for after a new event. Averages are a
  // full rebuild (cheap: one read, three bulk inserts), same as the elo replay.
  syncAll: async () => {
    await runners.syncNewFightsAndFighters();
    await runners.syncNewPerFightStats();
    await runners.rebuildAllAverages();
    await replayElo();
    console.log("Sync complete: new fights, stats, averages, and elo replayed");
  }
};

const run = runners[fn];

if (!run) {
  console.error(`Unknown function: ${fn}`);
  process.exit(1);
}

// The browser is reused across fetches, so close it once the runner finishes so the process exits.
run().finally(closeBrowser);
