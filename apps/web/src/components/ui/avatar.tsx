"use client";

import { Avatar as AvatarPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { initials } from "@/lib/utils/format";
import { cn } from "@/lib/utils";

export function AvatarRoot({ className, ...props }: ComponentProps<typeof AvatarPrimitive.Root>) {
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      className={cn("relative flex size-8 shrink-0 overflow-hidden rounded-full", className)}
      {...props}
    />
  );
}

export function AvatarImage({ className, ...props }: ComponentProps<typeof AvatarPrimitive.Image>) {
  return (
    <AvatarPrimitive.Image
      className={cn("aspect-square size-full object-cover", className)}
      {...props}
    />
  );
}

export function AvatarFallback({
  className,
  ...props
}: ComponentProps<typeof AvatarPrimitive.Fallback>) {
  return (
    <AvatarPrimitive.Fallback
      className={cn(
        "flex size-full items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-soft-foreground",
        className,
      )}
      {...props}
    />
  );
}

/** Composed avatar with initials fallback. */
export function Avatar({
  name,
  src,
  className,
  fallbackClassName,
}: {
  name: string;
  src?: string;
  className?: string;
  fallbackClassName?: string;
}) {
  return (
    <AvatarRoot className={className}>
      {src ? <AvatarImage src={src} alt="" /> : null}
      <AvatarFallback className={fallbackClassName} aria-hidden="true">
        {initials(name)}
      </AvatarFallback>
    </AvatarRoot>
  );
}
