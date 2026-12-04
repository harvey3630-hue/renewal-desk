import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDate, addDays, addMonths, diffDays, todayUTC,
  noticeDeadline, daysLeft, statusFor, exposureFor, nextTermEnd, derive,
} from '../src/core/dates.js';

test('parseDate accepts valid dates and rejects impossible ones', () => {
  assert.deepEqual(parseDate('2028-02-29'), { y: 2028, m: 2, d: 29 });
  assert.throws(() => parseDate('2027-02-29'), /invalid date/i);
  assert.throws(() => parseDate('2027-13-01'), /invalid date/i);
  assert.throws(() => parseDate('2027-4-1'), /invalid date/i);
  assert.throws(() => parseDate('not a date'), /invalid date/i);
  assert.throws(() => parseDate(undefined), /invalid date/i);
});

test('addDays crosses month, year and leap-day boundaries', () => {
  assert.equal(addDays('2027-01-31', 1), '2027-02-01');
  assert.equal(addDays('2027-12-31', 1), '2028-01-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29'); // leap year
  assert.equal(addDays('2027-02-28', 1), '2027-03-01'); // non-leap year
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(addDays('2027-03-15', 0), '2027-03-15');
});

test('addMonths clamps to the last day of the target month', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2027-08-31', 6), '2028-02-29');
  assert.equal(addMonths('2027-03-15', 12), '2028-03-15');
  assert.equal(addMonths('2028-02-29', 12), '2029-02-28');
  assert.equal(addMonths('2027-11-30', 3), '2028-02-29');
});

test('diffDays is a signed whole-day difference, independent of DST', () => {
  assert.equal(diffDays('2027-03-01', '2027-03-31'), 30);
  assert.equal(diffDays('2027-03-31', '2027-03-01'), -30);
  assert.equal(diffDays('2027-03-13', '2027-03-15'), 2); // US DST switch week
  assert.equal(diffDays('2027-10-30', '2027-11-01'), 2); // EU DST switch week
  assert.equal(diffDays('2027-12-31', '2028-12-31'), 366); // spans a leap day
});

test('todayUTC uses the UTC calendar date, not the local one', () => {
  assert.equal(todayUTC(new Date('2027-06-30T23:59:59Z')), '2027-06-30');
  assert.equal(todayUTC(new Date('2027-07-01T00:00:00Z')), '2027-07-01');
});

test('noticeDeadline = termEndDate - noticePeriodDays', () => {
  assert.equal(noticeDeadline('2027-06-30', 60), '2027-05-01');
  assert.equal(noticeDeadline('2028-03-01', 30), '2028-01-31');
  assert.equal(noticeDeadline('2028-03-30', 30), '2028-02-29'); // lands on a leap day
  assert.equal(noticeDeadline('2027-01-15', 30), '2026-12-16'); // crosses year start
});

test('noticePeriodDays = 0 means the deadline is the term end itself', () => {
  assert.equal(noticeDeadline('2027-09-30', 0), '2027-09-30');
  const c = { termEndDate: '2027-09-30', noticePeriodDays: 0, autoRenew: true };
  assert.equal(statusFor(c, '2027-09-30'), 'urgent'); // last day: daysLeft 0, still actionable
  assert.equal(statusFor(c, '2027-10-01'), 'missed');
});

test('daysLeft counts to the deadline day: 0 on the day, -1 the day after', () => {
  assert.equal(daysLeft('2027-05-01', '2027-04-30'), 1);
  assert.equal(daysLeft('2027-05-01', '2027-05-01'), 0);
  assert.equal(daysLeft('2027-05-01', '2027-05-02'), -1);
});

test('statusFor thresholds: ok > 30, due-soon 8..30, urgent 0..7 (urgent wins over due-soon)', () => {
  const base = { termEndDate: '2027-06-30', noticePeriodDays: 0, autoRenew: true };
  assert.equal(statusFor(base, '2027-05-30'), 'ok'); // 31 days left
  assert.equal(statusFor(base, '2027-05-31'), 'due-soon'); // 30
  assert.equal(statusFor(base, '2027-06-22'), 'due-soon'); // 8
  assert.equal(statusFor(base, '2027-06-23'), 'urgent'); // 7
  assert.equal(statusFor(base, '2027-06-30'), 'urgent'); // 0
});

test('past the notice date, autoRenew = true is missed (daysLeft -1)', () => {
  const c = { termEndDate: '2027-06-30', noticePeriodDays: 30, autoRenew: true };
  assert.equal(statusFor(c, '2027-06-01'), 'missed');
  assert.equal(statusFor(c, '2027-07-15'), 'missed'); // term has rolled over, still flagged
});

test('past the notice date with autoRenew = false is lapsed, never missed', () => {
  const c = { termEndDate: '2027-06-30', noticePeriodDays: 30, autoRenew: false };
  assert.equal(statusFor(c, '2027-06-01'), 'lapsed');
  assert.equal(statusFor(c, '2027-08-01'), 'lapsed'); // term already ended
});

test('non-auto-renew contracts still raise due-soon/urgent before the deadline', () => {
  const c = { termEndDate: '2027-06-30', noticePeriodDays: 30, autoRenew: false };
  assert.equal(statusFor(c, '2027-05-20'), 'due-soon');
  assert.equal(statusFor(c, '2027-05-27'), 'urgent');
});

test('exposureFor = annualCost * renewalTermMonths / 12 when autoRenew, else 0', () => {
  assert.equal(exposureFor({ annualCost: 24000, renewalTermMonths: 12, autoRenew: true }), 24000);
  assert.equal(exposureFor({ annualCost: 24000, renewalTermMonths: 6, autoRenew: true }), 12000);
  assert.equal(exposureFor({ annualCost: 24000, renewalTermMonths: 24, autoRenew: true }), 48000);
  assert.equal(exposureFor({ annualCost: 1000, renewalTermMonths: 1, autoRenew: true }), 83.33);
  assert.equal(exposureFor({ annualCost: 24000, renewalTermMonths: 12, autoRenew: false }), 0);
  assert.equal(exposureFor({ annualCost: 0, renewalTermMonths: 12, autoRenew: true }), 0);
});

test('nextTermEnd adds the renewal term to the term end (month-end safe)', () => {
  assert.equal(nextTermEnd({ termEndDate: '2027-01-31', renewalTermMonths: 1 }), '2027-02-28');
  assert.equal(nextTermEnd({ termEndDate: '2027-06-30', renewalTermMonths: 12 }), '2028-06-30');
});

test('derive bundles every computed field and never mutates its input', () => {
  const c = Object.freeze({
    termEndDate: '2028-03-01', noticePeriodDays: 30, autoRenew: true,
    annualCost: 12000, renewalTermMonths: 12,
  });
  const d = derive(c, '2028-01-30');
  assert.deepEqual(d, {
    noticeDeadline: '2028-01-31', daysLeft: 1, status: 'urgent',
    exposure: 12000, nextTermEnd: '2029-03-01',
  });
});

test('invalid inputs throw instead of producing NaN dates', () => {
  assert.throws(() => noticeDeadline('2027-02-30', 10), /invalid date/i);
  assert.throws(() => noticeDeadline('2027-02-27', -1), /noticePeriodDays/);
  assert.throws(() => noticeDeadline('2027-02-27', 1.5), /noticePeriodDays/);
  assert.throws(() => exposureFor({ annualCost: -5, renewalTermMonths: 12, autoRenew: true }), /annualCost/);
  assert.throws(() => exposureFor({ annualCost: 5, renewalTermMonths: 0, autoRenew: true }), /renewalTermMonths/);
});
