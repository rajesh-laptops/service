"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useState } from "react";

/**
 * Open a module's "create" panel when the page is visited with `?action=create`
 * (used by dashboard quick actions), and clear the parameter when it closes.
 */
export function useCreateAction(initialOpen: boolean) {
  const [open, setOpenState] = useState(initialOpen);
  const router = useRouter();
  const pathname = usePathname();
  const setOpen = useCallback(
    (next: boolean) => {
      setOpenState(next);
      if (!next && initialOpen) router.replace(pathname, { scroll: false });
    },
    [initialOpen, pathname, router],
  );
  return [open, setOpen] as const;
}
