// In-memory stand-ins for the two thin Forge wrappers (jira + store), used only by tests.
export class FakeStore {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.has(key) ? structuredClone(this.map.get(key)) : undefined; }
  async set(key, value) { this.map.set(key, structuredClone(value)); }
  async delete(key) { this.map.delete(key); }
  async list(prefix) {
    return [...this.map.entries()]
      .filter(([k]) => k.startsWith(prefix))
      .map(([key, value]) => ({ key, value: structuredClone(value) }));
  }
}

export class FakeJira {
  constructor({ projects, transitionNames = [], failProjectCreate = false } = {}) {
    // By default the site already has a RENEW project (the app never creates projects).
    this.projects = projects ? { ...projects } : {
      RENEW: { key: 'RENEW', name: 'Renewals', issueTypes: [{ id: '10001', name: 'Epic', subtask: false }, { id: '10002', name: 'Task', subtask: false }, { id: '10003', name: 'Subtask', subtask: true }] },
    };
    this.issues = new Map();
    this.counter = 0;
    this.transitionNames = transitionNames; // transition names that "exist" in the workflow
    this.failProjectCreate = failProjectCreate;
    this.comments = [];
    this.transitions = [];
    this.createdProjects = [];
  }

  async getProject(key) { return this.projects[key] ?? null; }

  async listProjects() { return Object.values(this.projects).map((p) => ({ key: p.key, name: p.name })); }

  // Kept only so tests can prove the service never calls it.
  async createProject({ key, name }) {
    this.createdProjects.push(key);
    throw new Error(`createProject must never be called (${key} ${name})`);
  }

  async createIssue({ projectKey, issueTypeId, summary, labels = [], assigneeAccountId }) {
    this.counter += 1;
    const key = `${projectKey}-${this.counter}`;
    this.issues.set(key, {
      key, summary, issueTypeId, labels: [...labels], property: null, status: 'To Do',
      assignee: assigneeAccountId ? { accountId: assigneeAccountId, displayName: `User ${assigneeAccountId}` } : null,
    });
    return { key };
  }

  async getIssue(key) {
    const i = this.issues.get(key);
    return i ? structuredClone(i) : null;
  }

  async setProperty(key, value) { this.issues.get(key).property = structuredClone(value); }

  async addComment(key, adf) { this.comments.push({ key, adf }); }

  async transitionByName(key, names) {
    const hit = names.find((n) => this.transitionNames.some((t) => t.toLowerCase() === n.toLowerCase()));
    if (!hit) return null;
    this.transitions.push({ key, name: hit });
    this.issues.get(key).status = hit;
    return hit;
  }

  async addLabel(key, label) {
    const i = this.issues.get(key);
    if (!i.labels.includes(label)) i.labels.push(label);
  }

  async deleteIssue(key) { this.issues.delete(key); }

  async baseUrl() { return 'https://example.atlassian.net'; }
}

export const FIXED_NOW = () => new Date('2027-03-10T09:00:00Z');
