import { Skeleton } from "@/components/ui/skeleton";

/**
 * Instant placeholder while a work screen (admin, staff, dealer) loads on navigation, so taps
 * respond immediately instead of appearing frozen. Mirrors the common page layout: heading,
 * stat cards and a list.
 */
export function PortalLoading() {
  return (
    <div className="animate-page-enter mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6" role="status" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <div className="space-y-2">
        <Skeleton className="h-7 w-48 rounded-lg" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="stagger-children grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <div className="stagger-children space-y-2.5">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-14 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
