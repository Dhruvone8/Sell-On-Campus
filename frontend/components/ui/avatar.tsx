"use client";

import * as React from "react";
import { cn, getInitials } from "@/lib/utils";
import { transformCloudinaryImage } from "@/lib/constants";

export interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  src?: string | null;
  name?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
}

export function Avatar({
  src,
  name,
  size = "md",
  className,
  ...props
}: AvatarProps) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);

  const sizes = {
    sm: "h-7 w-7 text-xs",
    md: "h-9 w-9 text-sm",
    lg: "h-12 w-12 text-base font-semibold",
    xl: "h-16 w-16 text-lg font-bold",
  };

  const hasImage = Boolean(src) && failedSrc !== src;

  return (
    <div
      className={cn(
        "relative inline-flex items-center justify-center shrink-0 rounded-full overflow-hidden select-none",
        "bg-charcoal-100 text-charcoal-700 ring-1 ring-charcoal-200/80 font-semibold",
        sizes[size],
        className
      )}
      {...props}
    >
      {hasImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src ? transformCloudinaryImage(src, { width: 160, height: 160, crop: "fill", gravity: "face" }) : undefined}
          alt={name || "User Avatar"}
          onError={() => setFailedSrc(src ?? null)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{getInitials(name)}</span>
      )}
    </div>
  );
}
