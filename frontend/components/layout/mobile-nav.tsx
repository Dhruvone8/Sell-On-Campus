"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, ShoppingBag, Plus, MessageSquare, User } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useInboxStore } from "@/lib/stores/inbox.store";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export function MobileNav() {
  const pathname = usePathname();
  const { user, isAuthenticated } = useAuth();
  const unreadMessagesCount = useInboxStore((s) => s.unreadMessagesCount);
  const selectedConversationId = useInboxStore((s) => s.selectedConversationId);

  // When a 1-on-1 conversation is open on mobile, hide the global floating tab bar
  if (pathname.startsWith("/conversations") && selectedConversationId) {
    return null;
  }

  const isBrowseActive =
    pathname === "/listings" ||
    (pathname.startsWith("/listings/") &&
      pathname !== "/listings/create" &&
      !pathname.endsWith("/edit"));

  const navItems = [
    {
      label: "Home",
      href: "/",
      icon: Home,
      isActive: pathname === "/",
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
      isActive: pathname === "/listings/create",
    },
    {
      label: "Messages",
      href: "/conversations",
      icon: MessageSquare,
      badge: unreadMessagesCount,
      isActive: pathname.startsWith("/conversations"),
    },
    {
      label: "Account",
      href: isAuthenticated ? "/profile" : "/login",
      icon: User,
      isAccount: true,
      isActive:
        pathname === "/profile" ||
        pathname === "/login" ||
        pathname === "/register",
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-4 pointer-events-none"
    >
      <div className="relative overflow-hidden pointer-events-auto w-full max-w-[356px] rounded-full bg-white/45 backdrop-blur-2xl backdrop-saturate-[1.8] border border-white/75 ring-1 ring-charcoal-900/[0.08] shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.95),inset_0_-1px_2px_rgba(15,19,28,0.06),0_14px_34px_-8px_rgba(15,19,28,0.22),0_4px_12px_-2px_rgba(15,19,28,0.08)] p-1.5">
        {/* Specular top liquid sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 top-0.5 h-1/2 rounded-full bg-gradient-to-b from-white/55 to-transparent"
        />
        <div className="relative flex items-center justify-between gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;

            if (item.isSpecial) {
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  aria-label="Sell an item"
                  aria-current={item.isActive ? "page" : undefined}
                  className="flex items-center justify-center h-11 flex-1 rounded-full group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <div
                    className={cn(
                      "flex h-10 w-10 items-center justify-center rounded-full bg-brand-500/90 backdrop-blur-md text-white ring-1 ring-white/45 shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.45),0_6px_18px_-2px_rgba(249,90,30,0.45)] transition-all duration-150 group-active:scale-90 group-hover:bg-brand-600",
                      item.isActive && "ring-2 ring-brand-200 bg-brand-600"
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
                aria-label={
                  item.badge && item.badge > 0
                    ? `${item.label} (${item.badge} unread)`
                    : item.label
                }
                aria-current={item.isActive ? "page" : undefined}
                className={cn(
                  "relative flex flex-col items-center justify-center h-11 flex-1 rounded-full transition-all duration-150 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500",
                  item.isActive
                    ? "bg-white/65 text-brand-600 ring-1 ring-white/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_2px_8px_-2px_rgba(15,19,28,0.12)]"
                    : "text-charcoal-700/90 hover:text-charcoal-950 hover:bg-white/35"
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
                          ? "ring-2 ring-brand-500 ring-offset-1 ring-offset-white"
                          : "ring-1 ring-charcoal-300"
                      )}
                    />
                  ) : (
                    <Icon
                      className={cn(
                        "h-5 w-5 transition-transform",
                        item.isActive && "stroke-[2.4]"
                      )}
                    />
                  )}

                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-500 px-1 text-[9px] font-bold text-white ring-2 ring-white shadow-xs">
                      {item.badge > 9 ? "9+" : item.badge}
                    </span>
                  )}
                </div>

                {item.isActive && (
                  <span
                    aria-hidden="true"
                    className="mt-0.5 h-1 w-1 rounded-full bg-brand-500"
                  />
                )}
                <span className="sr-only">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
