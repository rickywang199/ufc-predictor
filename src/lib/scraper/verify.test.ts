import { describe, it, expect } from 'vitest';
import { findIntegrityIssues, FightIntegrityRow } from './verify';

const fight = (overrides: Partial<FightIntegrityRow> = {}): FightIntegrityRow => ({
  ufcFightId: 'f1',
  fightBout: 'A vs. B',
  eventName: 'UFC 1',
  fightDate: new Date('2020-01-01'),
  roundsLasted: 3,
  roundsScheduled: 3,
  fighter1PreElo: 1500,
  statsRows: 2,
  ...overrides,
});

describe('findIntegrityIssues', () => {
  it('reports nothing for a clean fight', () => {
    const issues = findIntegrityIssues([fight()]);
    expect(issues.badStats).toEqual([]);
    expect(issues.nullElo).toEqual([]);
    expect(issues.badRounds).toEqual([]);
    expect(issues.unrecordedStats).toEqual([]);
  });

  it('flags fights without exactly two stats rows', () => {
    const issues = findIntegrityIssues([
      fight({ ufcFightId: 'zero', statsRows: 0 }),
      fight({ ufcFightId: 'half', statsRows: 1 }),
      fight({ ufcFightId: 'ok' }),
    ]);
    expect(issues.badStats.map(f => f.ufcFightId)).toEqual(['zero', 'half']);
  });

  it('flags fights with a null pre-fight Elo (replay is stale)', () => {
    const issues = findIntegrityIssues([fight({ fighter1PreElo: null })]);
    expect(issues.nullElo).toHaveLength(1);
  });

  it('flags roundsLasted > roundsScheduled but ignores missing values', () => {
    const issues = findIntegrityIssues([
      fight({ ufcFightId: 'over', roundsLasted: 4, roundsScheduled: 3 }),
      fight({ ufcFightId: 'nullLasted', roundsLasted: null }),
      fight({ ufcFightId: 'nullSched', roundsScheduled: null }),
    ]);
    expect(issues.badRounds.map(f => f.ufcFightId)).toEqual(['over']);
  });

  it('treats pre-2000 fights with no stats as unrecorded (info), not failures', () => {
    const issues = findIntegrityIssues([
      fight({ ufcFightId: 'early', fightDate: new Date('1995-07-14'), statsRows: 0 }),
    ]);
    expect(issues.badStats).toEqual([]);
    expect(issues.unrecordedStats.map(f => f.ufcFightId)).toEqual(['early']);
  });

  it('still fails a half-inserted pre-2000 fight and any modern fight with no stats', () => {
    const issues = findIntegrityIssues([
      fight({ ufcFightId: 'earlyHalf', fightDate: new Date('1995-07-14'), statsRows: 1 }),
      fight({ ufcFightId: 'cutoffDay', fightDate: new Date('2000-01-01'), statsRows: 0 }),
    ]);
    expect(issues.badStats.map(f => f.ufcFightId)).toEqual(['earlyHalf', 'cutoffDay']);
    expect(issues.unrecordedStats).toEqual([]);
  });
});
