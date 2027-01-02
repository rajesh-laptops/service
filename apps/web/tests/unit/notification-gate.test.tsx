import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { NotificationGate } from "@/features/notifications/notification-gate";

describe("in-app-only notifications", () => {
  it("does not request browser permissions or render a mandatory opt-in", () => {
    const { container } = render(<NotificationGate />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByTestId("enable-notifications")).not.toBeInTheDocument();
  });
});
