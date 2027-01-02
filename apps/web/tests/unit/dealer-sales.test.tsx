import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ENQUIRY_TRANSITIONS,
  canApplyProductAction,
  canTransitionEnquiry,
  changedReapprovalFields,
  filterPublicProducts,
  isProductPublic,
  istDayKey,
  productDiscountPercent,
  productSlug,
  type ProductState,
} from "@lsc/business-rules";
import { COMMANDS } from "@lsc/server";
import type { PublicProduct } from "@lsc/shared-types";
import { listPublicProductsSchema, reviewDealerProductSchema, saveDealerProductSchema, submitProductEnquirySchema, updateProductEnquirySchema } from "@lsc/validation";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { whatsappUrl } from "@/config/business";
import { adminRouteAccess, filterNavForPermissions, flattenNav, NAVIGATION } from "@/config/navigation";
import { ContactDealerButtons, EnquiryForm } from "@/features/sales/public-client";
import { parseCatalogueQuery } from "@/lib/public/laptops";
import { renderWithProviders } from "../setup/render";

const PID = "AbCdEfGhIjKlMnOpQrSt";
const state = (approvalStatus: ProductState["approvalStatus"], publicationStatus: ProductState["publicationStatus"] = "unpublished", availability: ProductState["availability"] = "available"): ProductState => ({ approvalStatus, publicationStatus, availability });

const validProduct = (over: Record<string, unknown> = {}) => ({
  productId: PID,
  title: "Dell Latitude 5420 i5 16GB",
  brand: "dell",
  model: "Latitude 5420",
  category: "second_hand",
  condition: "excellent",
  shortDescription: "Business laptop in excellent condition.",
  description: "Lightly used Dell Latitude with original charger and a healthy battery.",
  specifications: { ramGb: 16 },
  pricePaise: 3_200_000,
  originalPricePaise: null,
  images: [`dealers/D1/products/${PID}/1-front.jpg`],
  warranty: { available: false },
  ...over,
});

/* ------------------------------- pricing rules ------------------------------ */

describe("product price validation and discount", () => {
  it("computes a whole-percent discount only when the original price is genuinely higher", () => {
    expect(productDiscountPercent(80_000_00, 100_000_00)).toBe(20);
    expect(productDiscountPercent(99_999_00, 100_000_00)).toBe(null); // < 1% is never shown
    expect(productDiscountPercent(90_000_00, 90_000_00)).toBe(null);
    expect(productDiscountPercent(90_000_00, 80_000_00)).toBe(null);
    expect(productDiscountPercent(90_000_00, null)).toBe(null);
    expect(productDiscountPercent(66_667, 100_000)).toBe(33); // floors, never rounds up
  });

  it("rejects an original price that is not higher than the selling price", () => {
    const r = saveDealerProductSchema.safeParse(validProduct({ originalPricePaise: 3_200_000 }));
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message)).toContain("validation.originalPriceNotHigher");
  });

  it("rejects zero, fractional and absurd prices", () => {
    for (const pricePaise of [0, 99, 1234.5, 2_000_000_000]) {
      expect(saveDealerProductSchema.safeParse(validProduct({ pricePaise })).success).toBe(false);
    }
  });
});

describe("product validation", () => {
  it("accepts a complete listing and leaves unknown specs as null (never invented)", () => {
    const r = saveDealerProductSchema.parse(validProduct());
    expect(r.specifications).toMatchObject({ ramGb: 16, processorModel: null, storageGb: null, graphics: null });
    expect(r.availability).toBe("available");
    expect(r.quantity).toBe(1);
  });

  it("requires a warranty duration when warranty is offered", () => {
    const r = saveDealerProductSchema.safeParse(validProduct({ warranty: { available: true } }));
    expect(r.error?.issues.map((i) => i.message)).toContain("validation.warrantyDurationRequired");
  });

  it("refuses image paths outside a dealer listing folder and duplicate images", () => {
    expect(saveDealerProductSchema.safeParse(validProduct({ images: ["refurbished/x/1.jpg"] })).success).toBe(false);
    expect(saveDealerProductSchema.safeParse(validProduct({ images: ["dealers/D1/products/../x.jpg"] })).success).toBe(false);
    const dup = `dealers/D1/products/${PID}/a.jpg`;
    expect(saveDealerProductSchema.safeParse(validProduct({ images: [dup, dup] })).success).toBe(false);
  });

  it("does not let the client set approval, publication, dealer or counters", () => {
    const r = saveDealerProductSchema.parse(validProduct({ approvalStatus: "APPROVED", publicationStatus: "published", dealerId: "OTHER", isPublic: true, viewCount: 999 }));
    expect(r).not.toHaveProperty("approvalStatus");
    expect(r).not.toHaveProperty("publicationStatus");
    expect(r).not.toHaveProperty("dealerId");
    expect(r).not.toHaveProperty("isPublic");
    expect(r).not.toHaveProperty("viewCount");
  });

  it("does not allow 'sold' through the edit form (it has its own audited action)", () => {
    expect(saveDealerProductSchema.safeParse(validProduct({ availability: "sold" })).success).toBe(false);
  });
});

