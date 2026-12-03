/**
 * SectionTabs — the row of related screens at the top of a section. Big, readable, scrolls sideways on a phone.
 * The few screens people use all day are shown as tabs; the rest wait under "More" (tabs marked `more`), so the row never gets crowded.
 * When the open screen is one of the "More" ones, that button shows its name.
 */
import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export interface SectionTab { view: string; label: string; badge?: number | null; more?: boolean }

const chip = (on: boolean) => `whitespace-nowrap rounded-full px-5 min-h-11 text-base font-semibold border-2 flex items-center gap-2 ${on ? 'bg-[#0073ea] border-[#0073ea] text-white' : 'border-slate-600 text-slate-200 hover:border-slate-400'}`;
const badgeCls = (on: boolean) => `text-xs font-bold rounded-full min-w-5 h-5 px-1.5 flex items-center justify-center ${on ? 'bg-white text-[#0073ea]' : 'bg-red-500 text-white'}`;

export function SectionTabs({ tabs, active, onSelect }: { tabs: SectionTab[]; active: string; onSelect: (view: string) => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [active]);
  if (tabs.length < 2) return null;
  // a person who can only see "More" screens (a packer, say) just sees them as tabs; one extra screen is not worth a menu
  let primary = tabs.filter(t => !t.more);
  let secondary = tabs.filter(t => t.more);
  if (primary.length === 0 || secondary.length === 1) { primary = tabs; secondary = []; }
  const activeMore = secondary.find(t => t.view === active);
  const moreBadge = secondary.reduce((n, t) => n + (t.badge ?? 0), 0);

  return (
    <div className="mb-5">
      <div className="-mx-4 md:-mx-6 px-4 md:px-6 overflow-x-auto [scrollbar-width:none]" role="tablist">
        <div className="flex gap-2 min-w-max pb-1">
          {primary.map(t => {
            const on = t.view === active;
            return (
              <button key={t.view} role="tab" aria-selected={on} onClick={() => onSelect(t.view)} className={chip(on)}>
                {t.label}
                {t.badge != null && t.badge > 0 && <span className={badgeCls(on)}>{t.badge}</span>}
              </button>
            );
          })}
          {secondary.length > 0 && (
            <button role="tab" aria-selected={!!activeMore} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(o => !o)} className={chip(!!activeMore)}>
              {activeMore ? activeMore.label : 'More'}
              {moreBadge > 0 && !activeMore && <span className={badgeCls(false)}>{moreBadge}</span>}
              <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>
      </div>
      {open && secondary.length > 0 && (
        <div className="mt-2 rounded-2xl border border-slate-700 bg-[#111c26] p-2 grid gap-1 sm:grid-cols-2" role="menu">
          {secondary.map(t => {
            const on = t.view === active;
            return (
              <button key={t.view} role="menuitem" onClick={() => { setOpen(false); onSelect(t.view); }}
                className={`text-left min-h-12 px-4 rounded-xl text-base font-semibold flex items-center justify-between gap-2 ${on ? 'bg-[#0073ea] text-white' : 'text-slate-100 hover:bg-[#162330]'}`}>
                {t.label}
                {t.badge != null && t.badge > 0 && <span className={badgeCls(on)}>{t.badge}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
