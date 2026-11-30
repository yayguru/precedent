import React, { useEffect, useRef, useState } from 'react';
import ForgeReconciler, {
  Badge, Box, Button, DynamicTable, EmptyState, ErrorMessage, Heading, HelperMessage, Inline, Label, Link, List, ListItem, LoadingButton, ProgressBar, SectionMessage, Spinner, Stack, Tabs, Tab, TabList, TabPanel, Tag, TagGroup, Text, Textfield, ValidMessage, useProductContext, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { DecisionRef, ErrorBoundary, EvidenceQuote, RefreshNote, ScoreReadout, SECTION_APPEARANCE, SeverityLozenge, StatusLozenge, TYPE_LABEL } from './shared';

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

// Shown from the very first render (before the product context or any resolver has answered), so the
// frame is never empty. Same outline as the real page so nothing jumps when data lands.
const ProjectSkeleton = ({ projectKey, seconds }) => (
  <Stack space="space.300">
    <Stack space="space.050">
      <Heading as="h1" size="large">{projectKey ? `Decision health · ${projectKey}` : 'Decision health'}</Heading>
      <Text color="color.text.subtle">Jira work checked against the decisions your team recorded in Confluence.</Text>
    </Stack>
    <Box xcss={summaryStyle}>
      <Stack space="space.200">
        <Inline space="space.100" alignBlock="center">
          <Spinner size="medium" label="Scanning decisions" />
          <Heading as="h2" size="small">Scanning decisions…</Heading>
        </Inline>
        <Text color="color.text.subtle">{`Reading recent work items and Confluence decision pages${seconds ? ` · ${seconds} s` : ''}. The first scan of a project can take a while; after that it opens from your last scan straight away.`}</Text>
        <ProgressBar isIndeterminate ariaLabel="Scanning decisions" />
        <Inline space="space.500" shouldWrap>
          <Kpi label="Decision health" value="—" />
          <Kpi label="Active work items" value="—" />
          <Kpi label="Anchored to a decision" value="—" />
          <Kpi label="Decisions found" value="—" />
        </Inline>
      </Stack>
    </Box>
  </Stack>
);

// Same rule the setSpaceKey resolver enforces; checked here too so the user sees it before saving.
const SPACE_KEY_RE = /^[A-Z0-9~][A-Z0-9_~]{0,254}$/i;
const settingsStyle = xcss({ maxWidth: '640px', paddingBlockStart: 'space.200' });

const SettingsPanel = ({ projectKey, onSaved }) => {
  const [saved, setSaved] = useState(null); // stored value; '' = whole site
  const [form, setForm] = useState({ draft: '', touched: false, status: 'idle', message: '', check: null, checking: false });
  const { draft, touched, status, message, check, checking } = form;
  const patch = (p) => setForm((f) => ({ ...f, ...p }));

  useEffect(() => {
    if (!projectKey) return;
    invoke('getSettings', { projectKey })
      .then((/** @type {any} */ r) => {
        setSaved(r?.spaceKey || '');
        patch({ draft: r?.spaceKey || '' });
      })
      .catch((e) => {
        setSaved('');
        patch({ status: 'error', message: e.message || String(e) });
      });
  }, [projectKey]);

  const value = draft.trim().toUpperCase();
  const badFormat = value !== '' && !SPACE_KEY_RE.test(value);
  const notFound = !badFormat && check && check.spaceKey === value && check.exists === false;
  const dirty = saved !== null && value !== saved;

  // Existence check against Confluence (as the current user). Runs on blur and before saving.
  const verify = async (key) => {
    if (!key || !SPACE_KEY_RE.test(key)) return null;
    patch({ checking: true });
    try {
      /** @type {any} */
      const r = await invoke('checkSpace', { spaceKey: key });
      patch({ check: r, checking: false });
      return r;
    } catch {
      patch({ checking: false });
      return null;
    }
  };

  const save = async (next) => {
    if (next) {
      patch({ touched: true });
      if (!SPACE_KEY_RE.test(next)) return;
      const r = check && check.spaceKey === next ? check : await verify(next);
      if (r && r.exists === false) return;
    }
    patch({ status: 'saving', message: '' });
    try {
      /** @type {any} */
      const r = await invoke('setSpaceKey', { projectKey, spaceKey: next });
      const stored = r?.spaceKey || '';
      setSaved(stored);
      patch({ draft: stored, status: 'saved', touched: false });
      onSaved();
    } catch (e) {
      patch({ status: 'error', message: e.message || String(e) });
    }
  };

  if (saved === null) return <Spinner label="Loading settings" />;

  // Every message is one complete string, and the message slot is re-keyed when its text changes,
  // so the host always shows the current sentence.
  const scopeText = saved ? `Precedent currently reads decisions from Confluence space ${saved}.` : 'Precedent currently searches the whole site for decisions.';
  let msg = { kind: 'help', text: 'The key is the part of the space URL after /wiki/spaces/, for example ENG. Letters, numbers, underscores and ~ only. Checked when you leave the field and again on save.' };
  if (badFormat && (touched || value.length > 0)) msg = { kind: 'error', text: `"${value}" is not a valid space key. Use letters, numbers, underscores and ~ (personal spaces start with ~), with no spaces or dashes.` };
  else if (notFound) msg = { kind: 'error', text: `No Confluence space ${value} that you can see. Check the key in the space URL, or leave the field empty to search the whole site.` };
  else if (checking) msg = { kind: 'help', text: `Checking space ${value}…` };
  else if (status === 'saved') msg = { kind: 'valid', text: saved ? `Saved. Precedent now reads decisions from space ${saved} and is re-scanning.` : 'Saved. Precedent now searches the whole site and is re-scanning.' };
  else if (check && check.spaceKey === value && check.exists && value) msg = { kind: 'valid', text: `Space ${value} found${typeof check.decisionPages === 'number' ? `, with ${check.decisionPages} decision ${check.decisionPages === 1 ? 'page' : 'pages'} Precedent can read` : ''}.` };

  return (
    <Box xcss={settingsStyle}>
      <Stack space="space.300">
        <Stack space="space.100">
          <Heading as="h2" size="medium">Decision sources</Heading>
          <Text color="color.text.subtle">{`Choose where Precedent looks for decisions when it checks ${projectKey}.`}</Text>
        </Stack>

        <SectionMessage key={`scope-${saved || 'site'}`} appearance="information" title="Current source">
          <Text>{scopeText}</Text>
        </SectionMessage>

        <Stack space="space.100">
          <Heading as="h3" size="xsmall">What the space key does</Heading>
          <List type="unordered">
            <ListItem>
              <Text>With a space key, Precedent reads decision pages from that one Confluence space only. Use it when one team space holds this project's ADRs.</Text>
            </ListItem>
            <ListItem>
              <Text>Left empty, Precedent searches the whole site for pages labelled adr or decision, pages with ADR, decision, DACI or meeting notes in the title.</Text>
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
              isInvalid={msg.kind === 'error'}
              onChange={(e) => patch({ draft: e.target.value, status: status === 'saving' ? status : 'idle', check: null })}
              onBlur={() => {
                patch({ touched: true });
                if (value && value !== saved) verify(value);
              }}
            />
            <LoadingButton appearance="primary" onClick={() => save(value)} isDisabled={!dirty || badFormat || notFound} isLoading={status === 'saving' || (checking && status !== 'idle')}>
              Save and re-scan
            </LoadingButton>
            {saved ? (
              <Button appearance="subtle" onClick={() => save('')} isDisabled={status === 'saving'}>
                Scan the whole site instead
              </Button>
            ) : null}
          </Inline>
          <Box key={`msg-${msg.kind}-${msg.text}`}>
            {msg.kind === 'error' ? <ErrorMessage>{msg.text}</ErrorMessage> : msg.kind === 'valid' ? <ValidMessage>{msg.text}</ValidMessage> : <HelperMessage>{msg.text}</HelperMessage>}
          </Box>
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
  // One state object, so each arrival is a single render and a single reconcile over the bridge.
  // (UI Kit uses React's legacy root: separate setState calls after an await are NOT batched, and every
  // render ships the whole tree to the host.)
  const [view, setView] = useState({ data: null, cachedAt: null, fresh: false, scanning: false, error: null, startedAt: Date.now() });
  const [now, setNow] = useState(Date.now());
  const scanId = useRef(0);
  const { data, cachedAt, fresh, scanning, error } = view;

  // Full scan. Whatever is on screen stays mounted while it runs; only the data object is swapped.
  const scan = async () => {
    if (!projectKey) return;
    const id = ++scanId.current;
    setView((v) => ({ ...v, scanning: true, error: null, startedAt: Date.now() }));
    try {
      /** @type {any} */
      const res = await invoke('getProjectAnalysis', { projectKey });
      if (id !== scanId.current) return;
      setView((v) => ({ ...v, data: res, fresh: true, cachedAt: null, scanning: false }));
    } catch (e) {
      if (id === scanId.current) setView((v) => ({ ...v, scanning: false, error: e.message || String(e) }));
    }
  };

  useEffect(() => {
    if (!projectKey) return;
    // Paint the last scan from storage straight away, then let the fresh scan replace it.
    invoke('getCachedProject', { projectKey })
      .then((/** @type {any} */ r) => {
        if (r) setView((v) => (v.data ? v : { ...v, data: r, cachedAt: r.cachedAt }));
      })
      .catch(() => {});
    scan();
  }, [projectKey]);

  // While nothing is on screen yet, tick once a second: the user sees the scan is alive, and the host
  // keeps receiving fresh renders even if an early one was missed.
  useEffect(() => {
    if (data) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [data]);

  if (error && !data) return <SectionMessage appearance="error" title="Precedent could not load"><Text>{error}</Text></SectionMessage>;
  if (!data) return <ProjectSkeleton projectKey={projectKey} seconds={Math.max(0, Math.round((now - view.startedAt) / 1000))} />;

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
            <Heading as="h1" size="large">{`Decision health · ${data.projectKey || projectKey}`}</Heading>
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

// No React.StrictMode: in a development React build it runs every effect twice, which here meant two
// full project scans racing each other on a cold load.
ForgeReconciler.render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
