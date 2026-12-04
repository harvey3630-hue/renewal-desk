import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, DynamicTable, Inline, Link, Lozenge, SectionMessage, Select, Stack, Strong, Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const STATUS = {
  missed: { appearance: 'danger', label: 'Missed - auto-renewing' },
  urgent: { appearance: 'danger', label: 'Urgent' },
  'due-soon': { appearance: 'warning', label: 'Due soon' },
  ok: { appearance: 'success', label: 'OK' },
  lapsed: { appearance: 'default', label: 'Will lapse' },
};

const STAGE = {
  tracking: 'Tracking',
  'notice-drafted': 'Notice drafted',
  'decided-renew': 'Decided: renew',
  'decided-cancel': 'Decided: cancel',
  'decided-renegotiate': 'Decided: renegotiate',
};

const money = (n, cur) => `${cur} ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const daysText = (n) => {
  if (n < 0) return `${-n} days ago`;
  if (n === 0) return 'today';
  return `${n} days`;
};

const head = {
  cells: [
    { key: 'vendor', content: 'Contract' },
    { key: 'owner', content: 'Owner' },
    { key: 'deadline', content: 'Notice deadline (time left)' },
    { key: 'status', content: 'Status' },
    { key: 'cost', content: 'Annual cost' },
    { key: 'exposure', content: 'Auto-renews for' },
    { key: 'stage', content: 'Stage' },
  ],
};

function toRows(contracts) {
  return contracts.map((c) => ({
    key: c.issueKey,
    cells: [
      {
        key: 'vendor',
        content: (
          <Stack>
            <Link href={c.issueUrl} openNewTab>{`${c.issueKey} ${c.vendor}`}</Link>
            <Text>{c.product}</Text>
          </Stack>
        ),
      },
      { key: 'owner', content: c.owner.name ?? '-' },
      { key: 'deadline', content: (<Stack><Text>{c.noticeDeadline}</Text><Text>{daysText(c.daysLeft)}</Text></Stack>) },
      { key: 'status', content: <Lozenge appearance={STATUS[c.status].appearance}>{STATUS[c.status].label}</Lozenge> },
      { key: 'cost', content: money(c.annualCost, c.currency) },
      { key: 'exposure', content: c.autoRenew ? money(c.exposure, c.currency) : 'Does not auto-renew' },
      { key: 'stage', content: STAGE[c.stage] ?? c.stage },
    ],
  }));
}

const App = () => {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [projects, setProjects] = useState([]);
  const [projectKey, setProjectKey] = useState(null);
  const [projectNote, setProjectNote] = useState(null);

  const refresh = useCallback(async () => {
    const r = await invoke('getTimeline');
    if (r?.ok) setData(r);
    else setMessage({ appearance: 'error', text: r?.error ?? 'Could not load contracts.' });
  }, []);

  useEffect(() => {
    refresh();
    invoke('listProjects').then((r) => {
      if (!r?.ok) { setProjectNote(r?.error ?? 'Could not list projects.'); return; }
      setProjects(r.projects);
      setProjectKey(r.defaultKey);
      setProjectNote(r.note);
    });
  }, [refresh]);

  const run = async (fn, okText) => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await invoke(fn, fn === 'loadSample' ? { projectKey } : {});
      if (r?.ok) setMessage({ appearance: r.failed > 0 ? 'warning' : 'success', text: r.message ?? okText(r) });
      else setMessage({ appearance: 'error', text: r?.error ?? 'Something went wrong.' });
      await refresh();
    } catch (e) {
      setMessage({ appearance: 'error', text: String(e?.message ?? e) });
    }
    setBusy(false);
  };

  const exposure = data ? Object.entries(data.totalExposureByCurrency) : [];
  const count = (status) => (data ? data.contracts.filter((c) => c.status === status).length : 0);

  return (
    <Stack space="space.200">
      <Text>Never miss a vendor contract notice deadline. Ask the Renewal Desk agent in Rovo Chat, or manage contracts here.</Text>

      {message && <SectionMessage appearance={message.appearance}><Text>{message.text}</Text></SectionMessage>}

      <Inline space="space.100" alignBlock="center">
        <Select
          name="projectKey"
          placeholder="Select a project"
          options={projects.map((p) => ({ label: `${p.name} (${p.key})`, value: p.key }))}
          value={projectKey ? { label: projectKey, value: projectKey } : null}
          onChange={(option) => setProjectKey(option.value)}
          isDisabled={busy}
        />
        <Button appearance="primary" isDisabled={busy || !projectKey} onClick={() => run('loadSample', (r) => `Created ${r.created} sample contracts in ${r.projectKey}.`)}>
          Load sample data
        </Button>
        <Button isDisabled={busy} onClick={() => run('clearSample', (r) => `Deleted ${r.deleted} sample contracts.`)}>
          Clear sample data
        </Button>
      </Inline>
      <Text>{projectNote ?? 'Sample contracts are created as work items in the selected existing project.'}</Text>

      {data && (
        <Stack space="space.100">
          <Inline space="space.100" alignBlock="center">
            <Lozenge appearance="danger" isBold>{`${count('missed')} Missed`}</Lozenge>
            <Lozenge appearance="danger" isBold>{`${count('urgent')} Urgent`}</Lozenge>
            <Lozenge appearance="warning" isBold>{`${count('due-soon')} Due soon`}</Lozenge>
            <Text>{`of ${data.contracts.length} contracts`}</Text>
          </Inline>
          <Text>
            <Strong>{`As of ${data.asOf} (UTC; dates count whole UTC days). `}</Strong>
            {exposure.length === 0
              ? `Nothing auto-renews in the next ${data.horizonDays} days.`
              : `Auto-renews in the next ${data.horizonDays} days if no notice is sent: ${exposure.map(([cur, n]) => money(n, cur)).join(' + ')}.`}
          </Text>
          {data.skipped?.length > 0 && (
            <SectionMessage appearance="warning">
              <Text>{`${data.skipped.length} work item(s) could not be read and are not shown: ${data.skipped.map((s) => s.issueKey).join(', ')}.`}</Text>
            </SectionMessage>
          )}
          <DynamicTable
            head={head}
            rows={toRows(data.contracts)}
            emptyView="No contracts yet. Click Load sample data to see the Renewal Desk in action."
          />
        </Stack>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
