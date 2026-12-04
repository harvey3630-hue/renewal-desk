import { parseDate } from './dates.js';

function toNumber(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '') return Number(v);
  return NaN;
}

// Money: a finite number, or a plain decimal string like "12000.50". Rejects hex ("0x10"), exponents ("1e5"), Infinity, NaN.
const MAX_COST = 1e12;
function toCost(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(v)) return Number(v);
  return NaN;
}
const MAX_NAME = 100;

function toBool(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (s === 'true' || s === 'yes') return true;
    if (s === 'false' || s === 'no') return false;
  }
  return null;
}

const fail = (error) => ({ ok: false, error });

/**
 * Validates and normalises add-contract input (values may arrive as strings from an LLM).
 * Returns { ok: true, value } or { ok: false, error } where error names the field.
 */
export function parseContractInput(input = {}) {
  const vendor = typeof input.vendor === 'string' ? input.vendor.trim() : '';
  if (!vendor) return fail('vendor is required');
  if (vendor.length > MAX_NAME) return fail(`vendor must be at most ${MAX_NAME} characters`);
  const product = typeof input.product === 'string' && input.product.trim() ? input.product.trim() : 'General';
  if (product.length > MAX_NAME) return fail(`product must be at most ${MAX_NAME} characters`);

  const annualCost = toCost(input.annualCost);
  if (!Number.isFinite(annualCost) || annualCost < 0 || annualCost > MAX_COST) return fail(`annualCost must be a plain number between 0 and ${MAX_COST}`);

  const currency = input.currency === undefined || input.currency === '' ? 'USD' : String(input.currency).trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return fail('currency must be a 3-letter ISO code such as USD');

  try {
    parseDate(input.termEndDate);
  } catch {
    return fail('termEndDate must be a real calendar date formatted YYYY-MM-DD');
  }

  const noticePeriodDays = toNumber(input.noticePeriodDays);
  if (!Number.isInteger(noticePeriodDays) || noticePeriodDays < 0 || noticePeriodDays > 730) {
    return fail('noticePeriodDays must be a whole number of days between 0 and 730');
  }

  const autoRenew = toBool(input.autoRenew);
  if (autoRenew === null) return fail('autoRenew must be true or false');

  const renewalTermMonths = input.renewalTermMonths === undefined || input.renewalTermMonths === ''
    ? 12 : toNumber(input.renewalTermMonths);
  if (!Number.isInteger(renewalTermMonths) || renewalTermMonths < 1 || renewalTermMonths > 120) {
    return fail('renewalTermMonths must be a whole number between 1 and 120');
  }

  let contractUrl;
  if (input.contractUrl !== undefined && input.contractUrl !== '') {
    try {
      const u = new URL(String(input.contractUrl));
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad protocol');
      contractUrl = u.toString();
    } catch {
      return fail('contractUrl must be an http(s) URL');
    }
  }

  const value = {
    vendor, product, annualCost, currency, termEndDate: input.termEndDate,
    noticePeriodDays, autoRenew, renewalTermMonths,
  };
  if (contractUrl) value.contractUrl = contractUrl;
  return { ok: true, value };
}
