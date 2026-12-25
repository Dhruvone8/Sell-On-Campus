# SellOnCampus — SEO / GEO Audit & Roadmap

> Audit date: 2026-11-24. **No source files were modified.** Everything below is read-only analysis.
> Stack audited: Next.js 16 App Router (`frontend/`), Express + Prisma API (`backend/`).

## 0. Ground rules for this report

- **Evidence tags:** `[CODE]` = verified in this repo (file + line). `[LIVE]` = verified by fetching `https://selloncampus.site`. `[HYPOTHESIS - VALIDATE IN GSC/AHREFS]` = unverified estimate. No search volume, KD, CPC or DA numbers appear anywhere in this report because none were provided.
- **Not verified (be aware):** HTTP status codes (my fetch tool hides them), Core Web Vitals (no Lighthouse run — the terminal sandbox rejected commands), real Google rankings and SERP features (the web-search tool is not a Google SERP), backlink profiles, Search Console data.
- **The "TARGET CONTEXT" block in your prompt still held the template's example values.** I inferred the context from the code instead (see §1). Please correct me if wrong.

## 1. Inferred target context

| Item | Value | Source |
|---|---|---|
| Domain | `https://selloncampus.site` | `[CODE]` `app/layout.tsx:15`, `[LIVE]` |
| Product | Free P2P student marketplace, in-app chat, in-person handoff, 0% fees | README, `faq-data.ts` |
| **Audience gate** | Signup only for `@vit.edu.in` emails | `[CODE]` `backend/src/lib/validation/email.ts:10` |
| Browsing | Public (anyone can read `/api/listings`) | `[CODE]` `listing.routes.ts:16,19` |
| Currency / locale | INR (`₹`, `en-IN`) | `[CODE]` `[id]/page.tsx:51` |

**Open question that changes the keyword plan:** which institution is `@vit.edu.in`? I did **not** assume. `vit.edu.in` could be a different "VIT" from the better-known Vellore one (`vit.ac.in`), so I kept campus keywords as `[Campus]` placeholders. Tell me the real campus name and I'll resolve them.

---

## 2. Phase 1 — Technical & on-page audit

### 2.1 Rendering & crawlability

| Route | Strategy | Verdict |
|---|---|---|
| `/` | Server shell + **client-fetched** "Recent listings" | ⚠ Listing cards are not in the HTML `[CODE]` `components/home/recent-listings.tsx:15-55`, `[LIVE]` (homepage HTML has the "Recently Added" heading but zero listing links) |
| `/listings` | Server shell → `<Suspense>` → **100% client fetch** | ❌ Initial HTML is skeletons only `[CODE]` `listings/listings-content.tsx:101-191`, `[LIVE]` (HTML contains nav + footer only) |
| `/listings/[id]` | Server fetch (`revalidate: 60`) → content hydrated | ✅ Good; real data in first HTML |
| `/login`, `/register`, etc. | Static, `noindex` | ✅ Correct |

Googlebot can render JS, but listing discovery then depends on the second-wave render queue. Today **no crawlable link to any `/listings/[id]` exists in server HTML** except via the (broken) sitemap. In practice the listing detail pages are orphans.

**Sitemap — the single biggest defect** `[CODE]` `app/sitemap.ts`
- `L37` requests `?limit=100`, but the API validator caps `limit` at **50** (`backend/src/validators/listing.validator.ts:52`, `.max(50)`). The API returns a 400, `res.ok` is false (`L44`), and the code falls through **silently** to an empty array (`L57-60`).
- `[LIVE]` confirms it: the production sitemap has **2 URLs** (`/` and `/listings`), zero listings.
- `[LIVE]` Both URLs have `lastmod = 2026-11-23T17:13:56.452Z`, the build time. That's `new Date()` at `L22/L28`, and the sitemap looks **statically prerendered at build** (it hasn't changed in ~a day despite the `revalidate: 3600` fetch option). New listings would not appear until the next deploy even once the limit bug is fixed.
- Only the first page is fetched; there is no pagination loop.
- Secondary possibility: if `NEXT_PUBLIC_API_URL` is unset at build, `API_URL` falls back to `http://localhost:5000` (`lib/constants.ts:50`). Check which applies with `curl "<your-api>/api/listings?limit=100"` (expect 400).

**robots.txt** `[LIVE]` + `[CODE]` `app/robots.ts` — fine. Correctly blocks private areas and references the sitemap. `host:` (L27) is Yandex-only and harmless. Do **not** add `/login`/`/register` to `Disallow`: they use `noindex`, which requires crawlability.

