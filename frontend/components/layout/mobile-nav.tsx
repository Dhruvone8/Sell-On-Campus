"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { Home, ShoppingBag, Plus, MessageSquare, User } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useInboxStore } from "@/lib/stores/inbox.store";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

const PILL_SPRING = {
  type: "spring",
  stiffness: 500,
  damping: 38,
  mass: 0.8,
} as const;

export function MobileNav() {
  const pathname = usePathname();
  const shouldReduceMotion = useReducedMotion();
  const { user, isAuthenticated } = useAuth();
  const unreadMessagesCount = useInboxStore((s) => s.unreadMessagesCount);
  const selectedConversationId = useInboxStore((s) => s.selectedConversationId);

  const [pendingNav, setPendingNav] = React.useState<{
    href: string;
    fromPathname: string;
  } | null>(null);

  React.useEffect(() => {
    if (!pendingNav) return;
    const timer = window.setTimeout(() => {
      setPendingNav(null);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [pendingNav]);

  // When a 1-on-1 conversation is open on mobile, hide the global floating tab bar
  if (pathname.startsWith("/conversations") && selectedConversationId) {
    return null;
  }

  const effectivePath =
    pendingNav && pendingNav.fromPathname === pathname
      ? pendingNav.href
      : pathname;

  const isBrowseActive =
    effectivePath === "/listings" ||
    (effectivePath.startsWith("/listings/") &&
      effectivePath !== "/listings/create" &&
      !effectivePath.endsWith("/edit"));

  const navItems = [
    {
      label: "Home",
      href: "/",
      icon: Home,
      isActive: effectivePath === "/",
    },
    {
      label: "Browse",
      href: "/listings",
      icon: ShoppingBag,
      isActive: isBrowseActive,
    },
    {
      label: "Sell",
      href: "/listings/create",
      icon: Plus,
      isSpecial: true,
      isActive: effectivePath === "/listings/create",
    },
    {
      label: "Messages",
      href: "/conversations",
      icon: MessageSquare,
      badge: unreadMessagesCount,
      isActive: effectivePath.startsWith("/conversations"),
    },
    {
      label: "Account",
      href: isAuthenticated ? "/profile" : "/login",
      icon: User,
      isAccount: true,
      isActive:
        effectivePath === "/profile" ||
        effectivePath === "/login" ||
        effectivePath === "/register",
    },
  ];

  // Show sliding pill for regular tabs (hide on center Sell CTA and secondary pages)
  const activeSlot = navItems.findIndex(
    (item) => item.isActive && !item.isSpecial
  );

  const handleTabTap = (href: string) => {
    if (href !== pathname) {
      setPendingNav({ href, fromPathname: pathname });
    }
  };

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed inset-x-0 bottom-[max(0.875rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-4 pointer-events-none"
    >
      <div className="pointer-events-auto w-full max-w-[336px] rounded-full bg-white/78 backdrop-blur-2xl backdrop-saturate-[1.6] border border-white/85 ring-1 ring-charcoal-900/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_10px_28px_-6px_rgba(15,19,28,0.16),0_2px_8px_-2px_rgba(15,19,28,0.06)] px-2 py-1.5">
        <div className="relative grid grid-cols-5 items-center">
          {/* GPU-composited sliding active pill (translateX only, zero layout thrash) */}
          <motion.div
            aria-hidden="true"
            initial={false}
            animate={{
              x: `${Math.max(activeSlot, 0) * 100}%`,
              opacity: activeSlot >= 0 ? 1 : 0,
              scale: activeSlot >= 0 ? 1 : 0.88,
            }}
            transition={
              shouldReduceMotion
                ? { duration: 0.1 }
                : {
                    x: PILL_SPRING,
                    opacity: { duration: 0.15 },
                    scale: { duration: 0.18 },
                  }
            }
            className="pointer-events-none absolute inset-y-0 left-0 z-0 w-1/5 px-0.5 will-change-transform"
          >
            <div className="h-full w-full rounded-full bg-brand-500/[0.11]" />
          </motion.div>

          {navItems.map((item) => {
            const Icon = item.icon;

            if (item.isSpecial) {
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={() => handleTabTap(item.href)}
                  aria-label="Sell an item"
                  aria-current={item.isActive ? "page" : undefined}
                  className="relative z-10 flex items-center justify-center h-11 rounded-full group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <div
                    className={cn(
                      "flex h-10 w-10 items-center justify-center rounded-full bg-brand-500 text-white shadow-[0_4px_12px_rgba(249,90,30,0.34)] transition-transform duration-150 group-active:scale-90 group-hover:bg-brand-600",
                      item.isActive && "bg-brand-600 scale-95"
                    )}
                  >
                    <Icon className="h-5 w-5 stroke-[2.5]" />
                  </div>
                  <span className="sr-only">{item.label}</span>
                </Link>
              );
            }

            return (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => handleTabTap(item.href)}
                aria-label={
                  item.badge && item.badge > 0
                    ? `${item.label} (${item.badge} unread)`
                    : item.label
                }
                aria-current={item.isActive ? "page" : undefined}
                className={cn(
                  "relative z-10 flex items-center justify-center h-11 rounded-full transition-[color,background-color,transform] duration-150 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500",
                  item.isActive
                    ? "text-brand-600"
                    : "text-charcoal-700 hover:text-charcoal-950 hover:bg-charcoal-900/[0.04]"
                )}
              >
                <div className="relative flex items-center justify-center">
                  {item.isAccount && isAuthenticated && user ? (
                    <Avatar
                      src={user.profileImageUrl}
                      name={user.name}
                      size="sm"
                      className={cn(
                        "h-6 w-6 text-[10px] transition-all",
                        item.isActive
                          ? "ring-2 ring-brand-500"
                          : "ring-1 ring-charcoal-900/10"
                      )}
                    />
                  ) : (
                    <Icon
                      className={cn(
                        "h-5 w-5 transition-transform",
                        item.isActive ? "stroke-[2.3]" : "stroke-[1.9]"
                      )}
                    />
                  )}

                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-500 px-1 text-[9px] font-bold text-white ring-2 ring-white shadow-xs">
                      {item.badge > 9 ? "9+" : item.badge}
                    </span>
                  )}
                </div>

                <span className="sr-only">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
