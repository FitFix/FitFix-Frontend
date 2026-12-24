import React from 'react';
import { Salad, ShoppingBasket, Droplets, ChevronDown, Copy, Check, Info, Clock } from 'lucide-react';
import { fmtLitres, todayName, MACRO_COLOR } from './planUi';
const TAG_LABEL = { 'pre-workout': 'Pre-workout', 'post-workout': 'Post-workout', protein: 'Protein boost', extra: 'Extra energy' };

function Figure({ label, value, target, unit, swatch, atLeast, atMost }) {
  const pct = target ? Math.round((value / target) * 100) : null;
  return (
    <div className="rounded-xl bg-black/30 border border-white/5 p-3">
      <p className="text-[10px] uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
        {swatch && <span className="w-2 h-2 rounded-full" style={{ background: swatch }} />}{label}
      </p>
      <p className="text-lg font-black mt-0.5">{value}<span className="text-xs font-medium text-gray-400"> {unit}</span></p>
      {target != null && <p className="text-[11px] text-gray-500">{atMost ? `limit ≤ ${target} ${unit}` : `target ${atLeast ? '≥ ' : ''}${target} ${unit}${pct != null ? ` · ${pct}%` : ''}`}</p>}
    </div>
  );
}

function MealCard({ m }) {
  const [open, setOpen] = React.useState(true);
  return (
    <li className="rounded-2xl border border-white/5 bg-black/20">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="w-full text-left p-4 flex items-start gap-3">
        <div className="w-14 shrink-0 text-xs text-gray-400 tabular-nums pt-0.5 flex items-center gap-1"><Clock size={12} />{m.time}</div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] uppercase tracking-wider text-accent font-semibold">{m.label}</span>
            {(m.tags || []).filter((t) => (TAG_LABEL[t] || t).toLowerCase() !== String(m.label).toLowerCase()).map((t) => <span key={t} className="text-[10px] uppercase tracking-wider bg-white/10 text-gray-300 px-1.5 py-0.5 rounded">{TAG_LABEL[t] || t}</span>)}
          </div>
          <p className="font-semibold text-gray-100 mt-0.5">{m.name}</p>
          <p className="text-xs text-gray-400 mt-0.5 tabular-nums">P {m.protein} g · C {m.carbs} g · F {m.fat} g · fibre {m.fiber} g</p>
        </div>
        <div className="text-right shrink-0">
          <p className="font-bold tabular-nums">{m.kcal}</p>
          <p className="text-[10px] text-gray-500">kcal</p>
        </div>
        <ChevronDown size={18} className={`shrink-0 text-gray-500 mt-1 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="px-4 pb-4 sm:pl-[5.25rem]">
          <ul className="divide-y divide-white/5 text-sm">
            {m.items.map((it) => (
              <li key={it.food} className="flex items-baseline justify-between gap-3 py-1.5">
                <span className="text-gray-300"><span className="text-white font-semibold">{it.text}</span> {it.name}</span>
                <span className="text-xs text-gray-500 tabular-nums shrink-0">{it.kcal} kcal · P {it.protein}</span>
              </li>
            ))}
          </ul>
          {m.prep && <p className="text-xs text-gray-400 mt-2"><span className="text-gray-300 font-semibold">How to make:</span> {m.prep}</p>}
        </div>
      )}
    </li>
  );
}

function Grocery({ list }) {
  const [copied, setCopied] = React.useState(false);
  if (!list?.length) return null;
  const copy = async () => {
    const text = list.map((c) => `${c.category}\n${c.items.map((i) => `- ${i.name}: ${i.amount}`).join('\n')}`).join('\n\n');
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* clipboard blocked */ }
  };
  return (
    <div id="grocery" className="glass rounded-2xl p-5 mt-4 scroll-mt-6">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h3 className="text-lg font-bold flex items-center gap-2"><ShoppingBasket size={18} className="text-accent" /> Weekly grocery list</h3>
        <button type="button" onClick={copy} className="flex items-center gap-1.5 text-sm text-gray-300 border border-white/10 rounded-lg px-3 py-1.5 hover:bg-white/5">
          {copied ? <Check size={14} className="text-accent" /> : <Copy size={14} />}{copied ? 'Copied' : 'Copy list'}
        </button>
      </div>
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {list.map((c) => (
          <div key={c.category}>
            <p className="text-xs uppercase tracking-wider text-gray-500 mb-1">{c.category}</p>
            <ul className="text-sm divide-y divide-white/5">
              {c.items.map((i) => (
                <li key={i.name} className="flex justify-between gap-3 py-1">
                  <span className="text-gray-300">{i.name}</span><span className="text-gray-400 tabular-nums shrink-0">{i.amount}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-gray-500 mt-3">Raw / dry weights for all 7 days. Buy fresh produce twice a week.</p>
    </div>
  );
}

export default function DietWeek({ days, grocery, nutrition }) {
  const today = todayName();
  const [sel, setSel] = React.useState(() => Math.max(0, days.findIndex((d) => d.day === today)));
  const day = days[sel] || days[0];
  const t = day.target || {};
  return (
    <section id="diet" className="mb-10 relative z-10 scroll-mt-6">
      <h2 className="text-2xl font-bold mb-4 flex items-center gap-2"><Salad size={22} className="text-accent" /> Diet chart</h2>
      <div className="glass rounded-2xl p-5">
        <div className="grid grid-cols-7 gap-1.5 mb-5" role="tablist" aria-label="Day of the week">
          {days.map((d, i) => (
            <button key={d.day} type="button" role="tab" aria-selected={i === sel} onClick={() => setSel(i)}
              className={`rounded-xl px-1 py-2 text-center border transition-all ${i === sel ? 'border-accent bg-accent/10' : 'border-white/5 bg-black/20 hover:border-gray-600'}`}>
              <p className={`text-xs font-bold ${d.day === today ? 'text-accent' : 'text-gray-200'}`}>{d.day.slice(0, 3)}</p>
              <p className="text-[10px] text-gray-400 tabular-nums mt-0.5">{d.totals.kcal}</p>
              <p className="text-[9px] uppercase tracking-wider text-gray-500">{d.isTrainingDay ? 'train' : 'rest'}</p>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h3 className="text-xl font-bold">{day.day} <span className="text-sm font-medium text-gray-400">· {day.isTrainingDay ? 'training day' : 'rest day'}</span></h3>
          <p className="text-sm text-gray-400 flex items-center gap-1"><Droplets size={14} /> Water {fmtLitres(day.waterMl)}</p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-5">
          <Figure label="Calories" value={day.totals.kcal} target={t.kcal} unit="kcal" />
          <Figure label="Protein" value={day.totals.protein} target={t.protein} unit="g" swatch={MACRO_COLOR.protein} />
          <Figure label="Carbs" value={day.totals.carbs} target={t.carbs} unit="g" swatch={MACRO_COLOR.carbs} />
          <Figure label="Fat" value={day.totals.fat} target={t.fat} unit="g" swatch={MACRO_COLOR.fat} />
          <Figure label="Fibre" value={day.totals.fiber} target={nutrition?.fiberG ?? null} unit="g" atLeast />
          {day.totals.satFat != null && <Figure label="Sat. fat" value={day.totals.satFat} target={t.satFatMax ?? null} unit="g" atMost />}
        </div>

        <ol className="space-y-3">
          {day.meals.map((m, i) => <MealCard key={`${day.day}-${i}`} m={m} />)}
        </ol>
        {day.notes?.length > 0 && (
          <ul className="mt-4 text-sm text-[#FFC85C] space-y-1">{day.notes.map((n) => <li key={n} className="flex items-start gap-1.5"><Info size={14} className="mt-0.5 shrink-0" />{n}</li>)}</ul>
        )}
        <p className="text-[11px] text-gray-500 mt-4">1 katori ≈ 150 g cooked · 1 roti ≈ 30 g atta · 1 tsp oil ≈ 5 g · grain weights are raw/dry. You can swap a meal for the same meal from another day — portions are sized to similar calories.</p>
      </div>
      <Grocery list={grocery} />
    </section>
  );
}