**Canonical tags**
- ❌ Root layout sets `alternates.canonical: siteBaseUrl` (`app/layout.tsx:32-34`). Any route that doesn't define its own canonical **inherits the homepage as canonical**. Affected: `/forgot-password`, `/reset-password`, `/admin/*`, `/conversations`, `/my-listings`, `/notifications`, `/profile`, `/listings/[id]/edit`, and the unmatched/404 route. All are `noindex`, so harm is low, but it sends conflicting signals and is an easy footgun for future pages.
- ❌ `www` vs apex: the web search returned `https://www.selloncampus.site/` as the indexed URL, and `[LIVE]` `www.selloncampus.site/sitemap.xml` serves the same content (apex URLs inside) with no visible redirect. Canonical says apex. Google's chosen canonical may therefore be `www`. `[HYPOTHESIS - VALIDATE IN GSC]` → URL Inspection → "Google-selected canonical".
- ⚠ `/listings?category=…&page=…` all canonicalise to `/listings` (`listings/page.tsx:14`). Fine to prevent duplicates, but it means **filtered pages can never rank** — see P1 (real category routes).

**Soft 404** ❌ `listings/[id]/page.tsx:18-35` swallows every error and returns `null`; the page never calls `notFound()` (`L129-131`). `[LIVE]` `/listings/does-not-exist-123` renders the app shell with title `Listing Details | SellOnCampus | SellOnCampus`. That is almost certainly a **200 "soft 404"**, and its fallback metadata (`L95-102`) has no `noindex`. There is also no `app/not-found.tsx` (`app/` contains only `global-error.tsx`).

**Sold listings:** the public API returns `ACTIVE`, `RESERVED` **and `SOLD`** (`listing.service.ts:~527`). Sold detail pages stay 200/indexable (marked `OutOfStock`). Over time these become thin, stale pages.

**Pagination links:** `MarketplacePagination` is driven by `onPageChange` callbacks (`listings-content.tsx:95-98,235-241`) — likely buttons, not `<a href>`. `[HYPOTHESIS]` — I did not open that component.

### 2.2 Metadata, semantics & Open Graph

| Finding | Evidence |
|---|---|
| ❌ **Double brand suffix** on every nested route. Root has `title.template: "%s \| SellOnCampus"` (`layout.tsx:26-29`) while children hard-code `"… \| SellOnCampus"`. `[LIVE]` confirmed: `Listing Details \| SellOnCampus \| SellOnCampus`. Affects `/listings` (`listings/page.tsx:10`), `/listings/[id]` (`[id]/page.tsx:49,96`), login, register, create, edit, forgot/reset password, admin, conversations, my-listings, notifications, profile. The homepage is **not** affected (`[LIVE]` search snippet title is clean). | `[CODE]` + `[LIVE]` |
| ❌ Listing titles are only the seller's raw title (3–50 chars, `validators:4`) + brand → e.g. `Calculator \| SellOnCampus`. No category, condition, price or campus signal. | `[id]/page.tsx:49` |
| ⚠ `og:locale` is `en_US` for an INR/India audience | `layout.tsx:55` → use `en_IN` |
| ⚠ OG image = the logo declared as 1200×630 on every static page (`layout.tsx:59-68`, `page.tsx:32-41`, `listings/page.tsx:23-32`). Square logos get cropped; the declared size is a guess. If `NEXT_PUBLIC_LOGO_URL` is empty at build (`constants.ts:24-25` defaults to `""`), **no OG image is emitted at all**. | `[CODE]` |
| ⚠ Listing OG: `type: "website"` and fake 1200×630 on arbitrary user photos (`[id]/page.tsx:66-82`) | `[CODE]` |
| ⚠ `keywords` meta (`layout.tsx:41-50`) is ignored by Google. Harmless; low value. | `[CODE]` |
| ✅ Exactly one `<h1>` per indexable page: home (`hero-section.tsx:54`), `/listings` (`marketplace-header.tsx:29`), detail (`listing-info-card.tsx:187`). | `[CODE]` |
| ⚠ Heading skip on `/listings`: `<h1>` → listing-card `<h3>` with no `<h2>` (`listing-card.tsx:131`). Minor. | `[CODE]` |
| ⚠ Generic anchors: "View all categories" → `/listings` (`category-grid.tsx:65-71`), "Explore all items", breadcrumb "Browse" (`listing-breadcrumbs.tsx:35`). Gallery thumbnails `alt="Thumbnail N"` (`listing-gallery.tsx:84`). | `[CODE]` |
| ⚠ Copy/intent mismatch: UI/FAQ use US terms — "dorm", "student union", "campus quad", "Every **dollar**" (`faq-data.ts:15`) — for an Indian audience that searches "hostel", "₹", "seniors". FAQ also promises "student sublease openings" (`faq-data.ts:30`), which the product doesn't support. | `[CODE]` |
| ⚠ `[LIVE]` Homepage server HTML begins with the loader copy "Getting things ready…" ahead of the H1 (`loading-screen.tsx:88-90`). It's the first body text a crawler/LLM extracts. | `[LIVE]` |

### 2.3 Structured data / GEO readiness

Present: homepage `WebSite`+`SearchAction`, `Organization`, `FAQPage` (`page.tsx:53-93`); `/listings` `CollectionPage`+`BreadcrumbList`; detail `Product`+`Offer`+`BreadcrumbList`. Good foundation, with these issues:

