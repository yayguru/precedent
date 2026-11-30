import React, { useEffect, useRef, useState } from 'react';
import ForgeReconciler, {
  Badge, Box, Button, DynamicTable, EmptyState, ErrorMessage, Heading, HelperMessage, Inline, Label, Link, List, ListItem, LoadingButton, SectionMessage, Spinner, Stack, Tabs, Tab, TabList, TabPanel, Tag, TagGroup, Text, Textfield, ValidMessage, useProductContext, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { DecisionRef, EvidenceQuote, RefreshNote, ScoreReadout, SECTION_APPEARANCE, SeverityLozenge, StatusLozenge, TYPE_LABEL } from './shared';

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

// Same rule the setSpaceKey resolver enforces; checked here too so the user sees it before saving.
const SPACE_KEY_RE = /^[A-Z0-9~][A-Z0-9_~]{0,254}$/i;
const settingsStyle = xcss({ maxWidth: '640px', paddingBlockStart: 'space.200' });

const SettingsPanel = ({ projectKey, onSaved }) => {
  const [saved, setSaved] = useState(null); // stored value; '' = site-wide
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState('idle'); // idle | saving | saved | error
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!projectKey) return;
    invoke('getSettings', { projectKey })
      .then((/** @type {any} */ r) => {
        setSaved(r?.spaceKey || '');
        setDraft(r?.spaceKey || '');
      })
      .catch((e) => {
        setSaved('');
        setStatus('error');
        setMessage(e.message || String(e));
      });
  }, [projectKey]);

  const value = draft.trim().toUpperCase();
  const invalid = value !== '' && !SPACE_KEY_RE.test(value);
  const dirty = saved !== null && value !== saved;

  const save = async (next) => {
    setStatus('saving');
    setMessage('');
    try {
      /** @type {any} */
      const r = await invoke('setSpaceKey', { projectKey, spaceKey: next });
      const stored = r?.spaceKey || '';
      setSaved(stored);
      setDraft(stored);
      setStatus('saved');
      onSaved();
    } catch (e) {
      setStatus('error');
      setMessage(e.message || String(e));
    }
  };

  if (saved === null) return <Spinner label="Loading settings" />;

  return (
    <Box xcss={settingsStyle}>
      <Stack space="space.300">
        <Stack space="space.100">
          <Heading as="h2" size="medium">Decision sources</Heading>
          <Text color="color.text.subtle">{`Choose where Precedent looks for decisions when it checks ${projectKey}.`}</Text>
        </Stack>

        <Stack space="space.100">
          <Heading as="h3" size="xsmall">What the space key does</Heading>
          <List type="unordered">
            <ListItem>
              <Text>With a space key, Precedent reads decision pages from that one Confluence space only. Use it when one team space holds this project's ADRs.</Text>
            </ListItem>
            <ListItem>
              <Text>Left empty, Precedent searches the whole site for pages labelled adr or decision, pages titled ADR, DACI or meeting notes, and decision macros.</Text>
            </ListItem>
            <ListItem>
              <Text>It only changes where decisions come from. Every Jira and Confluence read still runs as the person viewing, with their permissions.</Text>
            </ListItem>
          </List>
        </Stack>

        <Stack space="space.050">
          <Label labelFor="precedent-space-key">Confluence space key</Label>
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Textfield
              id="precedent-space-key"
              name="spaceKey"
              value={draft}
              placeholder="e.g. ENG"
              width={240}
              maxLength={255}
              isMonospaced
              isInvalid={invalid}
              onChange={(e) => {
                setDraft(e.target.value);
                if (status !== 'saving') setStatus('idle');
              }}
            />
            <LoadingButton appearance="primary" onClick={() => save(value)} isDisabled={!dirty || invalid} isLoading={status === 'saving'}>
              Save and re-scan
            </LoadingButton>
            {saved ? (
              <Button appearance="subtle" onClick={() => save('')} isDisabled={status === 'saving'}>
                Scan the whole site instead
              </Button>
            ) : null}
          </Inline>
          {invalid ? (
            <ErrorMessage>Space keys use letters, numbers, underscores and ~ (personal spaces start with ~). No spaces or dashes.</ErrorMessage>
          ) : status === 'saved' ? (
            <ValidMessage>{saved ? `Saved. Precedent now reads decisions from space ${saved} and is re-scanning.` : 'Saved. Precedent now searches the whole site and is re-scanning.'}</ValidMessage>
          ) : (
            <HelperMessage>{`Shown in the space URL: /wiki/spaces/KEY/… Currently: ${saved ? `space ${saved}` : 'whole site'}.`}</HelperMessage>
          )}
        </Stack>

        {status === 'error' ? (
          <SectionMessage appearance="error" title="Setting not saved">
            <Text>{message}</Text>
          </SectionMessage>
        ) : null}
      </Stack>
    </Box>
  );
};

const App = () => {
  const context = useProductContext();
  const projectKey = context?.extension?.project?.key;
  const [data, setData] = useState(null);
  const [cachedAt, setCachedAt] = useState(null);
  const [fresh, setFresh] = useState(false);
  const [error, setError] = useState(null);
  const [scanning, setScanning] = useState(false);
  const scanId = useRef(0);

  // Full scan. Whatever is on screen stays there while it runs, so tabs and settings keep their state.
  const scan = async () => {
    if (!projectKey) return;
    const id = ++scanId.current;
    setScanning(true);
    setError(null);
    try {
      /** @type {any} */
      const res = await invoke('getProjectAnalysis', { projectKey });
      if (id !== scanId.current) return;
      setData(res);
      setFresh(true);
      setCachedAt(null);
    } catch (e) {
      if (id === scanId.current) setError(e.message || String(e));
    } finally {
      if (id === scanId.current) setScanning(false);
    }
  };

  useEffect(() => {
    if (!projectKey) return;
    // Paint the last scan from storage straight away (about a second), then replace it with the fresh one.
    invoke('getCachedProject', { projectKey })
      .then((/** @type {any} */ r) => {
        if (!r) return;
        setData((cur) => cur || r);
        setCachedAt((cur) => cur || r.cachedAt);
      })
      .catch(() => {});
    scan();
  }, [projectKey]);

  if (error && !data) return <SectionMessage appearance="error" title="Precedent could not load"><Text>{error}</Text></SectionMessage>;
  if (!data)
    return (
      <Stack space="space.200">
        <Heading as="h1" size="large">{`Decision health · ${projectKey || ''}`}</Heading>
        <Inline space="space.100" alignBlock="center">
          <Spinner size="medium" label="Reading decisions and work" />
          <Text color="color.text.subtle">First scan of this project: reading recent work items and decision pages. This can take 10 to 15 seconds; next time it opens from your last scan straight away.</Text>
        </Inline>
      </Stack>
    );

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
      <Stack space="space.100">
        <Inline space="space.200" alignBlock="center" spread="space-between">
          <Stack space="space.050">
            <Heading as="h1" size="large">{`Decision health · ${data.projectKey}`}</Heading>
            <Text color="color.text.subtle">Jira work checked against the decisions your team recorded in Confluence.</Text>
          </Stack>
          <Button onClick={scan} iconBefore="refresh" isDisabled={scanning}>{scanning ? 'Scanning…' : 'Re-scan'}</Button>
        </Inline>
        <RefreshNote refreshing={scanning && !fresh} cachedAt={cachedAt} failed={error} />
      </Stack>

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
          <SettingsPanel projectKey={projectKey} onSaved={scan} />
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
