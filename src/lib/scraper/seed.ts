import { insertAllFighters } from "./pipeline";

const fn = process.argv[2];

const runners: Record<string, () => Promise<void>> = {
  insertAllFighters: async () => {
        await insertAllFighters();
        console.log("All fighters inserted into the database successfully.");
  },
};

const run = runners[fn];

if (!run) {
  console.error(`Unknown function: ${fn}`);
  process.exit(1);
}

run();
