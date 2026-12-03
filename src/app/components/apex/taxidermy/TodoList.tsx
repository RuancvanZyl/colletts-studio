/**
 * TodoList — today's to-do list. Most items work themselves out (a hunter needs a quote, animals have arrived ...). Management can write
 * their own to-dos too, and decide what comes first: High, Normal, Low, or hide it for now. Everybody sees the same list in the same order.
 */
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, CheckCircle2, Circle, Plus, SlidersHorizontal, Eye, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../../../lib/auth';
import { plainError } from '../../../../lib/plainError';
import { useTodos, type TodoItem, type TodoMeta, type TodoPriority } from '../../../../lib/hooks/useTodos';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../ui/dialog';

export type Stage = 'Arrivals' | 'Money' | 'Workshop' | 'Hunters' | 'Outfitters' | 'Messages';
export interface SystemRow { key: string; stage: Stage; n: number; text: string; go: string; tone: 'red' | 'amber' | 'blue' }
type Row = { key: string; kind: 'system'; stage: Stage; n: number; text: string; go: string; tone: string; idx: number } | { key: string; kind: 'item'; stage: 'My to-dos'; item: TodoItem; idx: number };

const RANK: Record<TodoPriority, number> = { high: 0, normal: 1, low: 2, hidden: 3 };
const GROUPS: { p: 'high' | 'normal' | 'low'; title: string; hint: string; dot: string }[] = [
  { p: 'high', title: 'Top priority', hint: 'Do these first', dot: 'bg-red-500' },
  { p: 'normal', title: 'To do', hint: 'In this order', dot: 'bg-amber-500' },
  { p: 'low', title: 'When there is time', hint: '', dot: 'bg-slate-500' },
];
const TONE: Record<string, string> = { red: 'border-l-red-500', amber: 'border-l-amber-500', blue: 'border-l-sky-500', item: 'border-l-violet-500' };
const PRIORITY_LABEL: Record<TodoPriority, string> = { high: 'High', normal: 'Normal', low: 'Low', hidden: 'Hide for now' };

