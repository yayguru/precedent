// Demo workspace: "Northwind Pay", a fictional payments team.
// Confluence pages are real ADF (the shape Confluence returns), Jira issues are normalised work items.
const txt = (text) => ({ type: 'text', text });
const para = (text) => ({ type: 'paragraph', content: [txt(text)] });
const h = (level, text) => ({ type: 'heading', attrs: { level }, content: [txt(text)] });
const ul = (items) => ({ type: 'bulletList', content: items.map((i) => ({ type: 'listItem', content: [para(i)] })) });
const decisions = (items) => ({
  type: 'decisionList',
  attrs: { localId: 'dl' },
  content: items.map(([state, text], i) => ({ type: 'decisionItem', attrs: { localId: `d${i + 1}`, state }, content: [txt(text)] })),
});
const doc = (...content) => ({ type: 'doc', version: 1, content });
const SITE = 'https://northwind-pay.atlassian.net';
const page = (id, title, labels, updated, owner, body) => ({ id, title, labels, updated, owner, url: `${SITE}/wiki/spaces/ENG/pages/${id}`, body });

export const NOW = '2026-11-30T12:00:00.000Z';

export const pages = [
  page('1001', 'ADR-001: PostgreSQL for the ledger', ['adr'], '2026-09-02', 'Priya Nair', doc(
    para('Status: Accepted'),
    para('Date: 2026-09-02'),
    para('Owner: Priya Nair'),
    h(2, 'Context'),
    para('The payouts and balances ledger needs multi-row ACID transactions, strict schemas and point-in-time recovery. Auditors ask for double-entry guarantees.'),
    h(2, 'Considered options'),
    ul(['PostgreSQL (managed RDS)', 'MongoDB', 'DynamoDB']),
    h(2, 'Decision'),
    para('We will use PostgreSQL on RDS for the ledger and every money-moving table. Document stores are not allowed for balances or payouts.'),
    h(2, 'Consequences'),
    para('Schema migrations go through the migration pipeline. Analytics read from a replica.')
  )),
  page('1002', 'ADR-002: RabbitMQ for domain events', ['adr'], '2026-06-14', 'Jonas Weber', doc(
    para('Status: Superseded by ADR-006'),
    para('Date: 2026-06-14'),
    h(2, 'Considered options'),
    ul(['RabbitMQ', 'Kafka']),
    h(2, 'Decision'),
    para('We will use RabbitMQ for domain events between payment services.')
  )),
  page('1006', 'ADR-006: Kafka for domain events', ['adr'], '2026-10-20', 'Jonas Weber', doc(
    para('Status: Accepted'),
    para('Date: 2026-10-20'),
    h(2, 'Context'),
    para('Settlement and refunds need event replay and ordered partitions per merchant. RabbitMQ queues lose history once consumed.'),
    h(2, 'Considered options'),
    ul(['RabbitMQ', 'Kafka (Amazon MSK)', 'SQS + SNS']),
    h(2, 'Decision'),
    para('We will move to Kafka (Amazon MSK) for all domain events, including refunds and settlement. New publishers must not target RabbitMQ.')
  )),
  page('1003', 'ADR-003: LaunchDarkly for feature flags', ['adr'], '2026-08-10', 'Amira Haddad', doc(
    para('Status: Accepted'),
    para('Date: 2026-08-10'),
    h(2, 'Considered options'),
    ul(['LaunchDarkly', 'Unleash (self-hosted)', 'Homegrown flags table']),
    h(2, 'Decision'),
    para('Use LaunchDarkly for all release flags; retire the homegrown flags table by Q4.')
  )),
  page('1004', 'ADR-004: Mobile app stack', ['adr'], '2026-11-18', 'Marco Ruiz', doc(
    para('Status: Proposed'),
    para('Date: 2026-11-18'),
    para('Owner: Marco Ruiz'),
    h(2, 'Context'),
    para('We need a mobile app for merchant onboarding and payouts. Team has strong TypeScript skills.'),
    h(2, 'Considered options'),
    ul(['React Native', 'Flutter', 'Native (Swift + Kotlin)']),
    h(2, 'Decision'),
    para('Pending a spike comparing onboarding screen build time.')
  )),
  page('1005', 'ADR-005: REST for the public API', ['adr'], '2026-07-01', 'Priya Nair', doc(
    para('Status: Accepted'),
    para('Date: 2026-07-01'),
    h(2, 'Considered options'),
    ul(['REST with OpenAPI', 'GraphQL']),
    h(2, 'Decision'),
    para('We will use REST with OpenAPI for the public partner API. We will not use GraphQL for external clients; partners asked for stable, cacheable endpoints.')
  )),
  page('2001', 'Payments sync — meeting notes 2026-11-12', ['meeting-notes'], '2026-11-12', 'Lena Novak', doc(
    para('Attendees: Lena, Priya, Jonas'),
    decisions([
      ['DECIDED', 'Retry failed merchant webhooks with exponential backoff, max 6 attempts'],
      ['DECIDED', 'Use idempotency keys on every POST /payments call instead of client-side dedupe'],
      ['UNDECIDED', 'Do we expose partial refunds in the v1 refunds API?'],
    ])
  )),
];

