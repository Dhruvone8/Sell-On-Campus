"use client";

import * as React from "react";
import { LayoutGrid, List, X } from "lucide-react";
import { type FilterValues, CONDITION_OPTIONS } from "./filters";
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
      label: filters.category,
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
        <select aria-label="Sort listings" className="h-10 min-w-0 bg-transparent hover:text-brand-700"
          value={filters.sort} onChange={e => onFilterChange({ sort: e.target.value as FilterValues["sort"] })}>
          {SORT_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
        </select>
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
