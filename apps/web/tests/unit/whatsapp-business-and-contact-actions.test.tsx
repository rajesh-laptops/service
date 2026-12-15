/** Verifies WhatsApp Business + Call contact actions on customer cards and cached Google reviews resilience. */
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../setup/render";

const runCommandMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<object>()),
  runCommand: (...args: unknown[]) => runCommandMock(...args),
}));

vi.mock("@/features/auth/auth-provider", () => ({
  useAuth: () => ({ profile: { uid: "admin-1", role: "SUPER_ADMIN" } }),
}));

vi.mock("@/lib/data/firestore-hooks", () => ({
  useStaffProfiles: () => ({ status: "success", data: [] }), useLiveDoc: () => ({
    data: {
      profile: {
        businessName: "Rajesh Laptop Repairs",
        whatsappNumber: "+91 90001 12233",
        phone: "+91 91824 57516",
      },
    },
    loading: false,
    error: null,
  }),
}));

import { CustomerContactActions, CustomerPhoneWithActions } from "@/features/customers/customer-contact-actions";
import { LiveHomeReviewsSection } from "@/features/public/reviews";

describe("CustomerContactActions & CustomerPhoneWithActions", () => {
  beforeEach(() => {
    runCommandMock.mockReset();
  });

  it("renders verified WhatsApp Business link and Call link beside formatted mobile number using configured business WhatsApp", () => {
    renderWithProviders(<CustomerPhoneWithActions phone="9876543210" customerName="Ravi Kumar" testIdPrefix="card" />);
    expect(screen.getByText("+91 98765 43210")).toBeInTheDocument();

    const wa = screen.getByTestId("card-whatsapp");
    const call = screen.getByTestId("card-call");
    expect(wa.tagName).toBe("A");
    expect(wa).toHaveAttribute("href", "https://wa.me/919876543210");
    expect(wa).toHaveAttribute("title", "WhatsApp Business (+91 90001 12233) → +91 98765 43210");
    expect(call.tagName).toBe("A");
    expect(call).toHaveAttribute("href", "tel:+919876543210");
  });

  it("uses onWhatsAppClick without triggering parent row navigation", () => {
    const onParentClick = vi.fn();
    const onWaClick = vi.fn();
    renderWithProviders(
      <div onClick={onParentClick}>
        <CustomerContactActions phone="+91 98765 43210" customerName="Ravi Kumar" onWhatsAppClick={onWaClick} testIdPrefix="row" />
      </div>,
    );

    const wa = screen.getByTestId("row-whatsapp");
    expect(wa.tagName).toBe("BUTTON");
    fireEvent.click(wa);
    expect(onWaClick).toHaveBeenCalledTimes(1);
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it("disables both WhatsApp Business and Call buttons when phone number is invalid", () => {
    const onWaClick = vi.fn();
    renderWithProviders(<CustomerContactActions phone="12345" customerName="Bad Phone" onWhatsAppClick={onWaClick} testIdPrefix="bad" />);

    const wa = screen.getByTestId("bad-whatsapp");
    const call = screen.getByTestId("bad-call");
    expect(wa).toBeDisabled();
    expect(call).toBeDisabled();
    expect(wa.getAttribute("href")).toBeNull();
    expect(call.getAttribute("href")).toBeNull();
  });
});

describe("LiveHomeReviewsSection cached fallback", () => {
  it("preserves initial cached Google reviews when live refresh rejects", () => {
    runCommandMock.mockRejectedValue(new Error("Temporary network error"));
    renderWithProviders(
      <LiveHomeReviewsSection
        initialGoogleReviews={[
          {
            id: "g-cached-1",
            reviewerName: "Srinivas Rao",
            rating: 5,
            text: "Genuine motherboard repair with clear pricing",
            publishedAt: null,
            dateLabel: "2 weeks ago",
            ownerReply: null,
          } as never,
        ]}
      />,
    );
    expect(screen.getAllByText("Genuine motherboard repair with clear pricing").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Srinivas Rao").length).toBeGreaterThan(0);
  });
});
