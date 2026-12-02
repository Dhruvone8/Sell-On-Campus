"use client";

import * as React from "react";
import { ChevronsUpDown } from "lucide-react";
import { FALLBACK_CATEGORIES, useCategories } from "@/lib/queries/listings.queries";

export interface CategorySelectorProps {
  value: string;
  onChange: (categoryId: string) => void;
  error?: string;
}

export function CategorySelector({
  value,
  onChange,
  error,
}: CategorySelectorProps) {
  const { data: categories = FALLBACK_CATEGORIES } = useCategories();

  return (
    <div className="space-y-1.5 w-full">
      <label className="text-sm font-bold text-charcoal-900 block font-jakarta">
        Category <span className="text-brand-500">*</span>
      </label>

      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full appearance-none px-4 py-2.5 rounded-xl bg-charcoal-50 border border-charcoal-200/80 text-sm font-medium text-charcoal-900 placeholder:text-charcoal-400 focus:bg-white focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-all cursor-pointer"
        >
          <option value="" disabled>
            Select a campus category...
          </option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>

        <ChevronsUpDown className="w-4 h-4 text-charcoal-400 absolute right-3.5 top-3.5 pointer-events-none" />
      </div>

      {error && <p className="text-xs text-red-600 font-medium">{error}</p>}
    </div>
  );
}