const issue = (key, summary, statusCategory, status, extra = {}) => ({
  key,
  id: String(10000 + Number(key.split('-')[1])),
  summary,
  description: '',
  type: 'Story',
  status,
  statusCategory,
  labels: [],
  components: [],
  url: `${SITE}/browse/${key}`,
  links: { pageIds: [], urls: [] },
  comments: [],
  prs: [],
  ...extra,
});

export const issues = [
  issue('NWP-101', 'Store merchant payouts ledger in a MongoDB collection', 'indeterminate', 'In Progress', {
    description: 'Spike: model the payouts ledger as a MongoDB collection so we can iterate on the schema quickly. Balances computed in the service.',
    prs: [{ title: 'feat(payouts): mongo ledger repository', status: 'OPEN' }],
  }),
  issue('NWP-102', 'Ledger: enforce double-entry constraints in Postgres', 'indeterminate', 'In Progress', {
    description: 'Add CHECK constraints and a balancing trigger on the ledger tables. See ADR-001.',
    links: { pageIds: ['1001'], urls: [`${SITE}/wiki/spaces/ENG/pages/1001`] },
  }),
  issue('NWP-103', 'Publish refund events to the RabbitMQ exchange', 'new', 'To Do', {
    description: 'Per ADR-002, refunds service publishes refund.created to the payments exchange in RabbitMQ.',
  }),
  issue('NWP-104', 'Kafka consumer for settlement events', 'indeterminate', 'In Progress', {
    description: 'Consume settlement.* topics from MSK with per-merchant partition ordering.',
    comments: [{ author: 'Tom Becker', body: 'Kafka ops is heavy for a team our size. Honestly, should we go back to RabbitMQ for settlement?', created: '2026-11-27T09:12:00.000Z' }],
  }),
  issue('NWP-105', 'Build merchant onboarding screens in Flutter', 'indeterminate', 'In Progress', {
    description: 'First three onboarding screens for the mobile app, built in Flutter.',
    labels: ['mobile'],
  }),
  issue('NWP-106', 'Public API: GraphQL endpoint for partner dashboards', 'new', 'To Do', {
    description: 'Expose a GraphQL endpoint so partners can query payouts and balances for their dashboards.',
  }),
  issue('NWP-107', 'Merchant webhook retries', 'done', 'Done', {
    description: 'Retry failed merchant webhooks with exponential backoff.',
  }),
  issue('NWP-108', 'Partial refunds in v1 refunds API', 'indeterminate', 'In Progress', {
    description: 'Allow partial refunds amount in POST /refunds for the v1 refunds API.',
  }),
  issue('NWP-109', 'Multi-currency wallets', 'new', 'To Do', { type: 'Epic', labels: ['architecture'], description: 'Hold balances in several currencies per merchant with FX at payout time.' }),
  issue('NWP-110', 'Remove legacy MongoDB session store', 'indeterminate', 'In Progress', {
    description: 'Drop the old MongoDB sessions cluster; sessions already live in Redis.',
  }),
  issue('NWP-111', 'Idempotency keys on POST /payments', 'done', 'Done', {
    description: 'Require Idempotency-Key header on every POST /payments call.',
  }),
  issue('NWP-113', 'Move notification fan-out off RabbitMQ to Kafka topics', 'indeterminate', 'In Progress', {
    description: 'Migrate away from RabbitMQ: notification fan-out becomes Kafka topics on MSK.',
  }),
];
