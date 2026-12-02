import { describe, expect, it } from 'vitest';
import { lastRunTextFor } from './lastRun';

const now = new Date('2026-08-31T18:30:00Z');

describe('last run relative time', () => {
  it('shows hours for runs less than one day ago', () => {
    expect(lastRunTextFor(Date.parse('2026-08-31T18:15:00Z'), now)).toBe(
      'last run less than 1 hour ago'
    );
    expect(lastRunTextFor(Date.parse('2026-08-31T17:00:00Z'), now)).toBe(
      'last run 1 hour ago'
    );
    expect(lastRunTextFor(Date.parse('2026-08-30T19:00:00Z'), now)).toBe(
      'last run 23 hours ago'
    );
  });

  it('switches to days at the 24-hour boundary', () => {
    expect(lastRunTextFor(Date.parse('2026-08-30T18:30:00Z'), now)).toBe(
      'last run 1 day ago'
    );
    expect(lastRunTextFor(Date.parse('2026-08-29T17:30:00Z'), now)).toBe(
      'last run 2 days ago'
    );
  });

  it('handles future or invalid timestamps safely', () => {
    expect(lastRunTextFor(Date.parse('2026-08-31T19:00:00Z'), now)).toBe(
      'last run less than 1 hour ago'
    );
    expect(lastRunTextFor(undefined, now)).toBe('last run recently');
  });
});
