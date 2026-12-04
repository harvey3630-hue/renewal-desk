// Red-team probes (r1). Read-only against src/. Each test states the claim it attacks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  addDays, addMonths, diffDays, noticeDeadline, statusFor, derive, todayUTC, parseDate,
} from '../../src/core/dates.js';
import { generateSample } from '../../src/core/sample.js';
import { createService } from '../../src/core/service.js';
import { parseContractInput } from '../../src/core/validate.js';
import { FakeJira, FakeStore } from '../helpers/fakes.js';

const CTX = { accountId: 'acct-admin' };
const mk = (jiraOpts = {}, now = () => new Date('2027-03-10T09:00:00Z')) => {
  const jira = new FakeJira(jiraOpts);
  const store = new FakeStore();
  return { jira, store, svc: createService({ jira, store, now }) };
};

// ---- independent oracle for date math (plain Date.UTC, no shared code) ----
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const utc = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };

test('RT1 cross-year / leap-day / notice > term / deadline day', () => {
  // cross year: term 2027-01-10 notice 90 -> 2026-10-12
  assert.equal(noticeDeadline('2027-01-10', 90), iso(utc('2027-01-10') - 90 * 86400000));
  // leap: term 2028-03-01 notice 1 -> 2028-02-29
  assert.equal(noticeDeadline('2028-03-01', 1), '2028-02-29');
  assert.equal(noticeDeadline('2028-02-29', 365), iso(utc('2028-02-29') - 365 * 86400000));
  assert.equal(noticeDeadline('2029-03-01', 1), '2029-02-28');
  // addMonths clamps
  assert.equal(addMonths('2028-02-29', 12), '2029-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2027-12-31', 2), '2028-02-29');
  assert.equal(addMonths('2027-11-30', 3), '2028-02-29');
  assert.equal(addMonths('2027-12-15', 24), '2029-12-15');
  // notice period larger than the whole term (term ended long ago) still gives a valid date
  assert.equal(noticeDeadline('2027-01-05', 730), iso(utc('2027-01-05') - 730 * 86400000));
  // today == deadline day
  const c = { termEndDate: '2027-04-10', noticePeriodDays: 30, autoRenew: true, annualCost: 1200, renewalTermMonths: 12 };
  assert.equal(derive(c, '2027-03-11').daysLeft, 0);
  assert.equal(derive(c, '2027-03-11').status, 'urgent');
  assert.equal(derive(c, '2027-03-12').status, 'missed');
  // 7/8 and 30/31 boundaries
  assert.equal(statusFor(c, '2027-03-04'), 'urgent');     // 7 left
  assert.equal(statusFor(c, '2027-03-03'), 'due-soon');   // 8 left
  assert.equal(statusFor(c, '2027-02-09'), 'due-soon');   // 30 left
  assert.equal(statusFor(c, '2027-02-08'), 'ok');         // 31 left
  // brute-force every day 2027..2029 against oracle
  for (let t = utc('2027-01-01'); t < utc('2030-01-01'); t += 86400000) {
    const today = iso(t);
    const left = Math.round((utc('2028-02-29') - 45 * 86400000 - t) / 86400000);
    const got = derive({ ...c, termEndDate: '2028-02-29', noticePeriodDays: 45 }, today).daysLeft;
    assert.equal(got, left, today);
  }
});

test('RT2 weird calendar inputs are rejected, not rolled over', () => {
  for (const bad of ['2027-02-29', '2027-13-01', '2027-00-10', '2027-04-31', '2027-4-5', '2027-04-05T00:00:00Z', ' 2027-04-05', '0000-01-01', '0099-01-01']) {
    assert.throws(() => parseDate(bad), /Invalid date/, bad);
  }
  assert.doesNotThrow(() => parseDate('2028-02-29'));
});

