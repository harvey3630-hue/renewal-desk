import { derive, todayUTC } from './dates.js';
import { parseContractInput } from './validate.js';
import { generateSample } from './sample.js';
import { doc, docFromPlainText, textNode, mentionNode } from './adf.js';

// Core logic of Renewal Desk. It knows nothing about Forge: the Jira REST calls (`jira`) and the key-value
// store (`store`) are injected, so everything here is unit-tested with in-memory fakes.
//
// jira interface (see src/forge/jira.js for the real implementation):
//   getProject(key) -> {key, issueTypes:[{id,name,subtask}]} | null
//   listProjects() -> [{key,name}]                                 (the app never creates projects)
//   createIssue({projectKey,issueTypeId,summary,description,labels,assigneeAccountId}) -> {key}
//   getIssue(key) -> {key, summary, status, assignee, labels, property} | null
//   setProperty(key, value), addComment(key, adf), addLabel(key, label), deleteIssue(key)
//   transitionByName(key, names[]) -> transition name used | null
//   baseUrl() -> string | null
// store interface: get(key), set(key, value), delete(key), list(prefix) -> [{key,value}]

export const DEFAULT_PROJECT_KEY = 'RENEW';
export const PROPERTY_KEY = 'renewalDesk.contract';
const INDEX = 'contract:';
const REMINDED = 'reminded:';
const CONFIG_PROJECT = 'config:project';
const DECISIONS = ['renew', 'cancel', 'renegotiate'];
const DECISION_TRANSITIONS = {
  renew: ['Renewed', 'Renew decided'],
  cancel: ['Cancelled', 'Canceled', 'Cancel decided'],
  renegotiate: ['Renegotiating', 'Renegotiate'],
};
const LEVEL_RANK = { 'due-soon': 1, urgent: 2, missed: 3 };

const fail = (error) => ({ ok: false, error });

function money(amount, currency) {
  const [int, dec] = amount.toFixed(2).split('.');
  return `${currency} ${int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${dec}`;
}

