"use client";

import type { DealerProfile, ProductEnquiryDoc } from "@lsc/shared-types";
import { dealerProductPublicationSchema, deleteDealerProductSchema, reviewDealerProductSchema } from "@lsc/validation";
import { orderBy, where } from "firebase/firestore";
import { ArrowLeftIcon, CheckIcon, EyeOffIcon, GlobeIcon, MessageSquareWarningIcon, Trash2Icon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLaptopPromoMessage } from "@/features/offers/offers";
import { PromoShareDialog } from "@/features/offers/promo-share";
import { WhatsAppGlyph } from "@/features/repairs/whatsapp";
import { ActionDialog } from "@/components/app/action-dialog";
import { PortalPage } from "@/components/app/page";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import { formatPhone } from "@/lib/utils/format";
import { EnquiryDetail, EnquiryList, ProductActions, ProductCollection, ProductHistoryCard, ProductPerformance, ProductSummary } from "./dealer";
import type { ProductRow } from "./shared";

function useAllProducts() {
  return useLiveCollection<ProductRow>("dealerProducts", [orderBy("updatedAt", "desc")], [], 500);
}

export function AdminLaptops() {
  const { t } = useI18n();
  const state = useAllProducts();
  const pending = (state.data ?? []).filter((p) => p.approvalStatus === "PENDING_APPROVAL").length;
  return (
    <PortalPage
      title={t("sales.admin.title")}
      description={t("sales.admin.description")}
      actions={
        <Button asChild variant={pending ? "accent" : "outline"}>
          <Link href="/admin/laptops/pending">{t("sales.admin.viewPending", { count: pending })}</Link>
        </Button>
      }
    >
      <ProductCollection state={state} portal="admin" />
    </PortalPage>
  );
}

export function AdminLaptopsPending() {
  const { t } = useI18n();
  const state = useLiveCollection<ProductRow>("dealerProducts", [where("approvalStatus", "==", "PENDING_APPROVAL"), orderBy("submittedAt", "asc")], [], 500);
  return (
    <PortalPage title={t("sales.admin.pendingTitle")} description={t("sales.admin.pendingDescription")}>
      <ProductCollection state={state} portal="admin" initialStatus="PENDING_APPROVAL" />
    </PortalPage>
  );
}

