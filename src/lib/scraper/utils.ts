import { CheerioAPI } from 'cheerio';
import * as cheerio from 'cheerio';
import { chromium, Browser } from 'playwright';

export const UFCSTATS_BASE = "https://www.ufcstats.com";

// ufcstats now emits relative links ("/event-details/..."); resolve them so page.goto gets a full URL.
// Already-absolute URLs pass through unchanged.
export function absoluteUrl(href: string): string {
    return new URL(href, UFCSTATS_BASE).href;
}

// Reuse a single browser across all fetches instead of relaunching Chromium per page.
let browser: Browser | null = null;

async function getBrowser(): Promise<Browser> {
    if (!browser) browser = await chromium.launch();
    return browser;
}

// ufcstats serves a JS "Loading…" shell that injects the real content after load.
// Pass waitForSelector to block until the specific content element exists; otherwise
// fall back to waiting for the network to go idle.
export async function fetchPage(url: string, waitForSelector?: string): Promise<CheerioAPI> {
    const b = await getBrowser();
    const page = await b.newPage();

    // We only parse HTML — abort images/fonts/media/css so pages load faster.
    await page.route('**/*', (route) => {
        const type = route.request().resourceType();
        if (type === 'image' || type === 'font' || type === 'media' || type === 'stylesheet') {
            return route.abort();
        }
        return route.continue();
    });

    try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
        if (waitForSelector) {
            await page.waitForSelector(waitForSelector, { timeout: 60000 });
            // The page streams in after a JS reload: the first match can appear long before the
            // rest of the list, so wait for the full document before reading it.
            await page.waitForLoadState('load', { timeout: 60000 });
        } else {
            // Ads/trackers can keep connections open, so don't let a missed idle abort the fetch.
            await page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {});
        }
        const html = await page.content();
        return cheerio.load(html);
    } finally {
        await page.close(); // close the page but keep the browser alive for reuse
    }
}

// Call at the end of a scraping run so the process can exit cleanly.
export async function closeBrowser(): Promise<void> {
    if (browser) {
        await browser.close();
        browser = null;
    }
}
