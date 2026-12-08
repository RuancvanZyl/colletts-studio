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

export function StartWork({ onNavigate }: { onNavigate: (view: string, id?: string) => void }) {
  const { profile } = useAuth();
  const [items, setItems] = useState<{ id: string; p: ReleasePreview }[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const loadedOnce = useRef(false);

  const load = useCallback(async () => {
    if (!loadedOnce.current) setLoading(true);
    try {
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

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Ready to start</h1>
          <p className="text-base text-slate-400">These hunters have paid and their animals are here. Tap Start the work and the animals move into the workshop.</p>
        </div>
        <button onClick={load} disabled={loading} aria-label="Refresh" className="min-h-11 min-w-11 flex items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:text-white">
          <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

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
