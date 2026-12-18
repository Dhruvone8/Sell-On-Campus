import {
  Sparkles,
  BookOpen,
  Laptop,
  Armchair,
  Bike,
  Sofa,
  FlaskConical,
} from "lucide-react";

export interface FilterValues {
  search?: string;
  category?: string;
  condition?: "NEW" | "LIKE_NEW" | "GOOD" | "FAIR";
  minPrice?: string;
  maxPrice?: string;
  sort?: "newest" | "oldest" | "price_asc" | "price_desc";
}

export const CATEGORY_ITEMS = [
  { label: "All Marketplace", key: "", icon: Sparkles },
  { label: "Books & Notes", key: "Books", icon: BookOpen },
  { label: "Electronics & Tech", key: "Electronics", icon: Laptop },
  { label: "Hostel & Dorm Gear", key: "Hostel", icon: Armchair },
  { label: "Cycles & Transport", key: "Cycles", icon: Bike },
  { label: "Furniture & Decor", key: "Furniture", icon: Sofa },
  { label: "Lab & Stationery", key: "Stationery", icon: FlaskConical },
];

export function normalizeCategoryKey(category?: string): string {
  const raw = (category || "").trim();
  if (!raw) return "";
  const match = CATEGORY_ITEMS.find(
    (item) => item.key.toLowerCase() === raw.toLowerCase()
  );
  return match ? match.key : raw;
}

export const CONDITION_OPTIONS = [
  { label: "All Conditions", value: undefined },
  { label: "Brand New", value: "NEW" as const },
  { label: "Like New", value: "LIKE_NEW" as const },
  { label: "Good", value: "GOOD" as const },
  { label: "Fair", value: "FAIR" as const },
];

export const PRICE_PRESETS = [
  { label: "Under ₹500", min: "", max: "500" },
  { label: "₹500 - ₹2,000", min: "500", max: "2000" },
  { label: "₹2,000 - ₹5,000", min: "2000", max: "5000" },
  { label: "₹5,000+", min: "5000", max: "" },
];
