import { contactRequestSchema } from "@lsc/validation";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { renderWithProviders } from "../setup/render";

const mockRun = vi.fn();

vi.mock("@/hooks/use-command", () => ({
  useCommand: () => ({ run: mockRun, pending: false }),
}));

describe("CommandButton", () => {
  beforeEach(() => {
    mockRun.mockReset();
  });

  it("opens an in-app confirmation dialog instead of calling window.confirm", async () => {
    const windowConfirmSpy = vi.spyOn(window, "confirm");
    mockRun.mockResolvedValue({ ok: true, data: { done: true } });

    renderWithProviders(
      <CommandButton
        command="revokeUserSessions"
        input={{ uid: "u1" }}
        label="Sign out everywhere"
        success="Sessions revoked"
        confirm="Sign this user out of all devices?"
        testId="revoke-btn"
      />,
    );

    await userEvent.click(screen.getByTestId("revoke-btn"));
    expect(windowConfirmSpy).not.toHaveBeenCalled();
    expect(mockRun).not.toHaveBeenCalled();
    expect(screen.getByText("Sign this user out of all devices?")).toBeInTheDocument();

    await userEvent.click(screen.getByTestId("revoke-btn-confirm"));
    expect(mockRun).toHaveBeenCalledWith({ uid: "u1" });
    windowConfirmSpy.mockRestore();
  });
});

describe("ActionDialog", () => {
  beforeEach(() => {
    mockRun.mockReset();
  });

  it("renders server fieldErrors inline on SchemaForm when command fails", async () => {
    mockRun.mockResolvedValue({
      ok: false,
      error: {
        code: "VALIDATION_FAILED",
        message: "Some fields are invalid.",
        fieldErrors: { phone: ["validation.invalidPhone"] },
      },
    });

    renderWithProviders(
      <ActionDialog
        command="submitContactRequest"
        title="Contact"
        triggerLabel="Open form"
        triggerTestId="open-contact"
        schema={contactRequestSchema}
        extra={{ clientRequestId: "req_12345678" }}
        success="Sent"
        fields={[
          { name: "name", label: "Name", type: "text", required: true },
          { name: "phone", label: "Phone", type: "phone", required: true },
          { name: "message", label: "Message", type: "textarea", required: true },
        ]}
      />,
    );

    await userEvent.click(screen.getByTestId("open-contact"));
    await userEvent.type(screen.getByLabelText(/Name/), "Asha Rani");
    await userEvent.type(screen.getByLabelText(/Phone/), "9876543210");
    await userEvent.type(screen.getByLabelText(/Message/), "My laptop does not charge anymore.");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(mockRun).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Enter a valid 10-digit Indian mobile number.")).toBeInTheDocument();
  });
});
