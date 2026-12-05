import { describe, expect, it } from 'vitest';
import {
  FILTER_TABS,
  formatClock,
  primaryActionFor,
  queueLabel,
  secondaryActionFor,
  STATUS_META
} from './staffView';

describe('staff queue view model', () => {
  it('exposes exactly one counter per status bucket', () => {
    // The metric cards were removed because they repeated these four numbers.
    expect(FILTER_TABS.map(tab => tab.countKey)).toEqual(['queued', 'pendingScan', 'completed', 'total']);
    expect(new Set(FILTER_TABS.map(tab => tab.id)).size).toBe(FILTER_TABS.length);
  });

  it('pads the queue number the way the ticket is printed', () => {
    expect(queueLabel(7)).toBe('#007');
    expect(queueLabel(123)).toBe('#123');
    expect(queueLabel(0)).toBe('—');
  });

  it('gives each status a single primary action', () => {
    expect(primaryActionFor('pending_scan')).toBe('scan');
    expect(primaryActionFor('queued')).toBe('print');
    expect(primaryActionFor('printing')).toBe('print');
    expect(primaryActionFor('completed')).toBe('reprint');
    expect(primaryActionFor('cancelled')).toBeNull();
  });

  it('only offers "done" as a second button while a photo is waiting to print', () => {
    expect(secondaryActionFor('queued')).toBe('complete');
    expect(secondaryActionFor('printing')).toBe('complete');
    expect(secondaryActionFor('completed')).toBeNull();
    expect(secondaryActionFor('pending_scan')).toBeNull();
  });

  it('labels every status the server can return', () => {
    for (const status of ['pending_scan', 'queued', 'printing', 'completed', 'cancelled'] as const) {
      expect(STATUS_META[status].label.length).toBeGreaterThan(0);
    }
  });

  it('renders a clock only when the timestamp exists', () => {
    expect(formatClock(null)).toBe('');
    expect(formatClock(undefined)).toBe('');
    expect(formatClock('2026-09-30T09:05:00.000Z')).not.toBe('');
  });
});
