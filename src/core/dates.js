// Pure date logic. Dates are date-only strings "YYYY-MM-DD" and every calculation is done on the
// UTC calendar, so results never depend on the server time zone or on DST switches.
// "today" is always injected; use todayUTC() at the edge.

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export const DUE_SOON_DAYS = 30;
export const URGENT_DAYS = 7;

function invalid(value) {
  return new Error(`Invalid date: ${JSON.stringify(value)} (expected a real calendar date as YYYY-MM-DD)`);
}

export function parseDate(value) {
  const m = typeof value === 'string' ? DATE_RE.exec(value) : null;
  if (!m) throw invalid(value);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) throw invalid(value);
  return { y, m: mo, d };
}

function toDayNumber(value) {
  const { y, m, d } = parseDate(value);
  return Math.round(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

function fromDayNumber(n) {
  return new Date(n * MS_PER_DAY).toISOString().slice(0, 10);
}

export function todayUTC(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export function addDays(value, days) {
  return fromDayNumber(toDayNumber(value) + days);
}

/** Adds calendar months and clamps to the last day of the target month (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(value, months) {
  const { y, m, d } = parseDate(value);
  const index = (y * 12 + (m - 1)) + months;
  const ty = Math.floor(index / 12);
  const tm = index - ty * 12; // 0..11
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  return `${String(ty).padStart(4, '0')}-${String(tm + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Signed whole days from a to b (b - a). */
export function diffDays(a, b) {
  return toDayNumber(b) - toDayNumber(a);
}

function assertNonNegativeInt(value, name) {
  if (!Number.isInteger(value) || value < 0) throw new Error(`${name} must be a whole number >= 0 (got ${JSON.stringify(value)})`);
}

/** Last day on which the notice can still be sent: termEndDate - noticePeriodDays. */
export function noticeDeadline(termEndDate, noticePeriodDays) {
  assertNonNegativeInt(noticePeriodDays, 'noticePeriodDays');
  return addDays(termEndDate, -noticePeriodDays);
}

/** Days from today until the deadline day: 0 on the deadline day itself, negative once it has passed. */
export function daysLeft(deadline, today) {
  return diffDays(today, deadline);
}

/**
 * ok        more than 30 days to the notice deadline
 * due-soon  8..30 days left
 * urgent    0..7 days left (the deadline day itself still counts as actionable)
 * missed    notice deadline passed and the contract auto-renews (the renewal cannot be stopped by notice any more)
 * lapsed    notice deadline passed and the contract does NOT auto-renew (it simply ends; nothing is charged)
 */
export function statusFor(contract, today) {
  const left = daysLeft(noticeDeadline(contract.termEndDate, contract.noticePeriodDays), today);
  if (left < 0) return contract.autoRenew ? 'missed' : 'lapsed';
  if (left <= URGENT_DAYS) return 'urgent';
  if (left <= DUE_SOON_DAYS) return 'due-soon';
  return 'ok';
}

/**
 * Money that renews if nothing is done: annualCost * renewalTermMonths / 12 for auto-renewing contracts, else 0.
 * Rounded to cents.
 */
export function exposureFor(contract) {
  const { annualCost, renewalTermMonths, autoRenew } = contract;
  if (typeof annualCost !== 'number' || !Number.isFinite(annualCost) || annualCost < 0) {
    throw new Error(`annualCost must be a number >= 0 (got ${JSON.stringify(annualCost)})`);
  }
  if (!Number.isInteger(renewalTermMonths) || renewalTermMonths < 1) {
    throw new Error(`renewalTermMonths must be a whole number >= 1 (got ${JSON.stringify(renewalTermMonths)})`);
  }
  if (!autoRenew) return 0;
  return Math.round((annualCost * renewalTermMonths / 12) * 100) / 100;
}

export function nextTermEnd(contract) {
  return addMonths(contract.termEndDate, contract.renewalTermMonths);
}

export function derive(contract, today) {
  const deadline = noticeDeadline(contract.termEndDate, contract.noticePeriodDays);
  return {
    noticeDeadline: deadline,
    daysLeft: daysLeft(deadline, today),
    status: statusFor(contract, today),
    exposure: exposureFor(contract),
    nextTermEnd: nextTermEnd(contract),
  };
}
