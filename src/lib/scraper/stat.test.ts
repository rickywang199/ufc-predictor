import { describe, it, expect } from 'vitest';
import { parsePerFightStats } from './stat';


describe('parsePerFightStats', () => {
  it('returns the correct stats for a known fight', async () => {
    const fightUrl = 'http://ufcstats.com/event-details/48544433372ecfa6'; // Freedom 250 fight card URL
    const result = await parsePerFightStats(fightUrl);

    const [fighter1Stats, fighter2Stats] = result[0];//last fight in the fight card
    
    expect(fighter1Stats.fighterName).toBe('Ilia Topuria');
    expect(fighter1Stats.fighterId).toBe('54f64b5e283b0ce7');
    expect(fighter1Stats.fightId).toBe('7208e40818401e88');
    expect(fighter1Stats.strikingStats.kd).toBe(1);
    expect(fighter1Stats.strikingStats.sigStr).toBe(97);
    expect(fighter1Stats.strikingStats.sigStrPct).toBe(0.59);
    expect(fighter1Stats.strikingStats.totalStr).toBe(111);
    expect(fighter1Stats.strikingStats.headStr).toBe(55);
    expect(fighter1Stats.strikingStats.bodyStr).toBe(37);
    expect(fighter1Stats.strikingStats.legStr).toBe(5);
    expect(fighter1Stats.strikingStats.distanceStr).toBe(68);
    expect(fighter1Stats.strikingStats.clinchStr).toBe(22);
    expect(fighter1Stats.strikingStats.groundStr).toBe(7);
    expect(fighter1Stats.strikingStats.sigStrAbs).toBe(91);
    expect(fighter1Stats.strikingStats.sigStrAbsorbedPct).toBe(0.47);
    expect(fighter1Stats.strikingStats.headAbs).toBe(79);
    expect(fighter1Stats.strikingStats.bodyAbs).toBe(8);
    expect(fighter1Stats.strikingStats.legAbs).toBe(4);
    expect(fighter1Stats.strikingStats.kdReceived).toBe(0);
    expect(fighter1Stats.grapplingStats.td).toBe(1);
    expect(fighter1Stats.grapplingStats.tdPct).toBe(0.33);
    expect(fighter1Stats.grapplingStats.subAtt).toBe(0);
    expect(fighter1Stats.grapplingStats.reversals).toBe(0);
    expect(fighter1Stats.grapplingStats.controlTimeSec).toBe(152);
    expect(fighter1Stats.grapplingStats.tdAbsorbed).toBe(0);
    expect(fighter1Stats.grapplingStats.tdDefPct).toBe(1); // Gaethje 0% TD -> perfect defense
    expect(fighter1Stats.grapplingStats.subAttReceived).toBe(0);
    expect(fighter1Stats.grapplingStats.reversalsGiven).toBe(0);
    expect(fighter1Stats.grapplingStats.timeControlled).toBe(92);

    expect(fighter2Stats.fighterName).toBe('Justin Gaethje');
    expect(fighter2Stats.fighterId).toBe('9e8f6c728eb01124');
    expect(fighter2Stats.fightId).toBe('7208e40818401e88');
    expect(fighter2Stats.strikingStats.kd).toBe(0);
    expect(fighter2Stats.strikingStats.sigStr).toBe(91);
    expect(fighter2Stats.strikingStats.sigStrPct).toBe(0.47);
    expect(fighter2Stats.strikingStats.totalStr).toBe(119);
    expect(fighter2Stats.strikingStats.headStr).toBe(79);
    expect(fighter2Stats.strikingStats.bodyStr).toBe(8);
    expect(fighter2Stats.strikingStats.legStr).toBe(4);
    expect(fighter2Stats.strikingStats.distanceStr).toBe(73);
    expect(fighter2Stats.strikingStats.clinchStr).toBe(15);
    expect(fighter2Stats.strikingStats.groundStr).toBe(3);
    expect(fighter2Stats.strikingStats.sigStrAbs).toBe(97);
    expect(fighter2Stats.strikingStats.sigStrAbsorbedPct).toBe(0.59);
    expect(fighter2Stats.strikingStats.headAbs).toBe(55);
    expect(fighter2Stats.strikingStats.bodyAbs).toBe(37);
    expect(fighter2Stats.strikingStats.legAbs).toBe(5);
    expect(fighter2Stats.strikingStats.kdReceived).toBe(1);
    expect(fighter2Stats.grapplingStats.td).toBe(0);
    expect(fighter2Stats.grapplingStats.tdPct).toBe(0);
    expect(fighter2Stats.grapplingStats.subAtt).toBe(0);
    expect(fighter2Stats.grapplingStats.reversals).toBe(0);
    expect(fighter2Stats.grapplingStats.controlTimeSec).toBe(92);
    expect(fighter2Stats.grapplingStats.tdAbsorbed).toBe(1);
    expect(fighter2Stats.grapplingStats.tdDefPct).toBe(0.67);
    expect(fighter2Stats.grapplingStats.subAttReceived).toBe(0);
    expect(fighter2Stats.grapplingStats.reversalsGiven).toBe(0);
    expect(fighter2Stats.grapplingStats.timeControlled).toBe(152);
  }, 60000); //60 seconds timeout for this test, as scraping can take some time
});