test('RT3 same instant, different process TZ -> identical derived output (UTC-8 / UTC+8 / UTC+14)', () => {
  // Resolve relative to this file, not the current directory (the test used to fail when run from another folder).
  const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'core');
  const datesUrl = pathToFileURL(path.join(srcDir, 'dates.js')).href;
  const sampleUrl = pathToFileURL(path.join(srcDir, 'sample.js')).href;
  const code = `
    import { todayUTC, derive } from '${datesUrl}';
    import { generateSample } from '${sampleUrl}';
    const out = [];
    for (const iso of ['2027-12-31T23:30:00-08:00', '2028-02-29T00:30:00+08:00', '2028-02-28T23:59:59.999Z', '2027-03-14T02:30:00-05:00']) {
      const today = todayUTC(new Date(iso));
      out.push([today, generateSample(today, 'a').map((c) => { const d = derive(c, today); return [c.termEndDate, d.noticeDeadline, d.daysLeft, d.status, d.exposure, d.nextTermEnd]; })]);
    }
    console.log(JSON.stringify(out));
    console.log(new Date('2027-03-10T16:30:00Z').getDate());   // local date -> proves TZ really differs
  `;
  const results = {};
  for (const tz of ['America/Los_Angeles', 'Asia/Taipei', 'Pacific/Kiritimati', 'UTC']) {
    const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', code], {
      env: { ...process.env, TZ: tz }, encoding: 'utf8', windowsHide: true,
    }).trim().split('\n');
    results[tz] = { json: stdout[0], localDate: stdout[1] };
  }
  const jsons = new Set(Object.values(results).map((r) => r.json));
  assert.equal(jsons.size, 1, 'derived output differs between time zones');
  const locals = new Set(Object.values(results).map((r) => r.localDate));
  assert.ok(locals.size > 1, 'sanity: the local calendar date should differ across the TZs used');
});

test('RT4 sample invariant on awkward install days (leap day, year end, today=2028-02-29)', () => {
  for (const today of ['2028-02-29', '2027-12-31', '2028-12-31', '2029-02-28', '2028-03-01']) {
    const s = generateSample(today, 'x').map((c) => derive(c, today));
    assert.equal(s.filter((d) => d.status === 'missed').length, 1, today);
    assert.equal(s.filter((d) => d.status === 'urgent' || d.status === 'due-soon').length, 3, today);
    assert.equal(s.filter((d) => d.daysLeft >= 0 && d.daysLeft <= 30).length, 3, today);
  }
});

// ---------------- service level ----------------

test('RT5 [BUG?] an invisible (404) issue makes loadAll delete its index entry; an asApp run without browse permission wipes the whole index', async () => {
  const { jira, store, svc } = mk();
  await svc.loadSample({}, CTX);
  assert.equal((await store.list('contract:')).length, 12);
  const realGet = jira.getIssue.bind(jira);
  jira.getIssue = async () => null;                // what Jira returns (404) when the caller cannot browse the project
  const r = await svc.listUpcomingRenewals({});
  assert.equal(r.count, 0);
  jira.getIssue = realGet;                          // permission restored
  const after = (await store.list('contract:')).length;
  console.log('index entries after one invisible run:', after);
  assert.equal(after, 12, 'index was wiped by a single permission-less read');
});

test('RT6 [BUG?] after the wipe, Load sample data creates a second set of 12 (duplicates)', async () => {
  const { jira, store, svc } = mk();
  await svc.loadSample({}, CTX);
  const realGet = jira.getIssue.bind(jira);
  jira.getIssue = async () => null;
  await svc.getTimeline();
  jira.getIssue = realGet;
  const r = await svc.loadSample({}, CTX);
  console.log('second loadSample created:', r.created, 'issues in jira:', jira.issues.size);
  assert.equal(jira.issues.size, 12, 'duplicates created');
});

test('RT7 [BUG?] clearSample drops index entries of REAL contracts the caller cannot see', async () => {
  const { jira, store, svc } = mk();
  await svc.loadSample({}, CTX);
  const real = await svc.addContract({ vendor: 'RealCo', annualCost: 100, termEndDate: '2027-06-01', noticePeriodDays: 30, autoRenew: true }, CTX);
  assert.equal(real.ok, true);
  const realKey = real.contract.issueKey;
  const realGet = jira.getIssue.bind(jira);
  jira.getIssue = async (k) => (k === realKey ? null : realGet(k));
  await svc.clearSample();
  jira.getIssue = realGet;
  const still = (await store.list('contract:')).some((e) => e.key === `contract:${realKey}`);
  assert.equal(still, true, 'real contract index entry was deleted by Clear sample data');
});

test('RT8 [BUG?] one failing comment aborts the whole daily run (later contracts never reminded)', async () => {
  const { jira, store, svc } = mk();
  await svc.loadSample({}, CTX);
  let n = 0;
  const realAdd = jira.addComment.bind(jira);
  jira.addComment = async (k, a) => { n += 1; if (n === 1) throw new Error('Jira 403: no permission'); return realAdd(k, a); };
  let threw = false;
  try { await svc.runDailyReminders(); } catch { threw = true; }
  console.log('threw:', threw, 'comments written:', jira.comments.length);
  assert.equal(threw, false, 'runDailyReminders must isolate per-issue failures');
});

