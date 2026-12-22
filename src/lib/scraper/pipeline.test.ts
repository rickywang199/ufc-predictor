// Tests for the database writers and sync drivers, with the scrapers and Prisma replaced.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const db = vi.hoisted(() => ({
    fighter: { upsert: vi.fn() },
    fightResults: { upsert: vi.fn(), findUnique: vi.fn() },
    perFightStats: { upsert: vi.fn(), findUnique: vi.fn() },
}));

vi.mock("@prisma/client", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@prisma/client")>()),
    PrismaClient: class {
        constructor() {
            return db;
        }
    },
}));
vi.mock("./event", () => ({ parseEventDetails: vi.fn(), parseFightStats: vi.fn() }));
vi.mock("./stat", () => ({ parsePerFightStats: vi.fn() }));
vi.mock("./fighter", () => ({
    generateAlphabeticalUrlFighter: vi.fn(),
    parseFighterDetails: vi.fn(),
    processSingleFighterTott: vi.fn(),
}));

import { parseEventDetails, parseFightStats, type EventMeta, type FightDetail } from "./event";
import { parsePerFightStats, type FightStats } from "./stat";
import { processSingleFighterTott, type FighterClass } from "./fighter";
import {
    insertAllFights,
    insertFightersIntoDB,
    insertFightsIntoDB,
    syncNewFightsAndFighters,
    syncNewPerFightStats,
} from "./pipeline";

const fighter = (over: Partial<FighterClass> = {}): FighterClass => ({
    fighterName: "Alice Alpha", fighterRecord: "Record: 10-2-1", fighterHeight: `5' 11"`,
    fighterWeight: 155, fighterReach: 72, fighterStance: "Orthodox",
    fighterDateOfBirth: new Date("1990-04-26"), fighterURL: "http://ufcstats.com/fighter-details/aaa",
    ...over,
});
const event = (id: string): EventMeta => ({
    eventName: `Event ${id}`, eventUrl: `url-${id}`, date: new Date("2026-12-12"), location: `Location ${id}`,
});
const fight = (id: string): FightDetail => ({
    fightName: "Alice Alpha vs. Bea Bravo", fightUrl: `u/${id}`, fightId: id,
    fighter1Id: "aaa", fighter2Id: "bbb", fighter1Result: "WON", fighter2Result: "LOST",
    fightWeightClass: "Lightweight Bout", methodOfVictory: "KO/TKO", fightDescription: null,
    roundsLasted: 1, roundsScheduled: 3,
});

beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe("insertFightersIntoDB", () => {
    async function saved(over: Partial<FighterClass>) {
        await insertFightersIntoDB([fighter(over)]);
        return db.fighter.upsert.mock.calls[0][0];
    }

    it("keys on the ufcstats id and writes the same values on create and update", async () => {
        const { where, create, update } = await saved({});
        const values = {
            fighterFirstName: "Alice", fighterLastName: "Alpha",
            winRecord: 10, lossRecord: 2, drawRecord: 1, noContestRecord: 0,
            fighterHeight: 71, fighterWeight: 155, fighterArmReach: 72,
            fighterStance: "Orthodox", fighterDOB: new Date("1990-04-26"),
        };
        expect(where).toEqual({ ufcStatsId: "aaa" });
        expect(update).toEqual(values);
        expect(create).toEqual({ ufcStatsId: "aaa", ...values });
    });

    it.each([
        ["Rongzhu", "", "Rongzhu"],
        ["Rafael Dos Anjos", "Rafael", "Dos Anjos"],
        ["  Jon   Jones ", "Jon", "Jones"],
    ])("splits the name %j into %j and %j", async (fighterName, first, last) => {
        const { create } = await saved({ fighterName });
        expect([create.fighterFirstName, create.fighterLastName]).toEqual([first, last]);
    });

    it.each([
        ["Record: 28-1-0 (1 NC)", 28, 1, 0, 1],
        ["Record: 15-7-2 (3 NC)", 15, 7, 2, 3],
        ["Record: 0-0-0", 0, 0, 0, 0],
    ])("reads the record %j", async (fighterRecord, wins, losses, draws, noContests) => {
        const { create } = await saved({ fighterRecord });
        expect(create).toMatchObject({
            winRecord: wins, lossRecord: losses, drawRecord: draws, noContestRecord: noContests,
        });
    });
});

describe("insertFightsIntoDB", () => {
    it("carries on after a fight that references an unknown fighter", async () => {
        db.fightResults.upsert.mockRejectedValueOnce(new Error("Foreign key constraint violated"));
        await insertFightsIntoDB(event("e1"), [fight("f1"), fight("f2")]);
        expect(db.fightResults.upsert.mock.calls.map(([a]) => a.where.ufcFightId)).toEqual(["f1", "f2"]);
    });
});

