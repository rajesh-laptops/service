import { contactRequestSchema } from "@lsc/validation";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SchemaForm } from "@/components/app/schema-form";
import { ServiceStatusBadge } from "@/components/feedback/status-badge";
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