test('RT9 [BUG?] one corrupt issue property breaks list/timeline for everyone', async () => {
  const { jira, svc } = mk();
  await svc.loadSample({}, CTX);
  const k = [...jira.issues.keys()][3];
  jira.issues.get(k).property.annualCost = 'abc';
  let err;
  try { await svc.getTimeline(); } catch (e) { err = e; }
  console.log('timeline error:', err && err.message);
  assert.equal(err, undefined, 'timeline should skip/flag one bad record, not fail wholesale');
});

test('RT10 [BUG?] add-contract with LLM-supplied projectKey auto-creates an arbitrary Jira project', async () => {
  const { jira, svc } = mk();
  const r = await svc.addContract({ vendor: 'V', annualCost: 1, termEndDate: '2027-06-01', noticePeriodDays: 10, autoRenew: true, projectKey: 'EVIL1' }, CTX);
  console.log('addContract ok:', r.ok, 'createdProjects:', jira.createdProjects);
  assert.deepEqual(jira.createdProjects, [], 'a project was created from model-supplied input');
});

test('RT11 reminders: same threshold once, per-day repeat, no repeat after decision, owner-less contract', async () => {
  let now = new Date('2027-03-10T09:00:00Z');
  const { jira, store, svc } = mk({}, () => now);
  await svc.loadSample({}, CTX);
  await svc.runDailyReminders();
  const first = jira.comments.length;
  await svc.runDailyReminders();
  await svc.runDailyReminders();
  assert.equal(jira.comments.length, first, 'same day repeat');
  now = new Date('2027-03-11T09:00:00Z');
  await svc.runDailyReminders();
  const next = jira.comments.length - first;
  console.log('day1 comments', first, 'day2 new comments', next);
  // day2: only contracts that crossed a threshold may be commented
  assert.ok(next <= 1);
});

test('RT12 validation: hostile / odd LLM inputs', () => {
  const base = { vendor: 'V', annualCost: 10, termEndDate: '2027-06-01', noticePeriodDays: 30, autoRenew: true };
  assert.equal(parseContractInput({ ...base, annualCost: '0x10' }).ok, false);            // fixed (r1 item 9): hex string rejected
  assert.equal(parseContractInput({ ...base, annualCost: 'Infinity' }).ok, false);
  assert.equal(parseContractInput({ ...base, annualCost: 1e21 }).ok, false);             // fixed (r1 item 9): above 1e12 rejected
  assert.equal(parseContractInput({ ...base, noticePeriodDays: 30.5 }).ok, false);
  assert.equal(parseContractInput({ ...base, termEndDate: '2027-02-30' }).ok, false);
  assert.equal(parseContractInput({ ...base, contractUrl: 'javascript:alert(1)' }).ok, false);
  assert.equal(parseContractInput({ ...base, vendor: '<script>alert(1)</script>' }).ok, true); // stored as text; rendered as text by UI Kit
  assert.equal(parseContractInput({ ...base, sample: true }).value.sample, undefined);   // cannot forge the sample flag
  assert.equal(parseContractInput({ ...base, ownerAccountId: 'victim' }).value.ownerAccountId, undefined);
  assert.equal(parseContractInput({ ...base, vendor: 'x'.repeat(5000) }).ok, false);     // fixed (r1 item 9): vendor capped at 100
});

test('RT13 record-decision / save-notice-draft on a non-contract or foreign key', async () => {
  const { svc } = mk();
  assert.equal((await svc.recordDecision({ issueKey: 'ABC-1', decision: 'cancel' }, CTX)).ok, false);
  assert.equal((await svc.recordDecision({ issueKey: '../../etc', decision: 'cancel' }, CTX)).ok, false);
  assert.equal((await svc.saveNoticeDraft({ issueKey: 'RENEW-1', draftText: 'x' }, CTX)).ok, false);
});

test('RT14 long vendor name makes the Jira summary exceed 255 chars (Jira rejects)', async () => {
  const { jira, svc } = mk();
  const r = await svc.addContract({ vendor: 'x'.repeat(300), annualCost: 1, termEndDate: '2027-06-01', noticePeriodDays: 10, autoRenew: true }, CTX);
  assert.equal(r.ok, false, 'over-long vendor must be rejected before Jira is called');
  // longest accepted input still gives a summary Jira accepts
  const ok = await svc.addContract({ vendor: 'x'.repeat(100), product: 'y'.repeat(100), annualCost: 1, termEndDate: '2027-06-01', noticePeriodDays: 10, autoRenew: true }, CTX);
  assert.equal(ok.ok, true);
  const s = [...jira.issues.values()][0].summary;
  assert.ok(s.length <= 255, `summary ${s.length} chars`);
});
