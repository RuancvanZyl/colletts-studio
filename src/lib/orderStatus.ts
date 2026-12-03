/**
 * orderStatus — the plain-words status line of an order: where it is, which day it is, what comes next and what is late.
 * Pure functions (no database, no imports) so they can be tested on their own. The Orders screen draws what they return.
 */

export type OrderTone = 'green' | 'yellow' | 'red' | 'gray';

export interface OrderInput {
  auto: 'no_clock' | 'green' | 'yellow' | 'red' | 'finished';
  day: number | null;
  totalDays: number | null;
  next: { label: string; daysLeft: number } | null;
  overdueCount: number;
  /** milestones that fell due and management has not yet responded to */
  needsFeedback: number;
  /** trophies with an unsolved rejected skin, and whether any is held aside */
  problems: { held: boolean }[];
  animals: { species: string; dept: string; pipeline: string[]; kind: 'working' | 'not_arrived' | 'on_hold' }[];
  /** every milestone: how many days after the deposit it is due, and whether it is met */
  milestones: { key: string; dueDay: number; met: boolean; daysLeft: number }[];
}

export interface OrderStatus {
  tone: OrderTone;
  pill: string;
  where: string;
  dayText: string;
  milestoneText: string;
  nextStep: string;
  /** how far through the order's time we are, 0 to 1 (null before the deposit) */
  progress: number | null;
  ticks: { key: string; at: number; state: 'met' | 'late' | 'soon' | 'later' }[];
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const days = (n: number) => plural(n, 'day', 'days');

/** "Milestone 2 — Tannery" → "Milestone 2 (Tannery)" */
export function shortMilestone(label: string): string {
  const m = label.match(/^(Milestone \d+)\s*[—-]\s*(.+)$/);
  return m ? `${m[1]} (${m[2]})` : label;
}

export function describeOrder(i: OrderInput, labels: Record<string, string>): OrderStatus {
  const lab = (d: string) => labels[d] ?? d.replace(/_/g, ' ');
  const working = i.animals.filter(a => a.kind === 'working');
  const notHere = i.animals.filter(a => a.kind === 'not_arrived').length;
  const onHold = i.animals.filter(a => a.kind === 'on_hold').length;

  // where the animals are
  const byDept = new Map<string, number>();
  for (const a of working) byDept.set(a.dept, (byDept.get(a.dept) ?? 0) + 1);
  const parts = [...byDept.entries()].map(([d, n]) => `${n} in ${lab(d)}`);
  if (notHere) parts.push(`${notHere} not here yet`);
  if (onHold) parts.push(`${onHold} on hold`);
  const where = parts.join(', ') || 'No animals yet';

  // colour and the short label
  let tone: OrderTone; let pill: string;
  if (i.auto === 'no_clock') { tone = 'gray'; pill = 'Not started'; }
  else if (i.auto === 'finished') { tone = 'green'; pill = 'All milestones met'; }
  else if (i.auto === 'green') { tone = 'green'; pill = 'On track'; }
  else if (i.auto === 'yellow') { tone = 'yellow'; pill = '1 milestone late'; }
  else { tone = 'red'; pill = i.overdueCount >= 2 ? `${i.overdueCount} milestones late` : 'Past the deadline'; }

  const dayText = i.day != null && i.totalDays ? `Day ${i.day} of ${i.totalDays}` : 'The clock starts when the deposit is paid';
  const milestoneText = !i.next ? (i.auto === 'no_clock' ? '' : 'Every milestone is met')
    : i.next.daysLeft < 0 ? `${shortMilestone(i.next.label)} was due ${days(-i.next.daysLeft)} ago`
    : i.next.daysLeft === 0 ? `${shortMilestone(i.next.label)} is due today`
    : `${shortMilestone(i.next.label)} is due in ${days(i.next.daysLeft)}`;

  // what happens next: the most important thing first
  let nextStep: string;
  if (i.needsFeedback > 0) nextStep = 'Management feedback is needed for a missed milestone.';
  else if (i.problems.some(p => p.held)) nextStep = 'A rejected skin is holding up a trophy. Decide what happens to it.';
  else if (i.problems.length > 0) nextStep = 'A rejected skin needs an outcome.';
  else if (i.auto === 'no_clock') nextStep = 'Waiting for the deposit to be confirmed.';
  else if (working.length === 0 && notHere > 0) nextStep = 'Waiting for the animals to arrive.';
  else if (working.length === 0) nextStep = 'Nothing is being worked on yet.';
  else {
    // the animal that is furthest from the end of its route
    const frac = (a: OrderInput['animals'][number]) => { const idx = a.pipeline.indexOf(a.dept); return idx < 0 ? 0 : idx / Math.max(1, a.pipeline.length - 1); };
    const behind = [...working].sort((a, b) => frac(a) - frac(b))[0];
    const idx = behind.pipeline.indexOf(behind.dept);
    const next = idx >= 0 ? behind.pipeline[idx + 1] : undefined;
    if (behind.dept === 'administration') nextStep = `The ${behind.species} is ready to ship.`;
    else if (next) nextStep = `The ${behind.species} is in ${lab(behind.dept)}. Next: ${lab(next)}.`;
    else nextStep = `The ${behind.species} is in ${lab(behind.dept)}.`;
  }

  const total = i.totalDays ?? 0;
  const progress = i.day != null && total > 0 ? Math.max(0, Math.min(1, i.day / total)) : null;
  const ticks = total > 0 ? i.milestones.map(m => ({
    key: m.key, at: Math.max(0, Math.min(1, m.dueDay / total)),
    state: (m.met ? 'met' : m.daysLeft < 0 ? 'late' : m.daysLeft <= 14 ? 'soon' : 'later') as 'met' | 'late' | 'soon' | 'later',
  })) : [];
  return { tone, pill, where, dayText, milestoneText, nextStep, progress, ticks };
}

/** most urgent first: red, then yellow, then the soonest milestone; orders that have not started go last */
export function orderRank(s: OrderStatus, needsFeedback: number, daysToNext: number | null): number {
  const base = s.tone === 'red' ? 0 : s.tone === 'yellow' ? 1000 : s.tone === 'green' ? 2000 : 3000;
  return base - (needsFeedback > 0 ? 500 : 0) + (daysToNext ?? 999);
}
