/**
 * OrdersBoard — every order in the workshop on one screen, each with a plain status line:
 * where its animals are, which day it is, what is due next, and what the next step is. Most urgent first.
 * It replaces having to open several screens to answer "where are the jobs?".
 */
import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2, RefreshCw, Search } from 'lucide-react';
import { useWorkshopProgress, type HuntProgress } from '../../../../lib/hooks/useWorkshopProgress';
import { describeOrder, orderRank, type OrderInput, type OrderStatus, type OrderTone } from '../../../../lib/orderStatus';
import { DEPT_LABELS } from '../../../../lib/pipeline';

const DAY = 86_400_000;
const SIZE: Record<string, string> = { small: 'Small order', medium: 'Medium order', large: 'Large order' };
const BAR: Record<OrderTone, string> = { green: 'bg-emerald-500', yellow: 'bg-amber-500', red: 'bg-red-500', gray: 'bg-slate-600' };
const EDGE: Record<OrderTone, string> = { green: 'border-l-emerald-500', yellow: 'border-l-amber-500', red: 'border-l-red-500', gray: 'border-l-slate-500' };
const PILL: Record<OrderTone, string> = { green: 'bg-emerald-950 text-emerald-200', yellow: 'bg-amber-950 text-amber-200', red: 'bg-red-950 text-red-200', gray: 'bg-slate-800 text-slate-200' };
const TICK = { met: 'bg-emerald-500 border-emerald-300', late: 'bg-red-500 border-red-300', soon: 'bg-amber-400 border-amber-200', later: 'bg-slate-700 border-slate-400' };

function toInput(h: HuntProgress): OrderInput {
  return {
    auto: h.a.auto, day: h.a.day, totalDays: h.a.totalDays,
    next: h.a.next ? { label: h.a.next.label, daysLeft: h.a.next.daysLeft } : null,
    overdueCount: h.a.overdue.length, needsFeedback: h.needsFeedback.length,
    problems: h.problems.map(p => ({ held: p.held })),
    animals: h.animals.map(a => ({ species: a.species, dept: a.dept, pipeline: a.pos.pipeline, kind: a.kind })),
    milestones: h.a.milestones.map(m => ({ key: m.key, dueDay: h.clockStart ? Math.round((new Date(m.due).getTime() - new Date(h.clockStart).getTime()) / DAY) : 0, met: m.met, daysLeft: m.daysLeft })),
  };
}

type Filter = 'all' | 'attention' | 'ontrack' | 'waiting';

