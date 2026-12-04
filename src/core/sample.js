import { addDays } from './dates.js';

// Sample contracts are defined by "days until the notice deadline" (offset from today), and the term end is
// derived from it. That keeps the story identical on any install day:
//   exactly 1 missed (auto-renew, deadline 6 days ago), 3 within 30 days (1 urgent + 2 due-soon), 8 later.
// All vendor names are fictional.
const TEMPLATES = [
  { vendor: 'Brightfield Analytics', product: 'Insights Suite', offset: -6, notice: 60, cost: 18000, currency: 'USD', auto: true, months: 12 },
  { vendor: 'Pixelmint Design', product: 'Studio Team Plan', offset: 4, notice: 30, cost: 14400, currency: 'USD', auto: true, months: 12 },
  { vendor: 'Cobalt Cloud Hosting', product: 'Managed Servers', offset: 13, notice: 90, cost: 96000, currency: 'USD', auto: true, months: 12 },
  { vendor: 'Lumenarc Legal Research', product: 'Case Library', offset: 26, notice: 60, cost: 22500, currency: 'USD', auto: false, months: 12 },
  { vendor: 'Harborline Payroll', product: 'Payroll Service', offset: 41, notice: 45, cost: 31200, currency: 'USD', auto: true, months: 12 },
  { vendor: 'Quillpen E-Sign', product: 'Signature Plan', offset: 58, notice: 30, cost: 7800, currency: 'USD', auto: true, months: 12 },
  { vendor: 'Kestrel Security Monitoring', product: 'Managed SOC', offset: 73, notice: 60, cost: 54000, currency: 'USD', auto: true, months: 24 },
  { vendor: 'Northgate Facilities', product: 'Office Services', offset: 95, notice: 90, cost: 120000, currency: 'GBP', auto: true, months: 12 },
  { vendor: 'Tidewell CRM', product: 'Sales Cloud Seats', offset: 128, notice: 0, cost: 42000, currency: 'EUR', auto: true, months: 12 },
  { vendor: 'Fernbank Learning', product: 'Training Library', offset: 171, notice: 30, cost: 9600, currency: 'USD', auto: false, months: 12 },
  { vendor: 'Verdant Travel Management', product: 'Booking Platform', offset: 240, notice: 60, cost: 15000, currency: 'USD', auto: true, months: 6 },
  { vendor: 'Ironwood Backup Vault', product: 'Cloud Backup', offset: 330, notice: 30, cost: 11400, currency: 'USD', auto: true, months: 12 },
];

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

export function generateSample(today, ownerAccountId) {
  return TEMPLATES.map((t) => ({
    vendor: t.vendor,
    product: t.product,
    ownerAccountId,
    annualCost: t.cost,
    currency: t.currency,
    termEndDate: addDays(today, t.offset + t.notice),
    noticePeriodDays: t.notice,
    autoRenew: t.auto,
    renewalTermMonths: t.months,
    contractUrl: `https://example.com/contracts/${slug(t.vendor)}`,
    sample: true,
  }));
}
