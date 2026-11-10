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
    expect(mainEvent.fighter1Id).toBe('f7a7f7118d4b01b6');
    expect(mainEvent.fighter2Id).toBe('179f1948dc234f1f');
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
    expect(coMainEvent.fighter1Id).toBe('4f732e58ed907eff');
    expect(coMainEvent.fighter2Id).toBe('ccd1299e0345e0ce');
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
    const event = result[2];
    expect(event.fightName).toBe('BJ Penn vs. Caol Uno');
    expect(event.fightId).toBe('63ff2ed92c800ef8');
    expect(event.fighter1Id).toBe('73c7cfa551289285');
    expect(event.fighter2Id).toBe('eb1723480fa2f96c');
    expect(event.fighter1Result).toBe(fightStatus.DRAW);
    expect(event.fighter2Result).toBe(fightStatus.DRAW);
    expect(event.fightWeightClass).toBe('UFC Lightweight Title Bout');
    expect(event.methodOfVictory).toBe('Decision - Split');
    expect(event.roundsLasted).toBe(5);
    expect(event.roundsScheduled).toBe(5);
    expect(event.fightDescription).toBe('Steve Rice 48 - 48. Doug Crosby 46 - 48. Tony Mullinax 48 - 47.');

  }, 60000); // 60s timeout — scraping can take some time
});

describe('parsePerFightStats', () => {
  it('returns the correct stats for UFC 259: Blachowicz vs. Adesanya', async () => {
    const fightUrl = 'http://ufcstats.com/event-details/6e2b1d631832921d'; 
    const result = await parseFightStats(fightUrl);

    expect(result).toHaveLength(15); // 15 fights on this card

    const event = result[2];
    expect(event.fightName).toBe('Petr Yan vs. Aljamain Sterling');
    expect(event.fightId).toBe('15c9cb5f9320c555');
    expect(event.fighter1Id).toBe('d661ce4da776fc20');
    expect(event.fighter2Id).toBe('cb696ebfb6598724');
    expect(event.fighter1Result).toBe(fightStatus.LOST);
    expect(event.fighter2Result).toBe(fightStatus.WON);
    expect(event.fightWeightClass).toBe('UFC Bantamweight Title Bout');
    expect(event.methodOfVictory).toBe('DQ');
    expect(event.roundsLasted).toBe(4);
    expect(event.roundsScheduled).toBe(5);
    expect(event.fightDescription).toBe('Illegal Knee to Grounded Opponent');
  }, 60000); // 60s timeout 
});

describe('parsePerFightStats', () =>{
  it('returns the correct stats for UFC 11(EDGECASES)', async () => {
    const fightUrl = 'http://ufcstats.com/event-details/6ceff86fae4f6b3b'; 
    const result = await parseFightStats(fightUrl);

    expect(result).toHaveLength(8); // 8 fights on this card

    const event = result[0];
    expect(event.fightName).toBe('Scott Ferrozzo vs. David Abbott');
    expect(event.fightId).toBe('9f6a7aee1fce539a');
    expect(event.fighter1Id).toBe('977081bc01197656');
    expect(event.fighter2Id).toBe('b361180739bed4b0');
    expect(event.fighter1Result).toBe(fightStatus.WON);
    expect(event.fighter2Result).toBe(fightStatus.LOST);
    expect(event.fightWeightClass).toBe('Open Weight Bout');
    expect(event.methodOfVictory).toBe('Decision - Unanimous');
    expect(event.roundsLasted).toBe(2);
    expect(event.roundsScheduled).toBe(2); // "1 Rnd + OT (15-3)" — regulation + overtime
    expect(event.fightDescription).toBeNull(); // no "Details:" block on this fight
  }, 60000); // 60s timeout — scraping can take some time
});