describe('parsePerFightStats', () => {
  it('returns the correct stats for another known fight', async () => {
    const fightUrl = 'http://ufcstats.com/event-details/48544433372ecfa6'; // Freedom 250 fight card URL
    const result = await parsePerFightStats(fightUrl);
    
    const [fighter1Stats, fighter2Stats] = result[1];//second to last fight in the fight card

    expect(fighter1Stats.fighterName).toBe('Alex Pereira');
    expect(fighter1Stats.strikingStats.kd).toBe(0);
    expect(fighter1Stats.strikingStats.sigStr).toBe(12);
    expect(fighter1Stats.strikingStats.sigStrPct).toBe(0.36);
    expect(fighter1Stats.strikingStats.totalStr).toBe(12);
    expect(fighter1Stats.strikingStats.headStr).toBe(3);
    expect(fighter1Stats.strikingStats.bodyStr).toBe(1);
    expect(fighter1Stats.strikingStats.legStr).toBe(8);
    expect(fighter1Stats.strikingStats.distanceStr).toBe(12);
    expect(fighter1Stats.strikingStats.clinchStr).toBe(0);
    expect(fighter1Stats.strikingStats.groundStr).toBe(0);
    expect(fighter1Stats.strikingStats.sigStrAbs).toBe(54);
    expect(fighter1Stats.strikingStats.sigStrAbsorbedPct).toBe(0.62);
    expect(fighter1Stats.strikingStats.headAbs).toBe(39);
    expect(fighter1Stats.strikingStats.bodyAbs).toBe(4);
    expect(fighter1Stats.strikingStats.legAbs).toBe(11);
    expect(fighter1Stats.strikingStats.kdReceived).toBe(1);
    expect(fighter1Stats.grapplingStats.td).toBe(0);
    expect(fighter1Stats.grapplingStats.tdPct).toBe(null);
    expect(fighter1Stats.grapplingStats.subAtt).toBe(0);
    expect(fighter1Stats.grapplingStats.reversals).toBe(0);
    expect(fighter1Stats.grapplingStats.controlTimeSec).toBe(0);
    expect(fighter1Stats.grapplingStats.tdAbsorbed).toBe(0);
    expect(fighter1Stats.grapplingStats.tdDefPct).toBe(1); // Gane 0% TD -> perfect defense
    expect(fighter1Stats.grapplingStats.subAttReceived).toBe(0);
    expect(fighter1Stats.grapplingStats.reversalsGiven).toBe(0);
    expect(fighter1Stats.grapplingStats.timeControlled).toBe(12);
  }, 60000); //60 seconds timeout for this test, as scraping can take some time
});

describe('parsePerFightStats', () => {
  it('returns the correct stats of an edgecase', async () => {
    const fightUrl = 'http://ufcstats.com/event-details/6ceff86fae4f6b3b'; // Freedom 250 fight card URL
    const result = await parsePerFightStats(fightUrl);
    
    const [fighter1Stats, fighter2Stats] = result[0];//second to last fight in the fight card

    expect(fighter1Stats.fighterName).toBe('Scott Ferrozzo');
    expect(fighter1Stats.strikingStats.kd).toBe(0);
    expect(fighter1Stats.strikingStats.sigStr).toBe(60);
    expect(fighter1Stats.strikingStats.sigStrPct).toBe(0.63);
    expect(fighter1Stats.strikingStats.totalStr).toBe(180);
    expect(fighter1Stats.strikingStats.headStr).toBe(17);
    expect(fighter1Stats.strikingStats.bodyStr).toBe(34);
    expect(fighter1Stats.strikingStats.legStr).toBe(9);
    expect(fighter1Stats.strikingStats.distanceStr).toBe(17);
    expect(fighter1Stats.strikingStats.clinchStr).toBe(43);
    expect(fighter1Stats.strikingStats.groundStr).toBe(0);
    expect(fighter1Stats.strikingStats.sigStrAbs).toBe(21);
    expect(fighter1Stats.strikingStats.sigStrAbsorbedPct).toBe(0.42);
    expect(fighter1Stats.strikingStats.headAbs).toBe(20);
    expect(fighter1Stats.strikingStats.bodyAbs).toBe(1);
    expect(fighter1Stats.strikingStats.legAbs).toBe(0);
    expect(fighter1Stats.strikingStats.kdReceived).toBe(0);
    expect(fighter1Stats.grapplingStats.td).toBe(0);
    expect(fighter1Stats.grapplingStats.tdPct).toBe(0);
    expect(fighter1Stats.grapplingStats.subAtt).toBe(0);
    expect(fighter1Stats.grapplingStats.reversals).toBe(0);
    expect(fighter1Stats.grapplingStats.controlTimeSec).toBe(0);
    expect(fighter1Stats.grapplingStats.tdAbsorbed).toBe(0);
    expect(fighter1Stats.grapplingStats.tdDefPct).toBe(1); // Abbott 0% TD -> perfect defense
    expect(fighter1Stats.grapplingStats.subAttReceived).toBe(0);
    expect(fighter1Stats.grapplingStats.reversalsGiven).toBe(0);
    expect(fighter1Stats.grapplingStats.timeControlled).toBe(0);
  }, 60000); //60 seconds timeout for this test, as scraping can take some time

  it('skips fights that have no stat table (unrecorded fights)', async () => {
    // This old card has 8 fights, 2 of which have no stat table at all
    // (3badedeb2c5533f4 and c413b0abc04358c3). Those must be skipped, not crash.
    const eventUrl = 'http://ufcstats.com/event-details/6ceff86fae4f6b3b';
    const result = await parsePerFightStats(eventUrl);

    // 8 fights on the card - 2 tableless = 6 parsed pairs
    expect(result.length).toBe(6);

    // none of the returned fights should be the two tableless ones
    const fightIds = result.map(([f1]) => f1.fightId);
    expect(fightIds).not.toContain('3badedeb2c5533f4');
    expect(fightIds).not.toContain('c413b0abc04358c3');

    // every returned pair should carry both fighters' stats (no partial rows)
    for (const [f1, f2] of result) {
      expect(f1.fighterName).toBeTruthy();
      expect(f2.fighterName).toBeTruthy();
    }
  }, 60000); //60 seconds timeout for this test, as scraping can take some time
});