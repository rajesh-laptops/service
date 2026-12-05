import type { Metadata } from "next";
import type { CatalogueSearch } from "@/lib/public/laptops";
import { CataloguePage } from "./catalogue-page";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/laptops" },
  title: "Laptops for Sale — New, Second-hand & Refurbished",
  description: "Browse approved laptop listings from verified local dealers. Contact the dealer directly by phone or WhatsApp — no online payment.",
};

export default function Page({ searchParams }: { searchParams: Promise<CatalogueSearch> }) {
  return <CataloguePage category={null} searchParams={searchParams} />;
}
