import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AddStaffSheet } from "@/features/staff/components/add-staff-sheet";
import {
  BusinessProfileSection,
  WorkingHoursSection,
} from "@/features/settings/components/sections";
import { renderWithProviders } from "../setup/render";

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("form validation", () => {
  it("shows translated required errors and does not submit invalid data", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch(200, { ok: true, data: { id: "x" } });
    renderWithProviders(<AddStaffSheet open onOpenChange={() => {}} />);
    await user.click(screen.getByTestId("form-submit"));
    expect(await screen.findAllByText("This field is required.")).not.toHaveLength(0);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("validates Indian mobile numbers", async () => {
    const user = userEvent.setup();
    mockFetch(200, {});
    renderWithProviders(<AddStaffSheet open onOpenChange={() => {}} />);
    await user.type(screen.getByLabelText(/Mobile number/), "12345");
    await user.click(screen.getByTestId("form-submit"));
    expect(
      await screen.findByText("Enter a valid 10-digit Indian mobile number."),
    ).toBeInTheDocument();
  });

  it("shows errors in the active language", async () => {
    const user = userEvent.setup();
    mockFetch(200, {});
    renderWithProviders(<AddStaffSheet open onOpenChange={() => {}} />, { locale: "hi" });
    await user.click(screen.getByTestId("form-submit"));
    expect(await screen.findAllByText("यह फ़ील्ड आवश्यक है।")).not.toHaveLength(0);
  });

  it("submits valid data to the server and reports a 401 honestly (no success toast)", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch(401, {
      ok: false,
      error: {
        code: "UNAUTHENTICATED",
        message: "Authentication required.",
        requestId: "req-123456789",
      },
    });
    renderWithProviders(<AddStaffSheet open onOpenChange={() => {}} />);
    await user.type(screen.getByLabelText(/Full name/), "Sai Teja");
    await user.type(screen.getByLabelText(/Mobile number/), "9123456789");
    await user.click(screen.getByTestId("form-submit"));
    await waitFor(() => expect(fetchFn).toHaveBeenCalledOnce());
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe("/api/staff");
    expect(JSON.parse(init.body)).toMatchObject({
      name: "Sai Teja",
      phone: "+919123456789",
      staffRole: "technician",
    });
    expect(await screen.findByText("Not saved")).toBeInTheDocument();
    expect(screen.getByText(/Sign-in required/)).toBeInTheDocument();
    expect(screen.queryByText("Saved successfully")).not.toBeInTheDocument();
  });

  it("validates the business profile (pincode, email)", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch(200, {});
    renderWithProviders(<BusinessProfileSection />);
    await user.type(screen.getByLabelText(/PIN code/), "12");
    await user.type(screen.getByLabelText(/Contact email/), "not-an-email");
    await user.click(screen.getByTestId("business-profile-submit"));
    expect(await screen.findByText("Enter a valid 6-digit PIN code.")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("validates working hours ranges", async () => {
    const user = userEvent.setup();
    renderWithProviders(<WorkingHoursSection />);
    const to = screen.getByLabelText("Monday To");
    await user.clear(to);
    await user.type(to, "08:00");
    await user.click(screen.getByTestId("working-hours-submit"));
    expect(await screen.findByText("Closing time must be after opening time.")).toBeInTheDocument();
  });
});