/* ---------------------------- status transitions ---------------------------- */

describe("listing state machine", () => {
  it("is public only when approved, published and available", () => {
    expect(isProductPublic(state("APPROVED", "published"))).toBe(true);
    expect(isProductPublic(state("APPROVED", "unpublished"))).toBe(false);
    expect(isProductPublic(state("PENDING_APPROVAL", "published"))).toBe(false);
    expect(isProductPublic(state("APPROVED", "published", "sold"))).toBe(false);
    expect(isProductPublic(state("APPROVED", "published", "unavailable"))).toBe(false);
  });

  it("allows submission only from draft, rejected or changes-requested", () => {
    for (const s of ["DRAFT", "REJECTED", "CHANGES_REQUESTED"] as const) expect(canApplyProductAction("submit", state(s)).ok).toBe(true);
    for (const s of ["PENDING_APPROVAL", "APPROVED", "ARCHIVED"] as const) expect(canApplyProductAction("submit", state(s)).ok).toBe(false);
  });

  it("reviews only pending listings", () => {
    expect(canApplyProductAction("review", state("PENDING_APPROVAL")).ok).toBe(true);
    for (const s of ["DRAFT", "APPROVED", "REJECTED", "CHANGES_REQUESTED", "ARCHIVED"] as const) expect(canApplyProductAction("review", state(s)).ok).toBe(false);
  });

  it("publishes only approved, unsold listings", () => {
    expect(canApplyProductAction("publish", state("APPROVED")).ok).toBe(true);
    expect(canApplyProductAction("publish", state("PENDING_APPROVAL"))).toMatchObject({ ok: false, code: "NOT_APPROVED" });
    expect(canApplyProductAction("publish", state("APPROVED", "unpublished", "sold"))).toMatchObject({ ok: false, code: "PRODUCT_SOLD" });
  });

  it("keeps sold final and archived read-only", () => {
    expect(canApplyProductAction("availability", state("APPROVED", "published", "sold"))).toMatchObject({ ok: false, code: "PRODUCT_SOLD" });
    expect(canApplyProductAction("edit", state("APPROVED", "published", "sold"))).toMatchObject({ ok: false, code: "PRODUCT_SOLD" });
    for (const a of ["edit", "submit", "availability", "archive", "publish"] as const) expect(canApplyProductAction(a, state("ARCHIVED")).ok).toBe(false);
  });

  it("sends an approved listing back to review for customer-facing changes only", () => {
    const before = { title: "A", pricePaise: 100, images: ["a"], specifications: { ramGb: 8, cpu: null }, quantity: 1, priceNegotiable: false };
    expect(changedReapprovalFields(before, { ...before, quantity: 5, priceNegotiable: true })).toEqual([]);
    expect(changedReapprovalFields(before, { ...before, specifications: { cpu: null, ramGb: 8 } })).toEqual([]); // key order ignored
    expect(changedReapprovalFields(before, { ...before, pricePaise: 90 })).toEqual(["pricePaise"]);
    expect(changedReapprovalFields(before, { ...before, images: ["a", "b"], title: "B" }).sort()).toEqual(["images", "title"]);
  });

  it("requires a reason to reject or request changes, but not to approve", () => {
    expect(reviewDealerProductSchema.safeParse({ productId: PID, action: "approve" }).success).toBe(true);
    expect(reviewDealerProductSchema.safeParse({ productId: PID, action: "reject" }).success).toBe(false);
    expect(reviewDealerProductSchema.safeParse({ productId: PID, action: "reject", reason: "no" }).success).toBe(false);
    expect(reviewDealerProductSchema.safeParse({ productId: PID, action: "request_changes", reason: "Add a photo of the keyboard" }).success).toBe(true);
  });
});

