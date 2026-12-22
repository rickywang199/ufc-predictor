import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests that scrape the real ufcstats.com. Slow, and they fail when the site is down.
const LIVE = ["src/lib/scraper/event.test.ts", "src/lib/scraper/stat.test.ts"];

export default defineConfig({
    resolve: {
        alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    },
    test: {
        projects: [
            {
                extends: true,
                test: { name: "unit", include: ["src/**/*.test.ts"], exclude: LIVE },
            },
            {
                extends: true,
                test: { name: "live", include: LIVE, testTimeout: 60_000 },
            },
        ],
    },
});
