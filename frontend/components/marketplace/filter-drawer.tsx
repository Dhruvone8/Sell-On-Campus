"use client";

import { useRef, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { CATEGORY_ITEMS, CONDITION_OPTIONS, PRICE_PRESETS, normalizeCategoryKey, type FilterValues } from "./filters";

const field = "mt-2 block w-full rounded-lg border border-charcoal-300 bg-white p-3 text-base font-medium";

export function FilterDrawer({ filters, onFilterChange, count }: {
  filters: FilterValues;
  onFilterChange: (changes: FilterValues) => void;
  count: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<FilterValues>(filters);
  const change = (values: FilterValues) => setDraft({ ...draft, ...values });
  const selectedCategory = normalizeCategoryKey(draft.category);
  const draftCount = [draft.search, draft.category, draft.condition, draft.minPrice || draft.maxPrice].filter(Boolean).length;

  return (
    <>
      <button aria-haspopup="dialog" className="flex h-10 items-center gap-2 rounded-lg bg-charcoal-900 px-3 text-white transition-colors hover:bg-charcoal-700"
        onClick={() => {
          setDraft(filters);
          dialog.current?.showModal();
        }}>
        <SlidersHorizontal size={16} /> Filters{count > 0 && ` (${count})`}
      </button>
      <dialog ref={dialog} aria-labelledby="filters-title" data-lenis-prevent=""
        className="exchange-drawer fixed inset-0 mt-auto h-[90dvh] max-h-[90dvh] w-full max-w-none overflow-hidden rounded-t-2xl text-charcoal-900 backdrop:bg-charcoal-950/40 sm:ml-auto sm:h-dvh sm:max-h-none sm:max-w-md sm:rounded-none"
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <form className="flex h-full max-h-[90dvh] flex-col text-sm sm:max-h-none"
          onSubmit={event => {
            event.preventDefault();
            dialog.current?.close();
            onFilterChange(draft);
          }}>
          <div className="flex items-center justify-between border-b border-charcoal-200 px-6 py-4">
            <h2 id="filters-title" className="text-xl font-extrabold">Filters ({draftCount})</h2>
            <button type="button" aria-label="Close filters" className="p-2 hover:text-brand-700" onClick={() => dialog.current?.close()}><X size={20} /></button>
          </div>
          <div className="flex-1 space-y-6 overflow-y-auto overscroll-contain p-6 text-left">
            {draft.search && <button className="flex max-w-full items-center gap-2 text-brand-700" type="button" onClick={() => change({ search: undefined })}>
              <span className="truncate">Remove “{draft.search}”</span><X size={16} />
            </button>}
            <label className="block">Category
              <select className={field} value={selectedCategory} onChange={e => change({ category: e.target.value || undefined })}>
                {selectedCategory && !CATEGORY_ITEMS.some(item => item.key === selectedCategory) && <option value={selectedCategory}>{selectedCategory}</option>}
                {CATEGORY_ITEMS.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
              </select>
            </label>
            <fieldset>
              <legend>Price range (₹)</legend>
              <div className="my-3 grid grid-cols-2 gap-3 text-xs text-charcoal-600">
                {(["minPrice", "maxPrice"] as const).map(key => (
                  <label key={key}>{key === "minPrice" ? "Minimum" : "Maximum"}
                    <input className={field} type="number" min="0" step="any" inputMode="decimal"
                      max={key === "minPrice" ? draft.maxPrice : undefined}
                      value={draft[key] || ""} onChange={e => change({ [key]: e.target.value || undefined })} />
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {PRICE_PRESETS.map(({ min, max, label }) => (
                  <button type="button" key={label} aria-pressed={(draft.minPrice || "") === min && (draft.maxPrice || "") === max}
                    className="rounded-lg bg-charcoal-100 py-3 text-xs hover:text-brand-700 aria-pressed:bg-brand-100 aria-pressed:text-brand-800"
                    onClick={() => change({ minPrice: min || undefined, maxPrice: max || undefined })}>{label}</button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-2">Condition</legend>
              {CONDITION_OPTIONS.map(({ label, value }) => (
                <label key={label} className="flex items-center gap-3 py-2.5 font-medium">
                  <input type="radio" name="condition" className="size-4 accent-brand-600" checked={draft.condition === value} onChange={() => change({ condition: value })} />{label}
                </label>
              ))}
            </fieldset>
          </div>
          <div className="flex items-center justify-between border-t border-charcoal-200 p-5">
            <button type="button" className="underline underline-offset-4" onClick={() => change({ search: undefined, category: undefined, condition: undefined, minPrice: undefined, maxPrice: undefined })}>Clear all</button>
            <button className="rounded-lg bg-brand-700 px-6 py-3 text-white hover:bg-brand-800">Apply filters</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