function PromoteLaptopButton({ p }: { p: ProductRow }) {
  const { t } = useI18n();
  const message = useLaptopPromoMessage();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className="press-effect bg-[#25D366] text-white hover:bg-[#1ebe5b]" onClick={() => setOpen(true)} data-testid="promote-listing">
        <WhatsAppGlyph className="size-4" /> {t("promo.promote")}
      </Button>
      {open ? <PromoShareDialog title={t("promo.promoteTitle")} subtitle={p.title} message={message(p as never)} progressKey={`laptop-${p.id}`} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function ReviewActions({ p }: { p: ProductRow }) {
  const { t } = useI18n();
  const router = useRouter();
  const reasonField = { name: "reason", label: t("sales.actions.reason"), type: "textarea" as const, required: true, description: t("sales.actions.reasonRejectHint") };
  return (
    <div className="flex flex-wrap gap-2">
      {p.approvalStatus === "PENDING_APPROVAL" ? (
        <>
          <ActionDialog command="reviewDealerProduct" schema={reviewDealerProductSchema} title={t("sales.actions.approveTitle")} triggerLabel={<><CheckIcon /> {t("sales.actions.approve")}</>} triggerVariant="default" triggerTestId="approve-listing" extra={{ productId: p.id, action: "approve" }} initial={{ publish: true }} fields={[{ name: "publish", label: t("sales.actions.publishNow"), type: "switch" }]} success={t("sales.actions.done")} />
          <ActionDialog command="reviewDealerProduct" schema={reviewDealerProductSchema} title={t("sales.actions.changesTitle")} triggerLabel={<><MessageSquareWarningIcon /> {t("sales.actions.requestChanges")}</>} triggerVariant="outline" extra={{ productId: p.id, action: "request_changes" }} fields={[reasonField]} success={t("sales.actions.done")} />
          <ActionDialog command="reviewDealerProduct" schema={reviewDealerProductSchema} title={t("sales.actions.rejectTitle")} triggerLabel={<><XIcon /> {t("sales.actions.reject")}</>} triggerVariant="destructive" triggerTestId="reject-listing" extra={{ productId: p.id, action: "reject" }} fields={[reasonField]} success={t("sales.actions.done")} />
        </>
      ) : null}
      {p.approvalStatus === "APPROVED" && p.publicationStatus === "unpublished" && p.availability !== "sold" ? (
        <ActionDialog command="setDealerProductPublication" schema={dealerProductPublicationSchema} title={t("sales.actions.publish")} triggerLabel={<><GlobeIcon /> {t("sales.actions.publish")}</>} triggerVariant="default" extra={{ productId: p.id, publish: true }} fields={[]} submitLabel={t("sales.actions.publish")} success={t("sales.actions.done")} />
      ) : null}
      {p.publicationStatus === "published" ? (
        <ActionDialog command="setDealerProductPublication" schema={dealerProductPublicationSchema} title={t("sales.actions.unpublishTitle")} triggerLabel={<><EyeOffIcon /> {t("sales.actions.unpublish")}</>} triggerVariant="outline" extra={{ productId: p.id, publish: false }} fields={[reasonField]} submitLabel={t("sales.actions.unpublish")} success={t("sales.actions.done")} />
      ) : null}
      <ProductActions product={p} portal="admin" variant="buttons" />
      {p.publicationStatus === "published" && p.availability !== "sold" ? <PromoteLaptopButton p={p} /> : null}
      {p.availability !== "sold" ? (
        <ActionDialog command="deleteDealerProduct" schema={deleteDealerProductSchema} title={t("sales.actions.deleteTitle")} description={t("sales.actions.deleteBody")} triggerLabel={<><Trash2Icon /> {t("sales.actions.delete")}</>} triggerVariant="destructive" triggerTestId="delete-listing" extra={{ productId: p.id }} fields={[{ name: "reason", label: t("sales.actions.reason"), type: "textarea", required: true }]} submitLabel={t("sales.actions.delete")} success={t("sales.actions.deleted")} onDone={() => router.push("/admin/laptops")} />
      ) : null}
    </div>
  );
}

export function AdminLaptopReview({ productId }: { productId: string }) {
  const { t } = useI18n();
  const state = useLiveDoc<ProductRow>(`dealerProducts/${productId}`, [productId]);
  const dealer = useLiveDoc<DealerProfile>(state.data ? `dealerProfiles/${state.data.dealerId}` : null, [state.data?.dealerId]);
  const back = (
    <Button asChild variant="ghost" size="sm">
      <Link href="/admin/laptops">
        <ArrowLeftIcon /> {t("sales.detail.back")}
      </Link>
    </Button>
  );
  if (state.status === "loading") return <LoadingSkeleton variant="page" />;
  if (state.status === "error" || !state.data) return <PortalPage title={t("sales.detail.notFound")} actions={back}><ErrorState title={t("sales.detail.notFound")} /></PortalPage>;
  const p = state.data;
  return (
    <PortalPage title={t("sales.admin.reviewTitle")} description={p.title} actions={back}>
      <ReviewActions p={p} />
      <ProductSummary p={p} portal="admin" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("sales.detail.dealer")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {dealer.data ? (
              <>
                <p className="font-medium">
                  <Link href={`/admin/dealers?dealer=${dealer.data.id}`} className="hover:text-primary">
                    {dealer.data.businessName}
                  </Link>
                </p>
                <p className="text-muted-foreground">
                  {dealer.data.code} · {dealer.data.ownerName}
                </p>
                <p className="tabular-nums">{formatPhone(dealer.data.phone)}</p>
                <p className="text-muted-foreground">
                  {dealer.data.address}, {dealer.data.city}
                </p>
              </>
            ) : (
              <p className="text-muted-foreground">{p.dealerName}</p>
            )}
          </CardContent>
        </Card>
        <div className="lg:col-span-2">
          <ProductPerformance p={p} />
        </div>
      </div>
      <ProductHistoryCard productId={p.id} />
    </PortalPage>
  );
}

export function AdminLaptopEnquiries() {
  const { t } = useI18n();
  const state = useLiveCollection<ProductEnquiryDoc & { id: string }>("productEnquiries", [orderBy("createdAt", "desc")], [], 500);
  return (
    <PortalPage title={t("sales.admin.enquiriesTitle")} description={t("sales.admin.enquiriesDescription")}>
      <EnquiryList state={state} portal="admin" />
    </PortalPage>
  );
}

export function AdminLaptopEnquiryDetail({ enquiryId }: { enquiryId: string }) {
  return <EnquiryDetail enquiryId={enquiryId} portal="admin" />;
}
