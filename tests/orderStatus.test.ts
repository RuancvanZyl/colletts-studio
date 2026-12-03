import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeOrder, orderRank, shortMilestone, type OrderInput } from '../src/lib/orderStatus.ts';

const LABELS: Record<string, string> = { receiving: 'Receiving', salting: 'Salting', tannery: 'Tannery', mounting: 'Mounting', administration: 'Administration' };
const SHOULDER = ['receiving', 'salting', 'tannery', 'mounting', 'administration'];
const base: OrderInput = {
  auto: 'green', day: 112, totalDays: 270, next: { label: 'Milestone 2 — Tannery', daysLeft: 38 }, overdueCount: 0, needsFeedback: 0, problems: [],
  animals: [{ species: 'Kudu', dept: 'tannery', pipeline: SHOULDER, kind: 'working' }, { species: 'Impala', dept: 'salting', pipeline: SHOULDER, kind: 'working' }, { species: 'Eland', dept: 'tannery', pipeline: SHOULDER, kind: 'working' }],
  milestones: [{ key: 'm1', dueDay: 90, met: true, daysLeft: -22 }, { key: 'm2', dueDay: 150, met: false, daysLeft: 38 }, { key: 'm3', dueDay: 270, met: false, daysLeft: 158 }],
};

test('an order on track says where it is, the day and the next milestone', () => {
  const s = describeOrder(base, LABELS);
  assert.equal(s.tone, 'green');
  assert.equal(s.pill, 'On track');
  assert.equal(s.where, '2 in Tannery, 1 in Salting');
  assert.equal(s.dayText, 'Day 112 of 270');
  assert.equal(s.milestoneText, 'Milestone 2 (Tannery) is due in 38 days');
});

test('the next step names the animal that is furthest behind and what comes after', () => {
  assert.equal(describeOrder(base, LABELS).nextStep, 'The Impala is in Salting. Next: Tannery.');
});

test('a late milestone turns the order yellow, and two turn it red', () => {
  const late = { ...base, auto: 'yellow' as const, overdueCount: 1, next: { label: 'Milestone 1 — Skin & Skull Prep', daysLeft: -5 } };
  assert.equal(describeOrder(late, LABELS).pill, '1 milestone late');
  assert.equal(describeOrder(late, LABELS).tone, 'yellow');
  assert.equal(describeOrder(late, LABELS).milestoneText, 'Milestone 1 (Skin & Skull Prep) was due 5 days ago');
  const red = describeOrder({ ...late, auto: 'red', overdueCount: 2 }, LABELS);
  assert.equal(red.tone, 'red');
  assert.equal(red.pill, '2 milestones late');
});

test('feedback and rejected skins come before the routine next step', () => {
  assert.match(describeOrder({ ...base, needsFeedback: 1 }, LABELS).nextStep, /Management feedback/);
  assert.match(describeOrder({ ...base, problems: [{ held: false }] }, LABELS).nextStep, /needs an outcome/);
  assert.match(describeOrder({ ...base, problems: [{ held: true }] }, LABELS).nextStep, /holding up a trophy/);
  assert.match(describeOrder({ ...base, needsFeedback: 1, problems: [{ held: true }] }, LABELS).nextStep, /Management feedback/);
});

test('before the deposit nothing is late and the order is grey', () => {
  const s = describeOrder({ ...base, auto: 'no_clock', day: null, totalDays: null, next: null, milestones: [] }, LABELS);
  assert.equal(s.tone, 'gray');
  assert.equal(s.pill, 'Not started');
  assert.equal(s.nextStep, 'Waiting for the deposit to be confirmed.');
  assert.equal(s.progress, null);
});

test('animals that have not arrived or are on hold are counted, not hidden', () => {
  const s = describeOrder({ ...base, animals: [{ species: 'Kudu', dept: 'salting', pipeline: SHOULDER, kind: 'working' }, { species: 'Impala', dept: 'receiving', pipeline: SHOULDER, kind: 'not_arrived' }, { species: 'Eland', dept: 'receiving', pipeline: SHOULDER, kind: 'on_hold' }] }, LABELS);
  assert.equal(s.where, '1 in Salting, 1 not here yet, 1 on hold');
  const waiting = describeOrder({ ...base, animals: [{ species: 'Impala', dept: 'receiving', pipeline: SHOULDER, kind: 'not_arrived' }] }, LABELS);
  assert.equal(waiting.nextStep, 'Waiting for the animals to arrive.');
});

test('an animal at the end of its route is ready to ship', () => {
  const s = describeOrder({ ...base, animals: [{ species: 'Kudu', dept: 'administration', pipeline: SHOULDER, kind: 'working' }] }, LABELS);
  assert.equal(s.nextStep, 'The Kudu is ready to ship.');
});

test('the time bar shows how far through we are and where each milestone falls', () => {
  const s = describeOrder(base, LABELS);
  assert.equal(Math.round(s.progress! * 100), 41);
  assert.deepEqual(s.ticks.map(t => [t.key, Math.round(t.at * 100), t.state]), [['m1', 33, 'met'], ['m2', 56, 'later'], ['m3', 100, 'later']]);
  const soon = describeOrder({ ...base, milestones: [{ key: 'm2', dueDay: 150, met: false, daysLeft: 9 }, { key: 'm1', dueDay: 90, met: false, daysLeft: -3 }] }, LABELS);
  assert.deepEqual(soon.ticks.map(t => t.state), ['soon', 'late']);
});

test('the list puts red first, then yellow, then the soonest milestone, and orders not started last', () => {
  const rankOf = (tone: 'red' | 'yellow' | 'green' | 'gray', fb = 0, left: number | null = 30) => orderRank({ tone } as any, fb, left);
  assert.ok(rankOf('red') < rankOf('yellow'));
  assert.ok(rankOf('yellow') < rankOf('green'));
  assert.ok(rankOf('green', 0, 5) < rankOf('green', 0, 40));
  assert.ok(rankOf('green') < rankOf('gray'));
  assert.ok(rankOf('yellow', 1) < rankOf('yellow', 0));
});

test('milestone names read plainly', () => {
  assert.equal(shortMilestone('Milestone 3 — Production Complete'), 'Milestone 3 (Production Complete)');
  assert.equal(shortMilestone('Something else'), 'Something else');
});
