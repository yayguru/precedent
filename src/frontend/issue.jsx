import React, { useEffect, useRef, useState } from 'react';
import ForgeReconciler, { Box, Button, EmptyState, Heading, Inline, LoadingButton, Lozenge, SectionMessage, Spinner, Stack, Text, useProductContext, xcss } from '@forge/react';
import { invoke, router } from '@forge/bridge';
import { DecisionRef, EvidenceQuote, GRADE_APPEARANCE, RefreshNote, SECTION_APPEARANCE, SeverityLozenge, StatusLozenge, TYPE_LABEL, VERDICT_APPEARANCE } from './shared';

// The item's own verdict leads; the project score is context, so it sits in a footer and is labelled as such.
const VERDICT_HEADLINE = {
  conflict: 'Contradicts a recorded decision',
  'at-risk': 'Depends on an open or contested decision',
  aligned: 'Matches the recorded decisions',
  unanchored: 'No decision record covers this yet',
  unknown: 'Outside the window Precedent scans',
};
const VERDICT_TEXT = {
  conflict: 'Either the work drifted or the decision needs a superseding record.',
  'at-risk': 'Close the decision, or pause the work until it is settled.',
  aligned: 'Nothing on this work item drifts from what the team decided.',
  unanchored: 'Ask the Precedent agent in Rovo to draft one so the reasoning outlives the ticket.',
  unknown: 'Precedent checks work that is open or was updated in the last 30 days.',
};
const VERDICT_SECTION = { conflict: 'error', 'at-risk': 'warning', aligned: 'success', unanchored: 'information', unknown: 'information' };

const footerStyle = xcss({ borderTopWidth: 'border.width', borderTopStyle: 'solid', borderTopColor: 'color.border', paddingBlockStart: 'space.150' });

// Results arrive in up to three steps; a later step only replaces an earlier, weaker one.
const LEVEL = { cached: 1, preview: 2, full: 3 };

