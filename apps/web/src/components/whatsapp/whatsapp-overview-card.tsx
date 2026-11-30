import type { LucideIcon } from "lucide-react";
import { StatCard, type StatTone } from "@/components/dashboard/stat-card";

/** Message metric card. Values come from the message log; zero until messaging is live. */
export function WhatsAppOverviewCard({
  label,
  value,
  icon,
  tone,
  hint,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  tone: StatTone;
  hint?: string;
}) {
  return <StatCard label={label} value={value} icon={icon} tone={tone} hint={hint} />;
}
