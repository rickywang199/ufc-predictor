import { describe, it, expect } from 'vitest';
import { parseFightStats } from './event';
import { fightStatus } from '@prisma/client';

// ---------------------------------------------------------------------------
// parseFightStats — scrapes every fight on a single event card
// ---------------------------------------------------------------------------
describe('parseFightStats', () => {
  it('returns the correct fight details for UFC Fight Night: Machida vs Munoz', async () => {
    const eventUrl = 'http://ufcstats.com/event-details/60884f31ead1609c';
    const result = await parseFightStats(eventUrl);

    expect(result).toHaveLength(12);

    // --- main event (result[0]) ---
    const mainEvent = result[0];
    expect(mainEvent.fightName).toBe('Lyoto Machida vs. Mark Munoz');
    expect(mainEvent.fightId).toBe('49d065270f57ad99');
    expect(mainEvent.fighter1Result).toBe(fightStatus.WON);
    expect(mainEvent.fighter2Result).toBe(fightStatus.LOST);
    expect(mainEvent.fightWeightClass).toBe('Middleweight Bout');
    expect(mainEvent.methodOfVictory).toBe('KO/TKO');
    expect(mainEvent.roundsLasted).toBe(1);
    expect(mainEvent.roundsScheduled).toBe(5);
    expect(mainEvent.fightDescription).toBe('Kick to Head At Distance');

    // --- co-main event (result[1]) --- Edge Case ---
    const coMainEvent = result[1];
    expect(coMainEvent.fightName).toBe('Ross Pearson vs. Melvin Guillard');
    expect(coMainEvent.fightId).toBe('b25662d83e6d4c3b');
    expect(coMainEvent.fighter1Result).toBe(fightStatus.NO_CONTEST);
    expect(coMainEvent.fighter2Result).toBe(fightStatus.NO_CONTEST);
    expect(coMainEvent.fightWeightClass).toBe('Lightweight Bout');
    expect(coMainEvent.methodOfVictory).toBe('Could Not Continue');
    expect(coMainEvent.roundsLasted).toBe(1);
    expect(coMainEvent.roundsScheduled).toBe(3);
    expect(coMainEvent.fightDescription).toBe('Illegal Knee on Ground by Guillard');

    
  }, 60000); // 60s timeout 
});

describe('parseEventDetails', () => {
  it('returns the correct event metadata for UFC 41: Onslaught', async () => {
    const eventUrl = 'http://ufcstats.com/event-details/bba678d312590087';
    const result = await parseFightStats(eventUrl);

    expect(result).toHaveLength(8);

    // --- main event (result[0]) --- Edge Case: Draw
    const mainEvent = result[2];
    expect(mainEvent.fightName).toBe('BJ Penn vs. Caol Uno');
    expect(mainEvent.fightId).toBe('63ff2ed92c800ef8');
    expect(mainEvent.fighter1Result).toBe(fightStatus.DRAW);
    expect(mainEvent.fighter2Result).toBe(fightStatus.DRAW);
    expect(mainEvent.fightWeightClass).toBe('UFC Lightweight Title Bout');
    expect(mainEvent.methodOfVictory).toBe('Decision - Split');
    expect(mainEvent.roundsLasted).toBe(5);
    expect(mainEvent.roundsScheduled).toBe(5);
    expect(mainEvent.fightDescription).toBe('Steve Rice 48 - 48. Doug Crosby 46 - 48. Tony Mullinax 48 - 47.');

  }, 60000); // 60s timeout — scraping can take some time
});

describe('parseFighterStats', () => {
  it('returns the correct stats for UFC 259: Blachowicz vs. Adesanya', async () => {
    const fightUrl = 'http://ufcstats.com/event-details/6e2b1d631832921d'; 
    const result = await parseFightStats(fightUrl);

    expect(result).toHaveLength(15); // 15 fights on this card

    const mainEvent = result[2];
    expect(mainEvent.fightName).toBe('Petr Yan vs. Aljamain Sterling');
    expect(mainEvent.fightId).toBe('15c9cb5f9320c555');
    expect(mainEvent.fighter1Result).toBe(fightStatus.LOST);
    expect(mainEvent.fighter2Result).toBe(fightStatus.WON);
    expect(mainEvent.fightWeightClass).toBe('UFC Bantamweight Title Bout');
    expect(mainEvent.methodOfVictory).toBe('DQ');
    expect(mainEvent.roundsLasted).toBe(4);
    expect(mainEvent.roundsScheduled).toBe(5);
    expect(mainEvent.fightDescription).toBe('Illegal Knee to Grounded Opponent');
  }, 60000); // 60s timeout 
});




