// Offline tests for the ufcstats parsers: only the network fetch is replaced.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as cheerio from "cheerio";
import { eventPage, fightPage, fighterPage, listingPage, type StatColumns } from "./fixtures";

const pages = vi.hoisted(() => new Map<string, string>());

vi.mock("./utils", async (importOriginal) => ({
    ...(await importOriginal<typeof import("./utils")>()),
    fetchPage: async (url: string) => {
        const html = pages.get(url);
        if (html === undefined) throw new Error(`unexpected fetch: ${url}`);
        return cheerio.load(html);
    },
}));

import { parseEventDetails, parseFightStats } from "./event";
import { parsePerFightStats } from "./stat";
import { generateAlphabeticalUrlFighter, parseFighterDetails, processSingleFighterTott } from "./fighter";
import { absoluteUrl } from "./utils";

const LISTING = "http://ufcstats.com/statistics/events/completed?page=all";
const EVENT = "http://ufcstats.com/event-details/evt";
const fightUrl = (id: string) => `https://www.ufcstats.com/fight-details/${id}`;

beforeEach(() => {
    pages.clear();
    vi.useFakeTimers({ toFake: ["setTimeout"] }); // parseFightStats sleeps 1s per fight
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

async function scrapeFights() {
    const [result] = await Promise.all([parseFightStats(EVENT), vi.runAllTimersAsync()]);
    return result;
}

describe("absoluteUrl", () => {
    it("resolves relative links against ufcstats", () => {
        expect(absoluteUrl("/event-details/abc")).toBe("https://www.ufcstats.com/event-details/abc");
    });

    it("leaves absolute links alone", () => {
        expect(absoluteUrl("http://ufcstats.com/event-details/abc")).toBe("http://ufcstats.com/event-details/abc");
    });
});

describe("parseEventDetails", () => {
    const upcoming = { id: "next", name: "Upcoming Card", date: "January 16, 2027", location: "Dallas, Texas, USA" };
    const completed = [
        { id: "e2", name: "UFC 335", date: "December 12, 2026", location: "Las Vegas, Nevada, USA" },
        { id: "e1", name: "UFC 334", date: "November 21, 2026", location: "Riyadh, Riyadh, Saudi Arabia" },
    ];
    const want = [
        { eventName: "UFC 335", eventUrl: "https://www.ufcstats.com/event-details/e2", date: new Date("December 12, 2026"), location: "Las Vegas, Nevada, USA" },
        { eventName: "UFC 334", eventUrl: "https://www.ufcstats.com/event-details/e1", date: new Date("November 21, 2026"), location: "Riyadh, Riyadh, Saudi Arabia" },
    ];

    it("drops the upcoming event and keeps each completed event with its own date and location", async () => {
        pages.set(LISTING, listingPage({ upcoming, completed }));
        expect(await parseEventDetails()).toEqual(want);
    });

    // KNOWN BUG: slice(1) assumes an upcoming event is always listed. Remove `.fails` once fixed.
    it.fails("keeps dates aligned when no upcoming event is listed", async () => {
        pages.set(LISTING, listingPage({ completed }));
        expect(await parseEventDetails()).toEqual(want);
    });
});

describe("parseFightStats", () => {
    it("reads every field of a fight", async () => {
        pages.set(EVENT, eventPage(["f1"]));
        pages.set(fightUrl("f1"), fightPage({
            weightClass: "Middleweight Bout", method: "KO/TKO", round: "1",
            timeFormat: "5 Rnd (5-5-5-5-5)", details: "Kick to Head At Distance",
        }));
        expect(await scrapeFights()).toEqual([{
            fightName: "Alice Alpha vs. Bea Bravo",
            fighter1Id: "aaa",
            fighter2Id: "bbb",
            fightUrl: "https://www.ufcstats.com/fight-details/f1",
            fightId: "f1",
            fighter1Result: "WON",
            fighter2Result: "LOST",
            fightWeightClass: "Middleweight Bout",
            methodOfVictory: "KO/TKO",
            fightDescription: "Kick to Head At Distance",
            roundsLasted: 1,
            roundsScheduled: 5,
        }]);
    });

    it.each([
        ["W", "L", "WON", "LOST"],
        ["L", "W", "LOST", "WON"],
        ["D", "D", "DRAW", "DRAW"],
        ["NC", "NC", "NO_CONTEST", "NO_CONTEST"],
    ])("maps statuses %s/%s to %s/%s", async (s1, s2, want1, want2) => {
        pages.set(EVENT, eventPage(["f1"]));
        pages.set(fightUrl("f1"), fightPage({
            fighters: [{ id: "aaa", name: "A", status: s1 }, { id: "bbb", name: "B", status: s2 }],
        }));
        const [fight] = await scrapeFights();
        expect([fight.fighter1Result, fight.fighter2Result]).toEqual([want1, want2]);
    });

    it("stores blank details and unlimited-round formats as null", async () => {
        pages.set(EVENT, eventPage(["f1"]));
        pages.set(fightUrl("f1"), fightPage({ details: "", timeFormat: "No Time Limit" }));
        const [fight] = await scrapeFights();
        expect(fight.fightDescription).toBeNull();
        expect(fight.roundsScheduled).toBeNull();
    });

    it.each([
        ["a fighter link", (html: string) => html.replace(/<a href="\/fighter-details\/bbb".*?<\/a>/, "")],
        ["a result", (html: string) => html.replace('<i class="b-fight-details__person-status">L</i>', "")],
    ])("skips a fight page missing %s and keeps the rest of the card", async (_, breakPage) => {
        pages.set(EVENT, eventPage(["broken", "good"]));
        pages.set(fightUrl("broken"), breakPage(fightPage()));
        pages.set(fightUrl("good"), fightPage());
        expect((await scrapeFights()).map((f) => f.fightId)).toEqual(["good"]);
    });

    it("still reads the old event page markup", async () => {
        pages.set(EVENT, eventPage(["f1"], "old"));
        pages.set("http://www.ufcstats.com/fight-details/f1", fightPage());
        expect((await scrapeFights()).map((f) => f.fightId)).toEqual(["f1"]);
    });
});

describe("parsePerFightStats", () => {
    // Every value differs, so a swapped column or fighter shows up.
    const totals: StatColumns = {
        "Fighter": ["Alice Alpha", "Bea Bravo"],
        "KD": ["1", "2"],
        "Sig. str.": ["30 of 50", "40 of 80"],
        "Sig. str. %": ["60%", "50%"],
        "Total str.": ["35 of 60", "45 of 90"],
        "Td": ["3 of 4", "5 of 20"],
        "Td %": ["75%", "25%"],
        "Sub. att": ["6", "7"],
        "Rev.": ["8", "9"],
        "Ctrl": ["2:05", "10:30"],
    };
    const strikes: StatColumns = {
        "Fighter": ["Alice Alpha", "Bea Bravo"],
        "Sig. str": ["30 of 50", "40 of 80"],
        "Sig. str. %": ["60%", "50%"],
        "Head": ["11 of 20", "21 of 40"],
        "Body": ["12 of 20", "13 of 20"],
        "Leg": ["7 of 10", "6 of 20"],
        "Distance": ["14 of 25", "24 of 50"],
        "Clinch": ["15 of 20", "10 of 20"],
        "Ground": ["1 of 5", "4 of 10"],
    };
    const card = (tables: StatColumns[]) => {
        pages.set(EVENT, eventPage(["f1"]));
        pages.set(fightUrl("f1"), fightPage({ tables }));
        return parsePerFightStats(EVENT);
    };

    it("gives each fighter their own offence and the opponent's as defence", async () => {
        const [[alice, bea]] = await card([totals, strikes]);
        expect(alice).toEqual({
            fighterName: "Alice Alpha", fighterId: "aaa", fightId: "f1",
            strikingStats: {
                kd: 1, sigStr: 30, sigStrPct: 0.6, totalStr: 35,
                headStr: 11, bodyStr: 12, legStr: 7, distanceStr: 14, clinchStr: 15, groundStr: 1,
                sigStrAbs: 40, sigStrAbsorbedPct: 0.5, headAbs: 21, bodyAbs: 13, legAbs: 6, kdReceived: 2,
            },
            grapplingStats: {
                td: 3, tdPct: 0.75, subAtt: 6, reversals: 8, controlTimeSec: 125,
                tdAbsorbed: 5, tdDefPct: 0.75, subAttReceived: 7, reversalsGiven: 9, timeControlled: 630,
            },
        });
        expect(bea).toEqual({
            fighterName: "Bea Bravo", fighterId: "bbb", fightId: "f1",
            strikingStats: {
                kd: 2, sigStr: 40, sigStrPct: 0.5, totalStr: 45,
                headStr: 21, bodyStr: 13, legStr: 6, distanceStr: 24, clinchStr: 10, groundStr: 4,
                sigStrAbs: 30, sigStrAbsorbedPct: 0.6, headAbs: 11, bodyAbs: 12, legAbs: 7, kdReceived: 1,
            },
            grapplingStats: {
                td: 5, tdPct: 0.25, subAtt: 7, reversals: 9, controlTimeSec: 630,
                tdAbsorbed: 3, tdDefPct: 0.25, subAttReceived: 6, reversalsGiven: 8, timeControlled: 125,
            },
        });
    });

    it("reads '--' as null for percentages and 0 for control time", async () => {
        const [[alice, bea]] = await card([
            { ...totals, "Td": ["0 of 0", "0 of 3"], "Td %": ["--", "0%"], "Ctrl": ["--", "--"] },
            strikes,
        ]);
        expect(alice.grapplingStats).toMatchObject({ tdPct: null, tdDefPct: 1, controlTimeSec: 0 });
        // Alice never shot, so Bea has no takedown defence to measure: null, not 100%.
        expect(bea.grapplingStats).toMatchObject({ tdPct: 0, tdDefPct: null });
    });

    it("skips fights with no stat table", async () => {
        pages.set(EVENT, eventPage(["old", "f1"]));
        pages.set(fightUrl("old"), fightPage());
        pages.set(fightUrl("f1"), fightPage({ tables: [totals, strikes] }));
        const result = await parsePerFightStats(EVENT);
        expect(result.map(([f]) => f.fightId)).toEqual(["f1"]);
    });

    it("throws instead of misaligning columns when a page is only partly loaded", async () => {
        pages.set(EVENT, eventPage(["f1"]));
        const html = fightPage({ tables: [totals, strikes] });
        pages.set(fightUrl("f1"), html.replace('<p class="b-fight-details__table-text">4 of 10</p>', ""));
        await expect(parsePerFightStats(EVENT)).rejects.toThrow("Expected 38 stat values, got 37");
    });
});

describe("fighter pages", () => {
    const URL_ = "http://ufcstats.com/fighter-details/aaa";

    it("builds one listing url per letter", () => {
        const urls = generateAlphabeticalUrlFighter();
        expect(urls).toHaveLength(26);
        expect(urls[0]).toBe("http://ufcstats.com/statistics/fighters?char=a&page=all");
        expect(urls[25]).toBe("http://ufcstats.com/statistics/fighters?char=z&page=all");
    });

    it("groups the three listing links per fighter, including blank nicknames", async () => {
        const link = (id: string, text: string) =>
            `<td><a href="/fighter-details/${id}" class="b-link b-link_style_black">${text}</a></td>`;
        pages.set("list", `<table>
            <tr>${link("aaa", "Alice")}${link("aaa", "Alpha")}${link("aaa", "")}</tr>
            <tr>${link("bbb", "Bea")}${link("bbb", "Bravo")}${link("bbb", "The Bee")}</tr></table>`);
        expect(await parseFighterDetails(["list"])).toEqual([
            ["Alice", "Alpha", "", "https://www.ufcstats.com/fighter-details/aaa"],
            ["Bea", "Bravo", "The Bee", "https://www.ufcstats.com/fighter-details/bbb"],
        ]);
    });

    it("reads the tale of the tape", async () => {
        pages.set(URL_, fighterPage());
        expect(await processSingleFighterTott(URL_)).toEqual({
            fighterName: "Alice Alpha",
            fighterRecord: "Record: 10-2-1",
            fighterHeight: `5' 11"`,
            fighterWeight: 155,
            fighterReach: 72,
            fighterStance: "Orthodox",
            fighterDateOfBirth: new Date("Apr 26, 1990"),
            fighterURL: URL_,
        });
    });

    it("stores missing weight, reach, stance and birth date as null", async () => {
        pages.set(URL_, fighterPage({ weight: "--", reach: "--", stance: "", dob: "--" }));
        expect(await processSingleFighterTott(URL_)).toMatchObject({
            fighterWeight: null, fighterReach: null, fighterStance: null, fighterDateOfBirth: null,
        });
    });
});
