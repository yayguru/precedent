import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, DynamicTable, Heading, Inline, Link, SectionMessage, Spinner, Stack, Tabs, Tab, TabList, TabPanel, Text, Textfield, Badge, useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { SeverityLozenge, StatusLozenge, TYPE_LABEL, KeyValue } from './shared';

const App = () => {
  const context = useProductContext();
  const projectKey = context?.extension?.project?.key;
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [space, setSpace] = useState('');

  const load = async () => {
    if (!projectKey) return;
    setLoading(true);
    setError(null);
    try {
      /** @type {any} */
      const res = await invoke('getProjectAnalysis', { projectKey });
      setData(res);
      setSpace(res.spaceKey || '');
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [projectKey]);

  const saveSpace = async () => {
    await invoke('setSpaceKey', { projectKey, spaceKey: space });
    await load();
  };

  if (error) return <SectionMessage appearance="error" title="Precedent could not load"><Text>{error}</Text></SectionMessage>;
  if (!data || loading) return <Spinner label="Reading decisions and work" />;

  const h = data.health;
  const decisionTitle = Object.fromEntries(data.decisions.map((d) => [d.id, d]));
  const findingRows = data.findings.map((f) => ({
    key: f.id,
    cells: [
      { key: 'sev', content: <SeverityLozenge severity={f.severity} /> },
      { key: 'type', content: <Text>{TYPE_LABEL[f.type] || f.type}</Text> },
      { key: 'item', content: f.issueKey ? <Link href={`/browse/${f.issueKey}`}>{f.issueKey}</Link> : <Text>—</Text> },
      {
        key: 'detail',
        content: (
          <Stack space="space.050">
            <Text weight="medium">{f.title}</Text>
            <Text>{f.detail}</Text>
            {f.quote ? <Text size="small">“{f.quote}”</Text> : null}
          </Stack>
        ),
      },
      {
        key: 'decision',
        content: f.decisionId && decisionTitle[f.decisionId]?.source?.url ? <Link href={decisionTitle[f.decisionId].source.url} openNewTab>{decisionTitle[f.decisionId].title}</Link> : <Text>—</Text>,
      },
    ],
  }));
  const decisionRows = data.decisions.map((d) => ({
    key: d.id,
    cells: [
      { key: 'title', content: d.source?.url ? <Link href={d.source.url} openNewTab>{d.title}</Link> : <Text>{d.title}</Text> },
      { key: 'status', content: <StatusLozenge status={d.status} /> },
      { key: 'chosen', content: <Text>{(d.chosen || []).join(', ') || '—'}</Text> },
      { key: 'rejected', content: <Text>{(d.rejected || []).join(', ') || '—'}</Text> },
      { key: 'work', content: <Text>{d.linkedIssues.map((l) => l.key).join(', ') || 'none'}</Text> },
    ],
  }));

  return (
    <Stack space="space.200">
      <Inline space="space.200" alignBlock="center" spread="space-between">
        <Heading size="large">Decision health · {data.projectKey}</Heading>
        <Button onClick={load}>Re-scan</Button>
      </Inline>
      <Inline space="space.400">
        <Box>
          <Heading size="xlarge">{h.score}/100</Heading>
          <Text>grade {h.grade}</Text>
        </Box>
        <Stack space="space.050">
          <KeyValue label="Active work items" value={h.activeIssues} />
          <KeyValue label="Anchored to a decision" value={`${h.decisionCoverage}%`} />
          <KeyValue label="Decisions found" value={data.decisions.length} />
        </Stack>
        <Stack space="space.050">
          <Inline space="space.100"><Badge appearance="important">{h.findingsBySeverity.high || 0}</Badge><Text>high</Text></Inline>
          <Inline space="space.100"><Badge appearance="primary">{h.findingsBySeverity.medium || 0}</Badge><Text>medium</Text></Inline>
          <Inline space="space.100"><Badge>{h.findingsBySeverity.low || 0}</Badge><Text>low</Text></Inline>
        </Stack>
      </Inline>
      {data.decisions.length === 0 ? (
        <SectionMessage appearance="information" title="No decisions found yet">
          <Text>Precedent reads Confluence pages labelled adr / decision, ADR- and DACI-titled pages, and decision macros in meeting notes. Set a space below to scan a specific space.</Text>
        </SectionMessage>
      ) : null}
      <Tabs id="precedent-tabs">
        <TabList>
          <Tab>Findings ({data.findings.length})</Tab>
          <Tab>Decision ledger ({data.decisions.length})</Tab>
          <Tab>Settings</Tab>
        </TabList>
        <TabPanel>
          <DynamicTable
            head={{ cells: [{ key: 'sev', content: 'Severity' }, { key: 'type', content: 'Type' }, { key: 'item', content: 'Work item' }, { key: 'detail', content: 'What and why' }, { key: 'decision', content: 'Decision' }] }}
            rows={findingRows}
            emptyView={<Text>No drift found. Work matches the recorded decisions.</Text>}
            rowsPerPage={10}
          />
        </TabPanel>
        <TabPanel>
          <DynamicTable
            head={{ cells: [{ key: 'title', content: 'Decision' }, { key: 'status', content: 'Status' }, { key: 'chosen', content: 'Chosen' }, { key: 'rejected', content: 'Ruled out' }, { key: 'work', content: 'Linked work' }] }}
            rows={decisionRows}
            emptyView={<Text>No decisions found.</Text>}
            rowsPerPage={10}
          />
        </TabPanel>
        <TabPanel>
          <Stack space="space.100">
            <Text>Confluence space to scan for decisions (optional). Leave empty to scan labelled and ADR-titled pages site-wide.</Text>
            <Inline space="space.100">
              <Textfield name="space" value={space} placeholder="e.g. ENG" onChange={(e) => setSpace(e.target.value)} />
              <Button appearance="primary" onClick={saveSpace}>Save and re-scan</Button>
            </Inline>
          </Stack>
        </TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
