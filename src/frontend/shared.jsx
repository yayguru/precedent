import React from 'react';
import { Box, Button, Heading, Icon, Inline, Link, Lozenge, ProgressBar, SectionMessage, Spinner, Stack, Text, xcss } from '@forge/react';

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
      <Text>{`“${quote}”`}</Text>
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

// Presentation only: words and colours for the grade the engine already computed.
export const GRADE_TEXT = { A: 'Healthy', B: 'Mostly on track', C: 'Some drift', D: 'Needs attention', E: 'At risk' };
export const GRADE_APPEARANCE = { A: 'success', B: 'success', C: 'moved', D: 'removed', E: 'removed' };

const scoreBoxStyle = xcss({ minWidth: '208px', maxWidth: '280px' });
const outOfStyle = xcss({ paddingBlockEnd: 'space.075' });

// Decision health readout: label, the 0-100 number as the dominant element with "/ 100" set on its
// baseline, then the grade as a bold lozenge plus words, then the scale as a bar.
export const ScoreReadout = ({ score, grade, label = 'Decision health' }) => (
  <Box xcss={scoreBoxStyle}>
    <Stack space="space.150">
      <Text size="small" weight="semibold" color="color.text.subtle">
        {label}
      </Text>
      <Inline space="space.075" alignBlock="end">
        <Heading as="h2" size="xxlarge">{`${score}`}</Heading>
        <Box xcss={outOfStyle}>
          <Text size="large" color="color.text.subtlest">
            / 100
          </Text>
        </Box>
      </Inline>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance={GRADE_APPEARANCE[grade] || 'default'} isBold>{`Grade ${grade}`}</Lozenge>
        <Text weight="medium">{GRADE_TEXT[grade] || ''}</Text>
      </Inline>
      <ProgressBar value={Math.max(0, Math.min(1, score / 100))} appearance={GRADE_APPEARANCE[grade] === 'success' ? 'success' : 'default'} ariaLabel={`${label}: ${score} out of 100, grade ${grade}`} />
    </Stack>
  </Box>
);

/** "just now", "4 min ago", "3 h ago", "2 days ago" for cached results. */
export function timeAgo(iso, now = Date.now()) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return '';
  const m = Math.max(0, Math.round((now - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} ${d === 1 ? 'day' : 'days'} ago`;
}

// One line under the header while a fresh scan runs behind a cached or partial result.
export const RefreshNote = ({ refreshing, cachedAt = null, partial = false, failed = null }) => {
  if (failed) return <Text size="small" color="color.text.warning">{`Showing the last result${cachedAt ? ` from ${timeAgo(cachedAt)}` : ''}. Refresh failed: ${failed}`}</Text>;
  if (!refreshing) return null;
  return (
    <Inline space="space.100" alignBlock="center">
      <Spinner size="small" label="Refreshing" />
      <Text size="small" color="color.text.subtlest">
        {partial ? 'Quick check of this work item. Full project scan in progress…' : `Showing the last scan${cachedAt ? ` from ${timeAgo(cachedAt)}` : ''}. Re-scanning…`}
      </Text>
    </Inline>
  );
};

// UI Kit turns an exception in any render into an empty frame with nothing in forge logs. Catch it and
// say so, so a bad intermediate state can never look like "still loading".
export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error) {
    console.error('[precedent] render error', error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <SectionMessage appearance="error" title="Precedent hit a display error">
        <Stack space="space.100">
          <Text>{String(this.state.error?.message || this.state.error)}</Text>
          <Inline space="space.100">
            <Button onClick={() => this.setState({ error: null })}>Try again</Button>
          </Inline>
        </Stack>
      </SectionMessage>
    );
  }
}
