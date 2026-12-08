/**
 * TodayScreen — the morning view: today's to-do list (management can prioritise it), what is in the workshop, how the month is going.
 */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../../../lib/supabase';
import { ArrowRight, CheckCircle2, ClipboardCheck, RefreshCw, Search, Loader2 } from 'lucide-react';
import { useAuth } from '../../../../lib/auth';
import { useWorkshopStats } from '../../../../lib/hooks/useWorkshopStats';
import { useAttentionItems } from '../../../../lib/hooks/useAttentionItems';
import { useClientCare } from '../../../../lib/hooks/useClientCare';
import { useDeadlineWatch } from '../../../../lib/hooks/useDeadlineWatch';
import { useAwaitingInstruction } from '../../../../lib/hooks/useAwaitingInstruction';
import { DEPT_COLORS } from '../../../../lib/pipeline';
import { DEPT_TO_VIEW } from '../../../../lib/stations';
import { useQuotePipeline } from '../../../../lib/hooks/useQuotes';
import { useWorkshopProgress } from '../../../../lib/hooks/useWorkshopProgress';
import { useAttentionCounts } from '../../../../lib/hooks/useAttentionCounts';
import { TodoList, type SystemRow } from './TodoList';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function TodayScreen({ onNavigate }: { onNavigate: (view: string, clientId?: string) => void }) {
  const { profile } = useAuth();
  const { stats, loading, refresh } = useWorkshopStats();
  const { items: attention } = useAttentionItems();
  const { overdue: careOverdue } = useClientCare();
  const { overdue: deadlinesOverdue } = useDeadlineWatch();
  const { hunts: waitingForMounts } = useAwaitingInstruction();
  const { rows: quoteRows } = useQuotePipeline();
  const toQuote = quoteRows.filter(r => r.stage === 'to_quote').length;
  const changes = quoteRows.filter(r => r.stage === 'declined').length;
  const awaitingPay = quoteRows.filter(r => r.stage === 'awaiting_deposit').length;

  const docs = useAttentionCounts();

  const { hunts: progress } = useWorkshopProgress();
  const redCount = progress.filter(h => h.a.auto === 'red').length;
  const feedbackCount = progress.filter(h => h.needsFeedback.length > 0).length;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const first = profile?.full_name?.split(' ')[0] ?? '';

  // Most urgent first. Each one is a sentence a person can act on.
  const needs: SystemRow[] = ([
    { key: 'to_quote', stage: 'Money', n: toQuote, text: plural(toQuote, 'hunter has chosen their mounts and needs a quote', 'hunters have chosen their mounts and need a quote'), go: 'quotes', tone: 'amber' },
    { key: 'quote_changes', stage: 'Money', n: changes, text: plural(changes, 'hunter asked for changes to their quote', 'hunters asked for changes to their quote'), go: 'start-work', tone: 'red' },
    { key: 'awaiting_pay', stage: 'Money', n: awaitingPay, text: plural(awaitingPay, 'accepted quote is waiting for payment', 'accepted quotes are waiting for payment'), go: 'quotes', tone: 'amber' },
    { key: 'ready_to_start', stage: 'Arrivals', n: docs.readyToStart, text: plural(docs.readyToStart, 'hunter has paid and the animals are here: start the work (tap here, then Start the work)', 'hunters have paid and the animals are here: start the work (tap here, then Start the work)'), go: 'start-work', tone: 'red' },
    { key: 'arrived_to_check', stage: 'Arrivals', n: docs.arrivedToCheck, text: plural(docs.arrivedToCheck, 'hunter\'s trophies have arrived and need a condition report', 'hunters\' trophies have arrived and need a condition report'), go: 'receiving', tone: 'red' },
    { key: 'missing_parts', stage: 'Arrivals', n: docs.missingParts, text: plural(docs.missingParts, 'animal has parts that did not arrive. The outfitter is reminded until they are here', 'animals have parts that did not arrive. The outfitters are reminded until they are here'), go: 'receiving', tone: 'red' },
    { key: 'payment_proofs', stage: 'Money', n: docs.paymentProofs, text: plural(docs.paymentProofs, 'hunter says they have paid. Check your bank and record the payment', 'hunters say they have paid. Check your bank and record the payments'), go: 'start-work', tone: 'red' },
    { key: 'photo_shares', stage: 'Hunters', n: docs.photoShares, text: plural(docs.photoShares, 'hunter shared an album: copy their photos for their hunt film', 'hunters shared an album: copy their photos for their hunt films'), go: 'clients', tone: 'amber' },
    { key: 'leather_ask', stage: 'Workshop', n: docs.leatherAsk, text: plural(docs.leatherAsk, 'animal has skin left over and the client has not said what to do with it', 'animals have skin left over and the clients have not said what to do with it'), go: 'workshop-brief', tone: 'amber' },
    { key: 'leather_confirm', stage: 'Workshop', n: docs.leatherToConfirm, text: plural(docs.leatherToConfirm, 'client wants leather work: agree the items and price with them', 'clients want leather work: agree the items and prices with them'), go: 'workshop-brief', tone: 'amber' },
    { key: 'receiving_issues', stage: 'Arrivals', n: docs.receivingIssues, text: plural(docs.receivingIssues, 'animal was received with an issue and nobody has decided what to do yet (production carries on)', 'animals were received with an issue and nobody has decided what to do yet (production carries on)'), go: 'workshop-brief', tone: 'red' },
    { key: 'receiving_fixing', stage: 'Arrivals', n: docs.receivingFixing, text: plural(docs.receivingFixing, 'animal with an issue is being sorted out (not marked solved yet)', 'animals with an issue are being sorted out (not marked solved yet)'), go: 'workshop-brief', tone: 'amber' },
    { key: 'docs_to_check', stage: 'Outfitters', n: docs.toCheck, text: plural(docs.toCheck, 'document has arrived and needs checking', 'documents have arrived and need checking'), go: 'documents', tone: 'amber' },
    { key: 'permits_verify', stage: 'Outfitters', n: docs.unverified, text: plural(docs.unverified, 'permit number from an outfitter needs verifying', 'permit numbers from outfitters need verifying'), go: 'permit-numbers', tone: 'amber' },
    { key: 'outfitter_unread', stage: 'Messages', n: docs.unreadChat, text: plural(docs.unreadChat, 'unread message from an outfitter', 'unread messages from outfitters'), go: 'outfitter-chat', tone: 'amber' },
    { key: 'docs_from_outfitter', stage: 'Outfitters', n: docs.fromOutfitter, text: plural(docs.fromOutfitter, 'hunt is waiting on documents from the outfitter', 'hunts are waiting on documents from outfitters'), go: 'documents', tone: 'blue' },
    { key: 'milestone_feedback', stage: 'Workshop', n: feedbackCount, text: plural(feedbackCount, 'order missed a milestone and needs management feedback', 'orders missed a milestone and need management feedback'), go: 'progress-check', tone: 'red' },
    { key: 'rejected_not_acked', stage: 'Workshop', n: docs.notAcked, text: plural(docs.notAcked, 'rejected skin: the outfitter has not acknowledged it yet', 'rejected skins: the outfitter has not acknowledged them yet'), go: 'rejections', tone: 'red' },
    { key: 'held_aside', stage: 'Workshop', n: docs.heldAside, text: plural(docs.heldAside, 'trophy is held aside so the order can carry on, and stays red until it is solved', 'trophies are held aside so their orders can carry on, and stay red until solved'), go: 'rejections', tone: 'red' },
    { key: 'client_overdue', stage: 'Workshop', n: docs.clientOverdue, text: plural(docs.clientOverdue, 'rejected skin: the outfitter has not told the client in 3 weeks, so the workshop must', 'rejected skins: the outfitter has not told the client in 3 weeks, so the workshop must'), go: 'rejections', tone: 'red' },
    { key: 'need_outcome', stage: 'Workshop', n: docs.needOutcome, text: plural(docs.needOutcome, 'rejected skin still needs an outcome', 'rejected skins still need an outcome'), go: 'rejections', tone: 'amber' },
    { key: 'late_accept', stage: 'Workshop', n: docs.lateAccept, text: plural(docs.lateAccept, 'job card has waited over 24 hours to be accepted by a department lead', 'job cards have waited over 24 hours to be accepted by a department lead'), go: 'incoming', tone: 'amber' },
    { key: 'red_orders', stage: 'Workshop', n: redCount, text: plural(redCount, 'order is red: more than one milestone missed', 'orders are red: more than one milestone missed'), go: 'progress-check', tone: 'red' },
    { key: 'past_deadline', stage: 'Hunters', n: deadlinesOverdue.length, text: plural(deadlinesOverdue.length, 'hunt is past its deadline', 'hunts are past their deadline'), go: 'deadline-watch', tone: 'red' },
    { key: 'hunter_unread', stage: 'Messages', n: attention?.unreadMessages ?? 0, text: plural(attention?.unreadMessages ?? 0, 'unread message from a hunter', 'unread messages from hunters'), go: 'client-inbox', tone: 'amber' },
    { key: 'waiting_mounts', stage: 'Hunters', n: waitingForMounts.length, text: plural(waitingForMounts.length, 'hunter has not told us what to do with their trophies', 'hunters have not told us what to do with their trophies'), go: 'awaiting-instruction', tone: 'amber' },
    { key: 'care', stage: 'Hunters', n: careOverdue, text: plural(careOverdue, 'hunter needs a call or message from us', 'hunters need a call or message from us'), go: 'client-care', tone: 'amber' },
    { key: 'unassigned', stage: 'Workshop', n: attention?.unassignedActive ?? 0, text: plural(attention?.unassignedActive ?? 0, 'job has nobody assigned', 'jobs have nobody assigned'), go: 'dispatch', tone: 'blue' },
    { key: 'new_submissions', stage: 'Hunters', n: attention?.newHunterSubmissions ?? 0, text: plural(attention?.newHunterSubmissions ?? 0, 'new job from a hunter to review', 'new jobs from hunters to review'), go: 'inventory', tone: 'blue' },
  ] as SystemRow[]).filter(x => x.n > 0);

  const tone: Record<string, string> = {
    red: 'border-l-red-500', amber: 'border-l-amber-500', blue: 'border-l-sky-500',
  };
  const maxDept = Math.max(1, ...(stats?.byDept.map(d => d.count) ?? [1]));

  return (
    <div className="max-w-3xl space-y-7">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-slate-100">{greeting}{first ? `, ${first}` : ''}</h1>
          <p className="text-base text-slate-400 mt-1">{new Date().toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        <button onClick={refresh} disabled={loading} className="min-h-11 min-w-11 flex items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:text-white" aria-label="Refresh">
          <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button onClick={() => onNavigate('arrival')} className="min-h-16 rounded-2xl bg-[#0073ea] hover:bg-[#0064cc] text-white text-lg font-bold flex items-center justify-center gap-3">
          <ClipboardCheck className="w-6 h-6" />Check in trophies
        </button>
        <button onClick={() => onNavigate('clients')} className="min-h-16 rounded-2xl border-2 border-slate-600 text-slate-100 text-lg font-bold flex items-center justify-center gap-3 hover:border-slate-400">
          <Search className="w-6 h-6" />Find a hunter
        </button>
      </div>

      <TodoList rows={needs} onNavigate={onNavigate} />

      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">In the workshop</h2>
          {stats && <span className="text-base text-slate-300">{plural(stats.totalActive, 'animal', 'animals')} in total</span>}
        </div>
        {loading && !stats ? <div className="flex items-center gap-2 text-slate-400"><Loader2 className="w-5 h-5 animate-spin" />Loading…</div> : (
          <div className="rounded-2xl border border-slate-700 bg-[#111c26] divide-y divide-slate-800 overflow-hidden">
            {(stats?.byDept ?? []).length === 0 && <p className="p-5 text-slate-400 text-base">Nothing in production.</p>}
            {(stats?.byDept ?? []).map(d => {
              const color = DEPT_COLORS[d.dept] ?? '#64748b';
              return (
                <button key={d.dept} onClick={() => onNavigate(DEPT_TO_VIEW[d.dept] ?? 'workshop-brief')}
                  className="w-full text-left px-4 py-3 flex items-center gap-4 min-h-14 hover:bg-[#162330]">
                  <span className="flex-1 sm:flex-none sm:w-48 shrink-0 text-base text-slate-100 font-medium">{d.label}</span>
                  <span className="hidden sm:block flex-1 h-3 rounded-full bg-slate-800 overflow-hidden"><span className="block h-full rounded-full" style={{ width: `${(d.count / maxDept) * 100}%`, backgroundColor: color }} /></span>
                  <span className="w-10 text-right text-xl font-bold text-white tabular-nums">{d.count}</span>
                  {d.stalled > 0 && <span className="text-sm font-semibold text-red-300 bg-red-950/60 rounded-full px-2.5 py-0.5 whitespace-nowrap">{d.stalled} stuck</span>}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">This month</h2>
        <div className="grid grid-cols-3 gap-3">
          {[
            { n: Math.max(0, (stats?.totalActive ?? 0) - (stats?.byDept.find(d => d.dept === 'receiving')?.count ?? 0)), label: 'Being worked on' },
            { n: stats?.completedThisMonth ?? 0, label: 'Finished' },
            { n: (stats?.pendingPayment ?? 0) + awaitingPay, label: 'Waiting for payment' },
          ].map(s => (
            <div key={s.label} className="rounded-2xl border border-slate-700 bg-[#111c26] p-4 text-center">
              <p className="text-4xl font-bold text-white tabular-nums">{loading && !stats ? '–' : s.n}</p>
              <p className="text-sm text-slate-300 mt-1 leading-tight">{s.label}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