function dueLabel(due: string | null): { text: string; late: boolean } | null {
  if (!due) return null;
  const days = Math.round((new Date(due + 'T00:00:00').getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000);
  if (days < 0) return { text: `${-days} day${days === -1 ? '' : 's'} late`, late: true };
  if (days === 0) return { text: 'Due today', late: false };
  if (days === 1) return { text: 'Due tomorrow', late: false };
  return { text: `Due in ${days} days`, late: false };
}

export function TodoList({ rows, onNavigate }: { rows: SystemRow[]; onNavigate: (view: string) => void }) {
  const { profile } = useAuth();
  const isManager = profile?.role === 'admin' || profile?.role === 'studio_manager';
  const todos = useTodos();
  const [editing, setEditing] = useState(false);
  const [stage, setStage] = useState<string>('All');
  const [adding, setAdding] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [showDone, setShowDone] = useState(false);

  const openItems = todos.items.filter(i => !i.doneAt);
  const doneRecently = todos.items.filter(i => i.doneAt && Date.now() - new Date(i.doneAt).getTime() < 86_400_000);
  const all: Row[] = useMemo(() => [
    ...rows.map((r, i) => ({ ...r, kind: 'system' as const, idx: i })),
    ...openItems.map((item, i) => ({ key: 'item:' + item.id, kind: 'item' as const, stage: 'My to-dos' as const, item, idx: 1000 + i })),
  ], [rows, todos.items]); // eslint-disable-line react-hooks/exhaustive-deps
  // until management has chosen, urgent (red) items start as Top priority and informational (blue) ones as "When there is time"
  const startPriority = (r: Row): TodoPriority => r.kind === 'system' ? (r.tone === 'red' ? 'high' : r.tone === 'blue' ? 'low' : 'normal') : 'normal';
  const eff = (r: Row): TodoMeta => todos.priorities[r.key] ?? { priority: startPriority(r), position: 100000 + r.idx };
  const byOrder = (a: Row, b: Row) => RANK[eff(a).priority] - RANK[eff(b).priority] || eff(a).position - eff(b).position || a.idx - b.idx;
  const hidden = all.filter(r => eff(r).priority === 'hidden').sort(byOrder);
  const visible = all.filter(r => eff(r).priority !== 'hidden').sort(byOrder);
  const chips = ['All', ...(['Arrivals', 'Money', 'Workshop', 'Hunters', 'Outfitters', 'Messages', 'My to-dos'] as const).filter(s => visible.some(r => r.stage === s))];
  const shown = stage === 'All' ? visible : visible.filter(r => r.stage === stage);
  const canReorder = editing && stage === 'All';

  async function save(order: Row[], hide: Row[]) {
    const list = [...order.map(r => ({ key: r.key, priority: eff(r).priority as TodoPriority })), ...hide.map(r => ({ key: r.key, priority: 'hidden' as TodoPriority }))];
    const err = await todos.saveOrder(list);
    if (err) toast.error(plainError(err));
  }
  const notReady = () => { toast.info('Prioritising is not switched on yet. The to-do list SQL has to be run first.'); };
  async function move(r: Row, dir: -1 | 1) {
    if (!todos.ready) return notReady();
    const i = visible.findIndex(x => x.key === r.key), j = i + dir;
    if (j < 0 || j >= visible.length || eff(visible[j]).priority !== eff(r).priority) return;
    const next = [...visible]; [next[i], next[j]] = [next[j], next[i]];
    await save(next, hidden);
  }
  async function setPriority(r: Row, p: TodoPriority) {
    if (!todos.ready) return notReady();
    const list = [...all].sort(byOrder).map(x => ({ key: x.key, priority: (x.key === r.key ? p : eff(x).priority) as TodoPriority }));
    const err = await todos.saveOrder(list);
    if (err) toast.error(plainError(err));
  }
  async function tick(item: TodoItem) {
    const err = await todos.finishItem(item.id);
    if (err) toast.error(plainError(err)); else toast.success('Ticked off');
  }

  const renderRow = (r: Row, i: number, count: number) => {
    const p = eff(r).priority;
    return (
      <div key={r.key} className={`rounded-xl border border-slate-700 border-l-8 ${TONE[r.kind === 'item' ? 'item' : r.tone]} bg-[#111c26]`}>
        <div className="flex items-center gap-3 px-3 py-3 min-h-16">
          {r.kind === 'system' ? (
            <button onClick={() => onNavigate(r.go)} className="flex-1 flex items-center gap-4 text-left min-w-0">
              <span className="text-3xl font-bold text-white tabular-nums w-12 shrink-0">{r.n}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-lg text-slate-100 leading-snug">{r.text.replace(/^\d+ /, '')}</span>
                <span className="inline-block mt-1 text-xs font-semibold text-slate-300 bg-slate-800 rounded-full px-2 py-0.5">{r.stage}</span>
              </span>
              <ArrowRight className="w-5 h-5 text-slate-500 shrink-0" />
            </button>
          ) : (
            <>
              {(isManager || r.item.assignedTo === profile?.id)
                ? <button aria-label="Tick off" onClick={() => tick(r.item)} className="shrink-0 min-h-11 min-w-11 flex items-center justify-center text-slate-300 hover:text-emerald-400"><Circle className="w-7 h-7" /></button>
                : <span className="shrink-0 w-11 flex items-center justify-center text-slate-600"><Circle className="w-7 h-7" /></span>}
              <div className="flex-1 min-w-0">
                <p className="text-lg text-slate-100 leading-snug">{r.item.title}</p>
                {r.item.note && <p className="text-sm text-slate-400 mt-0.5">{r.item.note}</p>}
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  <span className="text-xs font-semibold text-violet-200 bg-violet-950/70 rounded-full px-2 py-0.5">{r.item.assignedName ? `For ${r.item.assignedName}` : 'For anyone'}</span>
                  {dueLabel(r.item.dueDate) && <span className={`text-xs font-semibold rounded-full px-2 py-0.5 ${dueLabel(r.item.dueDate)!.late ? 'text-red-200 bg-red-950/70' : 'text-slate-200 bg-slate-800'}`}>{dueLabel(r.item.dueDate)!.text}</span>}
                </div>
              </div>
            </>
          )}
        </div>
        {editing && isManager && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 px-3 py-2">
            <button disabled={!canReorder || i === 0} onClick={() => move(r, -1)} aria-label="Move up" className="min-h-10 min-w-10 rounded-lg border border-slate-600 text-slate-200 flex items-center justify-center disabled:opacity-30"><ArrowUp className="w-4 h-4" /></button>
            <button disabled={!canReorder || i === count - 1} onClick={() => move(r, 1)} aria-label="Move down" className="min-h-10 min-w-10 rounded-lg border border-slate-600 text-slate-200 flex items-center justify-center disabled:opacity-30"><ArrowDown className="w-4 h-4" /></button>
            <div className="flex gap-1 ml-auto flex-wrap">
              {(['high', 'normal', 'low', 'hidden'] as TodoPriority[]).map(x => (
                <button key={x} onClick={() => setPriority(r, x)} className={`min-h-10 px-3 rounded-lg text-sm font-semibold border ${p === x ? 'bg-[#0073ea] border-[#0073ea] text-white' : 'border-slate-600 text-slate-200'}`}>{PRIORITY_LABEL[x]}</button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-slate-100">Today's to-do list</h2>
        {isManager && (
          <div className="flex gap-2">
            <button onClick={() => setAdding(true)} className="min-h-11 px-4 rounded-lg bg-[#0073ea] hover:bg-[#0064cc] text-white font-semibold inline-flex items-center gap-2"><Plus className="w-4 h-4" />Add a to-do</button>
            <button onClick={() => setEditing(e => !e)} aria-pressed={editing} className={`min-h-11 px-4 rounded-lg border-2 font-semibold inline-flex items-center gap-2 ${editing ? 'border-[#0073ea] bg-[#0073ea]/15 text-white' : 'border-slate-600 text-slate-200'}`}><SlidersHorizontal className="w-4 h-4" />{editing ? 'Done prioritising' : 'Prioritise'}</button>
          </div>
        )}
      </div>

      {editing && isManager && (
        <p className="rounded-lg border border-sky-700 bg-sky-950/30 p-3 text-sm text-sky-100">
          {todos.ready ? 'Choose High, Normal, Low or Hide for now on each item. Use the arrows to put items in order (show All first). Everybody sees the same list.' : 'Prioritising is not switched on yet: the to-do list SQL has to be run once first.'}
        </p>
      )}

      {chips.length > 2 && (
        <div className="flex gap-2 overflow-x-auto [scrollbar-width:none] -mx-1 px-1" role="tablist" aria-label="Show">
          {chips.map(c => (
            <button key={c} role="tab" aria-selected={stage === c} onClick={() => setStage(c)}
              className={`whitespace-nowrap min-h-10 px-4 rounded-full text-sm font-semibold border-2 ${stage === c ? 'bg-[#0073ea] border-[#0073ea] text-white' : 'border-slate-600 text-slate-200'}`}>
              {c}{c !== 'All' ? ` (${visible.filter(r => r.stage === c).length})` : ''}
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 ? (
        <div className="rounded-2xl border border-emerald-700 bg-emerald-950/30 p-5 flex items-center gap-3 text-emerald-300 text-lg">
          <CheckCircle2 className="w-7 h-7 shrink-0" />{visible.length === 0 ? 'Nothing is waiting. Well done.' : 'Nothing here right now.'}
        </div>
      ) : GROUPS.map(g => {
        const rowsIn = shown.filter(r => eff(r).priority === g.p);
        if (rowsIn.length === 0) return null;
        return (
          <div key={g.p} className="space-y-2">
            <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-300"><span className={`w-2.5 h-2.5 rounded-full ${g.dot}`} />{g.title}<span className="font-normal normal-case text-slate-500">{g.hint}</span></h3>
            {rowsIn.map((r, i) => renderRow(r, visible.findIndex(x => x.key === r.key), visible.length))}
          </div>
        );
      })}

      {isManager && hidden.length > 0 && (
        <div className="space-y-2">
          <button onClick={() => setShowHidden(s => !s)} className="min-h-11 text-sm font-semibold text-slate-300 underline inline-flex items-center gap-2"><Eye className="w-4 h-4" />{showHidden ? 'Hide' : 'Show'} the {hidden.length} item{hidden.length === 1 ? '' : 's'} hidden for now</button>
          {showHidden && hidden.map(r => (
            <div key={r.key} className="rounded-xl border border-slate-800 bg-[#0d1620] px-3 py-3 flex items-center gap-3">
              <span className="flex-1 text-slate-400">{r.kind === 'system' ? `${r.n} ${r.text.replace(/^\d+ /, '')}` : r.item.title}</span>
              <button onClick={() => setPriority(r, 'normal')} className="min-h-10 px-3 rounded-lg border border-slate-600 text-slate-200 text-sm font-semibold">Show again</button>
            </div>
          ))}
        </div>
      )}

      {doneRecently.length > 0 && (
        <div className="space-y-2">
          <button onClick={() => setShowDone(s => !s)} className="min-h-11 text-sm font-semibold text-slate-300 underline">{showDone ? 'Hide' : 'Show'} the {doneRecently.length} ticked off in the last day</button>
          {showDone && doneRecently.map(it => (
            <div key={it.id} className="rounded-xl border border-slate-800 bg-[#0d1620] px-3 py-3 flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-500 shrink-0" />
              <span className="flex-1 text-slate-400 line-through">{it.title}</span>
              {isManager && <button onClick={async () => { const e = await todos.reopenItem(it.id); if (e) toast.error(plainError(e)); }} className="min-h-10 px-3 rounded-lg border border-slate-600 text-slate-200 text-sm font-semibold inline-flex items-center gap-1.5"><Undo2 className="w-4 h-4" />Put back</button>}
            </div>
          ))}
        </div>
      )}

      {adding && <AddTodo staff={todos.staff} ready={todos.ready} onClose={() => setAdding(false)} onSave={todos.addItem} />}
    </section>
  );
}

function AddTodo({ staff, ready, onClose, onSave }: { staff: { id: string; name: string }[]; ready: boolean; onClose: () => void; onSave: (v: { title: string; note: string; priority: 'high' | 'normal' | 'low'; assigned: string | null; due: string | null }) => Promise<string | null> }) {
  const [title, setTitle] = useState(''); const [note, setNote] = useState(''); const [who, setWho] = useState(''); const [due, setDue] = useState('');
  const [priority, setPriority] = useState<'high' | 'normal' | 'low'>('normal'); const [busy, setBusy] = useState(false);
  const field = 'w-full min-h-12 rounded-lg border border-slate-600 bg-[#0f1a24] px-3 text-base text-slate-100';
  async function save() {
    if (!title.trim()) { toast.error('Write what needs doing'); return; }
    if (!ready) { toast.info('Adding to-dos is not switched on yet. The to-do list SQL has to be run first.'); return; }
    setBusy(true);
    const err = await onSave({ title, note, priority, assigned: who || null, due: due || null });
    setBusy(false);
    if (err) { toast.error(plainError(err)); return; }
    toast.success('Added to the list'); onClose();
  }
  return (
    <Dialog open onOpenChange={(o: boolean) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle className="text-2xl">Add a to-do</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><label className="block text-sm text-slate-300 mb-1">What needs doing?</label><input className={field} value={title} onChange={e => setTitle(e.target.value)} placeholder="For example: call the crate supplier" autoFocus /></div>
          <div><label className="block text-sm text-slate-300 mb-1">More detail <span className="text-slate-500">(optional)</span></label><textarea rows={2} className={`${field} py-2`} value={note} onChange={e => setNote(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-sm text-slate-300 mb-1">Who is it for?</label><select className={field} value={who} onChange={e => setWho(e.target.value)}><option value="">Anyone</option>{staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            <div><label className="block text-sm text-slate-300 mb-1">Due <span className="text-slate-500">(optional)</span></label><input type="date" className={field} value={due} onChange={e => setDue(e.target.value)} /></div>
          </div>
          <div><label className="block text-sm text-slate-300 mb-1">How important?</label>
            <div className="flex gap-2">{(['high', 'normal', 'low'] as const).map(p => <button key={p} onClick={() => setPriority(p)} className={`flex-1 min-h-11 rounded-lg border-2 font-semibold ${priority === p ? 'bg-[#0073ea] border-[#0073ea] text-white' : 'border-slate-600 text-slate-200'}`}>{PRIORITY_LABEL[p]}</button>)}</div>
          </div>
        </div>
        <div className="flex gap-2 pt-2">
          <button onClick={onClose} className="min-h-12 px-5 rounded-xl border border-slate-500 text-slate-100 font-semibold">Cancel</button>
          <button disabled={busy || !title.trim()} onClick={save} className="flex-1 min-h-12 rounded-xl bg-[#0073ea] hover:bg-[#0064cc] text-white text-lg font-bold disabled:opacity-50">Add to the list</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
