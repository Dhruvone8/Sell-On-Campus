import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, Search } from "lucide-react";

export const metadata: Metadata = {
  title: "Page Not Found",
  robots: {
    index: false,
    follow: true,
  },
};

export default function NotFound() {
  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-20 text-center space-y-6">
      <div className="inline-flex items-center px-3 py-1 rounded-full bg-brand-50 border border-brand-200/80 text-brand-700 text-xs font-bold uppercase tracking-wider">
        404 • Not Found
      </div>

      <h1 className="text-3xl sm:text-4xl font-black text-charcoal-900 font-jakarta tracking-tight">
        This listing or page is no longer available
      </h1>

      <p className="text-sm sm:text-base text-charcoal-600 leading-relaxed">
        The item may have been sold, removed by the student seller, or the URL may be incorrect.
      </p>

      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <Link
          href="/listings"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold shadow-xs transition-colors"
        >
          <Search className="w-4 h-4" />
          <span>Browse Campus Marketplace</span>
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white hover:bg-charcoal-50 border border-charcoal-200/80 text-charcoal-800 text-sm font-bold transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </Link>
      </div>
    </div>
  );
}
