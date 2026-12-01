/* eslint-disable @next/next/no-img-element */
"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Check,
  Move,
  Loader2,
  Maximize2,
  Minimize2,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";

const DEFAULT_STAGE_WIDTH = 300;
const DEFAULT_STAGE_HEIGHT = 225; // Exact 4:3 ratio matching ListingCard and ListingGallery
const OUTPUT_WIDTH = 1200;
const OUTPUT_HEIGHT = 900;
const MAX_ZOOM = 3;
const KEYBOARD_NUDGE_PX = 12;

const MIME_TO_EXT: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

export type FrameBackgroundMode = "white" | "blur" | "dark";

export interface ListingImageCropModalProps {
  file: File;
  queueIndex?: number;
  queueTotal?: number;
  onCancel: () => void;
  onConfirm: (framedFile: File) => void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function getDistance(
  p1: { x: number; y: number },
  p2: { x: number; y: number }
): number {
  return Math.hypot(p2.x - p1.x, p2.y - p1.y);
}

export function ListingImageCropModal({
  file,
  queueIndex,
  queueTotal,
  onCancel,
  onConfirm,
}: ListingImageCropModalProps) {
  const [loadedImage, setLoadedImage] = React.useState<{ file: File; url: string } | null>(null);
  const [naturalSize, setNaturalSize] = React.useState<{ width: number; height: number } | null>(null);
  const [stageSize, setStageSize] = React.useState<{ width: number; height: number }>({
    width: DEFAULT_STAGE_WIDTH,
    height: DEFAULT_STAGE_HEIGHT,
  });
  const [zoom, setZoom] = React.useState(1);
  const [offset, setOffset] = React.useState({ x: 0, y: 0 });
  const [bgMode, setBgMode] = React.useState<FrameBackgroundMode>("white");
  const [isDragging, setIsDragging] = React.useState(false);
  const [isExporting, setIsExporting] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const isClient = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const backdropRef = React.useRef<HTMLDivElement | null>(null);
  const dialogRef = React.useRef<HTMLDivElement | null>(null);
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const imgRef = React.useRef<HTMLImageElement | null>(null);

  const activePointersRef = React.useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = React.useRef<{ distance: number; zoom: number } | null>(null);
  const dragStartRef = React.useRef<{
    pointerX: number;
    pointerY: number;
    startOffsetX: number;
    startOffsetY: number;
  } | null>(null);
  const zoomRef = React.useRef(zoom);
  const naturalSizeRef = React.useRef(naturalSize);

  React.useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  React.useEffect(() => {
    naturalSizeRef.current = naturalSize;
  }, [naturalSize]);

  // StrictMode-safe async file reading via FileReader
  React.useEffect(() => {
    let cancelled = false;
    const reader = new FileReader();

    reader.onload = () => {
      if (!cancelled && typeof reader.result === "string") {
        setLoadedImage({ file, url: reader.result });
      }
    };

    reader.onerror = () => {
      if (!cancelled) {
        setLoadError("Could not load the selected image.");
      }
    };

    reader.readAsDataURL(file);

    return () => {
      cancelled = true;
      reader.abort();
    };
  }, [file]);

  const imageSrc = loadedImage?.file === file ? loadedImage.url : null;

  // Measure responsive 4:3 stage size across mobile/tablet/desktop viewports and reclamp offset
  React.useEffect(() => {
    if (!isClient || !stageRef.current) return;
    const node = stageRef.current;

    const updateSize = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
        const nat = naturalSizeRef.current;
        if (nat) {
          const cover = Math.max(rect.width / nat.width, rect.height / nat.height);
          const scale = cover * zoomRef.current;
          const maxX = Math.abs(nat.width * scale - rect.width) / 2;
          const maxY = Math.abs(nat.height * scale - rect.height) / 2;
          setOffset((prev) => ({
            x: clamp(prev.x, -maxX, maxX),
            y: clamp(prev.y, -maxY, maxY),
          }));
        }
      }
    };

    const rafId = requestAnimationFrame(updateSize);

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => updateSize());
      observer.observe(node);
      return () => {
        cancelAnimationFrame(rafId);
        observer.disconnect();
      };
    }

    window.addEventListener("resize", updateSize);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updateSize);
    };
  }, [isClient, loadError]);

  // Move focus into dialog, lock scroll, mark background inert, and restore on close
  React.useEffect(() => {
    if (!isClient) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const portalNode = backdropRef.current;
    const madeInert: HTMLElement[] = [];
    Array.from(document.body.children).forEach((child) => {
      if (child !== portalNode && child instanceof HTMLElement && !child.inert) {
        child.inert = true;
        madeInert.push(child);
      }
    });

    dialogRef.current?.focus();

    return () => {
      document.body.style.overflow = originalOverflow;
      madeInert.forEach((el) => {
        el.inert = false;
      });
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [isClient]);

  // Escape & Tab focus trapping
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isExporting) {
        e.preventDefault();
        onCancel();
        return;
      }

      if (e.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"]):not([disabled])'
          )
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);

        if (focusable.length === 0) {
          e.preventDefault();
          dialogRef.current.focus();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (!active || !dialogRef.current.contains(active) || active === dialogRef.current) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
          return;
        }

        if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isExporting, onCancel]);

  const { coverScale, fitZoom, minZoom } = React.useMemo(() => {
    if (!naturalSize) {
      return { coverScale: 1, fitZoom: 1, minZoom: 0.5 };
    }
    const cover = Math.max(
      stageSize.width / naturalSize.width,
      stageSize.height / naturalSize.height
    );
    const contain = Math.min(
      stageSize.width / naturalSize.width,
      stageSize.height / naturalSize.height
    );
    const fitRatio = contain / cover;
    const minimumZoom = Math.max(0.2, Number((fitRatio * 0.75).toFixed(2)));
    return {
      coverScale: cover,
      fitZoom: Number(fitRatio.toFixed(3)),
      minZoom: Math.min(minimumZoom, 0.85),
    };
  }, [naturalSize, stageSize.width, stageSize.height]);

  const effectiveScale = coverScale * zoom;

  const clampOffset = React.useCallback(
    (nextX: number, nextY: number, nextZoom: number) => {
      if (!naturalSize) return { x: 0, y: 0 };
      const scale = coverScale * nextZoom;
      const renderedWidth = naturalSize.width * scale;
      const renderedHeight = naturalSize.height * scale;
      const maxX = Math.abs(renderedWidth - stageSize.width) / 2;
      const maxY = Math.abs(renderedHeight - stageSize.height) / 2;
      return {
        x: clamp(nextX, -maxX, maxX),
        y: clamp(nextY, -maxY, maxY),
      };
    },
    [coverScale, naturalSize, stageSize.width, stageSize.height]
  );

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const el = e.currentTarget;
    if (el.naturalWidth > 0 && el.naturalHeight > 0) {
      const size = { width: el.naturalWidth, height: el.naturalHeight };
      setNaturalSize(size);
      const cover = Math.max(stageSize.width / size.width, stageSize.height / size.height);
      const contain = Math.min(stageSize.width / size.width, stageSize.height / size.height);
      // Default to "Fit Entire Item" so tall/wide products start completely inside the 4:3 frame
      setZoom(Number((contain / cover).toFixed(3)));
      setOffset({ x: 0, y: 0 });
    } else {
      setLoadError("Invalid image dimensions.");
    }
  };

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = clamp(nextZoom, minZoom, MAX_ZOOM);
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!naturalSize || isExporting) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const [p1, p2] = Array.from(activePointersRef.current.values());
      pinchStartRef.current = {
        distance: Math.max(getDistance(p1, p2), 1),
        zoom,
      };
      dragStartRef.current = null;
      setIsDragging(true);
    } else if (activePointersRef.current.size === 1) {
      pinchStartRef.current = null;
      setIsDragging(true);
      dragStartRef.current = {
        pointerX: e.clientX,
        pointerY: e.clientY,
        startOffsetX: offset.x,
        startOffsetY: offset.y,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const [p1, p2] = Array.from(activePointersRef.current.values());
      const dist = getDistance(p1, p2);
      const nextZoom = pinchStartRef.current.zoom * (dist / pinchStartRef.current.distance);
      handleZoomChange(nextZoom);
      return;
    }

    if (activePointersRef.current.size === 1 && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.pointerX;
      const dy = e.clientY - dragStartRef.current.pointerY;
      setOffset(
        clampOffset(
          dragStartRef.current.startOffsetX + dx,
          dragStartRef.current.startOffsetY + dy,
          zoom
        )
      );
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    activePointersRef.current.delete(e.pointerId);
    pinchStartRef.current = null;

    if (activePointersRef.current.size === 1) {
      const [remaining] = Array.from(activePointersRef.current.values());
      dragStartRef.current = {
        pointerX: remaining.x,
        pointerY: remaining.y,
        startOffsetX: offset.x,
        startOffsetY: offset.y,
      };
      setIsDragging(true);
    } else {
      setIsDragging(false);
      dragStartRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!naturalSize || isExporting) return;
    e.preventDefault();
    const delta = -e.deltaY * 0.002;
    handleZoomChange(zoom + delta);
  };

  const nudgeOffset = (dx: number, dy: number) => {
    if (!naturalSize || isExporting) return;
    setOffset((prev) => clampOffset(prev.x + dx, prev.y + dy, zoom));
  };

  const handleStageKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!naturalSize || isExporting) return;
    const step = e.shiftKey ? KEYBOARD_NUDGE_PX * 2 : KEYBOARD_NUDGE_PX;

    switch (e.key) {
      case "ArrowLeft":
        e.preventDefault();
        nudgeOffset(-step, 0);
        break;
      case "ArrowRight":
        e.preventDefault();
        nudgeOffset(step, 0);
        break;
      case "ArrowUp":
        e.preventDefault();
        nudgeOffset(0, -step);
        break;
      case "ArrowDown":
        e.preventDefault();
        nudgeOffset(0, step);
        break;
      case "+":
      case "=":
        e.preventDefault();
        handleZoomChange(zoom + 0.12);
        break;
      case "-":
      case "_":
        e.preventDefault();
        handleZoomChange(zoom - 0.12);
        break;
    }
  };

  const handleFitWholeItem = () => {
    if (!naturalSize) return;
    setZoom(fitZoom);
    setOffset({ x: 0, y: 0 });
  };

  const handleFillFrame = () => {
    if (!naturalSize) return;
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleConfirmFrame = async () => {
    const img = imgRef.current;
    if (!img || !naturalSize || isExporting) return;

    try {
      setIsExporting(true);
      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT_WIDTH;
      canvas.height = OUTPUT_HEIGHT;
      const ctx = canvas.getContext("2d");

      if (!ctx) {
        throw new Error("Could not initialize image framing canvas");
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      // 1. Paint background fill for zoomed-out margins
      if (bgMode === "dark") {
        ctx.fillStyle = "#18181b";
        ctx.fillRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
      } else if (bgMode === "blur") {
        ctx.fillStyle = "#f4f4f5";
        ctx.fillRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
        const outCoverScale = Math.max(
          OUTPUT_WIDTH / naturalSize.width,
          OUTPUT_HEIGHT / naturalSize.height
        );
        const bgW = naturalSize.width * outCoverScale * 1.08;
        const bgH = naturalSize.height * outCoverScale * 1.08;
        const bgX = (OUTPUT_WIDTH - bgW) / 2;
        const bgY = (OUTPUT_HEIGHT - bgH) / 2;

        ctx.save();
        if ("filter" in ctx) {
          ctx.filter = "blur(28px) brightness(0.95)";
        }
        ctx.drawImage(img, bgX, bgY, bgW, bgH);
        ctx.restore();

        // Subtle neutral wash so blurred background doesn't compete with the product
        ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
        ctx.fillRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
      } else {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
      }

      // 2. Draw framed foreground image at exact 1:1 stage proportions
      const scaleRatioX = OUTPUT_WIDTH / stageSize.width;
      const scaleRatioY = OUTPUT_HEIGHT / stageSize.height;
      const renderedW = naturalSize.width * effectiveScale;
      const renderedH = naturalSize.height * effectiveScale;
      const dxStage = (stageSize.width - renderedW) / 2 + offset.x;
      const dyStage = (stageSize.height - renderedH) / 2 + offset.y;

      ctx.drawImage(
        img,
        dxStage * scaleRatioX,
        dyStage * scaleRatioY,
        renderedW * scaleRatioX,
        renderedH * scaleRatioY
      );

      const requestedType = file.type === "image/png" ? "image/png" : "image/webp";

      const initialBlob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, requestedType, 0.9);
      });

      // If WebP encoding isn't supported and canvas fell back to PNG (or null), retry JPEG
      const finalBlob =
        initialBlob && (requestedType === "image/png" || initialBlob.type === requestedType)
          ? initialBlob
          : (await new Promise<Blob | null>((resolve) => {
              canvas.toBlob(resolve, "image/jpeg", 0.9);
            })) || initialBlob;

      if (!finalBlob) {
        throw new Error("Failed to export framed listing photo");
      }

      const finalExt = MIME_TO_EXT[finalBlob.type] ?? "png";
      const baseName = file.name.replace(/\.[^.]+$/, "") || "listing-photo";
      const framedFile = new File([finalBlob], `${baseName}-framed.${finalExt}`, {
        type: finalBlob.type,
        lastModified: Date.now(),
      });

      setIsExporting(false);
      onConfirm(framedFile);
    } catch (err) {
      console.error("Listing photo framing failed:", err);
      setLoadError("Could not process this image. Please try another photo.");
      setIsExporting(false);
    }
  };

  if (!isClient) return null;

  const hasQueue = typeof queueIndex === "number" && typeof queueTotal === "number" && queueTotal > 1;
  const showsMargins =
    naturalSize !== null &&
    (naturalSize.width * effectiveScale < stageSize.width - 1 ||
      naturalSize.height * effectiveScale < stageSize.height - 1);

  return createPortal(
    <div
      ref={backdropRef}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isExporting) onCancel();
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-charcoal-950/75 backdrop-blur-xs p-2.5 sm:p-4 animate-in fade-in duration-150"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="listing-crop-title"
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-2xl sm:rounded-3xl bg-white border border-charcoal-200/80 shadow-2xl overflow-hidden outline-none"
      >
        {/* Header */}
        <div className="shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-charcoal-100 flex items-start sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3
                id="listing-crop-title"
                className="text-sm sm:text-base font-bold text-charcoal-900 font-jakarta"
              >
                Frame Listing Photo
              </h3>
              {hasQueue && (
                <span className="px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200 text-[10px] font-bold">
                  {queueIndex! + 1} of {queueTotal}
                </span>
              )}
            </div>
            <p className="text-[11px] sm:text-xs text-charcoal-500 mt-0.5">
              Zoom out to fit the whole item, or zoom in and drag to center it.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isExporting}
            aria-label="Cancel photo framing"
            className="p-2 -mr-1 rounded-xl text-charcoal-400 hover:text-charcoal-700 hover:bg-charcoal-100 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Interactive 4:3 Framing Stage */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 flex flex-col items-center gap-3 sm:gap-3.5 bg-charcoal-50/70">
          {loadError ? (
            <div className="w-full max-w-[360px] aspect-[4/3] rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center p-6 text-center text-xs font-medium text-red-700">
              {loadError}
            </div>
          ) : (
            <div
              ref={stageRef}
              tabIndex={0}
              role="application"
              aria-label="Image framing canvas. Use arrow keys to move the image and plus or minus keys to zoom."
              onKeyDown={handleStageKeyDown}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              style={{ touchAction: "none" }}
              className={`relative w-full max-w-[360px] aspect-[4/3] rounded-2xl overflow-hidden select-none cursor-grab active:cursor-grabbing border border-charcoal-200 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                bgMode === "dark" ? "bg-charcoal-900" : "bg-white"
              }`}
            >
              {/* Soft blur preview layer when bgMode === "blur" */}
              {imageSrc && bgMode === "blur" && (
                <>
                  <img
                    src={imageSrc}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-90"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-white/25" />
                </>
              )}

              {/* Foreground Product Image */}
              {imageSrc && (
                <img
                  ref={imgRef}
                  src={imageSrc}
                  alt="Listing photo framing preview"
                  draggable={false}
                  onLoad={handleImageLoad}
                  onError={() => setLoadError("Could not load the selected image.")}
                  style={
                    naturalSize
                      ? {
                          position: "absolute",
                          left: "50%",
                          top: "50%",
                          width: naturalSize.width * effectiveScale,
                          height: naturalSize.height * effectiveScale,
                          maxWidth: "none",
                          maxHeight: "none",
                          transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                        }
                      : { opacity: 0 }
                  }
                />
              )}

              {!naturalSize && !loadError && (
                <div className="absolute inset-0 flex items-center justify-center text-charcoal-400">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </div>
              )}

              {/* Subtle 4:3 alignment grid visible while dragging */}
              <div
                className={`pointer-events-none absolute inset-0 transition-opacity duration-150 ${
                  isDragging ? "opacity-55" : "opacity-0"
                }`}
              >
                <div className="absolute inset-y-0 left-1/3 w-px bg-brand-500/60" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-brand-500/60" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-brand-500/60" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-brand-500/60" />
              </div>

              {/* Card Aspect Label + Drag Hint */}
              <div className="pointer-events-none absolute top-2 left-2 px-2 py-0.5 rounded-md bg-charcoal-900/70 text-white text-[10px] font-semibold backdrop-blur-xs">
                4:3 Card Preview
              </div>
              <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-charcoal-900/65 text-white text-[10px] font-medium backdrop-blur-xs">
                <Move className="w-3 h-3 shrink-0" />
                <span className="sm:hidden">Drag or pinch to frame</span>
                <span className="hidden sm:inline">Drag &amp; scroll to frame</span>
              </div>
            </div>
          )}

          {/* Zoom Slider */}
          <div className="w-full max-w-[360px] flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => handleZoomChange(zoom - 0.12)}
              disabled={!naturalSize || zoom <= minZoom || isExporting}
              aria-label="Zoom out"
              className="min-w-[36px] min-h-[36px] sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-lg text-charcoal-600 hover:bg-charcoal-200/70 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <ZoomOut className="w-4 h-4" />
            </button>

            <input
              type="range"
              aria-label="Zoom listing photo"
              min={minZoom}
              max={MAX_ZOOM}
              step={0.01}
              value={zoom}
              disabled={!naturalSize || isExporting}
              onChange={(e) => handleZoomChange(Number(e.target.value))}
              className="flex-1 h-6 accent-brand-500 cursor-pointer"
            />

            <button
              type="button"
              onClick={() => handleZoomChange(zoom + 0.12)}
              disabled={!naturalSize || zoom >= MAX_ZOOM || isExporting}
              aria-label="Zoom in"
              className="min-w-[36px] min-h-[36px] sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-lg text-charcoal-600 hover:bg-charcoal-200/70 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <ZoomIn className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleFitWholeItem}
              disabled={!naturalSize || isExporting}
              title="Reset framing"
              aria-label="Reset zoom and position"
              className="min-w-[36px] min-h-[36px] sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-lg text-charcoal-500 hover:text-charcoal-800 hover:bg-charcoal-200/70 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          {/* Quick Fit Presets + Background Fill Selector */}
          <div className="w-full max-w-[360px] flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleFitWholeItem}
                disabled={!naturalSize || isExporting}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-40 ${
                  Math.abs(zoom - fitZoom) < 0.03
                    ? "bg-brand-50 text-brand-700 border-brand-200"
                    : "bg-white text-charcoal-700 border-charcoal-200 hover:bg-charcoal-100"
                }`}
              >
                <Minimize2 className="w-3 h-3" />
                <span>Fit Item</span>
              </button>
              <button
                type="button"
                onClick={handleFillFrame}
                disabled={!naturalSize || isExporting}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-40 ${
                  Math.abs(zoom - 1) < 0.03
                    ? "bg-brand-50 text-brand-700 border-brand-200"
                    : "bg-white text-charcoal-700 border-charcoal-200 hover:bg-charcoal-100"
                }`}
              >
                <Maximize2 className="w-3 h-3" />
                <span>Fill 4:3</span>
              </button>
            </div>

            {/* Background Fill when Zoomed Out */}
            <div
              className={`flex items-center gap-1 bg-white p-0.5 rounded-lg border border-charcoal-200 transition-opacity ${
                showsMargins ? "opacity-100" : "opacity-50"
              }`}
              title="Padding background when zoomed out"
            >
              {(
                [
                  { id: "white", label: "White" },
                  { id: "blur", label: "Blur" },
                  { id: "dark", label: "Dark" },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  disabled={!naturalSize || isExporting}
                  onClick={() => setBgMode(option.id)}
                  className={`px-2 py-1 sm:py-0.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                    bgMode === option.id
                      ? "bg-charcoal-900 text-white"
                      : "text-charcoal-600 hover:text-charcoal-900"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {/* Keyboard-accessible directional positioning controls */}
          <div className="w-full max-w-[360px] flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] font-medium text-charcoal-500">
              Position in frame
            </span>
            <div className="flex items-center gap-1" role="group" aria-label="Move image in frame">
              <button
                type="button"
                onClick={() => nudgeOffset(-KEYBOARD_NUDGE_PX, 0)}
                disabled={!naturalSize || isExporting}
                aria-label="Move image left"
                title="Move left"
                className="min-w-[32px] min-h-[32px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center rounded-lg bg-white border border-charcoal-200 text-charcoal-700 hover:bg-charcoal-100 disabled:opacity-40 cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => nudgeOffset(0, -KEYBOARD_NUDGE_PX)}
                disabled={!naturalSize || isExporting}
                aria-label="Move image up"
                title="Move up"
                className="min-w-[32px] min-h-[32px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center rounded-lg bg-white border border-charcoal-200 text-charcoal-700 hover:bg-charcoal-100 disabled:opacity-40 cursor-pointer transition-colors"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => nudgeOffset(0, KEYBOARD_NUDGE_PX)}
                disabled={!naturalSize || isExporting}
                aria-label="Move image down"
                title="Move down"
                className="min-w-[32px] min-h-[32px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center rounded-lg bg-white border border-charcoal-200 text-charcoal-700 hover:bg-charcoal-100 disabled:opacity-40 cursor-pointer transition-colors"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => nudgeOffset(KEYBOARD_NUDGE_PX, 0)}
                disabled={!naturalSize || isExporting}
                aria-label="Move image right"
                title="Move right"
                className="min-w-[32px] min-h-[32px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center rounded-lg bg-white border border-charcoal-200 text-charcoal-700 hover:bg-charcoal-100 disabled:opacity-40 cursor-pointer transition-colors"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="shrink-0 px-4 sm:px-5 py-3 sm:py-3.5 border-t border-charcoal-100 flex items-center justify-end gap-2.5 bg-white">
          <button
            type="button"
            onClick={onCancel}
            disabled={isExporting}
            className="flex-1 sm:flex-none inline-flex items-center justify-center px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold text-charcoal-700 bg-charcoal-100 hover:bg-charcoal-200 transition-colors cursor-pointer disabled:opacity-50"
          >
            {hasQueue ? "Skip Photo" : "Cancel"}
          </button>
          <button
            type="button"
            onClick={handleConfirmFrame}
            disabled={!naturalSize || !!loadError || isExporting}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold text-white bg-brand-500 hover:bg-brand-600 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Framing...</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>
                  {hasQueue && queueIndex! < queueTotal! - 1
                    ? "Apply & Next"
                    : "Apply Frame"}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
