// Thin wrapper over Jira Cloud REST v3 using @forge/api. Not unit-tested (needs a real site);
// kept small on purpose. Every endpoint below was exercised on a live Jira Cloud site (see README).
import { route } from '@forge/api';
import { PROPERTY_KEY } from '../core/service.js';

export class JiraError extends Error {
  constructor(status, message) {
    super(`Jira ${status}: ${message}`);
    this.status = status;
  }
}

async function failure(res) {
  let detail = '';
  try {
    const j = await res.json();
    detail = [...(j.errorMessages ?? []), ...Object.values(j.errors ?? {})].join('; ');
  } catch { /* body was not JSON */ }
  return new JiraError(res.status, detail.slice(0, 300) || res.statusText || 'request failed');
}

/** requester = api.asUser() (actions, UI) or api.asApp() (scheduled trigger). */
export function createJira(requester) {
  const call = (r, method = 'GET', body) => requester.requestJira(r, {
    method,
    headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  async function getProject(key) {
    const res = await call(route`/rest/api/3/project/${key}`);
    if (res.status === 404) return null;
    if (!res.ok) throw await failure(res);
    const p = await res.json();
    return { key: p.key, issueTypes: p.issueTypes ?? [] };
  }

  /** Projects the calling user can see (first 100, ordered by key). */
  async function listProjects() {
    const res = await call(route`/rest/api/3/project/search?maxResults=100&orderBy=key`);
    if (!res.ok) throw await failure(res);
    return ((await res.json()).values ?? []).map((p) => ({ key: p.key, name: p.name }));
  }

  async function createIssue({ projectKey, issueTypeId, summary, description, labels, assigneeAccountId }) {
    const base = { project: { key: projectKey }, issuetype: { id: issueTypeId }, summary, description };
    const variants = [
      { ...base, labels, ...(assigneeAccountId ? { assignee: { accountId: assigneeAccountId } } : {}) },
      { ...base, labels },
      base, // some create screens hide labels
    ];
    let last;
    for (const fields of variants) {
      const res = await call(route`/rest/api/3/issue`, 'POST', { fields });
      if (res.ok) return { key: (await res.json()).key };
      last = await failure(res);
      if (res.status !== 400) break;
    }
    throw last;
  }

  async function getIssue(key) {
    const res = await call(route`/rest/api/3/issue/${key}?fields=summary,status,assignee,labels&properties=${PROPERTY_KEY}`);
    if (res.status === 404) return null;
    if (!res.ok) throw await failure(res);
    const i = await res.json();
    let property = i.properties?.[PROPERTY_KEY] ?? null;
    if (property === null) {
      const pr = await call(route`/rest/api/3/issue/${key}/properties/${PROPERTY_KEY}`);
      if (pr.ok) property = (await pr.json()).value ?? null;
    }
    return {
      key: i.key,
      summary: i.fields?.summary,
      status: i.fields?.status?.name ?? null,
      assignee: i.fields?.assignee ? { accountId: i.fields.assignee.accountId, displayName: i.fields.assignee.displayName } : null,
      labels: i.fields?.labels ?? [],
      property,
    };
  }

  async function setProperty(key, value) {
    const res = await call(route`/rest/api/3/issue/${key}/properties/${PROPERTY_KEY}`, 'PUT', value);
    if (!res.ok) throw await failure(res);
  }

  async function addComment(key, adf) {
    const res = await call(route`/rest/api/3/issue/${key}/comment`, 'POST', { body: adf });
    if (!res.ok) throw await failure(res);
  }

  /** Moves the issue only if a transition (or its target status) has one of the given names. Never throws. */
  async function transitionByName(key, names) {
    try {
      const res = await call(route`/rest/api/3/issue/${key}/transitions`);
      if (!res.ok) return null;
      const wanted = names.map((n) => n.toLowerCase());
      const t = (await res.json()).transitions?.find((x) => wanted.includes(x.name.toLowerCase()) || wanted.includes((x.to?.name ?? '').toLowerCase()));
      if (!t) return null;
      const go = await call(route`/rest/api/3/issue/${key}/transitions`, 'POST', { transition: { id: t.id } });
      return go.ok ? t.name : null;
    } catch {
      return null;
    }
  }

  /** Best effort: the label may be impossible to set on some projects. */
  async function addLabel(key, label) {
    try {
      await call(route`/rest/api/3/issue/${key}`, 'PUT', { update: { labels: [{ add: label }] } });
    } catch { /* ignore */ }
  }

  async function deleteIssue(key) {
    const res = await call(route`/rest/api/3/issue/${key}`, 'DELETE');
    if (!res.ok && res.status !== 404) throw await failure(res);
  }

  let cachedBase;
  async function baseUrl() {
    if (cachedBase !== undefined) return cachedBase;
    try {
      const res = await call(route`/rest/api/3/serverInfo`);
      cachedBase = res.ok ? ((await res.json()).baseUrl ?? null) : null;
    } catch {
      cachedBase = null;
    }
    return cachedBase;
  }

  return { getProject, listProjects, createIssue, getIssue, setProperty, addComment, transitionByName, addLabel, deleteIssue, baseUrl };
}