1. ❌ `Organization.logo` falls back to `${siteUrl}/logo.png` (`page.tsx:77`) — **no such file exists** in `frontend/public/` (only `sw.js` and `images/`). If the env var is missing, the logo is a 404.
2. ❌ **FAQPage answers are not visible on the page** for 5/6 questions: `faq-section.tsx:58` renders the answer only `{isOpen && …}`. Google's rule is that marked-up content must be visible to users; closed answers aren't even in the DOM. Also note Google restricts FAQ *rich results* to a small set of authoritative sites `[known policy — verify current docs]`, so the value here is GEO/LLM extraction, not a SERP snippet. Fix the DOM, don't expect a rich result.
3. ⚠ `Offer.seller` is a `Person` with the student's **real name** (`[id]/page.tsx:168-171`) published in machine-readable markup. Privacy consideration for a student-only product; prefer an anonymised label.
4. ⚠ `Offer.price: Number(listing.price || 0)` (`L158`) emits `0` for missing prices; `priceValidUntil` is a fake rolling date (`L160`); `RESERVED` is mapped to `InStock` (`L164-167`).
5. ⚠ Breadcrumb JSON-LD uses `/listings?category=<Name>` (`L194`) but the visible breadcrumb uses `?search=<Name>` (`listing-breadcrumbs.tsx:42`) — inconsistent, and both point to client-rendered, canonicalised-away URLs.
6. Missing: `ItemList` on `/listings`, `Place`/`CollegeOrUniversity` entity (`areaServed`), `AboutPage`/contact entity, `sameAs` beyond GitHub (`page.tsx:78`).
7. Do **not** add `AggregateRating`/`Review` unless real reviews exist.

### 2.4 Core Web Vitals & assets `[CODE]` only — no lab/field data collected

- ❌ **Raw `<img>` for the money images** with no `width/height` (CLS) and no sizing: `listing-card.tsx:64-69` (lazy, fine for below-the-fold, wrong for the first row), `listing-gallery.tsx:39-44` (the LCP image on detail pages — no `fetchPriority`/`priority`), avatar `listing-card.tsx:150-155`.
- ❌ Listing photos are served as the raw Cloudinary upload URL; the existing helper `optimizeCloudinaryUrl()` (`constants.ts:5-22`) is only used for the logo. Cards display full-size originals. Cloudinary transforms (`f_auto,q_auto,w_…`) would cut weight sharply `[HYPOTHESIS]`. Note the helper's `q_auto:best` is the heaviest quality tier — use plain `q_auto`.
- ⚠ Logo `<Image … unoptimized>` in navbar/footer/auth (`navbar.tsx:109-119`, `footer.tsx:29-38`) — plus `ReactDOM.preload(APP_LOGO_URL)` on every page (`layout.tsx:121-124`).
- ⚠ `LoadingScreen` (`loading-screen.tsx:7-8`) imposes a **950 ms + 300 ms full-screen overlay** with `body{overflow:hidden}` on every first visit to `/`. It delays perceived load and gives crawlers/LLMs junk text. Highest-ROI CWV removal.
- ✅ `next/font` with `display: "swap"` (`layout.tsx:8-13`). ⚠ 5 weights loaded (400–800); trim to 3–4.
- ⚠ Heavy client stack on a content site: `framer-motion`, `lenis` (smooth scroll), `react-hot-toast`, and `AuthProvider`+`SocketProvider` wrap **every** public page (`app-shell.tsx:29-31`). `[HYPOTHESIS]` this hurts INP/TBT; measure with Lighthouse/CrUX before refactoring.

### 2.5 URL architecture & internal links

```
/                      ← only indexable hub
├── /listings          ← CSR grid; every filter state canonicalised to itself
│    ├── ?category=Books|Electronics|Hostel|Cycles|Furniture|Stationery   (not rankable)
│    └── ?search=…                                                         (not rankable)
└── /listings/[id]     ← only rankable inventory pages (orphaned for crawlers)
(noindex) /login /register /forgot-password /reset-password /create /edit /my-listings /conversations /profile /notifications /admin
```

- No `/about`, `/contact`, `/privacy`, `/terms`, `/safety`, no guides/blog — weak trust/E-E-A-T surface for a site asking for personal data. Footer (`footer.tsx:50-73`) links to 3 noindex pages ("Post a Listing", "Campus Inbox", "My Account") and has no legal links.
- Category links exist (`category-grid.tsx:80`) but resolve to `?category=` URLs.
- Click depth: home → `/listings` → card = 2 clicks, but only if JS runs (see 2.1).
- No programmatic landing pages exist for category, campus, or item.
- Category keys (`Books`, `Hostel`, `Stationery`, …) are backend `contains` matches (`listing.service.ts:~539`); there is **no `slug` column** on `Category` (`prisma/schema/category.prisma`). A migration will be needed for clean URLs.

---

## 3. Phase 2 — Competitor & SERP intelligence

**Method & limits:** I ran 5 web searches and read result snippets. I did not run position checks, so the list below is "who showed up for relevant queries," **not** a verified Google top-10. Treat positions, SERP features, and word counts as unknown.

### 3.1 Who appears for the niche