const App = () => {
  const context = useProductContext();
  const issueKey = context?.extension?.issue?.key;
  const [data, setData] = useState(null);
  const [level, setLevel] = useState(0);
  const [health, setHealth] = useState(null);
  const [cachedAt, setCachedAt] = useState(null);
  const [error, setError] = useState(null);
  const [posted, setPosted] = useState(false);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState(null);
  const best = useRef(0);

  useEffect(() => {
    if (!issueKey) return;
    best.current = 0;
    const accept = (/** @type {any} */ r, lvl) => {
      if (!r || lvl <= best.current) return;
      best.current = lvl;
      setData(r);
      setLevel(lvl);
    };
    // Fire all three at once: last scan from storage (~1 s), a single-item check with the same engine
    // (~1-3 s), and the full project scan (10-15 s) that replaces both.
    invoke('getCachedIssueCheck', { issueKey })
      .then((/** @type {any} */ r) => {
        if (!r) return;
        setHealth((h) => h || { ...r.health, projectKey: r.projectKey, cached: true });
        setCachedAt(r.cachedAt);
        accept(r, LEVEL.cached);
      })
      .catch(() => {});
    invoke('getIssuePreview', { issueKey })
      .then((/** @type {any} */ r) => accept(r, LEVEL.preview))
      .catch(() => {});
    invoke('getIssueCheck', { issueKey })
      .then((/** @type {any} */ r) => {
        setHealth({ ...r.health, projectKey: r.projectKey, cached: false });
        accept(r, LEVEL.full);
      })
      .catch((e) => setError(e.message || String(e)));
  }, [issueKey]);

  const post = async () => {
    setPosting(true);
    try {
      await invoke('postComment', { issueKey });
      setPosted(true);
      setPostError(null);
    } catch (e) {
      setPostError(e.message || String(e));
    } finally {
      setPosting(false);
    }
  };

  const openProject = () => {
    const projectKey = health?.projectKey || String(issueKey || '').split('-')[0];
    router.navigate({ target: 'module', moduleKey: 'precedent-project-page', projectKey }).catch(() => router.navigate(`/browse/${projectKey}`));
  };

  if (error && !data) return <SectionMessage appearance="error" title="Precedent could not load"><Text>{error}</Text></SectionMessage>;
  if (!data) return <Spinner label="Checking this work item against team decisions" />;

  const decisionById = Object.fromEntries((data.decisions || []).map((d) => [d.id, d]));
  const refreshing = level < LEVEL.full && !error;

  return (
    <Stack space="space.200">
      <SectionMessage appearance={VERDICT_SECTION[data.verdict] || 'information'} title={VERDICT_HEADLINE[data.verdict] || data.verdict}>
        <Stack space="space.100">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Text size="small" weight="semibold">This work item</Text>
            <Lozenge appearance={VERDICT_APPEARANCE[data.verdict]} isBold>{data.verdict}</Lozenge>
            {data.findings.length ? <Text size="small">{`${data.findings.length} ${data.findings.length === 1 ? 'finding' : 'findings'}, each quoting its evidence`}</Text> : null}
          </Inline>
          <Text>{VERDICT_TEXT[data.verdict] || ''}</Text>
        </Stack>
      </SectionMessage>
      <RefreshNote refreshing={refreshing} partial={level === LEVEL.preview} cachedAt={cachedAt} failed={error && level < LEVEL.full ? error : null} />

      {data.findings.map((f) => {
        const d = decisionById[f.replacementId] || decisionById[f.decisionId];
        return (
          <SectionMessage key={f.id} appearance={SECTION_APPEARANCE[f.severity] || 'information'} title={TYPE_LABEL[f.type] || f.type}>
            <Stack space="space.100">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <SeverityLozenge severity={f.severity} />
                <Text weight="medium">{f.title}</Text>
              </Inline>
              {f.quote ? <EvidenceQuote quote={f.quote} source={f.type === 'relitigation' ? 'From a comment on this work item' : 'From this work item'} /> : null}
              <Text>{f.detail}</Text>
              {d ? <DecisionRef title={d.title} url={d.url} status={d.status} /> : null}
            </Stack>
          </SectionMessage>
        );
      })}

      <Stack space="space.100">
        <Heading as="h3" size="xsmall">Relevant decisions</Heading>
        {data.decisions.length ? (
          data.decisions.slice(0, 5).map((d) => (
            <Inline key={d.id} space="space.100" alignBlock="center" shouldWrap>
              <StatusLozenge status={d.status} />
              <DecisionRef title={d.title} url={d.url} />
              <Text size="small" color="color.text.subtlest">{d.how === 'explicit' ? 'linked' : `topic match ${Math.round(d.strength * 100)}%`}</Text>
            </Inline>
          ))
        ) : (
          <EmptyState header="No decision covers this work yet" description="Ask the Precedent agent in Rovo to draft a decision record, so the reasoning outlives the ticket." width="narrow" />
        )}
      </Stack>

      {postError ? <SectionMessage appearance="error" title="Comment not posted"><Text>{postError}</Text></SectionMessage> : null}
      <Inline space="space.100">
        <LoadingButton appearance="primary" onClick={post} isDisabled={posted} isLoading={posting}>
          {posted ? 'Comment posted' : 'Post precedent comment'}
        </LoadingButton>
      </Inline>

      {health ? (
        <Box xcss={footerStyle}>
          <Inline space="space.100" alignBlock="center" spread="space-between" shouldWrap>
            <Inline space="space.075" alignBlock="center" shouldWrap>
              <Text size="small" color="color.text.subtlest">{`Project decision health ${health.score}/100`}</Text>
              <Lozenge appearance={GRADE_APPEARANCE[health.grade] || 'default'}>{`grade ${health.grade}`}</Lozenge>
              {health.cached ? <Text size="small" color="color.text.subtlest">(last scan)</Text> : null}
            </Inline>
            <Button appearance="subtle" spacing="compact" onClick={openProject}>View project</Button>
          </Inline>
        </Box>
      ) : null}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
