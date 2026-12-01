import { contactRequestSchema, createDealerOrderSchema } from "@lsc/validation";
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SchemaForm } from "@/components/app/schema-form";
import { ServiceStatusBadge } from "@/components/feedback/status-badge";
import { RefurbishedShowcaseImage } from "@/features/public/refurbished-hero-image";
import { renderWithProviders } from "../setup/render";

describe("ServiceStatusBadge", () => {
  it("renders the translated status label", () => {
    renderWithProviders(<ServiceStatusBadge status="READY_FOR_COLLECTION" />);
    expect(screen.getByText("Ready for collection")).toBeInTheDocument();
  });
  it("renders Telugu labels", () => {
    renderWithProviders(<ServiceStatusBadge status="DELIVERED" />, { locale: "te" });
    expect(screen.getByText("డెలివరీ అయింది")).toBeInTheDocument();
  });
});

describe("SchemaForm", () => {
  const fields = [
    { name: "name", label: "Name", type: "text" as const, required: true },
    { name: "phone", label: "Phone", type: "phone" as const, required: true },
    { name: "message", label: "Message", type: "textarea" as const, required: true },
  ];

  it("shows translated validation errors and does not submit invalid input", async () => {
    const onSubmit = vi.fn();
    renderWithProviders(<SchemaForm fields={fields} schema={contactRequestSchema} extra={{ clientRequestId: "req_12345678" }} submitLabel="Send" onSubmit={onSubmit} />);
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getAllByText("This field is required.").length).toBeGreaterThan(0);
  });

  it("submits parsed input when valid", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderWithProviders(<SchemaForm fields={fields} schema={contactRequestSchema} extra={{ clientRequestId: "req_12345678" }} submitLabel="Send" onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText(/Name/), "Asha Rani");
    await userEvent.type(screen.getByLabelText(/Phone/), "9876543210");
    await userEvent.type(screen.getByLabelText(/Message/), "My laptop does not charge any more.");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "Asha Rani", phone: "9876543210", clientRequestId: "req_12345678" }));
  });
});

describe("RefurbishedShowcaseImage", () => {
  const alt = "Illustrative view of quality-checked refurbished business laptops";

  it("starts at opacity-0, fades smoothly to opacity-100 on load, and respects prefers-reduced-motion", () => {
    renderWithProviders(<RefurbishedShowcaseImage src="/images/service-refurbished-laptops.jpg" alt={alt} />);
    const container = screen.getByTestId("refurbished-showcase-image");
    const img = screen.getByAltText(alt);
    expect(container).toHaveAttribute("data-image-state", "loading");
    expect(img.className).toContain("opacity-0");
    expect(img.className).toContain("transition-opacity");
    expect(img.className).toContain("duration-700");
    expect(img.className).toContain("motion-reduce:transition-none");

    fireEvent.load(img);
    expect(container).toHaveAttribute("data-image-state", "loaded");
    expect(img.className).toContain("opacity-100");
    expect(img.className).not.toContain("opacity-0");
  });

  it("renders a graceful fallback if the image fails to load", () => {
    renderWithProviders(<RefurbishedShowcaseImage src="/images/broken.jpg" alt={alt} />);
    const container = screen.getByTestId("refurbished-showcase-image");
    const img = screen.getByAltText(alt);
    fireEvent.error(img);
    expect(container).toHaveAttribute("data-image-state", "error");
    expect(screen.queryByAltText(alt)).not.toBeInTheDocument();
  });
});

describe("Dealer order validation", () => {
  it("validates dealer purchase requests and rejects invalid quantities", () => {
    const ok = createDealerOrderSchema.safeParse({
      kind: "refurbished",
      itemTitle: "Dell Latitude 7420 i5 16GB/512GB",
      quantity: 3,
      clientRequestId: "ord_12345678",
    });
    expect(ok.success).toBe(true);

    const bad = createDealerOrderSchema.safeParse({
      kind: "refurbished",
      itemTitle: "Dell Latitude",
      quantity: 0,
      clientRequestId: "ord_12345678",
    });
    expect(bad.success).toBe(false);
  });
});
