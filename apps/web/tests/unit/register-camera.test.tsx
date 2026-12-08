import { isAllowedAttachment } from "@lsc/server";
import { createWalkInServiceSchema } from "@lsc/validation";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SchemaForm, type FieldDef } from "@/components/app/schema-form";
import { renderWithProviders } from "../setup/render";

const fields: FieldDef[] = [{ name: "intake.photos", label: "Laptop photos", type: "files", accept: "image", maxFiles: 12, folder: "customers/pending/req_1234567890/intake" }];

describe("Register laptop: camera photos", () => {
  it("offers a rear-camera input and a gallery picker for photo fields", () => {
    renderWithProviders(<SchemaForm fields={fields} initial={{ "intake.photos": [] }} schema={createWalkInServiceSchema} submitLabel="Save" onSubmit={async () => undefined} />);
    expect(screen.getByText("Take photo")).toBeInTheDocument();
    expect(screen.getByText("Choose photos")).toBeInTheDocument();
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="file"]'));
    const camera = inputs.find((i) => i.getAttribute("capture") === "environment");
    expect(camera).toBeDefined();
    expect(camera!.accept).toBe("image/*");
    const gallery = inputs.find((i) => !i.hasAttribute("capture"));
    expect(gallery!.multiple).toBe(true);
    expect(screen.getByText("0 of 12 photos")).toBeInTheDocument();
  });

  it("shows thumbnails of uploaded photos with a remove button", () => {
    const url = "/api/media/customers/pending/req_1234567890/intake/1-abc-photo.jpg";
    renderWithProviders(<SchemaForm fields={fields} initial={{ "intake.photos": [url] }} schema={createWalkInServiceSchema} submitLabel="Save" onSubmit={async () => undefined} />);
    expect(document.querySelector(`img[src="${url}"]`)).not.toBeNull();
    expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();
    expect(screen.getByText("1 of 12 photos")).toBeInTheDocument();
  });

  it("the server accepts private /api/media intake photos only from this request's pending folder", () => {
    const prefix = "customers/pending/req_1234567890/intake/";
    expect(isAllowedAttachment(`/api/media/${prefix}1-abc-photo.jpg`, prefix)).toBe(true);
    expect(isAllowedAttachment(`${prefix}1-abc-photo.jpg`, prefix)).toBe(true);
    expect(isAllowedAttachment("/api/media/customers/pending/other_request/intake/x.jpg", prefix)).toBe(false);
    expect(isAllowedAttachment(`/api/media/${prefix}../../x.jpg`, prefix)).toBe(false);
    expect(isAllowedAttachment("/api/media/attendance/uid/2026-01-01/x.jpg", prefix)).toBe(false);
  });

  it("the registration schema carries the photos", () => {
    const r = createWalkInServiceSchema.safeParse({
      customer: { name: "TEST – Claude – delete me", phone: "9876543210" },
      laptop: { brand: "HP", model: "15s" },
      clientRequestId: "req_1234567890",
      intake: { photos: ["/api/media/customers/pending/req_1234567890/intake/1-abc-photo.jpg"] },
    });
    expect(r.success && r.data.intake.photos).toHaveLength(1);
  });
});
