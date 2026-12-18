import { CATEGORY_ITEMS, normalizeCategoryKey, type FilterValues } from "./filters";

export function MarketplaceHeader({ category, onFilterChange }: {
  category?: string;
  onFilterChange: (changes: FilterValues) => void;
}) {
  const selectedCategory = normalizeCategoryKey(category);
  return (
    <>
      <header className="flex flex-col gap-4 py-7 sm:flex-row sm:items-end sm:justify-between lg:py-9">
        <div>
          <p className="mb-3 flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[.18em] text-brand-700">
            <span className="h-0.5 w-7 bg-brand-500" />The campus exchange
          </p>
          <h1 className="text-[clamp(1.75rem,7.8vw,3.25rem)] font-black leading-[1.08] tracking-[-.045em] sm:text-4xl md:text-5xl lg:text-[3.25rem]">
            Good finds.<br />
            <span className="text-brand-600 underline decoration-brand-500/25 decoration-wavy decoration-2 underline-offset-4">Better campus life.</span>
          </h1>
        </div>
        <p className="max-w-sm text-sm leading-relaxed text-charcoal-600 sm:mb-1 sm:w-1/3 lg:text-base">
          From first-year textbooks to your next ride across campus, find what you need from fellow students and give it a second life.
        </p>
      </header>
      <nav aria-label="Listing categories" className="no-scrollbar flex justify-between gap-6 overflow-x-auto border-b border-charcoal-200">
        {CATEGORY_ITEMS.map(({ key, label, icon: Icon }) => (
          <button key={key} aria-pressed={selectedCategory === key}
            onClick={() => onFilterChange({ category: key || undefined })}
            className="flex shrink-0 items-center gap-2 border-b-2 border-transparent py-4 text-xs font-bold text-charcoal-600 transition-colors hover:text-brand-700 aria-pressed:border-brand-500 aria-pressed:text-brand-700 xl:text-[13px]">
            <Icon size={18} />{label}
          </button>
        ))}
      </nav>
    </>
  );
}
