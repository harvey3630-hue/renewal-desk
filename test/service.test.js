import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../src/core/service.js';
import { FakeJira, FakeStore, FIXED_NOW } from './helpers/fakes.js';

const CTX = { accountId: 'acct-admin' };

function setup(opts = {}) {
  const jira = new FakeJira(opts);
  const store = new FakeStore();
  const svc = createService({ jira, store, now: FIXED_NOW });
  return { jira, store, svc };
}

async function loaded(opts) {
  const s = setup(opts);
  const r = await s.svc.loadSample({}, CTX);
  assert.equal(r.ok, true, JSON.stringify(r));
  return s;
}

test('loadSample writes 12 issues with properties and an index into the existing RENEW project, creating no project', async () => {
  const { jira, store, svc } = setup();
  const r = await svc.loadSample({}, CTX);
  assert.equal(r.ok, true);
  assert.equal(r.created, 12);
  assert.deepEqual(jira.createdProjects, []);
  assert.equal(jira.issues.size, 12);
  assert.equal((await store.list('contract:')).length, 12);
  const first = [...jira.issues.values()][0];
  assert.equal(first.issueTypeId, '10002'); // picks Task, not Epic or Subtask
  assert.equal(first.property.sample, true);
  assert.equal(first.assignee.accountId, 'acct-admin');
});

test('loadSample uses an existing project and picks a real non-subtask issue type', async () => {
  const projects = { RENEW: { key: 'RENEW', name: 'x', issueTypes: [{ id: '7', name: 'Story', subtask: false }, { id: '8', name: 'Sub-task', subtask: true }] } };
  const { jira, svc } = setup({ projects });
  const r = await svc.loadSample({}, CTX);
  assert.equal(r.ok, true);
  assert.deepEqual(jira.createdProjects, []);
  assert.equal([...jira.issues.values()][0].issueTypeId, '7');
});

test('loadSample is idempotent: a second click creates nothing', async () => {
  const { jira, svc } = await loaded();
  const again = await svc.loadSample({}, CTX);
  assert.equal(again.ok, true);
  assert.equal(again.created, 0);
  assert.equal(jira.issues.size, 12);
});