describe("enquiry lifecycle", () => {
  it("follows the defined transition graph", () => {
    expect(canTransitionEnquiry("NEW", "CONTACTED").ok).toBe(true);
    expect(canTransitionEnquiry("CONTACTED", "CONVERTED").ok).toBe(true);
    expect(canTransitionEnquiry("NEW", "CONVERTED").ok).toBe(false); // must contact first
    expect(canTransitionEnquiry("CONVERTED", "NEW").ok).toBe(false);
    expect(canTransitionEnquiry("CLOSED", "CLOSED").ok).toBe(false);
    for (const [from, tos] of Object.entries(ENQUIRY_TRANSITIONS)) expect(tos).not.toContain(from);
  });

  it("validates customer enquiries", () => {
    const base = { productId: PID, customerName: "Kiran", customerPhone: "98765 43210", message: "Is it available?", clientRequestId: "req_12345678" };
    const ok = submitProductEnquirySchema.parse(base);
    expect(ok.customerPhone).toBe("+919876543210");
    expect(ok.preferredContactMethod).toBe("whatsapp");
    expect(submitProductEnquirySchema.safeParse({ ...base, customerPhone: "12345" }).success).toBe(false);
    expect(submitProductEnquirySchema.safeParse({ ...base, message: "" }).success).toBe(false);
    expect(updateProductEnquirySchema.safeParse({ enquiryId: "abcdef" }).success).toBe(false);
    expect(updateProductEnquirySchema.safeParse({ enquiryId: "abcdef", followUpDate: null }).success).toBe(true);
  });
});

/* ------------------------------ public catalogue ---------------------------- */

const product = (id: string, over: Partial<PublicProduct> = {}): PublicProduct => ({
  id,
  slug: `laptop-${id.toLowerCase()}`,
  title: `Laptop ${id}`,
  brand: "dell",
  model: "Latitude",
  category: "second_hand",
  condition: "good",
  shortDescription: "Good laptop",
  description: "Good laptop description",
  specifications: { processorBrand: "Intel", processorModel: "Core i5", processorGeneration: "11th Gen", ramGb: 8, ramType: null, storageType: "ssd", storageGb: 256, graphics: null, graphicsMemoryGb: null, displaySizeInches: null, displayResolution: null, operatingSystem: null, batteryCondition: null, keyboardLayout: null, colour: null, weightKg: null },
  pricePaise: 30_000_00,
  originalPricePaise: null,
  discountPercent: null,
  priceNegotiable: false,
  offerDescription: null,
  images: [],
  availability: "available",
  warranty: { available: false, durationMonths: null, description: null },
  returnPolicy: null,
  publishedAtMs: 1,
  dealer: { id: "D1", businessName: "Sri Sai", city: "Karimnagar", phone: "+919000000001" },
  ...over,
});
const filter = (over: Record<string, unknown> = {}) => listPublicProductsSchema.parse(over);

