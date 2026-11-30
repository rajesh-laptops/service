import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AppShell } from "@/components/layouts/app-shell";
import { ALL_NAV_ITEMS } from "@/config/navigation";
import { renderWithProviders } from "../setup/render";
import { setPathname } from "../setup/navigation-state";

describe("Admin shell — sidebar navigation", () => {
  beforeEach(() => setPathname("/admin/services"));

  it("renders every navigation destination with the right href", () => {
    renderWithProviders(
      <AppShell initialCollapsed={false}>
        <p>content</p>
      </AppShell>,
    );
    const sidebar = screen.getByTestId("app-sidebar");
    for (const item of ALL_NAV_ITEMS) {
      const link = within(sidebar)
        .getAllByRole("link")
        .find((a) => a.getAttribute("href") === item.href);
      expect(link, item.href).toBeDefined();
    }
  });

  it("marks only the active route with aria-current", () => {
    renderWithProviders(
      <AppShell initialCollapsed={false}>
        <p>content</p>
      </AppShell>,
    );
    const sidebar = screen.getByTestId("app-sidebar");
    const current = within(sidebar)
      .getAllByRole("link")
      .filter((a) => a.getAttribute("aria-current") === "page");
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAttribute("href", "/admin/services");
  });

  it("collapses and expands, persisting the preference in a cookie", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AppShell initialCollapsed={false}>
        <p>content</p>
      </AppShell>,
    );
    const sidebar = screen.getByTestId("app-sidebar");
    expect(sidebar).toHaveAttribute("data-collapsed", "false");
    expect(sidebar).toHaveStyle({ width: "250px" });
    await user.click(screen.getByTestId("sidebar-collapse"));
    expect(sidebar).toHaveAttribute("data-collapsed", "true");
    expect(sidebar).toHaveStyle({ width: "76px" });
    expect(document.cookie).toContain("lsc-sidebar-collapsed=1");
    // Collapsed links keep accessible names for screen readers / tooltips.
    expect(within(sidebar).getByRole("link", { name: "Bookings" })).toBeInTheDocument();
    await user.click(screen.getByTestId("sidebar-collapse"));
    expect(sidebar).toHaveAttribute("data-collapsed", "false");
  });

  it("opens and closes the mobile navigation drawer", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AppShell initialCollapsed={false}>
        <p>content</p>
      </AppShell>,
    );
    await user.click(screen.getByTestId("mobile-nav-trigger"));
    const drawer = await screen.findByTestId("mobile-navigation");
    await user.click(within(drawer).getByRole("link", { name: /Customers/ }));
    expect(screen.queryByTestId("mobile-navigation")).not.toBeInTheDocument();
  });

  it("shows breadcrumbs and page title for the current route", () => {
    setPathname("/admin/settings/theme");
    renderWithProviders(
      <AppShell initialCollapsed={false}>
        <p>content</p>
      </AppShell>,
    );
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(crumbs).getByRole("link", { name: "Settings" })).toHaveAttribute(
      "href",
      "/admin/settings",
    );
    expect(screen.getByTestId("topbar-title")).toHaveTextContent("Theme");
  });

  it("explains that sign-out is unavailable instead of faking it", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AppShell initialCollapsed={false}>
        <p>content</p>
      </AppShell>,
    );
    await user.click(
      within(screen.getByTestId("app-sidebar")).getByRole("button", { name: "Sign out" }),
    );
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(
      "Sign-out is not available yet",
    );
  });

  it("global search filters pages and navigates", async () => {
    const user = userEvent.setup();
    const { navigationState } = await import("../setup/navigation-state");
    renderWithProviders(
      <AppShell initialCollapsed={false}>
        <p>content</p>
      </AppShell>,
    );
    await user.click(screen.getByTestId("global-search-trigger"));
    const input = await screen.findByTestId("global-search-input");
    await user.type(input, "dealer");
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("Dealers");
    await user.keyboard("{Enter}");
    expect(navigationState.router.push).toHaveBeenCalledWith("/admin/dealers");
  });
});
