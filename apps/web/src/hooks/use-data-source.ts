"use client";

import { useDemoMode } from "@/features/demo/demo-mode";
import { sourceFor, type DataSource } from "@/lib/data/source";

export function useDataSource(): DataSource {
  return sourceFor(useDemoMode().enabled);
}