describe("public catalogue filtering", () => {
  const all = [
    product("A", { brand: "hp", pricePaise: 50_000_00, publishedAtMs: 3, title: "HP EliteBook 840" }),
    product("B", { category: "new", condition: "brand_new", pricePaise: 70_000_00, publishedAtMs: 2, specifications: { ...product("x").specifications, ramGb: 16, storageGb: 512, processorBrand: "AMD", processorModel: "Ryzen 5" } }),
    product("C", { pricePaise: 20_000_00, publishedAtMs: 1 }),
  ];

  it("defaults to newest first", () => {
    expect(filterPublicProducts(all, filter()).items.map((p) => p.id)).toEqual(["A", "B", "C"]);
  });
  it("filters by category, brand, condition, RAM, storage, processor and price", () => {
    expect(filterPublicProducts(all, filter({ category: "new" })).items.map((p) => p.id)).toEqual(["B"]);
    expect(filterPublicProducts(all, filter({ brand: "hp" })).items.map((p) => p.id)).toEqual(["A"]);
    expect(filterPublicProducts(all, filter({ minRamGb: 16 })).items.map((p) => p.id)).toEqual(["B"]);
    expect(filterPublicProducts(all, filter({ minStorageGb: 512 })).items.map((p) => p.id)).toEqual(["B"]);
    expect(filterPublicProducts(all, filter({ processor: "ryzen" })).items.map((p) => p.id)).toEqual(["B"]);
    expect(filterPublicProducts(all, filter({ minPricePaise: 25_000_00, maxPricePaise: 60_000_00 })).items.map((p) => p.id)).toEqual(["A"]);
  });
  it("sorts by price and searches every word", () => {
    expect(filterPublicProducts(all, filter({ sort: "price_asc" })).items.map((p) => p.id)).toEqual(["C", "A", "B"]);
    expect(filterPublicProducts(all, filter({ sort: "price_desc" })).items.map((p) => p.id)).toEqual(["B", "A", "C"]);
    expect(filterPublicProducts(all, filter({ q: "elitebook hp" })).items.map((p) => p.id)).toEqual(["A"]);
    expect(filterPublicProducts(all, filter({ q: "macbook" })).total).toBe(0);
  });
  it("paginates and clamps out-of-range pages", () => {
    const many = Array.from({ length: 30 }, (_, i) => product(`P${i}`, { publishedAtMs: 100 - i }));
    const p3 = filterPublicProducts(many, filter({ page: 3, pageSize: 12 }));
    expect(p3).toMatchObject({ total: 30, pageCount: 3, page: 3 });
    expect(p3.items).toHaveLength(6);
    expect(filterPublicProducts(many, filter({ page: 99, pageSize: 12 })).page).toBe(3);
  });
  it("parses untrusted query strings safely", () => {
    const q = parseCatalogueQuery({ brand: "dell", condition: "bogus", min: "20,000", max: "-5", ram: "abc", sort: "hack", page: "0" }, null);
    expect(q).toMatchObject({ brand: "dell", condition: null, minPricePaise: 2_000_000, maxPricePaise: null, minRamGb: null, sort: "latest", page: 1 });
    expect(parseCatalogueQuery({ category: "new" }, "refurbished").category).toBe("refurbished"); // route wins over query
  });
});

describe("slugs and analytics day keys", () => {
  it("builds stable, URL-safe slugs that never collide with category routes", () => {
    expect(productSlug("Dell Latitude 5420 — i5/16GB", PID)).toBe("dell-latitude-5420-i5-16gb-abcdefgh");
    expect(productSlug("న్యూ ల్యాప్‌టాప్", PID)).toBe("laptop-abcdefgh");
    for (const reserved of ["new", "second-hand", "refurbished"]) expect(productSlug(reserved, PID)).not.toBe(reserved);
  });
  it("buckets events by India calendar day", () => {
    expect(istDayKey(new Date("2026-12-03T18:29:00Z"))).toBe("2026-12-03");
    expect(istDayKey(new Date("2026-12-03T18:31:00Z"))).toBe("2026-12-04");
  });
});

/* ------------------------------ authorisation ------------------------------- */

describe("sales command access control", () => {
  const access = (n: string) => COMMANDS[n]!.access;
  it("only dealers can create, edit, submit or duplicate their listings", () => {
    for (const n of ["saveDealerProduct", "submitDealerProduct", "duplicateDealerProduct"]) expect(access(n)).toEqual({ kind: "user", roles: ["dealer"] });
  });
  it("approval and publication need dealers.manage staff; dealers can never approve", () => {
    for (const n of ["reviewDealerProduct", "setDealerProductPublication"]) {
      const a = access(n);
      expect(a).toMatchObject({ kind: "user", permission: "dealers.manage" });
      expect((a as unknown as { roles: string[] }).roles).not.toContain("dealer");
    }
  });
  it("public endpoints are limited to catalogue reads, events and enquiries", () => {
    const pub = Object.entries(COMMANDS).filter(([n, d]) => d.access.kind === "public" && /Product/.test(n)).map(([n]) => n).sort();
    expect(pub).toEqual(["getPublicProduct", "listPublicProducts", "recordProductEvent", "submitProductEnquiry"]);
  });
  it("registers no cart, checkout, reservation, order or payment command for laptop sales", () => {
    const names = Object.keys(COMMANDS).filter((n) => /Product/.test(n));
    expect(names.filter((n) => /cart|checkout|reserve|order|pay|book/i.test(n))).toEqual([]);
  });
});