| Domain | Type | Observed on-page pattern (from the result text) |
|---|---|---|
| `app.clgkart.com` | National book/notes marketplace | H1 "ClgKart — the campus marketplace for books & notes"; "Save up to 60%", "100+ colleges", escrow/payments trust signals; categories: Books, Notes, Assignments, Instruments, Hostel Essentials |
| `campus-swap.com` | Multi-city student marketplace | Title formula `Brand - Buy & Sell Used College Items \| Student Marketplace India`; city list (Delhi NCR, Pune, Nagpur) |
| `hostelbee.com/marketplace` | **Per-college private marketplaces** | Title `Campus Marketplace — buy, sell and rent within your college \| Hostelbee`; "Live" college badges; explicit safety/prohibited-items copy |
| `hostelbucket.com` | Campus marketplace + Lost&Found + Wanted | Title `Student Marketplace: Buy & Sell on Campus \| HostelBucket`; visible FAQ, testimonials naming campuses (MNNIT, NIT Jamshedpur) |
| `vitbookmart.in` | **Single-campus (VIT) book marketplace** | H1 "Buy. Sell. Rent. All within VIT."; rent option; exam-period framing ("CAT2") |
| `thrift.codechefvit.com` | Campus club project (VIT) | Thin page; "Thrift" |
| `campuszon.tech`, `shopcampuskart.in`, `hostelerystuff.com` | Campus marketplaces | Categories: Books, Cycles, Calculators, Electronics, Hostel essentials; rent + buy |
| `kitaabexchange.in` | City-level book marketplace | Search by title/subject/class/**city**; "12+ cities" |
| `shelfswap.in`, `oldtextbooks.com` | Aggregators / category pages | e.g. `/engineering-books-second-hand` category page; H1 "Used Academic Books Marketplace - Engineering, Medical, Law Books" |
| `olx.in` | Classifieds | Wins hyper-local long-tail, e.g. mattress listings tagged "VIT Block G" |

### 3.2 What they do that you don't

1. **Name the campus/city in title + H1** (Hostelbee, VITBookMart, Kitaab). Yours is generic: "The student marketplace for your campus" (`hero-section.tsx:54-59`).
2. **Crawlable inventory/category URLs** (OldTextBooks `/engineering-books-second-hand`, Kitaab by city). Yours are query-string/CSR.
3. **Extra intent surfaces:** rent, "Wanted/Requests", Lost & Found, notes/PDFs (HostelBucket, Kitaab, ClgKart, VITBookMart).
4. **Visible FAQ + safety/prohibited-items copy** (HostelBucket, Hostelbee). Yours hides answers.
5. **Social proof with real campus names.** Yours has none (don't fabricate).
6. **Trust pages** (about/team/contact) — e.g. CampusKart's About page.

### 3.3 Where you can realistically win

Head terms like "second hand books India" are dominated by aggregators with scale (ShelfSwap, OldTextBooks, OLX). **Your realistic #1 targets are (a) your brand, (b) `[Campus]` + item/category long-tail, and (c) "alternative to OLX/WhatsApp groups for [Campus]".** `[HYPOTHESIS - VALIDATE IN GSC/AHREFS]` volumes for these are small but conversion-relevant and winnable. Also: the single-campus rival VITBookMart owns "books at VIT"; you can out-cover it on **non-book items** (cycles, coolers, mattresses, calculators, Arduino/sensors, laptops).

### 3.4 Gap list (missing from the codebase)

Per-category landing pages · per-campus page · "sell textbooks" how-to · hostel checklist · calculator buying guide · safe-meetup/scam guide · OLX/WhatsApp-group comparison · rent/borrow flow · "Wanted" board · Lost & Found · legal/trust pages · semester-end "move-out sale" seasonal page.

---

## 4. Phase 3 — Keyword & programmatic strategy

All entries are **`[HYPOTHESIS - VALIDATE IN GSC/AHREFS]`**. No volume/KD numbers exist. Replace `[Campus]` with the real name.

### 4.1 Intent-grouped matrix → target page (no cannibalisation)

| Intent | Cluster (seed phrasing) | Target URL | Status |
|---|---|---|---|
| Brand | selloncampus, sell on campus | `/` | Exists — fix canonical/www |
| Transactional | `[Campus]` second hand items / marketplace | `/campus/[slug]` | **New** |
| Transactional | buy used books `[Campus]`; sell old books | `/categories/books-notes` | **New** (replaces `?category=Books`) |
| Transactional | second hand cycle `[Campus]` | `/categories/cycles` | **New** |
| Transactional | used laptop / calculator / Arduino for students | `/categories/electronics`, `/categories/lab-calculators` | **New** |
| Transactional | hostel mattress / cooler / furniture second hand | `/categories/hostel-dorm-gear`, `/categories/furniture` | **New** |
| Transactional (item-level) | `[item]` second hand `[Campus]` (e.g. scientific calculator, drafter, mini fridge) | `/listings/[id]` (individual) + `/used/[item]` once ≥5 live listings | Exists / **New** |
| Commercial | OLX alternative for college students | `/compare/selloncampus-vs-olx` | **New** |
| Commercial | WhatsApp group vs campus marketplace | `/compare/whatsapp-groups-vs-selloncampus` | **New** |
| Commercial | best app to sell books in college | `/guides/best-way-to-sell-textbooks-in-college` | **New** |
| Informational | first-year hostel essentials checklist | `/guides/hostel-essentials-checklist` | **New** |
| Informational | how to check a used laptop before buying | `/guides/buy-used-laptop-student` | **New** |
| Informational | best scientific calculator for engineering | `/guides/scientific-calculator-engineering` | **New** |
| Informational | how to sell safely / avoid scams on campus | `/safety` | **New** |
| Informational | when to sell books (semester-end) | `/guides/end-of-semester-selling` | **New** |
| Programmatic | `[Category]` + `[Campus]` | `/campus/[slug]/[category]` | **New (gate on inventory)** |
| Programmatic | `[Item]` second hand | `/used/[item]` | **New (gate on inventory)** |

### 4.2 Guardrails for programmatic pages
- **Index only when inventory ≥ 5 active listings** (tune with data); otherwise `noindex,follow` + keep in the sitemap off. Thin templated pages are the fastest way to a "Crawled — not indexed" bucket.
- Each template needs unique, data-driven copy: live count, price range from real listings, newest items, "typical condition". No fabricated stats.
- One keyword → one URL. Category pages own category terms; `/listings` becomes the generic "all" index; guides own informational terms and *link* to category pages with exact-match anchors.
- Rename the category-label vocabulary to what Indian students search: "hostel", not "dorm" (cat key `Hostel` is fine; UI label "Dorm & Living" at `category-grid.tsx:32` is not).

---

## 5. Phase 4 — Action plan

### Executive verdict

**Top 3 bottlenecks**
1. **Zero indexable inventory.** Sitemap ships 2 URLs (limit-100 vs max-50 bug, build-time static, errors swallowed) and `/listings` + home cards are client-rendered, so detail pages are orphaned from server HTML.
2. **No rankable landing surface.** Categories live in canonicalised-away query strings; no campus, guide, comparison or trust pages. The site can only rank for its brand name.
3. **Hygiene debts that dilute signals:** soft-404 on missing listings, doubled `| SellOnCampus | SellOnCampus` titles, homepage-inherited canonicals, `www`/apex duplication, hidden FAQ answers, raw unoptimised images, 1.25 s loader overlay.

**Do NOT chase (low ROI)**
- `<meta keywords>`, sitemap `priority`/`changefreq` (Google ignores both), robots `host`.
- Head terms "second hand books India" vs ShelfSwap/OldTextBooks/OLX.
- FAQ *rich results* (restricted) — do the FAQ DOM fix only for GEO value.
- Fabricated `AggregateRating`, fake testimonials, purchased links, AI-spun blog volume.
- Rewriting the Express backend or Redis caching for SEO — not a bottleneck.
- Twitter-card micro-tuning, AMP, hreflang (single language/country).

---

### P0 — Critical technical fixes (do first, ~1 day)

> Before editing, `AGENTS.md` says this Next.js version differs from training data and to read `node_modules/next/dist/docs/`. That folder wasn't readable from my sandbox, so **confirm the snippets below against the installed docs** (esp. sitemap caching and `searchParams` typing).

#### P0-1 Fix the sitemap — `frontend/app/sitemap.ts`
Current (`L34-60`):
```ts
const res = await fetch(`${API_URL}/api/listings?limit=100&sort=newest`, { next: { revalidate: 3600 }, ... });
if (res.ok) { ... }
} catch { dynamicListingRoutes = []; }
```
Replace with paginated, loud-failing, regenerating version:
```ts
import type { MetadataRoute } from "next";
import { API_URL } from "@/lib/constants";

export const revalidate = 3600; // regenerate hourly instead of build-time only

const PAGE_SIZE = 50;   // backend max (listing.validator.ts)
const MAX_PAGES = 40;   // 2,000 URLs; switch to generateSitemaps() beyond this

interface ListingSummary { id: string; updatedAt?: string; status?: string }

async function fetchPage(page: number) {
  const res = await fetch(
    `${API_URL}/api/listings?limit=${PAGE_SIZE}&page=${page}&sort=newest`,
    { next: { revalidate: 3600 }, headers: { Accept: "application/json" } }
  );
  if (!res.ok) throw new Error(`sitemap: listings page ${page} -> ${res.status}`);
  return (await res.json()) as {
    listings: ListingSummary[];
    pagination: { totalPages: number };
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://selloncampus.site").replace(/\/+$/, "");
  const items: ListingSummary[] = [];
  try {
    let page = 1, totalPages = 1;
    do {
      const data = await fetchPage(page);
      items.push(...data.listings);
      totalPages = data.pagination.totalPages;
      page++;
    } while (page <= totalPages && page <= MAX_PAGES);
  } catch (err) {
    console.error("[sitemap] listing fetch failed:", err); // do not swallow silently
  }

  const listingRoutes = items
    .filter((i) => i.status === "ACTIVE" || i.status === "RESERVED")
    .map((i) => ({
      url: `${siteUrl}/listings/${i.id}`,
      lastModified: i.updatedAt ? new Date(i.updatedAt) : undefined,
    }));

  const newest = items.map((i) => i.updatedAt).filter(Boolean).sort().at(-1);
  return [
    { url: siteUrl, lastModified: newest ? new Date(newest) : undefined },
    { url: `${siteUrl}/listings`, lastModified: newest ? new Date(newest) : undefined },
    ...listingRoutes,
  ];
}
```
Also: set `NEXT_PUBLIC_API_URL` correctly in the production build environment, and add `updatedAt` to the API response if absent. Then submit the sitemap in GSC and verify "Discovered URLs".

#### P0-2 Real 404s + noindex for sold — `frontend/app/listings/[id]/page.tsx`
Problem: `getListing` (`L18-35`) turns *any* failure into `null`, and the page renders a 200 shell. Distinguish 404 from outage (an outage must **not** become a 404, or Google may drop valid pages):
```ts
import { notFound } from "next/navigation";

async function getListing(id: string): Promise<Listing | null> {
  const res = await fetch(`${API_URL}/api/listings/${id}`, {
    next: { revalidate: 60 },
    headers: { Accept: "application/json" },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Listing API ${res.status}`); // 5xx -> Next error page, Google retries
  return (await res.json()).listing ?? null;
}

// in generateMetadata and the page component:
const listing = await getListing(id);
if (!listing) notFound();
```
In `generateMetadata`, add for sold items: `robots: { index: listing.status !== "SOLD", follow: true }` (or index sold for ~30 days, then drop — needs a `soldAt` column).
Add `frontend/app/not-found.tsx` (H1, search box, links to categories).

#### P0-3 Titles — remove double suffix and improve the listing formula
- In every child metadata, delete the trailing ` | SellOnCampus` (the root template adds it). Files: `listings/page.tsx` (L10,17,36), `listings/[id]/page.tsx` (L49,96), `login/layout.tsx`, `register/layout.tsx`, `forgot-password/layout.tsx`, `reset-password/layout.tsx`, `listings/create/page.tsx`, `listings/[id]/edit/page.tsx`, and the admin/conversations/my-listings/notifications/profile layouts.
- Listing title formula, `[id]/page.tsx:49`:
```ts
const COND: Record<string,string> = { NEW:"Brand New", LIKE_NEW:"Like New", GOOD:"Good Condition", FAIR:"Fair Condition" };
const title = `${listing.title} – ${COND[listing.condition] ?? "Used"}, ₹${Number(listing.price).toLocaleString("en-IN")}`;
// template appends " | SellOnCampus"
```
Keep the full string ≤ ~60 chars where possible (truncate `listing.title`).
- Homepage (`page.tsx:19`): consider a campus-specific title once the campus name is confirmed, e.g. `Buy & Sell Used Books, Cycles & Hostel Gear at [Campus]`.

#### P0-4 Stop canonical inheritance — `frontend/app/layout.tsx`
Delete `L32-34`:
```ts
alternates: { canonical: siteBaseUrl },   // ← remove from root layout
```
The homepage already declares its own (`page.tsx:22-24`); every other indexable page declares its own. Also change `locale: "en_US"` → `"en_IN"` (`L55`).

#### P0-5 One host: redirect `www` → apex (or the reverse)
Preferred at the hosting/DNS layer. App-level fallback — `frontend/next.config.ts` `redirects()`:
```ts
{
  source: "/:path*",
  has: [{ type: "host", value: "www.selloncampus.site" }],
  destination: "https://selloncampus.site/:path*",
  permanent: true,
},
```
Then add a **Domain property** in Search Console and request a re-crawl.

#### P0-6 Server-render listings for crawlers
1. **Home** — make `components/home/recent-listings.tsx` an async server component:
```tsx
async function getRecent() {
  const res = await fetch(`${API_URL}/api/listings?limit=8&sort=newest`, { next: { revalidate: 300 } });
  return res.ok ? ((await res.json()).listings as Listing[]) : [];
}
export async function RecentListings() { const listings = await getRecent(); /* same JSX, no hooks */ }
```
`ListingCard` is already a client component and can be rendered by a server parent.
2. **`/listings`** — make `app/listings/page.tsx` read `searchParams` (a Promise in current Next), fetch page 1 server-side, and pass `initialListings/initialPagination` into `ListingsPageContent` so the first HTML contains real `<a href="/listings/…">` cards. Keep the client effect only for subsequent filter changes (skip the first fetch when props match the URL).
3. Pagination: render `<Link href="/listings?page=N">` with `rel` unchanged, and let `?page=N` self-canonicalise (instead of everything → `/listings`). Keep filter combos (`search`, `minPrice`, …) `noindex,follow`.
4. Remove the SSR'd junk: delete `<LoadingScreen />` (`page.tsx:103`) or replace it with CSS-only motion that doesn't cover content.

#### P0-7 Make FAQ answers present in the DOM — `components/home/faq-section.tsx:58-62`
```tsx
<div hidden={!isOpen} className="px-5 sm:px-6 pb-5 sm:pb-6 pt-0 …">
  <p className="pt-3">{faq.answer}</p>
