import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LanguageSwitcher } from "@/components/navigation/language-switcher";
import { ThemeSwitcher } from "@/components/navigation/theme-switcher";
import { useTranslation } from "@/lib/i18n/provider";
import { THEME_INIT_SCRIPT, THEME_STORAGE_KEY } from "@/lib/theme/config";
import { renderWithProviders } from "../setup/render";

function Probe() {
  const t = useTranslation();
  return <h1 data-testid="probe">{t("nav.items.dashboard")}</h1>;
}

describe("theme switching", () => {
  beforeEach(() => document.documentElement.classList.remove("dark"));

  it("applies the dark theme and persists it", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ThemeSwitcher />);
    await user.click(screen.getByTestId("theme-switcher"));
    await user.click(await screen.findByTestId("theme-dark"));
    expect(document.documentElement).toHaveClass("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  });

  it("restores the persisted theme on a new mount", async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    renderWithProviders(<ThemeSwitcher />);
    await act(async () => {});
    expect(document.documentElement).toHaveClass("dark");
  });

  it("pre-paint init script applies the stored theme before hydration", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement).toHaveClass("dark");
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement).not.toHaveClass("dark");
  });
});

describe("language switching", () => {
  it("changes displayed translations and persists the choice", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <Probe />
        <LanguageSwitcher />
      </>,
    );
    expect(screen.getByTestId("probe")).toHaveTextContent("Dashboard");
    await user.click(screen.getByTestId("language-switcher"));
    await user.click(await screen.findByTestId("locale-te"));
    expect(screen.getByTestId("probe")).toHaveTextContent("డ్యాష్‌బోర్డ్");
    expect(document.cookie).toContain("lsc-locale=te");
    expect(document.documentElement.lang).toBe("te");

    await user.click(screen.getByTestId("language-switcher"));
    await user.click(await screen.findByTestId("locale-hi"));
    expect(screen.getByTestId("probe")).toHaveTextContent("डैशबोर्ड");
  });

  it("renders the initial server locale", () => {
    renderWithProviders(<Probe />, { locale: "hi" });
    expect(screen.getByTestId("probe")).toHaveTextContent("डैशबोर्ड");
  });
});