describe("security rules cover the new collections", () => {
  const fsRules = readFileSync(join(__dirname, "../../../../firebase/firestore.rules"), "utf8");
  const stRules = readFileSync(join(__dirname, "../../../../firebase/storage.rules"), "utf8");
  it("scopes dealer products and enquiries to the owning dealer or dealers.view staff", () => {
    // dealerOwns() also requires the dealer's profile to be active (a suspended dealer loses access).
    expect(fsRules).toMatch(/match \/dealerProducts\/\{id\} \{\s+allow read: if staffCan\('dealers\.view'\) \|\| dealerOwns\(resource\.data\.dealerId\);\s+allow create, update, delete: if false;/);
    expect(fsRules).toMatch(/match \/productEnquiries\/\{id\} \{\s+allow read: if staffCan\('dealers\.view'\) \|\| dealerOwns\(resource\.data\.dealerId\);\s+allow create, update, delete: if false;/);
    expect(fsRules).toMatch(/match \/productEvents\/\{id\} \{\s+allow read, write: if false;/);
    // No client write is ever allowed on listings or their history.
    const block = fsRules.slice(fsRules.indexOf("match /dealerProducts/{id}"), fsRules.indexOf("match /productEnquiries/{id}"));
    expect(block).not.toMatch(/allow (write|create|update|delete)[^;]*: if (?!false)/);
  });
  it("lets only the owning dealer upload listing photos, and only public listings are world-readable", () => {
    expect(stRules).toContain("match /dealers/{dealerId}/products/{productId}/{fileName}");
    expect(stRules).toContain("claim('did', '') == dealerId && isListingImage() && noOverwrite()");
    expect(stRules).toContain("firestore.get(/databases/(default)/documents/dealerProducts/$(productId)).data.isPublic == true");
    expect(stRules).toMatch(/isListingImage\(\) \{ return request\.resource\.contentType\.matches\('image\/\(jpeg\|png\|webp\)'\) && request\.resource\.size <= 5 \* 1024 \* 1024; \}/);
  });
});

/* ------------------------------------ UI ------------------------------------ */

describe("contact and enquiry UI", () => {
  it("builds a correctly encoded WhatsApp link with the country code", () => {
    expect(whatsappUrl("+919000000001", "Hello, I am interested in your Dell & HP listing?")).toBe("https://wa.me/919000000001?text=Hello%2C%20I%20am%20interested%20in%20your%20Dell%20%26%20HP%20listing%3F");
    expect(whatsappUrl("9000000001")).toBe("https://wa.me/919000000001");
  });

  it("renders WhatsApp and call buttons that point at the dealer and record a click", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    renderWithProviders(<ContactDealerButtons productId={PID} title="Dell Latitude" phone="+919000000001" />);
    const wa = screen.getByRole("link", { name: /whatsapp/i });
    expect(wa.getAttribute("href")).toContain("https://wa.me/919000000001?text=");
    expect(decodeURIComponent(wa.getAttribute("href")!)).toContain("Dell Latitude");
    expect(screen.getByRole("link", { name: /call dealer/i }).getAttribute("href")).toBe("tel:+919000000001");
    fireEvent.click(wa);
    expect(fetchSpy).toHaveBeenCalledWith("/api/commands/recordProductEvent", expect.objectContaining({ method: "POST", keepalive: true }));
    expect(JSON.parse((fetchSpy.mock.calls[0]![1] as RequestInit).body as string)).toMatchObject({ productId: PID, type: "whatsapp_click" });
  });

  it("validates the enquiry form inline and never claims success when the server fails", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ ok: false, error: { code: "RATE_LIMITED", message: "Too many requests. Please try again later." } }), { status: 429 }));
    renderWithProviders(<EnquiryForm productId={PID} />);
    await userEvent.click(screen.getByRole("button", { name: /send enquiry/i }));
    expect(await screen.findAllByText(/required|valid/i)).not.toHaveLength(0);
    expect(fetchSpy).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText(/your name/i), "Kiran");
    await userEvent.type(screen.getByLabelText(/mobile number/i), "9876543210");
    await userEvent.click(screen.getByRole("button", { name: /send enquiry/i }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many requests");
    expect(screen.queryByText(/dealer has your enquiry/i)).toBeNull();
  });

  it("shows the success state only after the server confirms", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ ok: true, data: { received: true } })));
    renderWithProviders(<EnquiryForm productId={PID} />);
    await userEvent.type(screen.getByLabelText(/your name/i), "Kiran");
    await userEvent.type(screen.getByLabelText(/mobile number/i), "9876543210");
    await userEvent.click(screen.getByRole("button", { name: /send enquiry/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(/dealer has your enquiry/i);
  });
});

