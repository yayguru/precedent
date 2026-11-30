import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text, Heading, useProductContext } from '@forge/react';
import { invoke } from '@forge/bridge';
import { SeverityLozenge, StatusLozenge, VERDICT_APPEARANCE, TYPE_LABEL } from './shared';

const VERDICT_TEXT = {
  conflict: 'This work contradicts a recorded decision.',
  'at-risk': 'This work depends on an open or contested decision.',
  aligned: 'This work matches the recorded decisions.',
  unanchored: 'No decision record covers this work yet.',
  unknown: 'This work item is outside the recent window Precedent scans.',
};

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

  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance={VERDICT_APPEARANCE[data.verdict]} isBold>{data.verdict}</Lozenge>
        <Text>{VERDICT_TEXT[data.verdict]}</Text>
      </Inline>
      {data.findings.map((f) => (
        <SectionMessage key={f.id} appearance={f.severity === 'high' ? 'error' : f.severity === 'medium' ? 'warning' : 'information'} title={TYPE_LABEL[f.type] || f.type}>
          <Stack space="space.050">
            <Inline space="space.100"><SeverityLozenge severity={f.severity} /><Text weight="medium">{f.title}</Text></Inline>
            <Text>{f.detail}</Text>
            {f.quote ? <Text size="small">Evidence: “{f.quote}”</Text> : null}
          </Stack>
        </SectionMessage>
      ))}
      <Heading size="small">Relevant decisions</Heading>
      {data.decisions.length ? (
        data.decisions.slice(0, 5).map((d) => (
          <Inline key={d.id} space="space.100" alignBlock="center">
            <StatusLozenge status={d.status} />
            {d.url ? <Link href={d.url} openNewTab>{d.title}</Link> : <Text>{d.title}</Text>}
            <Text size="small">{d.how === 'explicit' ? 'linked' : `topic match ${Math.round(d.strength * 100)}%`}</Text>
          </Inline>
        ))
      ) : (
        <Text>None yet. Ask the Precedent agent to draft a decision record.</Text>
      )}
      <Inline space="space.100">
        <Button appearance="primary" onClick={post} isDisabled={posted || posting}>
          {posted ? 'Comment posted' : 'Post precedent comment'}
        </Button>
      </Inline>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
