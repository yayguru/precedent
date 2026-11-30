import React, { useEffect, useState } from 'react';
import ForgeReconciler, { EmptyState, Heading, Inline, LoadingButton, Lozenge, SectionMessage, Spinner, Stack, Text, useProductContext } from '@forge/react';
import { invoke } from '@forge/bridge';
import { DecisionRef, EvidenceQuote, SECTION_APPEARANCE, SeverityLozenge, StatusLozenge, TYPE_LABEL, VERDICT_APPEARANCE } from './shared';

const VERDICT_TEXT = {
  conflict: 'This work contradicts a recorded decision.',
  'at-risk': 'This work depends on an open or contested decision.',
  aligned: 'This work matches the recorded decisions.',
  unanchored: 'No decision record covers this work yet.',
  unknown: 'This work item is outside the recent window Precedent scans.',
};
const VERDICT_SECTION = { conflict: 'error', 'at-risk': 'warning', aligned: 'success', unanchored: 'information', unknown: 'information' };

const App = () => {
  const context = useProductContext();
  const issueKey = context?.extension?.issue?.key;
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [posted, setPosted] = useState(false);
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    if (!issueKey) return;
    invoke('getIssueCheck', { issueKey }).then((/** @type {any} */ r) => setData(r)).catch((e) => setError(e.message || String(e)));
  }, [issueKey]);

  const post = async () => {
    setPosting(true);
    try {
      await invoke('postComment', { issueKey });
      setPosted(true);
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setPosting(false);
    }
  };

  if (error) return <SectionMessage appearance="error" title="Precedent could not load"><Text>{error}</Text></SectionMessage>;
  if (!data) return <Spinner label="Checking decisions" />;

  const decisionById = Object.fromEntries((data.decisions || []).map((d) => [d.id, d]));

  return (
    <Stack space="space.200">
      <SectionMessage appearance={VERDICT_SECTION[data.verdict] || 'information'} title={VERDICT_TEXT[data.verdict] || data.verdict}>
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge appearance={VERDICT_APPEARANCE[data.verdict]} isBold>{data.verdict}</Lozenge>
          {data.findings.length ? <Text size="small">{`${data.findings.length} ${data.findings.length === 1 ? 'finding' : 'findings'}, each quoting its evidence`}</Text> : null}
          {data.health ? <Text size="small" color="color.text.subtlest">{`Project decision health ${data.health.score}/100`}</Text> : null}
        </Inline>
      </SectionMessage>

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

      <Inline space="space.100">
        <LoadingButton appearance="primary" onClick={post} isDisabled={posted} isLoading={posting}>
          {posted ? 'Comment posted' : 'Post precedent comment'}
        </LoadingButton>
      </Inline>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
