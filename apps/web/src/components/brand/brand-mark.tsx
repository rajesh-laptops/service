import { cn } from "@/lib/utils";

/**
 * Rajesh Laptop Repairs logo (the full brand image, unchanged) on a white tile.
 * Used in the website header/footer, the admin/staff/dealer sidebar and sign-in screens.
 */
export function BrandMark({ className, size = 40 }: { className?: string; size?: number }) {
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white shadow-[0_4px_14px_-6px_rgb(11_46_131/0.45)] ring-1 ring-[#0B2E83]/12 transition-transform duration-200 group-hover:scale-[1.04]",
        className,
      )}
      style={{ width: size, height: size }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static brand image, no optimisation needed */}
      <img src="/brand/mark.webp" alt="" width={size} height={size} className="pointer-events-none size-full object-contain select-none" draggable={false} />
    </span>
  );
}

/** Two-tone wordmark matching the logo: navy "Rajesh", orange "Laptop Repairs". */
export function BrandWordmark({ inverted = false, className }: { inverted?: boolean; className?: string }) {
  return (
    <span className={cn("truncate font-extrabold tracking-tight", className)}>
      <span className={inverted ? "text-white" : "text-[#0B2E83] dark:text-white"}>Rajesh</span>{" "}
      <span className="text-[#F47721]">Laptop Repairs</span>
    </span>
  );
}
