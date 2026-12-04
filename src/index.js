// Forge entry point. Every export here is referenced as "index.<name>" from manifest.yml.
import api from '@forge/api';
import Resolver from '@forge/resolver';
import { createService } from './core/service.js';
import { createJira } from './forge/jira.js';
import { createStore } from './forge/store.js';

const serviceFor = (requester) => createService({ jira: createJira(requester), store: createStore() });

// The caller's identity always comes from the Forge context, never from action inputs (the LLM fills those in).
const callerOf = (context) => ({ accountId: context?.principal?.accountId });

function friendly(error) {
  console.error('Renewal Desk error:', error?.message ?? error);
  return { ok: false, error: String(error?.message ?? error).slice(0, 500) };
}

// Actions run as the invoking user (api.asUser) so Jira permissions are respected. They are shared by
// the rovo:agent module and the rovo:mcp module.
const action = (method) => async (payload, context) => {
  try {
    return await serviceFor(api.asUser())[method](payload ?? {}, callerOf(context));
  } catch (e) {
    return friendly(e);
  }
};

export const listUpcomingRenewals = action('listUpcomingRenewals');
export const getContract = action('getContract');
export const addContract = action('addContract');
export const recordDecision = action('recordDecision');
export const saveNoticeDraft = action('saveNoticeDraft');

// Daily scheduled trigger: no user context, so it runs as the app (api.asApp).
export const dailyReminders = async () => {
  try {
    const r = await serviceFor(api.asApp()).runDailyReminders();
    console.log('Renewal Desk daily reminders:', JSON.stringify(r));
  } catch (e) {
    friendly(e);
  }
};

// Resolver for the UI Kit page (invoked from src/frontend/index.jsx via @forge/bridge invoke()).
const resolver = new Resolver();
const ui = (method) => async ({ payload, context }) => {
  try {
    return await serviceFor(api.asUser())[method](payload ?? {}, callerOf({ principal: { accountId: context?.accountId ?? context?.principal?.accountId } }));
  } catch (e) {
    return friendly(e);
  }
};
resolver.define('listProjects', ui('listProjects'));
resolver.define('getTimeline', ui('getTimeline'));
resolver.define('loadSample', ui('loadSample'));
resolver.define('clearSample', ui('clearSample'));
export const uiHandler = resolver.getDefinitions();