function daysPhrase(n) {
  if (n === 0) return 'today';
  if (n > 0) return `in ${n} day${n === 1 ? '' : 's'}`;
  return `${-n} day${n === -1 ? '' : 's'} ago`;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

function pickIssueType(project) {
  const types = (project.issueTypes ?? []).filter((t) => !t.subtask);
  return types.find((t) => t.name.toLowerCase() === 'task')
    ?? types.find((t) => t.name.toLowerCase() !== 'epic')
    ?? types[0];
}

export function createService({ jira, store, now = () => new Date() }) {
  const today = () => todayUTC(now());

  async function view(issue, base, asOf) {
    const c = issue.property;
    const d = derive(c, asOf);
    const ownerName = issue.assignee && issue.assignee.accountId === c.ownerAccountId ? issue.assignee.displayName : null;
    const out = {
      issueKey: issue.key,
      issueUrl: `${base ?? ''}/browse/${issue.key}`,
      vendor: c.vendor,
      product: c.product,
      owner: { accountId: c.ownerAccountId ?? null, name: ownerName },
      annualCost: c.annualCost,
      currency: c.currency,
      termEndDate: c.termEndDate,
      noticePeriodDays: c.noticePeriodDays,
      autoRenew: c.autoRenew,
      renewalTermMonths: c.renewalTermMonths,
      contractUrl: c.contractUrl ?? null,
      ...d,
      stage: c.stage ?? 'tracking',
      decision: c.decision ?? null,
      jiraStatus: issue.status ?? null,
      isSample: c.sample === true,
    };
    const renewal = c.autoRenew
      ? `auto-renews for ${c.renewalTermMonths} months until ${d.nextTermEnd} at ${money(d.exposure, c.currency)} if no action is taken`
      : 'does not auto-renew';
    out.summaryLine = `${issue.key} ${c.vendor} (${c.product}): notice deadline ${d.noticeDeadline} (${daysPhrase(d.daysLeft)}), term ends ${c.termEndDate}; ${renewal}; status ${d.status}.`;
    return out;
  }

  /**
   * Reads every indexed issue. A failure on one issue never fails the whole read and never deletes the index entry
   * (a 404 can also mean "no permission"): the issue is skipped and reported in `skipped`.
   */
  async function loadAll() {
    const entries = await store.list(INDEX);
    const base = await jira.baseUrl();
    const asOf = today();
    const skipped = [];
    const loaded = await mapLimit(entries, 8, async (e) => {
      const issueKey = e.key.slice(INDEX.length);
      try {
        const issue = await jira.getIssue(issueKey);
        if (!issue) { skipped.push({ issueKey, reason: 'not readable (deleted, or no permission)' }); return null; }
        if (!issue.property) { skipped.push({ issueKey, reason: 'no Renewal Desk contract data on this work item' }); return null; }
        return { issue, view: await view(issue, base, asOf) };
      } catch (err) {
        skipped.push({ issueKey, reason: String(err?.message ?? err).slice(0, 200) });
        return null;
      }
    });
    const items = loaded.filter(Boolean);
    items.sort((a, b) => a.view.noticeDeadline.localeCompare(b.view.noticeDeadline) || a.view.vendor.localeCompare(b.view.vendor));
    return { asOf, items, skipped };
  }

  function totals(views) {
    const t = {};
    for (const v of views) {
      if (v.exposure > 0) t[v.currency] = (t[v.currency] ?? 0) + v.exposure;
    }
    for (const k of Object.keys(t)) t[k] = Math.round(t[k] * 100) / 100;
    return t;
  }

  async function findOne(issueKey) {
    const key = String(issueKey ?? '').trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9]+-\d+$/.test(key)) return { error: 'issueKey must look like RENEW-12' };
    const issue = await jira.getIssue(key);
    if (!issue || !issue.property) return { error: `No Renewal Desk contract found for ${key}` };
    return { issue };
  }

  // The app never creates Jira projects: it only writes into a project that already exists and that the user can see.
  async function resolveProject(rawKey) {
    const key = String(rawKey ?? DEFAULT_PROJECT_KEY).trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9]{1,9}$/.test(key)) return { error: 'projectKey must be 2-10 letters/digits starting with a letter, e.g. RENEW' };
    const project = await jira.getProject(key);
    if (!project) return { error: `Project ${key} was not found, or you cannot see it. Choose an existing Jira project.` };
    const issueType = pickIssueType(project);
    if (!issueType) return { error: `Project ${key} has no usable (non-subtask) issue type.` };
    return { key, issueType };
  }

  async function createContractIssue(projectKey, issueType, value, ownerAccountId, extra = {}) {
    const description = doc([
      `Vendor: ${value.vendor} - ${value.product}`,
      `Term ends ${value.termEndDate}; notice period ${value.noticePeriodDays} days; ${value.autoRenew ? 'auto-renews' : 'does not auto-renew'}.`,
      'Managed by Renewal Desk. Contract data lives in the issue property "renewalDesk.contract".',
    ]);
    const created = await jira.createIssue({
      projectKey,
      issueTypeId: issueType.id,
      summary: `${value.vendor} - ${value.product} renewal`,
      description,
      labels: ['renewal-desk', ...(extra.sample ? ['sample-data'] : [])],
      assigneeAccountId: ownerAccountId,
    });
    const property = { ...value, ownerAccountId, stage: 'tracking', createdAt: now().toISOString(), ...extra };
    await jira.setProperty(created.key, property);
    await store.set(`${INDEX}${created.key}`, { issueKey: created.key, sample: extra.sample === true });
    return created.key;
  }

  // The app does not roll a contract over to its next term, so say so when an auto-renewing term has already ended.
  function withNote(result) {
    const c = result.contract;
    if (c && c.autoRenew && c.daysLeft < 0 && result.asOf > c.termEndDate) {
      result.note = `The term end date ${c.termEndDate} has passed and this contract auto-renews, so it has probably already renewed. The dates shown are for the previous term and have not been rolled forward.`;
    }
    return result;
  }

  async function oneView(issueKey) {
    const issue = await jira.getIssue(issueKey);
    return view(issue, await jira.baseUrl(), today());
  }

  return {
    async listUpcomingRenewals(input = {}) {
      let withinDays = 90;
      if (input.withinDays !== undefined && input.withinDays !== null && input.withinDays !== '') {
        withinDays = typeof input.withinDays === 'string' && input.withinDays.trim() !== '' ? Number(input.withinDays) : input.withinDays;
        if (!Number.isInteger(withinDays) || withinDays < 0 || withinDays > 3650) return fail('withinDays must be a whole number between 0 and 3650');
      }
      const { asOf, items, skipped } = await loadAll();
      let contracts = items.map((i) => i.view).filter((v) => v.daysLeft <= withinDays && v.status !== 'lapsed');
      if (input.ownerAccountId) contracts = contracts.filter((v) => v.owner.accountId === input.ownerAccountId);
      const nameQuery = String(input.ownerName ?? '').trim().toLowerCase();
      if (nameQuery) contracts = contracts.filter((v) => (v.owner.name ?? '').toLowerCase().includes(nameQuery));
      return {
        ok: true,
        asOf,
        withinDays,
        skipped,
        count: contracts.length,
        missedCount: contracts.filter((v) => v.status === 'missed').length,
        totalExposureByCurrency: totals(contracts),
        note: 'Exposure = amount that auto-renews if no notice is sent (annualCost x renewalTermMonths / 12). Sorted by notice deadline; negative daysLeft = deadline already passed.',
        contracts,
      };
    },

    async getContract(input = {}) {
      if (input.issueKey && String(input.issueKey).trim()) {
        const f = await findOne(input.issueKey);
        if (f.error) return fail(f.error);
        return withNote({ ok: true, asOf: today(), contract: await oneView(f.issue.key) });
      }
      const q = String(input.vendor ?? '').trim().toLowerCase();
      if (!q) return fail('Provide issueKey or vendor');
      const { asOf, items } = await loadAll();
      const exact = items.filter((i) => i.view.vendor.toLowerCase() === q);
      const hits = exact.length ? exact : items.filter((i) => `${i.view.vendor} ${i.view.product}`.toLowerCase().includes(q));
      if (hits.length === 0) return fail(`No contract found matching "${input.vendor}"`);
      if (hits.length > 1) return fail(`"${input.vendor}" matches several contracts: ${hits.map((h) => `${h.view.issueKey} ${h.view.vendor}`).join('; ')}. Ask for the issue key.`);
      return withNote({ ok: true, asOf, contract: hits[0].view });
    },

    /** Projects the current user can see, for the sample-data picker. Default = RENEW if present, else the first one. */
    async listProjects() {
      const projects = await jira.listProjects();
      const renew = projects.find((p) => p.key === DEFAULT_PROJECT_KEY);
      const chosen = renew ?? projects[0] ?? null;
      let note = null;
      if (!projects.length) note = 'No Jira project is visible to you. Create a project first, then reload this page.';
      else if (!renew) note = `There is no project with key ${DEFAULT_PROJECT_KEY}; ${chosen.key} is selected instead. Pick any project you like.`;
      return { ok: true, projects, defaultKey: chosen?.key ?? null, note };
    },

    async addContract(input = {}, ctx = {}) {
      const parsed = parseContractInput(input);
      if (!parsed.ok) return parsed;
      const stored = (await store.get(CONFIG_PROJECT)) ?? DEFAULT_PROJECT_KEY;
      const p = await resolveProject(input.projectKey || stored);
      if (p.error) return fail(p.error);
      const key = await createContractIssue(p.key, p.issueType, parsed.value, ctx.accountId);
      return { ok: true, contract: await oneView(key) };
    },

    async recordDecision(input = {}, ctx = {}) {
      const decision = String(input.decision ?? '').trim().toLowerCase();
      if (!DECISIONS.includes(decision)) return fail(`decision must be one of: ${DECISIONS.join(', ')}`);
      const f = await findOne(input.issueKey);
      if (f.error) return fail(f.error);
      const note = String(input.note ?? '').trim();
      const property = {
        ...f.issue.property,
        decision: { decision, note, decidedAt: now().toISOString(), decidedBy: ctx.accountId ?? null },
        stage: `decided-${decision}`,
      };
      await jira.setProperty(f.issue.key, property);
      await jira.addComment(f.issue.key, doc([
        `Renewal Desk: decision recorded - ${decision.toUpperCase()}.`,
        note || 'No note provided.',
      ]));
      const used = await jira.transitionByName(f.issue.key, DECISION_TRANSITIONS[decision]);
      if (!used) await jira.addLabel(f.issue.key, `renewal-desk-${decision}`);
      return { ok: true, jiraStatusChanged: Boolean(used), contract: await oneView(f.issue.key) };
    },

    async saveNoticeDraft(input = {}, ctx = {}) {
      const draft = String(input.draftText ?? '').trim();
      if (!draft) return fail('draftText is empty');
      if (draft.length > 20000) return fail('draftText is too long (max 20000 characters)');
      const f = await findOne(input.issueKey);
      if (f.error) return fail(f.error);
      const body = docFromPlainText(draft);
      body.content.unshift(...doc(['Renewal Desk - NON-RENEWAL NOTICE DRAFT (not sent; review before sending)']).content);
      await jira.addComment(f.issue.key, body);
      await jira.setProperty(f.issue.key, {
        ...f.issue.property, stage: 'notice-drafted', noticeDraftSavedAt: now().toISOString(), noticeDraftBy: ctx.accountId ?? null,
      });
      const used = await jira.transitionByName(f.issue.key, ['Notice drafted']);
      if (!used) await jira.addLabel(f.issue.key, 'notice-drafted');
      return { ok: true, jiraStatusChanged: Boolean(used), contract: await oneView(f.issue.key) };
    },

    async loadSample(input = {}, ctx = {}) {
      // Idempotency uses the index only (no Jira reads), so a permission problem can never cause duplicates.
      const existing = (await store.list(INDEX)).filter((e) => e.value?.sample === true);
      if (existing.length > 0) {
        const complete = existing.length >= generateSample(today(), 'x').length;
        return {
          ok: true,
          created: 0,
          message: complete
            ? `Sample data is already loaded (${existing.length} contracts).`
            : `Sample data is only partly loaded (${existing.length} contracts). Click Clear sample data, then Load sample data again.`,
          projectKey: existing[0].key.slice(INDEX.length).split('-')[0],
        };
      }
      if (!ctx.accountId) return fail('Cannot determine the current user.');
      const stored = (await store.get(CONFIG_PROJECT)) ?? DEFAULT_PROJECT_KEY;
      const p = await resolveProject(input.projectKey || stored);
      if (p.error) return fail(p.error);
      const sample = generateSample(today(), ctx.accountId);
      const keys = await mapLimit(sample, 4, (s) => createContractIssue(p.key, p.issueType, s, ctx.accountId, { sample: true }));
      await store.set(CONFIG_PROJECT, p.key);
      return { ok: true, created: keys.length, projectKey: p.key, issueKeys: keys };
    },

    /** Deletes only work items we just read and saw flagged sample:true. Anything unreadable is left alone, index included. */
    async clearSample() {
      const entries = await store.list(INDEX);
      let deleted = 0;
      let left = 0;
      let firstReason = null;
      await mapLimit(entries, 4, async (e) => {
        const key = e.key.slice(INDEX.length);
        try {
          const issue = await jira.getIssue(key);
          if (issue && issue.property?.sample === true) {
            await jira.deleteIssue(key);
            await store.delete(e.key);
            await store.delete(`${REMINDED}${key}`);
            deleted += 1;
          }
        } catch (err) {
          left += 1;
          firstReason ??= String(err?.message ?? err).slice(0, 200);
          console.error(`Renewal Desk clear failed for ${key}:`, err?.message ?? err);
        }
      });
      if (left > 0) {
        // Never report a silent "Deleted 0": the usual cause is a missing "Delete work items" permission (live test: Jira 403).
        const why = `${left} could not be deleted (${firstReason}). Deleting work items needs the "Delete work items" permission in the project; ask a project administrator, then click Clear sample data again.`;
        if (deleted === 0) return fail(`Nothing was deleted: ${why}`);
        return { ok: true, deleted, failed: left, message: `Deleted ${deleted} sample contracts; ${why}` };
      }
      return { ok: true, deleted, failed: 0 };
    },

    async getTimeline() {
      const { asOf, items, skipped } = await loadAll();
      const contracts = items.map((i) => i.view);
      const horizon = contracts.filter((v) => v.daysLeft <= 90 && v.status !== 'lapsed');
      return {
        ok: true,
        asOf,
        contracts,
        skipped,
        sampleCount: contracts.filter((v) => v.isSample).length,
        projectKey: (await store.get(CONFIG_PROJECT)) ?? DEFAULT_PROJECT_KEY,
        totalExposureByCurrency: totals(horizon),
        horizonDays: 90,
      };
    },

    /** Called by the daily scheduled trigger. One reminder comment per contract per threshold. */
    async runDailyReminders() {
      const { items, skipped: unreadable } = await loadAll();
      let commented = 0;
      let skipped = unreadable.length;
      let failed = 0;
      for (const { view: v } of items) {
        // One failing work item (no permission, deleted, Jira error) must never stop the others.
        try {
          const rank = LEVEL_RANK[v.status];
          if (!rank || v.decision) { skipped += 1; continue; }
          const state = (await store.get(`${REMINDED}${v.issueKey}`)) ?? { levels: [] };
          if (state.levels.includes(v.status)) { skipped += 1; continue; }
          const detail = {
            'due-soon': `the notice deadline ${v.noticeDeadline} is ${v.daysLeft} days away. Decide whether to renew, renegotiate or cancel.`,
            urgent: `only ${v.daysLeft} day${v.daysLeft === 1 ? '' : 's'} left to send notice (deadline ${v.noticeDeadline}).`,
            missed: `the notice deadline ${v.noticeDeadline} has passed; this contract auto-renews until ${v.nextTermEnd} for ${money(v.exposure, v.currency)}.`,
          }[v.status];
          const lead = v.owner.accountId ? [mentionNode(v.owner.accountId, `@${v.owner.name ?? 'owner'}`), textNode(' ')] : [];
          await jira.addComment(v.issueKey, doc([[...lead, textNode(`Renewal Desk reminder (${v.status}): ${v.vendor} - ${detail}`)]]));
          await store.set(`${REMINDED}${v.issueKey}`, { levels: [...state.levels, v.status] });
          commented += 1;
        } catch (err) {
          failed += 1;
          console.error(`Renewal Desk reminder failed for ${v.issueKey}:`, err?.message ?? err);
        }
      }
      return { ok: true, commented, skipped, failed };
    },
  };
}
