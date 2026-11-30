import React from 'react';
import { Lozenge, Text, Inline } from '@forge/react';

export const SEVERITY_APPEARANCE = { high: 'removed', medium: 'moved', low: 'default' };
export const STATUS_APPEARANCE = { decided: 'success', undecided: 'inprogress', superseded: 'default', rejected: 'removed' };
export const VERDICT_APPEARANCE = { conflict: 'removed', 'at-risk': 'moved', aligned: 'success', unanchored: 'default', unknown: 'default' };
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