test('loadSample tells the user to clear and reload when an earlier load stopped halfway', async () => {
  const { jira, store, svc } = await loaded();
  await store.delete(`contract:${[...jira.issues.keys()][0]}`); // simulate a load that died after 11 of 12
  const r = await svc.loadSample({}, CTX);
  assert.equal(r.ok, true);
  assert.equal(r.created, 0);
  assert.match(r.message, /partly loaded \(11/);
  assert.match(r.message, /Clear sample data/);
});

test('loadSample and addContract refuse a missing project and never create one', async () => {
  const { jira, svc } = setup({ projects: {} });
  const r = await svc.loadSample({}, CTX);
  assert.equal(r.ok, false);
  assert.match(r.error, /RENEW/);
  assert.match(r.error, /existing Jira project/);
  const a = await svc.addContract({ vendor: 'V', annualCost: 1, termEndDate: '2027-06-01', noticePeriodDays: 10, autoRenew: true, projectKey: 'NOPE' }, CTX);
  assert.equal(a.ok, false);
  assert.deepEqual(jira.createdProjects, []);
});

test('listProjects defaults to RENEW when present, else the first project with a hint', async () => {
  const withRenew = await setup().svc.listProjects();
  assert.equal(withRenew.defaultKey, 'RENEW');
  assert.equal(withRenew.note, null);
  const projects = { OPS: { key: 'OPS', name: 'Ops', issueTypes: [] }, ZED: { key: 'ZED', name: 'Zed', issueTypes: [] } };
  const without = await setup({ projects }).svc.listProjects();
  assert.equal(without.defaultKey, 'OPS');
  assert.match(without.note, /no project with key RENEW/);
  const none = await setup({ projects: {} }).svc.listProjects();
  assert.equal(none.defaultKey, null);
  assert.match(none.note, /No Jira project/);
});

test('listUpcomingRenewals ownerName matches the owner display name, case-insensitive and partial', async () => {
  const { svc } = await loaded();
  const hit = await svc.listUpcomingRenewals({ ownerName: 'USER ACCT-AD' }, CTX);
  assert.ok(hit.count > 0);
  assert.equal((await svc.listUpcomingRenewals({ ownerName: 'nobody' }, CTX)).count, 0);
});

test('get-contract adds a note when an auto-renewing term has already ended', async () => {
  const { svc: early } = await loaded();
  const jira = new FakeJira();
  const store = new FakeStore();
  let now = new Date('2027-03-10T09:00:00Z');
  const svc = createService({ jira, store, now: () => now });
  const a = await svc.addContract({ vendor: 'Old Co', annualCost: 10, termEndDate: '2027-04-30', noticePeriodDays: 10, autoRenew: true }, CTX);
  assert.equal((await svc.getContract({ issueKey: a.contract.issueKey })).note, undefined);
  now = new Date('2027-06-01T09:00:00Z');
  const r = await svc.getContract({ issueKey: a.contract.issueKey });
  assert.match(r.note, /already renewed/);
  void early;
});

test('one unreadable or corrupt work item is skipped and reported, the index entry is kept', async () => {
  const { jira, store, svc } = await loaded();
  const [bad, gone] = [...jira.issues.keys()];
  jira.issues.get(bad).property.annualCost = 'abc';
  jira.issues.delete(gone);
  const t = await svc.getTimeline();
  assert.equal(t.contracts.length, 10);
  assert.deepEqual(t.skipped.map((s) => s.issueKey).sort(), [bad, gone].sort());
  assert.equal((await store.list('contract:')).length, 12);
});

test('runDailyReminders counts failures and keeps going', async () => {
  const { jira, svc } = await loaded();
  const real = jira.addComment.bind(jira);
  let n = 0;
  jira.addComment = async (k, a) => { n += 1; if (n === 1) throw new Error('403'); return real(k, a); };
  const r = await svc.runDailyReminders();
  assert.equal(r.failed, 1);
  assert.equal(r.commented, 3);
});

test('loadSample accepts another existing project key', async () => {
  const projects = { OPS: { key: 'OPS', name: 'Ops', issueTypes: [{ id: '5', name: 'Task', subtask: false }] } };
  const { jira, svc } = setup({ projects });
  const r = await svc.loadSample({ projectKey: 'ops' }, CTX);
  assert.equal(r.ok, true);
  assert.ok([...jira.issues.keys()].every((k) => k.startsWith('OPS-')));
});

test('listUpcomingRenewals(90): sorted by notice deadline, missed first, with per-currency totals', async () => {
  const { svc } = await loaded();
  const r = await svc.listUpcomingRenewals({ withinDays: 90 }, CTX);
  assert.equal(r.asOf, '2027-03-10');
  assert.ok(r.contracts.length >= 5 && r.contracts.length < 12);
  const deadlines = r.contracts.map((c) => c.noticeDeadline);
  assert.deepEqual(deadlines, [...deadlines].sort());
  assert.equal(r.contracts[0].status, 'missed');
  assert.ok(r.contracts.every((c) => c.daysLeft <= 90));
  const usd = r.contracts.filter((c) => c.currency === 'USD').reduce((a, c) => a + c.exposure, 0);
  assert.equal(r.totalExposureByCurrency.USD, Math.round(usd * 100) / 100);
  assert.equal(r.missedCount, 1);
  assert.ok(r.contracts.every((c) => /^RENEW-\d+$/.test(c.issueKey) && c.issueUrl.endsWith(`/browse/${c.issueKey}`)));
  assert.ok(r.contracts.every((c) => typeof c.summaryLine === 'string' && c.summaryLine.includes(c.issueKey)));
});

test('listUpcomingRenewals defaults to 90 days and honours the owner filter', async () => {
  const { svc } = await loaded();
  const all = await svc.listUpcomingRenewals({}, CTX);
  assert.equal(all.withinDays, 90);
  const mine = await svc.listUpcomingRenewals({ ownerAccountId: 'acct-admin' }, CTX);
  assert.equal(mine.contracts.length, all.contracts.length);
  const nobody = await svc.listUpcomingRenewals({ ownerAccountId: 'someone-else' }, CTX);
  assert.equal(nobody.contracts.length, 0);
  assert.deepEqual(nobody.totalExposureByCurrency, {});
});

test('listUpcomingRenewals rejects nonsense withinDays', async () => {
  const { svc } = await loaded();
  assert.equal((await svc.listUpcomingRenewals({ withinDays: -3 }, CTX)).ok, false);
  assert.equal((await svc.listUpcomingRenewals({ withinDays: 'soon' }, CTX)).ok, false);
});

test('listUpcomingRenewals skips a deleted issue but never deletes its index entry', async () => {
  const { jira, store, svc } = await loaded();
  const gone = [...jira.issues.keys()][0];
  jira.issues.delete(gone);
  const r = await svc.listUpcomingRenewals({ withinDays: 3650 }, CTX);
  assert.equal(r.contracts.length, 11);
  assert.deepEqual(r.skipped.map((s) => s.issueKey), [gone]);
  assert.notEqual(await store.get(`contract:${gone}`), undefined);
});

test('getContract finds by issue key and by vendor name (case-insensitive, partial)', async () => {
  const { jira, svc } = await loaded();
  const first = [...jira.issues.values()][0];
  const byKey = await svc.getContract({ issueKey: first.key.toLowerCase() }, CTX);
  assert.equal(byKey.ok, true);
  assert.equal(byKey.contract.issueKey, first.key);
  const vendor = first.property.vendor;
  const byName = await svc.getContract({ vendor: vendor.toUpperCase().slice(0, 6) }, CTX);
  assert.equal(byName.ok, true);
  assert.equal(byName.contract.vendor, vendor);
});

test('getContract reports missing and ambiguous lookups instead of guessing', async () => {
  const { svc } = await loaded();
  const none = await svc.getContract({ vendor: 'zzzz-no-such-vendor' }, CTX);
  assert.equal(none.ok, false);
  assert.match(none.error, /no contract/i);
  const bad = await svc.getContract({}, CTX);
  assert.equal(bad.ok, false);
  const ambiguous = await svc.getContract({ vendor: ' ' }, CTX);
  assert.equal(ambiguous.ok, false);
});

test('addContract validates input and defaults the owner to the caller (never from inputs)', async () => {
  const { jira, svc } = await loaded();
  const bad = await svc.addContract({ vendor: 'X' }, CTX);
  assert.equal(bad.ok, false);
  const r = await svc.addContract({
    vendor: 'Granite Facilities', product: 'Cleaning', annualCost: 5000, currency: 'EUR',
    termEndDate: '2027-12-31', noticePeriodDays: 45, autoRenew: true, renewalTermMonths: 12,
  }, CTX);
  assert.equal(r.ok, true);
  assert.equal(r.contract.owner.accountId, 'acct-admin');
  assert.equal(r.contract.noticeDeadline, '2027-11-16');
  assert.equal(jira.issues.size, 13);
  assert.equal(jira.issues.get(r.contract.issueKey).property.sample, undefined);
});

test('recordDecision stores the decision, comments, and reports whether Jira status moved', async () => {
  const { jira, svc } = await loaded({ transitionNames: [] });
  const key = [...jira.issues.keys()][2];
  const r = await svc.recordDecision({ issueKey: key, decision: 'cancel', note: 'Replaced by in-house tool' }, CTX);
  assert.equal(r.ok, true);
  assert.equal(r.contract.decision.decision, 'cancel');
  assert.equal(r.contract.stage, 'decided-cancel');
  assert.equal(r.jiraStatusChanged, false);
  assert.equal(jira.comments.at(-1).key, key);
  assert.ok(JSON.stringify(jira.comments.at(-1).adf).includes('Replaced by in-house tool'));
  assert.ok(jira.issues.get(key).labels.includes('renewal-desk-cancel'));
});

test('recordDecision moves the Jira status only when a matching transition exists', async () => {
  const { jira, svc } = await loaded({ transitionNames: ['Renewed'] });
  const key = [...jira.issues.keys()][3];
  const r = await svc.recordDecision({ issueKey: key, decision: 'renew', note: '' }, CTX);
  assert.equal(r.jiraStatusChanged, true);
  assert.equal(jira.issues.get(key).status, 'Renewed');
});

test('recordDecision rejects unknown decisions and unknown issues', async () => {
  const { jira, svc } = await loaded();
  const key = [...jira.issues.keys()][0];
  assert.equal((await svc.recordDecision({ issueKey: key, decision: 'burn-it' }, CTX)).ok, false);
  assert.equal((await svc.recordDecision({ issueKey: 'RENEW-999', decision: 'renew' }, CTX)).ok, false);
});

test('saveNoticeDraft stores the draft as a comment, marks the stage, falls back to a label', async () => {
  const { jira, svc } = await loaded();
  const key = [...jira.issues.keys()][1];
  const r = await svc.saveNoticeDraft({ issueKey: key, draftText: 'Subject: Notice of non-renewal\n\nDear team,\nWe will not renew.' }, CTX);
  assert.equal(r.ok, true);
  assert.equal(r.contract.stage, 'notice-drafted');
  assert.equal(r.jiraStatusChanged, false);
  assert.ok(jira.issues.get(key).labels.includes('notice-drafted'));
  const text = JSON.stringify(jira.comments.at(-1).adf);
  assert.ok(text.includes('DRAFT') && text.includes('We will not renew.'));
});

test('saveNoticeDraft uses the "Notice drafted" transition when the workflow has it', async () => {
  const { jira, svc } = await loaded({ transitionNames: ['Notice drafted'] });
  const key = [...jira.issues.keys()][1];
  const r = await svc.saveNoticeDraft({ issueKey: key, draftText: 'Hello' }, CTX);
  assert.equal(r.jiraStatusChanged, true);
  assert.equal(jira.issues.get(key).status, 'Notice drafted');
});

test('saveNoticeDraft rejects an empty draft', async () => {
  const { jira, svc } = await loaded();
  const key = [...jira.issues.keys()][1];
  assert.equal((await svc.saveNoticeDraft({ issueKey: key, draftText: '   ' }, CTX)).ok, false);
});

test('clearSample deletes sample issues and index entries but keeps real contracts', async () => {
  const { jira, store, svc } = await loaded();
  const real = await svc.addContract({
    vendor: 'Real Vendor', product: 'P', annualCost: 1, termEndDate: '2027-12-31', noticePeriodDays: 10, autoRenew: false,
  }, CTX);
  const r = await svc.clearSample({}, CTX);
  assert.equal(r.ok, true);
  assert.equal(r.deleted, 12);
  assert.deepEqual([...jira.issues.keys()], [real.contract.issueKey]);
  assert.equal((await store.list('contract:')).length, 1);
});

// Found on the live demo site (2026-12-04): the user had no Delete work items permission in the project; Jira answered 403 for every
// delete, and the page said "Deleted 0 sample contracts." with no hint why. Failure must be visible and carry the reason.
test('clearSample reports the failure (and the reason) when Jira refuses every delete', async () => {
  const { jira, store, svc } = await loaded();
  jira.deleteIssue = async () => { throw new Error('Jira 403: you do not have permission to delete work items in this project.'); };
  const r = await svc.clearSample({}, CTX);
  assert.equal(r.ok, false);
  assert.match(r.error, /Delete work items/i);
  assert.match(r.error, /403/);
  assert.equal(jira.issues.size, 12, 'nothing may be deleted');
  assert.equal((await store.list('contract:')).length, 12, 'index must stay intact so a retry works');
});

test('clearSample partly failing still reports the deleted count and a warning', async () => {
  const { jira, svc } = await loaded();
  const realDelete = jira.deleteIssue.bind(jira);
  let n = 0;
  jira.deleteIssue = async (k) => { n += 1; if (n <= 2) throw new Error('Jira 403: nope'); return realDelete(k); };
  const r = await svc.clearSample({}, CTX);
  assert.equal(r.ok, true);
  assert.equal(r.deleted, 10);
  assert.equal(r.failed, 2);
  assert.match(r.message, /10/);
  assert.match(r.message, /2 could not be deleted/);
});

test('runDailyReminders comments once per threshold, mentioning the owner', async () => {
  const { jira, svc } = await loaded();
  const first = await svc.runDailyReminders();
  const expected = (await svc.listUpcomingRenewals({ withinDays: 30 }, CTX)).contracts.length;
  assert.equal(first.commented, expected);
  assert.ok(expected >= 4); // 3 within 30 days + 1 missed
  assert.ok(jira.comments.every((c) => JSON.stringify(c.adf).includes('"type":"mention"')));
  const second = await svc.runDailyReminders();
  assert.equal(second.commented, 0); // same threshold: no repeat
  assert.equal(jira.comments.length, expected);
});

test('runDailyReminders re-notifies when a contract crosses into a worse threshold', async () => {
  const jira = new FakeJira();
  const store = new FakeStore();
  let now = new Date('2027-03-10T09:00:00Z');
  const svc = createService({ jira, store, now: () => now });
  await svc.addContract({
    vendor: 'Drift Co', product: 'P', annualCost: 1200, termEndDate: '2027-04-30', noticePeriodDays: 10,
    autoRenew: true, ownerAccountId: 'ignored-input',
  }, CTX);
  // deadline 2027-04-20
  now = new Date('2027-03-25T09:00:00Z'); // 26 days -> due-soon
  assert.equal((await svc.runDailyReminders()).commented, 1);
  now = new Date('2027-04-15T09:00:00Z'); // 5 days -> urgent
  assert.equal((await svc.runDailyReminders()).commented, 1);
  assert.equal((await svc.runDailyReminders()).commented, 0);
  now = new Date('2027-04-22T09:00:00Z'); // passed -> missed
  assert.equal((await svc.runDailyReminders()).commented, 1);
  assert.equal(jira.comments.length, 3);
});

test('runDailyReminders stays quiet for contracts that already have a decision', async () => {
  const { jira, svc } = await loaded();
  for (const [key, i] of jira.issues) {
    await svc.recordDecision({ issueKey: key, decision: 'renew', note: 'ok' }, CTX);
    void i;
  }
  const before = jira.comments.length;
  const r = await svc.runDailyReminders();
  assert.equal(r.commented, 0);
  assert.equal(jira.comments.length, before);
});
