import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateSample } from '../src/core/sample.js';
import { addDays, derive } from '../src/core/dates.js';

const REAL_BRANDS = [
  'figma', 'slack', 'zoom', 'salesforce', 'microsoft', 'google', 'adobe', 'atlassian', 'jira', 'aws',
  'amazon', 'oracle', 'sap', 'github', 'notion', 'dropbox', 'docusign', 'hubspot', 'workday', 'asana',
];

function countByStatus(today) {
  const counts = {};
  for (const c of generateSample(today, 'acct-1')) {
    const s = derive(c, today).status;
    counts[s] = (counts[s] ?? 0) + 1;
  }
  return counts;
}

test('sample data has exactly 12 contracts with unique fictional vendors', () => {
  const list = generateSample('2027-01-15', 'acct-1');
  assert.equal(list.length, 12);
  assert.equal(new Set(list.map((c) => c.vendor)).size, 12);
  for (const c of list) {
    const name = `${c.vendor} ${c.product}`.toLowerCase();
    for (const brand of REAL_BRANDS) {
      assert.ok(!new RegExp(`\\b${brand}\\b`).test(name), `${c.vendor} looks like a real brand (${brand})`);
    }
    assert.equal(c.ownerAccountId, 'acct-1');
    assert.equal(c.sample, true);
  }
});

test('for 800 consecutive days (leap day, year ends) there are always exactly 3 within 30 days and 1 missed', () => {
  let day = '2027-01-01';
  for (let i = 0; i < 800; i += 1) {
    const counts = countByStatus(day);
    const within30 = (counts['due-soon'] ?? 0) + (counts.urgent ?? 0);
    assert.equal(within30, 3, `${day}: due-soon+urgent = ${within30}`);
    assert.equal(counts.missed, 1, `${day}: missed = ${counts.missed}`);
    assert.ok((counts.urgent ?? 0) >= 1, `${day}: expected at least one urgent`);
    day = addDays(day, 1);
  }
});

test('sample data covers auto-renew and non-auto-renew, a zero-day notice and a non-12-month term', () => {
  const list = generateSample('2027-01-15', 'acct-1');
  assert.ok(list.some((c) => c.autoRenew === false));
  assert.ok(list.some((c) => c.noticePeriodDays === 0));
  assert.ok(list.some((c) => c.renewalTermMonths !== 12));
  assert.ok(list.some((c) => c.currency !== 'USD'));
});

test('the missed contract is auto-renewing and its notice date is in the past', () => {
  const today = '2027-05-20';
  const missed = generateSample(today, 'acct-1').filter((c) => derive(c, today).status === 'missed');
  assert.equal(missed.length, 1);
  assert.equal(missed[0].autoRenew, true);
  assert.ok(derive(missed[0], today).daysLeft < 0);
});
