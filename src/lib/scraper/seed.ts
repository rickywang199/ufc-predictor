import * as pipeline from "./pipeline"
import { replayElo } from "../elo/compute_elo";
import { closeBrowser } from "./utils";
import { verifyDatabase } from "./verify";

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
  // Read-only integrity check. Exits non-zero if any issue is found.
  verify: async () => {
    const issues = await verifyDatabase();
    if (issues > 0) {
      console.error(`Integrity check found ${issues} issue(s).`);
      process.exitCode = 1;
    } else {
      console.log("Integrity check passed.");
    }
  },
  // Targeted repair for one event: npm run seed -- repairEvent <ufcstats event URL>
  // Replays Elo afterwards since inserted fights change everyone's ratings downstream.
  repairEvent: async () => {
    const url = process.argv[3];
    if (!url) throw new Error("Usage: npm run seed -- repairEvent <ufcstats event URL>");
    await pipeline.repairEvent(url);
    await replayElo();
    await runners.verify();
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
    await runners.verify();
  },
  // Incremental version of seedAll, for after a new event. Use this rather than
  // the individual sync runners, which leave ELO stale.
  syncAll: async () => {
    await runners.syncNewFightsAndFighters();
    await runners.syncNewPerFightStats();
    await replayElo();
    console.log("Sync complete: new fights, stats, and elo replayed");
    await runners.verify();
  }
};

const run = runners[fn];

if (!run) {
  console.error(`Unknown function: ${fn}`);
  process.exit(1);
}

// The browser is reused across fetches, so close it once the runner finishes so the process exits.
run().finally(closeBrowser);