</div>
```
(or native `<details><summary>`). Also localise copy: "dollar" → "rupee", "dorm" → "hostel", remove the "sublease" claim (`faq-data.ts:15,30`).

#### P0-8 Logo / OG asset hygiene
- Add `frontend/public/logo.png` (≥512×512) or guarantee `NEXT_PUBLIC_LOGO_URL` is set at build. Without it `Organization.logo` 404s (`page.tsx:77`) and OG images vanish.
- Add `app/opengraph-image.tsx` (1200×630) rather than re-using the square logo; drop the fake `width/height` on user photos in `[id]/page.tsx:72-79`; set `type` to `"website"` (Next's metadata API has no `product` OG type without custom tags).

#### P0-9 Product JSON-LD corrections — `[id]/page.tsx:142-172`
```ts
offers: {
  "@type": "Offer",
  url: pageUrl,
  price: Number(listing.price),             // skip the whole Offer if price is invalid
  priceCurrency: "INR",
  itemCondition: CONDITION_SCHEMA_MAP[listing.condition] ?? "https://schema.org/UsedCondition",
  availability:
    listing.status === "SOLD" ? "https://schema.org/SoldOut"
    : listing.status === "RESERVED" ? "https://schema.org/LimitedAvailability"
    : "https://schema.org/InStock",
  seller: { "@type": "Organization", name: "SellOnCampus student seller" }, // no real names
}
```
Remove `priceValidUntil` (it's a fabricated rolling date). Fix breadcrumb item 3 to the future `/categories/[slug]` URL.

---

### P1 — Growth & programmatic pages (next 14 days)

**P1-1 Category routes (replaces `?category=`)**
- Schema: add `slug String @unique` to `Category`; backfill; expose in `/api/listings/categories`.
- Route: `app/categories/[slug]/page.tsx` — server-rendered, `generateStaticParams` + `revalidate: 600`.
- Template: H1 `Second-Hand {Category} at [Campus]`; 80–150-word unique intro; live listing grid (server-rendered); price range & count derived from real data; 3–5 category FAQs; "Related guides" links; `CollectionPage` + `ItemList` + `BreadcrumbList` JSON-LD.
- Title formula: `Buy & Sell Used {Category} at [Campus] | Students` ; description includes live count and "free, no fees".
- `noindex` when active listings < threshold.

**P1-2 Campus page `/campus/[slug]`** — one hub for the supported campus: eligibility (`@vit.edu.in`), how handoffs work, meeting spots, category grid, newest items, `CollegeOrUniversity` + `Organization.areaServed` JSON-LD.
**P1-3 Trust pages** — `/about`, `/safety` (prohibited items, meetup rules; borrowed structure from competitor patterns), `/contact`, `/privacy`, `/terms`. Link from footer; put real founder/team info (E-E-A-T). Update `footer.tsx:50-73` to link categories + guides instead of three noindex pages.
**P1-4 Item templates `/used/[item]`** (only for items with sustained demand in GSC): calculators, drafters, cycles, coolers, mattresses, Arduino/sensors, laptops.
**P1-5 Image performance**
- Swap `<img>` → `next/image` with a Cloudinary-aware loader (`f_auto,q_auto,w_{width}`), `sizes="(min-width:1024px) 25vw, 50vw"`, explicit `fill`/aspect box; `priority` for the first 4 cards and for the detail gallery's first image; unique alt text `"{title} – {condition} {category}"`.
- Remove `unoptimized` on logo or serve a 2× PNG/WebP at exact size; drop `ReactDOM.preload(APP_LOGO_URL)` from the root layout.
**P1-6 Internal-link hubs** — home → 6 category pages (exact-match anchors, not "View all categories"); category → listing → "More from {Category}" (`related-listings.tsx:74-84`, currently `?search=`) → category page; guides → category; each listing breadcrumb → category page.
**P1-7 JSON-LD additions** — `ItemList` on `/listings` and categories; `AboutPage`/`ContactPage`; `Organization.sameAs` (LinkedIn/Instagram/Product Hunt once created).
**P1-8 GEO / AEO**
- Add a concise definition paragraph near the top of home and campus pages ("SellOnCampus is a free peer-to-peer marketplace for students of [Campus] to buy and sell …") — LLMs quote these.
- Optionally publish `/llms.txt` summarising key pages. `[unproven benefit; low cost]`
- Keep AI crawlers allowed in `robots.ts` (currently allow-all).

---

### P2 — Content & authority roadmap (30–60 days)

**Briefs** (volumes unvalidated — check GSC/Ahrefs first):

| # | Target keyword `[HYPOTHESIS]` | Intent | URL | H1 / H2 outline | Schema | Internal links |
|---|---|---|---|---|---|---|
| 1 | hostel essentials checklist first year | Info | `/guides/hostel-essentials-checklist` | H1 Hostel Essentials Checklist for First-Year Students · H2 Bedding & sleep · Study gear · Electronics · Kitchen · What to buy used vs new · Where to buy at [Campus] | `Article`, `BreadcrumbList`, `ItemList` | → each category page |
| 2 | how to sell old textbooks in college | Info/Comm | `/guides/sell-textbooks-in-college` | H1 How to Sell Your Old Textbooks at [Campus] · H2 When to sell · Pricing rule of thumb · Photos that sell · Safe handoff · Post on SellOnCampus (CTA) | `HowTo`(optional), `Article` | → `/categories/books-notes`, `/listings/create` |
| 3 | OLX alternative for college students | Comm | `/compare/selloncampus-vs-olx` | H1 SellOnCampus vs OLX for Campus Sales · H2 Verification · Fees · Safety · Speed · When OLX is better (be honest) | `Article` | → `/safety`, category pages |
| 4 | WhatsApp group vs campus marketplace | Comm | `/compare/whatsapp-groups-vs-selloncampus` | Similar structure; leverage the README pain-point framing | `Article` | → home |
| 5 | best scientific calculator for engineering students | Info | `/guides/scientific-calculator-engineering` | H1 · H2 Models compared · Exam-allowed checklist · Used vs new · Where to find used | `Article` | → `/categories/lab-calculators` |
| 6 | how to check a used laptop before buying | Info | `/guides/buy-used-laptop-student` | H1 · 10-point inspection checklist · Red flags · Fair price method | `HowTo`, `Article` | → `/categories/electronics` |
| 7 | safe way to buy second hand on campus | Info | `/safety` | H1 · Meetup rules · Prohibited items · Scam patterns · Report a listing | `Article` | → report flow |
| 8 | end-of-semester / move-out sale | Seasonal | `/guides/move-out-sale` | Time it with exam/term end dates | `Article` | → home, create listing |

Write each from first-hand campus knowledge (real meeting spots, real exam calendar). Add visible author + "last updated" dates; refresh before each semester.

**Free tools (link magnets, ranked by effort)**
1. "What's my old book worth?" — a price estimator using **your own real sold-listing medians** (only once data exists; otherwise skip).
2. Printable hostel-checklist PDF.
3. Calculator model compatibility table for exams.

**Off-page / authority angles** `[HYPOTHESIS — no backlink data was available; validate with Ahrefs/Semrush]`
- **Campus ecosystem:** student clubs and coding societies (competitor Thrift is a CodeChef VIT project — a club partnership or cross-link is plausible), student newspaper/blog, college fest sponsor pages, hostel/mess committees, alumni groups.
- **Dev/launch angle (you have a real edge):** the repo is open source with unusually detailed architecture docs (outbox pattern, BullMQ, Redis rate limiting, Web Push). Publish a write-up on dev.to/Hashnode/Medium + Show HN/Product Hunt/Reddit r/webdev-type communities with a link back. This earns DR from developer sites even if the audience isn't students.
- **Local PR:** one story per semester ("students saved ₹X by trading on campus") using **real, internally measured numbers only**.
- **Citation hygiene:** consistent name/URL on GitHub README, LinkedIn page, Instagram, Product Hunt, Crunchbase-style startup directories → feeds `Organization.sameAs`.
- Do **not** buy links, spam subreddits, or post auto-generated listings.

**Measurement setup (do in week 1)**
- Search Console Domain property + sitemap submit; GA4/Plausible; track "listing created" and "chat started" as conversions.
- Weekly: index coverage, "Crawled – not indexed", top queries per category page.
- Run Lighthouse/PageSpeed on `/`, `/listings`, one `/listings/[id]` before and after P0-6 / P1-5 (I could not run these).

---

## 6. What I need from you to finish the plan

1. **Which institution is `@vit.edu.in`?** (decides campus keywords and the competitor set.)
2. **Search Console access or exports** (Performance + Pages + Sitemaps) — replaces every `[HYPOTHESIS]`.
3. Production **API URL** and hosting provider (Vercel? VPS?) — to verify the sitemap failure cause and where to configure the `www` redirect.
4. The exact **Category names in the DB** (and approximate live listing count) — to design slugs and decide indexing thresholds.
5. Confirmation to proceed with edits. Suggested order: P0-1 → P0-2 → P0-3 → P0-4 → P0-7 → P0-9 → P0-8 → P0-5 → P0-6, then P1.

## 7. Files inspected

`frontend/app/{layout,page,sitemap,robots,manifest}.ts(x)`, `app/listings/{page,listings-content}.tsx`, `app/listings/[id]/{page,listing-detail-content}.tsx`, `app/browse/page.tsx`, `app/{login,register}/layout.tsx` + `grep` of all route metadata, `next.config.ts`, `lib/{constants,types}.ts`, `components/home/*`, `components/layout/{app-shell,footer,navbar,mobile-nav}`, `components/listings/listing-card.tsx`, `components/listing-detail/{breadcrumbs,gallery,info-card,specs,related}`, `components/marketplace/*`; `backend/src/routes/listing.routes.ts`, `services/listing.service.ts`, `validators/listing.validator.ts`, `lib/validation/email.ts`, `prisma/schema/category.prisma`. Live fetches: `/`, `/sitemap.xml`, `/robots.txt`, `/listings`, `/listings/does-not-exist-123`, `www./sitemap.xml`.
