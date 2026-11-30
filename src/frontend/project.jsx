import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge, Box, Button, DynamicTable, EmptyState, Heading, Inline, Link, SectionMessage, Spinner, Stack, Tabs, Tab, TabList, TabPanel, Tag, TagGroup, Text, Textfield, useProductContext, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { DecisionRef, EvidenceQuote, ScoreReadout, SECTION_APPEARANCE, SeverityLozenge, StatusLozenge, TYPE_LABEL } from './shared';

const summaryStyle = xcss({
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
  borderRadius: 'radius.large',
  padding: 'space.300',
});
const kpiStyle = xcss({ minWidth: '160px' });
const tabPanelStyle = xcss({ paddingBlockStart: 'space.200', width: '100%' });

const Kpi = ({ label, value, note = null }) => (
  <Box xcss={kpiStyle}>
    <Stack space="space.050">
      <Text size="small" color="color.text.subtle">
        {label}
      </Text>
      <Heading as="h3" size="medium">{String(value)}</Heading>
      {note ? (
        <Text size="small" color="color.text.subtlest">
          {note}
        </Text>
      ) : null}
    </Stack>
  </Box>
);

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
  const byId = Object.fromEntries(data.decisions.map((d) => [d.id, d]));
  const st = h.decisionsByStatus || {};
  const lead = data.findings.find((f) => f.quote && f.decisionId);
  const leadDecision = lead ? byId[lead.decisionId] : null;

  const findingRows = data.findings.map((f) => {
    const d = byId[f.replacementId] || byId[f.decisionId];
    return {
      key: f.id,
      cells: [
        { key: 'sev', content: <SeverityLozenge severity={f.severity} /> },
        { key: 'item', content: f.issueKey ? <Link href={`/browse/${f.issueKey}`}>{f.issueKey}</Link> : <Text color="color.text.subtlest">—</Text> },
        {
          key: 'detail',
          content: (
            <Stack space="space.075">
              <Text size="small" color="color.text.subtle">{TYPE_LABEL[f.type] || f.type}</Text>
              <Text weight="medium">{f.title}</Text>
              {f.quote ? <EvidenceQuote quote={f.quote} /> : null}
              <Text color="color.text.subtle">{f.detail}</Text>
            </Stack>
          ),
        },
        { key: 'decision', content: d ? <DecisionRef title={d.title} url={d.source?.url} status={d.status} /> : <Text color="color.text.subtlest">—</Text> },
      ],
    };
  });
  const decisionRows = data.decisions.map((d) => ({
    key: d.id,
    cells: [
      { key: 'title', content: <DecisionRef title={d.title} url={d.source?.url} /> },
      { key: 'status', content: <StatusLozenge status={d.status} /> },
      {
        key: 'chosen',
        content: (d.chosen || []).length ? <TagGroup>{d.chosen.map((c) => <Tag key={c} text={c} color="greenLight" />)}</TagGroup> : <Text color="color.text.subtlest">—</Text>,
      },
      {
        key: 'rejected',
        content: (d.rejected || []).length ? <TagGroup>{d.rejected.map((c) => <Tag key={c} text={c} color="redLight" />)}</TagGroup> : <Text color="color.text.subtlest">—</Text>,
      },
      {
        key: 'work',
        content: d.linkedIssues.length ? (
          <Inline space="space.100" shouldWrap>
            {d.linkedIssues.map((l) => <Link key={l.key} href={`/browse/${l.key}`}>{l.key}</Link>)}
          </Inline>
        ) : (
          <Text color="color.text.subtlest">none</Text>
        ),
      },
    ],
  }));

  return (
    <Stack space="space.300">
      <Inline space="space.200" alignBlock="center" spread="space-between">
        <Stack space="space.050">
          <Heading as="h1" size="large">{`Decision health · ${data.projectKey}`}</Heading>
          <Text color="color.text.subtle">Jira work checked against the decisions your team recorded in Confluence.</Text>
        </Stack>
        <Button onClick={load} iconBefore="refresh">Re-scan</Button>
      </Inline>

      <Box xcss={summaryStyle}>
        <Inline space="space.500" alignBlock="start" shouldWrap>
          <ScoreReadout score={h.score} grade={h.grade} />
          <Kpi label="Active work items" value={h.activeIssues} />
          <Kpi label="Anchored to a decision" value={`${h.decisionCoverage}%`} />
          <Kpi label="Decisions found" value={data.decisions.length} note={`${st.decided || 0} decided · ${st.undecided || 0} open · ${st.superseded || 0} superseded`} />
          <Stack space="space.075">
            <Text size="small" color="color.text.subtle">Findings</Text>
            <Inline space="space.100" alignBlock="center"><Badge appearance="danger">{h.findingsBySeverity.high || 0}</Badge><Text>high</Text></Inline>
            <Inline space="space.100" alignBlock="center"><Badge appearance="warning">{h.findingsBySeverity.medium || 0}</Badge><Text>medium</Text></Inline>
            <Inline space="space.100" alignBlock="center"><Badge appearance="neutral">{h.findingsBySeverity.low || 0}</Badge><Text>low</Text></Inline>
          </Stack>
        </Inline>
      </Box>

      {lead && leadDecision ? (
        <SectionMessage appearance={SECTION_APPEARANCE[lead.severity] || 'warning'} title={`Strongest evidence · ${lead.issueKey}`}>
          <Stack space="space.100">
            <EvidenceQuote quote={lead.quote} source={`${lead.issueKey} says`} />
            <Text>{`${TYPE_LABEL[lead.type] || lead.type}: ${lead.detail}`}</Text>
            <DecisionRef title={leadDecision.title} url={leadDecision.source?.url} status={leadDecision.status} />
          </Stack>
        </SectionMessage>
      ) : null}

      {data.decisions.length === 0 ? (
        <EmptyState
          header="No decisions found yet"
          description="Precedent reads Confluence pages labelled adr or decision, ADR- and DACI-titled pages, and decision macros in meeting notes. Set a space in Settings to scan a specific space."
        />
      ) : null}

      <Tabs id="precedent-tabs">
        <TabList>
          <Tab>{`Findings (${data.findings.length})`}</Tab>
          <Tab>{`Decision ledger (${data.decisions.length})`}</Tab>
          <Tab>Settings</Tab>
        </TabList>
        <TabPanel>
          <Box xcss={tabPanelStyle}>
            <DynamicTable
              head={{ cells: [{ key: 'sev', content: 'Severity' }, { key: 'item', content: 'Work item' }, { key: 'detail', content: 'Evidence and why' }, { key: 'decision', content: 'Decision' }] }}
              rows={findingRows}
              emptyView={<EmptyState header="No drift found" description="Work matches the recorded decisions." width="narrow" />}
              rowsPerPage={10}
            />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={tabPanelStyle}>
            <DynamicTable
              head={{ cells: [{ key: 'title', content: 'Decision' }, { key: 'status', content: 'Status' }, { key: 'chosen', content: 'Chosen' }, { key: 'rejected', content: 'Ruled out' }, { key: 'work', content: 'Linked work' }] }}
              rows={decisionRows}
              emptyView={<EmptyState header="No decisions found" width="narrow" />}
              rowsPerPage={10}
            />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={tabPanelStyle}>
            <Stack space="space.100">
              <Text>Confluence space to scan for decisions (optional). Leave empty to scan labelled and ADR-titled pages site-wide.</Text>
              <Inline space="space.100">
                <Textfield name="space" value={space} placeholder="e.g. ENG" onChange={(e) => setSpace(e.target.value)} />
                <Button appearance="primary" onClick={saveSpace}>Save and re-scan</Button>
              </Inline>
            </Stack>
          </Box>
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
