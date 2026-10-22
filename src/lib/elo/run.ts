import {replayElo} from "./compute_elo";
import {calibrate} from "./calibrate";
import {predict} from "./predict";

const fn = process.argv[2];

const runners: Record<string, () => Promise<void>> = {
  replayElo: async () => {
    await replayElo();
    console.log("Elo ratings have been recalculated and updated in the database successfully.");
  },
  calibrate,
  predict,
};

const run = runners[fn];

if (!run) {
  console.error(`Unknown function: ${fn}`);
  process.exit(1);
}

run().then(() => process.exit(0)).catch((err) => {
  console.error("Error occurred while running the function:", err);
  process.exit(1);
});