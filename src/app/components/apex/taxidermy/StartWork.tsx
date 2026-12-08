/**
 * StartWork — hunters who have paid and whose animals are here, waiting for the work to begin.
 * Each card shows exactly what will happen; one tap on "Start the work" moves the animals into the workshop
 * and tells the hunter. Opened from the to-do list ("start the work") and from Workshop, Ready to start.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../../../lib/auth';
import { findReadyHunts, planRelease, releaseHunt, type ReleasePreview } from '../../../../lib/releaseHunt';
import { sciName } from '../../../../lib/species';
import { useLiveRefresh } from '../../../../lib/liveRefresh';
import { supabase } from '../../../../lib/supabase';
import { loadQuotes, money, type Quote } from '../../../../lib/hooks/useQuotes';
import { openHuntFile } from '../../../../lib/docs';

interface ProofRow { q: Quote; name: string; ref: string; amount: number }

export function StartWork({ onNavigate }: { onNavigate: (view: string, id?: string) => void }) {
  const { profile } = useAuth();
  const [items, setItems] = useState<{ id: string; p: ReleasePreview }[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [proofs, setProofs] = useState<ProofRow[]>([]);
  const [sure, setSure] = useState<string | null>(null);
  const loadedOnce = useRef(false);

  const load = useCallback(async () => {
    if (!loadedOnce.current) setLoading(true);
    try {
      const { data: pend, error: pe } = await (supabase as any).from('quotes').select('id').not('proof_at', 'is', null).is('proof_checked_at', null);
      if (pe) setProofs([]);
      else {
        const qs = (pend ?? []).length ? await loadQuotes({ ids: (pend as any[]).map(x => x.id) }) : [];
        const clientIds = [...new Set(qs.map(x => x.client_id))]; const huntIds2 = [...new Set(qs.map(x => x.hunt_id))];
        const [cl, hu] = await Promise.all([
          clientIds.length ? (supabase as any).from('clients').select('id, full_name').in('id', clientIds) : { data: [] },
          huntIds2.length ? (supabase as any).from('client_hunts').select('id, ref_number').in('id', huntIds2) : { data: [] },
        ]);
        setProofs(qs.map(x => {
          const total = x.lines.reduce((n, l) => n + (Number(l.amount) || 0), 0);
          const paid = x.payments.reduce((n, pay) => n + pay.amount, 0);
          const amount = Math.max(0, (x.status === 'accepted' ? (x.amount_due_now ?? total) : total) - paid);
          return { q: x, name: ((cl.data ?? []) as any[]).find(c => c.id === x.client_id)?.full_name ?? 'Hunter', ref: ((hu.data ?? []) as any[]).find(h => h.id === x.hunt_id)?.ref_number ?? '', amount };
        }));
      }
      const huntIds = await findReadyHunts();
      const plans = await Promise.all(huntIds.map(async id => ({ id, p: await planRelease(id) })));
      const ready = plans.filter(x => x.p.authorised && x.p.plans.length > 0);
      setItems(ready);
      setFailed(false);
    } catch { setFailed(true); }
    finally { loadedOnce.current = true; setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(['hunt_documents', 'client_hunts'], load);

  async function start(huntId: string, p: ReleasePreview) {
    setBusy(huntId);
    try {
      await releaseHunt(huntId, p, { id: profile?.id ?? null, name: profile?.full_name ?? 'Staff' });
      toast.success(`The work has started for ${p.clientName || 'the hunter'}`);
      await load();
    } catch (e: any) { toast.error(e?.message ?? 'Could not start the work. Please try again.'); }
    finally { setBusy(null); }
  }

  async function received(r: ProofRow) {
    setBusy(r.q.id);
    const { error } = await (supabase as any).rpc('staff_record_payment', { p_quote: r.q.id, p_amount: r.amount, p_method: 'Bank transfer', p_reference: null, p_received: null, p_paid_by: 'hunter' });
    setBusy(null);
    if (error) { toast.error('Could not record the payment. Please try again.'); return; }
    setSure(null);
    toast.success(`Payment recorded for ${r.name}. If their animals are here, they now show under Ready to start.`);
    await load();
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Payments and starting the work</h1>
          <p className="text-base text-slate-400">Hunters send their proof of payment in the app. You check it here, then start the work with one tap.</p>
        </div>
        <button onClick={load} disabled={loading} aria-label="Refresh" className="min-h-11 min-w-11 flex items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:text-white">
          <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {!loading && proofs.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-amber-300">1. Hunters say they have paid ({proofs.length})</h2>
          <p className="text-sm text-slate-400">Look at the proof, check your bank, then tap the green button. If the animals are already here, the hunter moves down to "Ready to start".</p>
          {proofs.map(r => (
            <article key={r.q.id} className="rounded-2xl border border-slate-700 border-l-8 border-l-amber-500 bg-[#111c26] p-4 space-y-3">
              <div>
                <h3 className="text-xl font-bold text-slate-100 leading-tight">{r.name}</h3>
                <p className="text-sm text-slate-400">{[r.ref, `says they paid ${money(r.amount, r.q.currency)}`, r.q.proof_at ? `sent ${new Date(r.q.proof_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}` : ''].filter(Boolean).join(' · ')}</p>
              </div>
              {r.q.proof_note && <p className="text-base text-slate-300">“{r.q.proof_note}”</p>}
              <div className="flex flex-wrap gap-2">
                {(r.q.proof_paths ?? []).map((path, i) => (
                  <button key={path} className="min-h-11 px-4 rounded-lg border-2 border-slate-500 text-slate-100 font-semibold" onClick={() => openHuntFile(path).catch((e: any) => toast.error('Could not open the proof. Please try again.'))}>Open proof {i + 1}</button>
                ))}
              </div>
              {sure === r.q.id ? (
                <div className="rounded-xl border-2 border-emerald-600 bg-emerald-950/30 p-3 space-y-2">
                  <p className="text-base text-slate-100">Is the <strong>{money(r.amount, r.q.currency)}</strong> from {r.name} in your bank account?</p>
                  <div className="flex gap-2">
                    <button className="min-h-12 px-5 rounded-xl border border-slate-500 text-slate-100 font-semibold" onClick={() => setSure(null)}>Not yet</button>
                    <button disabled={busy !== null} className="flex-1 min-h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-lg font-bold disabled:opacity-60 inline-flex items-center justify-center gap-2" onClick={() => received(r)}>{busy === r.q.id && <Loader2 className="w-5 h-5 animate-spin" />}Yes, record the payment</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button disabled={r.amount <= 0} className="flex-1 min-w-48 min-h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-lg font-bold disabled:opacity-50" onClick={() => setSure(r.q.id)}>The money is in the bank</button>
                  <button className="min-h-12 px-4 rounded-xl border-2 border-slate-600 text-slate-100 font-semibold inline-flex items-center gap-2 hover:border-slate-400" onClick={() => onNavigate('quotes', r.q.hunt_id)}>A different amount<ArrowRight className="w-4 h-4" /></button>
                </div>
              )}
            </article>
          ))}
        </section>
      )}

      {!loading && proofs.length > 0 && <h2 className="text-lg font-bold text-emerald-300">2. Paid and ready to start ({items.length})</h2>}

      {failed && <p className="rounded-lg border border-red-700 bg-red-950/30 p-3 text-red-200">This list could not be loaded. Please try again.</p>}
      {loading ? (
        <div className="flex items-center gap-2 text-slate-400 py-8"><Loader2 className="w-5 h-5 animate-spin" />Looking for orders that are ready…</div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-emerald-700 bg-emerald-950/30 p-5 flex items-center gap-3 text-emerald-300 text-lg">
          <CheckCircle2 className="w-7 h-7 shrink-0" />Nothing is waiting. Every paid order has been started.
        </div>
      ) : items.map(({ id, p }) => (
        <article key={id} className="rounded-2xl border border-slate-700 border-l-8 border-l-emerald-500 bg-[#111c26] p-4 space-y-3">
          <div>
            <h2 className="text-xl font-bold text-slate-100 leading-tight">{p.clientName || 'Hunter'}</h2>
            <p className="text-sm text-slate-400">{[p.ref, `${p.plans.length} animal${p.plans.length === 1 ? '' : 's'} ready`].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="rounded-xl border border-slate-700 divide-y divide-slate-800">
            {p.plans.map(x => (
              <div key={x.docId} className="px-3 py-2.5 space-y-0.5">
                <p className="font-semibold text-slate-100">{x.species} <span className="text-xs italic font-normal text-slate-500">{sciName(x.species)}</span></p>
                <p className="text-sm text-slate-300">{x.mount === 'Custom mount (combined)' ? 'Part of a custom mount' : x.mount} → starts in <strong>{x.toLabel}</strong></p>
                <p className="text-xs text-slate-400">Received: {x.received}</p>
                {x.instructions && <p className="text-xs text-amber-300">{x.instructions}</p>}
              </div>
            ))}
          </div>
          {(p.notArrived > 0 || p.noMount > 0) && <p className="text-sm text-amber-300">Left out for now: {[p.notArrived > 0 ? `${p.notArrived} not here yet` : '', p.noMount > 0 ? `${p.noMount} without a mount` : ''].filter(Boolean).join(', ')}.</p>}
          <p className="text-sm text-slate-400">What happens when you tap: the animals move into the workshop{p.deadline ? ` with the promised date ${new Date(p.deadline).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}, and {p.clientName.split(' ')[0] || 'the hunter'} is told the work has started.</p>
          <div className="flex flex-wrap gap-2">
            <button disabled={busy !== null} onClick={() => start(id, p)} className="flex-1 min-w-48 min-h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-lg font-bold disabled:opacity-60 inline-flex items-center justify-center gap-2">
              {busy === id && <Loader2 className="w-5 h-5 animate-spin" />}Start the work
            </button>
            <button onClick={() => onNavigate('clients', p.clientId)} className="min-h-12 px-4 rounded-xl border-2 border-slate-600 text-slate-100 font-semibold inline-flex items-center gap-2 hover:border-slate-400">Open this hunter<ArrowRight className="w-4 h-4" /></button>
          </div>
        </article>
      ))}
    </div>
  );
}
