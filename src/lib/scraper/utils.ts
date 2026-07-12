import { CheerioAPI } from 'cheerio';
import * as cheerio from 'cheerio';
import { chromium } from 'playwright';

export async function fetchPage(url: string): Promise<CheerioAPI>{
    const browser = await chromium.launch()
    const page = await browser.newPage()
    await page.goto(url, { waitUntil: 'networkidle' })
    const html = await page.content()
    await browser.close()
    const $ = cheerio.load(html)
    return $
}



// export async function fetch
