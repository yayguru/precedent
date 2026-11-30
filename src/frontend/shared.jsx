import React from 'react';
import { Box, Heading, Icon, Inline, Link, Lozenge, ProgressBar, Stack, Text, xcss } from '@forge/react';

export const SEVERITY_APPEARANCE = { high: 'removed', medium: 'moved', low: 'default' };
export const STATUS_APPEARANCE = { decided: 'success', undecided: 'inprogress', superseded: 'default', rejected: 'removed' };
export const VERDICT_APPEARANCE = { conflict: 'removed', 'at-risk': 'moved', aligned: 'success', unanchored: 'default', unknown: 'default' };
export const SECTION_APPEARANCE = { high: 'error', medium: 'warning', low: 'information' };
export const TYPE_LABEL = {
  contradiction: 'Contradicts a decision',
  'stale-basis': 'Cites a superseded decision',
  'undecided-dependency': 'Building before deciding',
  relitigation: 'Decision being re-argued',
  unanchored: 'Needs a decision record',
  'orphan-decision': 'Decision with no work',
};

export const SeverityLozenge = ({ severity }) => <Lozenge appearance={SEVERITY_APPEARANCE[severity] || 'default'}>{severity}</Lozenge>;
export const StatusLozenge = ({ status }) => <Lozenge appearance={STATUS_APPEARANCE[status] || 'default'}>{status}</Lozenge>;

export const KeyValue = ({ label, value }) => (
  <Inline space="space.100">
    <Text weight="bold">{label}</Text>
    <Text>{String(value)}</Text>
  </Inline>
);

// The quoted words that triggered a finding, set like a Confluence quote: sunken surface, accent rule on the left.
const quoteStyle = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderLeftWidth: 'border.width.selected',
  borderLeftStyle: 'solid',
  borderLeftColor: 'color.border.danger',
  borderRadius: 'radius.small',
  paddingBlock: 'space.075',
  paddingInline: 'space.150',
});

export const EvidenceQuote = ({ quote, source = null }) => (
  <Box xcss={quoteStyle}>
    <Stack space="space.050">
      {source ? (
        <Text size="small" color="color.text.subtlest">
          {source}
        </Text>
      ) : null}
      <Text>“{quote}”</Text>
    </Stack>
  </Box>
);

export const DecisionRef = ({ title, url = null, status = null }) => (
  <Inline space="space.075" alignBlock="center" shouldWrap>
    <Icon glyph="page" label="Confluence page" size="small" color="color.icon.brand" />
    {url ? (
      <Link href={url} openNewTab>
        {title}
      </Link>
    ) : (
      <Text>{title}</Text>
    )}
    {status ? <StatusLozenge status={status} /> : null}
  </Inline>
);

const scoreBand = (score) => (score >= 75 ? 'success' : score >= 50 ? 'moved' : 'removed');

// Score readout used on both screens: the 0-100 number, a grade lozenge, and the scale as a bar.
export const ScoreReadout = ({ score, grade, label = 'Decision health' }) => (
  <Stack space="space.100">
    <Text size="small" weight="semibold" color="color.text.subtle">
      {label}
    </Text>
    <Inline space="space.100" alignBlock="center">
      <Heading as="h2" size="xlarge">{`${score}`}</Heading>
      <Text color="color.text.subtlest">/100</Text>
      <Lozenge appearance={scoreBand(score)} isBold>{`grade ${grade}`}</Lozenge>
    </Inline>
    <ProgressBar value={Math.max(0, Math.min(1, score / 100))} appearance={score >= 75 ? 'success' : 'default'} ariaLabel={`${label}: ${score} out of 100`} />
  </Stack>
);
