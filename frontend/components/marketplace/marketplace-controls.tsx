"use client";

import * as React from "react";
import { Check, ChevronDown, LayoutGrid, List, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { type FilterValues, CONDITION_OPTIONS, normalizeCategoryKey } from "./filters";
import { FilterDrawer } from "./filter-drawer";


export interface MarketplaceControlsProps {
  totalItems?: number;
  onResetFilters: () => void;
  filters: FilterValues;
  onFilterChange: (newFilters: Partial<FilterValues>) => void;
  layout: "grid" | "list";
  onLayoutChange: (layout: "grid" | "list") => void;
}

const SORT_OPTIONS = [
  { label: "Recently Listed", value: "newest" as const },
  { label: "Price: Low to High", value: "price_asc" as const },
  { label: "Price: High to Low", value: "price_desc" as const },
  { label: "Oldest First", value: "oldest" as const },
];

export function MarketplaceControls({
  totalItems,
  onResetFilters,
  filters,
  onFilterChange,
  layout,
  onLayoutChange,
}: MarketplaceControlsProps) {
  const [sortOpen, setSortOpen] = React.useState(false);
  const sortRef = React.useRef<HTMLDivElement>(null);
  const sortTriggerRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!sortOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setSortOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSortOpen(false);
        sortTriggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [sortOpen]);

  const currentSortLabel =
    SORT_OPTIONS.find((opt) => opt.value === filters.sort)?.label ?? "Recently Listed";

  // Collect active filters to display as removable chips
  const activeChips: { label: string; onRemove: () => void }[] = [];

  if (filters.search) {
    activeChips.push({
      label: `"${filters.search}"`,
      onRemove: () => onFilterChange({ search: undefined }),
    });
  }

  if (filters.category) {
    activeChips.push({
      label: normalizeCategoryKey(filters.category),
      onRemove: () => onFilterChange({ category: undefined }),
    });
  }

  if (filters.condition) {
    activeChips.push({
      label: CONDITION_OPTIONS.find(item => item.value === filters.condition)?.label || filters.condition,
      onRemove: () => onFilterChange({ condition: undefined }),
    });
  }

  if (filters.minPrice || filters.maxPrice) {
    const priceText = filters.minPrice && filters.maxPrice
      ? `₹${filters.minPrice} - ₹${filters.maxPrice}`
      : filters.minPrice
      ? `From ₹${filters.minPrice}`
      : `Up to ₹${filters.maxPrice}`;
    activeChips.push({
      label: priceText,
      onRemove: () => onFilterChange({ minPrice: undefined, maxPrice: undefined }),
    });
  }

  return (
    <div className="my-5 flex flex-wrap items-center justify-between gap-3 text-xs font-bold sm:my-6 sm:text-sm">
      <h2 className="flex items-baseline gap-3 text-xl font-extrabold tracking-tight sm:text-2xl">
        Discover listings
        <span role="status" className="text-xs font-medium tracking-normal text-charcoal-600">
          {totalItems !== undefined && `${totalItems} ${totalItems === 1 ? "item" : "items"}`}
        </span>
      </h2>
      <div className="flex w-full items-center justify-between gap-1 sm:w-auto sm:gap-4">
        <FilterDrawer filters={filters} count={activeChips.length} onFilterChange={onFilterChange} />
        <div ref={sortRef} className="relative">
          <button
            ref={sortTriggerRef}
            type="button"
            aria-label="Sort listings"
            aria-haspopup="listbox"
            aria-expanded={sortOpen}
            onClick={() => setSortOpen((prev) => !prev)}
            className={cn(
              "h-10 inline-flex items-center gap-2 rounded-full bg-white/85 backdrop-blur-md border px-3.5 text-xs sm:text-sm font-semibold transition-all cursor-pointer shadow-2xs touch-manipulation",
              sortOpen
                ? "border-brand-300 bg-white text-brand-700 ring-2 ring-brand-500/15"
                : "border-charcoal-200/80 text-charcoal-800 hover:bg-white hover:border-charcoal-300"
            )}
          >
            <span className="truncate">{currentSortLabel}</span>
            <ChevronDown
              className={cn(
                "h-4 w-4 text-charcoal-500 transition-transform duration-150 shrink-0",
                sortOpen && "rotate-180 text-brand-600"
              )}
            />
          </button>

          {sortOpen && (
            <div
              role="listbox"
              aria-label="Sort options"
              className="absolute left-1/2 -translate-x-1/2 sm:left-0 sm:translate-x-0 mt-2 w-52 rounded-2xl bg-white/90 backdrop-blur-xl border border-charcoal-200/80 p-1.5 shadow-xl ring-1 ring-black/[0.04] z-40 animate-in fade-in-50 zoom-in-95 duration-100"
            >
              {SORT_OPTIONS.map((opt) => {
                const isSelected = filters.sort === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onFilterChange({ sort: opt.value });
                      setSortOpen(false);
                      sortTriggerRef.current?.focus();
                    }}
                    className={cn(
                      "w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer touch-manipulation",
                      isSelected
                        ? "bg-brand-50/90 text-brand-700 font-bold border border-brand-200/70"
                        : "text-charcoal-700 hover:bg-charcoal-100/80 hover:text-charcoal-900 font-semibold border border-transparent"
                    )}
                  >
                    <span>{opt.label}</span>
                    {isSelected && <Check className="h-3.5 w-3.5 text-brand-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="flex border-l border-charcoal-200 pl-1 sm:pl-3">
          {(["grid", "list"] as const).map(mode => {
            const Icon = mode === "grid" ? LayoutGrid : List;
            return (
              <button key={mode} aria-label={`${mode} view`} aria-pressed={layout === mode}
                className="grid h-10 w-8 place-items-center text-charcoal-500 transition-colors hover:text-charcoal-900 aria-pressed:text-brand-700 sm:w-10"
                onClick={() => onLayoutChange(mode)}><Icon size={18} /></button>
            );
          })}
        </div>
      </div>
      {activeChips.length > 0 && (
        <div className="flex w-full flex-wrap items-center gap-2 text-xs">
          {activeChips.map(({ label, onRemove }, index) => (
            <button key={index} aria-label={`Remove ${label}`} onClick={onRemove}
              className="flex max-w-full items-center gap-2 rounded-md bg-brand-100 px-3 py-2 text-brand-800 hover:bg-brand-200">
              <span className="truncate">{label}</span><X size={14} className="shrink-0" />
            </button>
          ))}
          <button className="p-2 underline underline-offset-4" onClick={onResetFilters}>Clear all</button>
        </div>
      )}
    </div>
  );
}