export function OrdersBoard({ onNavigate }: { onNavigate: (view: string, id?: string) => void }) {
  const { hunts, loading, error, refresh } = useWorkshopProgress();
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');

  const rows = useMemo(() => hunts.map(h => {
    const s = describeOrder(toInput(h), DEPT_LABELS);
    return { h, s, rank: orderRank(s, h.needsFeedback.length, h.a.next ? h.a.next.daysLeft : null) };
  }).sort((a, b) => a.rank - b.rank), [hunts]);

  const attention = (r: { h: HuntProgress; s: OrderStatus }) => r.s.tone === 'red' || r.s.tone === 'yellow' || r.h.needsFeedback.length > 0 || r.h.problems.length > 0;
  const counts = {
    all: rows.length,
    attention: rows.filter(attention).length,
    ontrack: rows.filter(r => r.s.tone === 'green' && !attention(r)).length,
    waiting: rows.filter(r => r.s.tone === 'gray').length,
  };
  const shown = rows.filter(r => {
    if (filter === 'attention' && !attention(r)) return false;
    if (filter === 'ontrack' && !(r.s.tone === 'green' && !attention(r))) return false;
    if (filter === 'waiting' && r.s.tone !== 'gray') return false;
    const term = q.trim().toLowerCase();
    return !term || `${r.h.clientName} ${r.h.ref ?? ''} ${r.h.clientNumber ?? ''}`.toLowerCase().includes(term);
  });

  const boxes: { key: Filter; n: number; label: string; tone: string }[] = [
    { key: 'all', n: counts.all, label: 'Orders', tone: 'border-slate-600' },
    { key: 'attention', n: counts.attention, label: 'Need attention', tone: 'border-red-500' },
    { key: 'ontrack', n: counts.ontrack, label: 'On track', tone: 'border-emerald-500' },
    { key: 'waiting', n: counts.waiting, label: 'Not started', tone: 'border-slate-500' },
  ];

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Orders</h1>
          <p className="text-base text-slate-400">Every order in the workshop, most urgent first.</p>
        </div>
        <button onClick={refresh} disabled={loading} aria-label="Refresh" className="min-h-11 min-w-11 flex items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:text-white">
          <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="tablist" aria-label="Show">
        {boxes.map(b => (
          <button key={b.key} role="tab" aria-selected={filter === b.key} onClick={() => setFilter(b.key)}
            className={`rounded-xl border-2 p-3 text-left ${filter === b.key ? `${b.tone} bg-[#162330]` : 'border-slate-700 bg-[#111c26] hover:bg-[#162330]'}`}>
            <p className="text-3xl font-bold text-white tabular-nums">{b.n}</p>
            <p className="text-sm text-slate-300">{b.label}</p>
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="w-5 h-5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a hunter or a hunt number" className="w-full min-h-12 rounded-xl border border-slate-700 bg-[#0f1a24] pl-10 pr-3 text-base text-slate-100" />
      </div>

      {error && <p className="rounded-lg border border-red-700 bg-red-950/30 p-3 text-red-200">The orders could not be loaded. Please try again.</p>}
      {loading && hunts.length === 0 ? (
        <div className="flex items-center gap-2 text-slate-400 py-8"><Loader2 className="w-5 h-5 animate-spin" />Loading the orders…</div>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl border border-emerald-700 bg-emerald-950/30 p-5 flex items-center gap-3 text-emerald-300 text-lg">
          <CheckCircle2 className="w-7 h-7 shrink-0" />{rows.length === 0 ? 'No orders in the workshop yet.' : 'No orders match.'}
        </div>
      ) : shown.map(({ h, s }) => (
        <article key={h.huntId} className={`rounded-2xl border border-slate-700 border-l-8 ${EDGE[s.tone]} bg-[#111c26] p-4 space-y-3`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-xl font-bold text-slate-100 leading-tight">{h.clientName}</h2>
              <p className="text-sm text-slate-400">{[h.ref, h.size ? SIZE[h.size] : null, `${h.animals.length} animal${h.animals.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-sm font-bold whitespace-nowrap ${PILL[s.tone]}`}>{s.pill}</span>
          </div>

          <div className="space-y-1">
            <p className="text-lg text-slate-100 leading-snug">{s.where}</p>
            <p className="text-base text-slate-300">{s.dayText}{s.milestoneText ? ` · ${s.milestoneText}` : ''}</p>
          </div>

          {s.progress != null && (
            <div className="pt-1 pb-5" aria-hidden="true">
              <div className="relative h-2.5 rounded-full bg-slate-800">
                <div className={`absolute inset-y-0 left-0 rounded-full ${BAR[s.tone]}`} style={{ width: `${Math.round(s.progress * 100)}%` }} />
                {s.ticks.map(t => (
                  <span key={t.key} className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full border-2 ${TICK[t.state]}`} style={{ left: `${Math.round(t.at * 100)}%` }}>
                    <span className="absolute top-5 left-1/2 -translate-x-1/2 text-xs text-slate-400">M{t.key.replace(/\D/g, '')}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          <p className="rounded-lg bg-[#0d1620] border border-slate-800 px-3 py-2 text-base text-slate-100"><span className="font-semibold text-sky-300">Next: </span>{s.nextStep}</p>

          {h.deadline && <p className="text-sm text-slate-400">Promised by {new Date(h.deadline).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}</p>}

          <div className="flex flex-wrap gap-2">
            {h.needsFeedback.length > 0 && (
              <button onClick={() => onNavigate('progress-check', h.huntId)} className="min-h-11 px-4 rounded-lg bg-red-700 hover:bg-red-800 text-white font-bold inline-flex items-center gap-2">Give feedback<ArrowRight className="w-4 h-4" /></button>
            )}
            <button onClick={() => onNavigate('clients', h.clientId)} className="min-h-11 px-4 rounded-lg border-2 border-slate-600 text-slate-100 font-semibold inline-flex items-center gap-2 hover:border-slate-400">Open this hunter<ArrowRight className="w-4 h-4" /></button>
          </div>
        </article>
      ))}
    </div>
  );
}