describe("insertAllFights", () => {
    it("skips an event that fails to scrape without shifting the others' metadata", async () => {
        vi.mocked(parseEventDetails).mockResolvedValue([event("e2"), event("e1")]);
        vi.mocked(parseFightStats).mockImplementation(async (url) => {
            if (url === "url-e2") throw new Error("timeout");
            return [fight("f1")];
        });
        await Promise.all([insertAllFights(), vi.runAllTimersAsync()]);
        expect(db.fightResults.upsert).toHaveBeenCalledTimes(1);
        expect(db.fightResults.upsert.mock.calls[0][0].create).toMatchObject({
            ufcFightId: "f1", eventName: "Event e1", eventURL: "url-e1", eventLocation: "Location e1",
        });
    });
});

// The site lists newest first: e3 and e2 are new, e1 is already in the database.
describe("syncNewFightsAndFighters", () => {
    let stored: Set<string>;

    beforeEach(() => {
        stored = new Set(["f-e1"]);
        db.fightResults.findUnique.mockImplementation(async ({ where }) =>
            stored.has(where.ufcFightId) ? { ufcFightId: where.ufcFightId } : null);
        db.fightResults.upsert.mockImplementation(async ({ where }) => {
            stored.add(where.ufcFightId);
        });
        vi.mocked(parseEventDetails).mockResolvedValue([event("e3"), event("e2"), event("e1")]);
        vi.mocked(parseFightStats).mockImplementation(async (url) => [fight(url.replace("url-", "f-"))]);
        vi.mocked(processSingleFighterTott).mockImplementation(async (url) => fighter({ fighterURL: url }));
    });

    it("adds every new event and refreshes both fighters of each fight", async () => {
        await syncNewFightsAndFighters();
        expect([...stored].sort()).toEqual(["f-e1", "f-e2", "f-e3"]);
        expect(db.fighter.upsert.mock.calls.map(([a]) => a.where.ufcStatsId)).toEqual(["aaa", "bbb", "aaa", "bbb"]);
    });

    it("writes nothing when the newest event is already stored", async () => {
        stored.add("f-e3").add("f-e2");
        await syncNewFightsAndFighters();
        expect(db.fightResults.upsert).not.toHaveBeenCalled();
    });

    it("still saves the fight when a fighter page fails to scrape", async () => {
        vi.mocked(processSingleFighterTott).mockRejectedValue(new Error("timeout"));
        await syncNewFightsAndFighters();
        expect(stored).toContain("f-e3");
    });

    // KNOWN BUG: events are saved newest first and the sync stops at the first stored one, so a
    // crash between two new events loses the older one for good. Remove `.fails` once fixed.
    it.fails("recovers every event when re-run after a crash part way through", async () => {
        vi.mocked(parseFightStats)
            .mockImplementationOnce(async () => [fight("f-e3")])
            .mockImplementationOnce(async () => { throw new Error("timeout"); });
        await syncNewFightsAndFighters().catch(() => {});
        await syncNewFightsAndFighters();
        expect([...stored].sort()).toEqual(["f-e1", "f-e2", "f-e3"]);
    });
});

describe("syncNewPerFightStats", () => {
    let stored: Set<string>;
    const pair = (fightId: string) =>
        ["aaa", "bbb"].map((fighterId) => ({
            fighterName: fighterId, fighterId, fightId, strikingStats: {}, grapplingStats: {},
        })) as unknown as [FightStats, FightStats];

    beforeEach(() => {
        stored = new Set(["f-e1/aaa", "f-e1/bbb"]);
        const key = (where: { ufcStatsId_ufcFightId: { ufcStatsId: string; ufcFightId: string } }) =>
            `${where.ufcStatsId_ufcFightId.ufcFightId}/${where.ufcStatsId_ufcFightId.ufcStatsId}`;
        db.perFightStats.findUnique.mockImplementation(async ({ where }) => (stored.has(key(where)) ? {} : null));
        db.perFightStats.upsert.mockImplementation(async ({ where }) => {
            stored.add(key(where));
        });
        vi.mocked(parseEventDetails).mockResolvedValue([event("e3"), event("e2"), event("e1")]);
        vi.mocked(parsePerFightStats).mockImplementation(async (url) => [pair(url.replace("url-", "f-"))]);
    });

    const ALL = ["f-e1/aaa", "f-e1/bbb", "f-e2/aaa", "f-e2/bbb", "f-e3/aaa", "f-e3/bbb"];

    it("stores both fighters' stats for every new event", async () => {
        await syncNewPerFightStats();
        expect([...stored].sort()).toEqual(ALL);
    });

    // KNOWN BUG: same gap as syncNewFightsAndFighters. Remove `.fails` once fixed.
    it.fails("recovers every event when re-run after a crash part way through", async () => {
        vi.mocked(parsePerFightStats)
            .mockImplementationOnce(async () => [pair("f-e3")])
            .mockImplementationOnce(async () => { throw new Error("timeout"); });
        await syncNewPerFightStats().catch(() => {});
        await syncNewPerFightStats();
        expect([...stored].sort()).toEqual(ALL);
    });
});
