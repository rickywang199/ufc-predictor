import { describe, it, expect } from 'vitest';
import { parseFighterStats } from './stat';


describe('parseFighterStats', () => {
  it('returns the correct stats for a known fight', async () => {
    const fightUrl = 'http://ufcstats.com/event-details/48544433372ecfa6'; // Freedom 250 fight card URL
    const result = await parseFighterStats(fightUrl);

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
    expect(fighter1Stats.grapplingStats.tdDefPct).toBe(0);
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

describe('parseFighterStats', () => {
  it('returns the correct stats for another known fight', async () => {
    const fightUrl = 'http://ufcstats.com/event-details/48544433372ecfa6'; // Freedom 250 fight card URL
    const result = await parseFighterStats(fightUrl);
    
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
    expect(fighter1Stats.grapplingStats.tdDefPct).toBe(0);
    expect(fighter1Stats.grapplingStats.subAttReceived).toBe(0);
    expect(fighter1Stats.grapplingStats.reversalsGiven).toBe(0);
    expect(fighter1Stats.grapplingStats.timeControlled).toBe(12);
  }, 60000); //60 seconds timeout for this test, as scraping can take some time
});


