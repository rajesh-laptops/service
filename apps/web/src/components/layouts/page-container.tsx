import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Consistent responsive page width, spacing, and subtle entrance transition for portal screens. */
export function PageContainer({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "animate-page-enter mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8",
        className,
      )}
      {...props}
    />
  );
}
