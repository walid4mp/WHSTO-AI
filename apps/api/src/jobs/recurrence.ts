import { DateTime, type DurationLikeObject } from 'luxon';
import type { Recurrence } from '@whsto/core';

const STEPS: Record<Exclude<Recurrence, 'none' | 'weekdays'>, (n: number) => DurationLikeObject> = {
  daily: (days) => ({ days }),
  weekly: (weeks) => ({ weeks }),
  monthly: (months) => ({ months }),
  yearly: (years) => ({ years }),
};

/**
 * The first occurrence after `now`, or null for one-off reminders. Counts whole steps from the
 * anchor in the user's time zone, so 09:00 stays 09:00 across clock changes and a reminder on
 * the 31st returns to the 31st after a shorter month.
 */
export function nextOccurrence(anchor: Date, recurrence: Recurrence, timezone: string, now: Date): Date | null {
  if (recurrence === 'none') return null;
  const start = DateTime.fromJSDate(anchor, { zone: timezone });
  const current = DateTime.fromJSDate(now, { zone: timezone });
  if (recurrence === 'weekdays') {
    let n = Math.max(0, Math.floor(current.diff(start, 'days').days) - 1);
    let next = start.plus({ days: n });
    while (next <= current || next.weekday > 5) next = start.plus({ days: ++n });
    return next.toJSDate();
  }
  const unit = { daily: 'days', weekly: 'weeks', monthly: 'months', yearly: 'years' }[recurrence] as 'days';
  let n = Math.max(0, Math.floor(current.diff(start, unit).as(unit)) - 1);
  let next = start.plus(STEPS[recurrence](n));
  while (next <= current) next = start.plus(STEPS[recurrence](++n));
  return next.toJSDate();
}
