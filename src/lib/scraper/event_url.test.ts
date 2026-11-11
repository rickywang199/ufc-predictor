import { describe, it, expect } from 'vitest';
import { eventIdFromUrl } from './event';

describe('eventIdFromUrl', () => {
  it('extracts the id from a ufcstats event url', () => {
    expect(eventIdFromUrl('http://ufcstats.com/event-details/60884f31ead1609c')).toBe('60884f31ead1609c');
  });

  it('ignores scheme, trailing slash, whitespace, query and hash', () => {
    expect(eventIdFromUrl(' https://ufcstats.com/event-details/60884f31ead1609c/ ')).toBe('60884f31ead1609c');
    expect(eventIdFromUrl('http://ufcstats.com/event-details/60884f31ead1609c?x=1#top')).toBe('60884f31ead1609c');
  });

  it('returns null for non-event urls', () => {
    expect(eventIdFromUrl('http://ufcstats.com/fighter-details/60884f31ead1609c')).toBeNull();
    expect(eventIdFromUrl('not a url')).toBeNull();
    expect(eventIdFromUrl('http://ufcstats.com/event-details/')).toBeNull();
  });
});
