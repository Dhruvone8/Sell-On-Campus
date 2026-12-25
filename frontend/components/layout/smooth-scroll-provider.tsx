"use client";

import { useCallback, useMemo, useRef } from "react";
import type { LenisOptions } from "lenis";
import { ReactLenis, type LenisRef } from "lenis/react";

const PINCH_ZOOM_SCALE_THRESHOLD = 1.01;

/**
 * SmoothScrollProvider — wraps the application with Lenis smooth scrolling.
 *
 * Uses `<ReactLenis root>` which applies to the `<html>` scroll container
 * and makes the Lenis instance globally accessible via `useLenis()` from
 * any component.
 *
 * Configuration rationale:
 * - `autoRaf: true` — Lenis manages its own rAF loop (no GSAP dependency)
 * - `lerp: 0.1` — responsive interpolation for desktop mousewheel/trackpad
 * - `duration: 1.2` — smooth scroll duration
 * - `smoothWheel: true` — smooths mouse-wheel events on desktop & responsive desktop viewports
 * - `syncTouch: false` — lets mobile browsers handle touch scrolling, momentum, and
 *   on-screen keyboard / input focus scrolling natively so focused fields don't snap back up
 * - `autoToggle: true` — automatically stops/starts Lenis when the page is hidden or visible
 * - `anchors: true` — smooth anchor-link navigation (#id jumps)
 * - `allowNestedScroll: true` — allows inner scrollable elements (modals, dropdowns, chat panels) to scroll normally
 * - `virtualScroll` — bypasses Lenis during mobile multi-touch pinch-zoom gestures and while
 *   the visual viewport is zoomed in so native browser zoom and panning work unimpeded
 */
export function SmoothScrollProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const lenisRef = useRef<LenisRef>(null);
  const isMultiTouchRef = useRef(false);

  const handleVirtualScroll = useCallback<NonNullable<LenisOptions["virtualScroll"]>>(
    ({ event }) => {
      if (!("touches" in event)) {
        return true;
      }

      const touchCount = event.touches.length;

      // A single-finger touchstart guarantees any previous multi-touch session ended
      // (even if the browser cancelled the prior touch sequence via touchcancel).
      if (event.type === "touchstart" && touchCount === 1) {
        isMultiTouchRef.current = false;
      }

      // Let the browser handle multi-touch gestures (pinch-to-zoom) natively.
      if (touchCount > 1) {
        if (!isMultiTouchRef.current) {
          isMultiTouchRef.current = true;
          const lenis = lenisRef.current?.lenis;
          if (lenis?.isScrolling === "smooth") {
            lenis.scrollTo(window.scrollY, { immediate: true, force: true });
          }
        }
        return false;
      }

      // Keep ignoring the gesture until all fingers lift so lifting one finger
      // slightly before the other doesn't trigger a sudden scroll jump.
      if (isMultiTouchRef.current) {
        if (touchCount === 0 && event.type === "touchend") {
          isMultiTouchRef.current = false;
        }
        return false;
      }

      // While zoomed in, let the browser pan the visual viewport and pinch-out natively.
      const viewportScale = window.visualViewport?.scale ?? 1;
      if (viewportScale > PINCH_ZOOM_SCALE_THRESHOLD) {
        return false;
      }

      return true;
    },
    []
  );

  const options = useMemo<LenisOptions>(
    () => ({
      autoRaf: true,
      lerp: 0.1,
      duration: 1.2,
      smoothWheel: true,
      syncTouch: false,
      autoToggle: true,
      anchors: true,
      allowNestedScroll: true,
      virtualScroll: handleVirtualScroll,
    }),
    [handleVirtualScroll]
  );

  return (
    <ReactLenis ref={lenisRef} root options={options}>
      {children}
    </ReactLenis>
  );
}