describe("navigation", () => {
  it("keeps dealer laptop sales under Dashboard and the admin approvals entry under Customers", () => {
    const dealerMain = NAVIGATION.dealer[0]!.items;
    expect(dealerMain.map((i) => i.href)).toEqual(["/dealer/dashboard", "/dealer/orders", "/dealer/submit-laptop", "/dealer/submissions", "/dealer/profile"]);
    expect(dealerMain[0]!.children!.map((i) => i.href)).toEqual(["/dealer/laptops", "/dealer/laptops/new", "/dealer/enquiries", "/dealer/laptops/categories"]);
    const approvals = flattenNav(NAVIGATION.admin).find((i) => i.href === "/admin/laptops/pending");
    expect(approvals?.permission).toBe("dealers.manage");
  });

  it("admin menu has exactly the 9 main areas (WhatsApp templates included), with every other screen nested (nothing removed)", () => {
    const main = NAVIGATION.admin[0]!.items.map((i) => i.href);
    expect(main).toEqual(["/admin/dashboard", "/admin/whatsapp", "/admin/services", "/admin/bookings", "/admin/customers", "/admin/staff", "/admin/attendance", "/admin/reports", "/admin/settings"]);
    const all = flattenNav(NAVIGATION.admin).map((i) => i.href);
    for (const href of ["/admin/estimates", "/admin/dealers", "/admin/payments", "/admin/invoices", "/admin/inventory", "/admin/blog", "/admin/staff-money", "/admin/activity-logs", "/admin/calendar", "/admin/analytics"]) expect(all).toContain(href);
  });

  it("staff start with Repair a Laptop; route access still applies to nested screens", () => {
    expect(NAVIGATION.staff[0]!.items.map((i) => i.href)).toEqual(["/staff/dashboard", "/staff/repair", "/staff/all-repairs", "/staff/customers", "/staff/history", "/staff/payments", "/staff/invoices", "/staff/attendance", "/staff/refurbished", "/staff/blog", "/staff/gallery", "/staff/profile"]);
    expect(adminRouteAccess("/admin/payments")).toEqual({ permission: "payments.view" });
    expect(adminRouteAccess("/admin/laptops/pending")).toEqual({ permission: "dealers.manage" });
  });

  it("hides a parent the user cannot open but keeps its permitted children reachable", () => {
    const nav = filterNavForPermissions(NAVIGATION.admin, ["dashboard.view", "payments.view"]);
    const items = nav[0]!.items;
    expect(items.map((i) => i.id)).toEqual(["dashboard", "staff", "reports"]);
    expect(items.find((i) => i.id === "reports")!.href).toBe("/admin/payments");
    expect(items.find((i) => i.id === "staff")!.children!.map((c) => c.href)).toEqual(["/admin/staff-money"]);
  });
});

describe("website content menu", () => {
  it("shows for content authors and managers only", async () => {
    const { NAVIGATION, filterNavForPermissions } = await import("@/config/navigation");
    const hrefs = (perms: string[]) => filterNavForPermissions(NAVIGATION.staff, perms).flatMap((g) => g.items.map((i) => i.href));
    expect(hrefs(["content.create"])).toContain("/staff/blog");
    expect(hrefs(["content.create"])).not.toContain("/staff/content");
    expect(hrefs(["content.publish"])).toContain("/staff/gallery");
    expect(hrefs(["content.publish"])).not.toContain("/staff/instagram");
    expect(hrefs(["services.view"])).not.toContain("/staff/blog");
  });
});
