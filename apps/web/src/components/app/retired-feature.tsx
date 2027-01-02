import { PortalPage } from "@/components/app/page";

/** Old bookmarks remain valid without loading a disabled editor or querying its data. */
export function RetiredFeature({ title }: { title: string }) {
  return <PortalPage title={title}><p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">This feature is no longer available. Existing records have been retained.</p></PortalPage>;
}
