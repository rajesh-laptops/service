import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type Variant = "page" | "table" | "cards" | "panel";

/** Shape-matched loading placeholders so layouts don't jump when data arrives. */
export function LoadingSkeleton({
  variant = "panel",
  rows = 5,
  className,
  label = "Loading",
}: {
  variant?: Variant;
  rows?: number;
  className?: string;
  label?: string;
}) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={cn("w-full", className)}>
      <span className="sr-only">{label}</span>
      {variant === "page" ? (
        <div className="space-y-6">
          <div className="space-y-2">
            <Skeleton className="h-7 w-56" />
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-28 rounded-lg" />
            ))}
          </div>
          <Skeleton className="h-72 rounded-lg" />
        </div>
      ) : null}
      {variant === "table" ? (
        <div className="overflow-hidden rounded-lg border border-border">
          <Skeleton className="h-10 rounded-none" />
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="flex items-center gap-4 border-t border-border px-4 py-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      ) : null}
      {variant === "cards" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: rows }, (_, i) => (
            <Skeleton key={i} className="h-36 rounded-lg" />
          ))}
        </div>
      ) : null}
      {variant === "panel" ? (
        <div className="space-y-3">
          {Array.from({ length: rows }, (_, i) => (
            <Skeleton key={i} className="h-4" style={{ width: `${90 - i * 12}%` }} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
