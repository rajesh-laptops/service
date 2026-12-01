import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type * as FirebaseAuthModule from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageSwitcher } from "@/components/navigation/language-switcher";
import { ThemeSwitcher } from "@/components/navigation/theme-switcher";
import type * as AuthProviderModule from "@/features/auth/auth-provider";
import { LoginScreen } from "@/features/auth/login";
import { SetupScreen } from "@/features/auth/setup";
import type * as ApiClientModule from "@/lib/api/client";
import { LOCALE_STORAGE_KEY } from "@/lib/i18n/provider";
import { THEME_STORAGE_KEY } from "@/lib/theme/config";
import { navigationState } from "../setup/navigation-state";
import { renderWithProviders } from "../setup/render";

const mockRunCommand = vi.fn();
const mockSetPersistence = vi.fn();
const mockSignInWithEmailAndPassword = vi.fn();
const mockCompleteSignIn = vi.fn();

vi.mock("firebase/auth", async () => {
  const actual = await vi.importActual<typeof FirebaseAuthModule>("firebase/auth");
  return {
    ...actual,
    setPersistence: (...args: unknown[]) => mockSetPersistence(...args),
    signInWithEmailAndPassword: (...args: unknown[]) => mockSignInWithEmailAndPassword(...args),
  };
});

vi.mock("@/lib/firebase/client", () => ({
  getFirebaseAuth: () => ({}),
}));

vi.mock("@/features/auth/auth-provider", async () => {
  const actual = await vi.importActual<typeof AuthProviderModule>("@/features/auth/auth-provider");
  return {
    ...actual,
    useAuth: () => ({
      status: "signed_out" as const,
      user: null,
      profile: null,
      getToken: async () => null,
      completeSignIn: (...args: unknown[]) => mockCompleteSignIn(...args),
      signOut: async () => {},
      refreshProfile: async () => {},
    }),
  };
});

vi.mock("@/lib/api/client", async () => {
  const actual = await vi.importActual<typeof ApiClientModule>("@/lib/api/client");
  return {
    ...actual,
    runCommand: (...args: unknown[]) => mockRunCommand(...args),
  };
});

describe("LanguageSwitcher", () => {
  beforeEach(() => {
    document.documentElement.lang = "en";
  });

  it("opens the menu on click and switches locales cleanly", async () => {
    const user = userEvent.setup();
    renderWithProviders(<LanguageSwitcher />);

    const trigger = screen.getByTestId("language-switcher");
    expect(trigger).toHaveTextContent("EN");

    await user.click(trigger);
    await user.click(await screen.findByTestId("locale-te"));

    await waitFor(() => {
      expect(screen.getByTestId("language-switcher")).toHaveTextContent("తెలుగు");
    });
    expect(document.documentElement.lang).toBe("te");
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("te");

    await user.click(screen.getByTestId("language-switcher"));
    await user.click(await screen.findByTestId("locale-hi"));

    await waitFor(() => {
      expect(screen.getByTestId("language-switcher")).toHaveTextContent("हिन्दी");
    });
    expect(document.documentElement.lang).toBe("hi");
  });
});

describe("ThemeSwitcher", () => {
  beforeEach(() => {
    document.documentElement.classList.remove("dark");
    document.documentElement.style.colorScheme = "light";
  });

  it("opens the menu on click and toggles light/dark/system themes", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ThemeSwitcher />);

    await user.click(screen.getByTestId("theme-switcher"));
    await user.click(await screen.findByTestId("theme-dark"));

    await waitFor(() => {
      expect(document.documentElement.classList.contains("dark")).toBe(true);
    });
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    await user.click(screen.getByTestId("theme-switcher"));
    await user.click(await screen.findByTestId("theme-light"));

    await waitFor(() => {
      expect(document.documentElement.classList.contains("dark")).toBe(false);
    });
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });
});

describe("SetupScreen", () => {
  beforeEach(() => {
    mockRunCommand.mockReset();
    window.scrollTo = vi.fn();
  });

  it("shows inline and summary validation errors when submitted with missing fields", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <SetupScreen initialStatus={{ hasAdmin: false, onboardingCompleted: false }} />,
    );

    await user.click(screen.getByTestId("setup-form-submit"));

    expect(mockRunCommand).not.toHaveBeenCalled();
    expect(screen.getByText("Some fields are invalid. Please review and try again.")).toBeInTheDocument();
    expect(screen.getAllByText("This field is required.").length).toBeGreaterThan(0);
  });

  it("shows server error alert when bootstrapInitialAdmin fails", async () => {
    const user = userEvent.setup();
    mockRunCommand.mockResolvedValue({
      ok: false,
      error: {
        code: "NOT_CONFIGURED",
        message: "Email/Password sign-in is disabled in Firebase Console.",
      },
    });

    renderWithProviders(
      <SetupScreen initialStatus={{ hasAdmin: false, onboardingCompleted: false }} />,
    );

    await user.type(screen.getByLabelText(/Administrator full name/), "Rajesh Kumar");
    await user.type(screen.getByLabelText(/^Password/), "Rajesh2026");
    await user.type(screen.getByLabelText(/Confirm password/), "Rajesh2026");
    await user.click(screen.getByTestId("setup-form-submit"));

    expect(await screen.findByTestId("setup-submit-error")).toHaveTextContent(
      "Email/Password sign-in is disabled in Firebase Console.",
    );
  });

  it("transitions to the completion screen and links to /login on success", async () => {
    const user = userEvent.setup();
    mockRunCommand.mockResolvedValue({
      ok: true,
      data: {
        uid: "admin_1",
        email: "rajeshlaptoprepairs@gmail.com",
        onboardingCompleted: true,
      },
    });

    renderWithProviders(
      <SetupScreen initialStatus={{ hasAdmin: false, onboardingCompleted: false }} />,
    );

    await user.type(screen.getByLabelText(/Administrator full name/), "Rajesh Kumar");
    await user.type(screen.getByLabelText(/^Password/), "Rajesh2026");
    await user.type(screen.getByLabelText(/Confirm password/), "Rajesh2026");
    await user.click(screen.getByTestId("setup-form-submit"));

    const complete = await screen.findByTestId("setup-complete");
    expect(complete).toHaveTextContent("Administrator account created");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?email=rajeshlaptoprepairs%40gmail.com",
    );
  });
});

describe("LoginScreen", () => {
  beforeEach(() => {
    mockSetPersistence.mockReset();
    mockSignInWithEmailAndPassword.mockReset();
    mockCompleteSignIn.mockReset();
    navigationState.router.replace.mockReset();
    navigationState.router.refresh.mockReset();
  });

  it("validates fields, toggles password visibility, and signs in even if setPersistence fails in restricted iframe storage", async () => {
    const user = userEvent.setup();
    mockSetPersistence.mockRejectedValue(new Error("storage blocked"));
    mockSignInWithEmailAndPassword.mockResolvedValue({ user: { uid: "u1" } });
    mockCompleteSignIn.mockResolvedValue({ uid: "u1", role: "admin", displayName: "Rajesh" });

    renderWithProviders(<LoginScreen />);

    await user.click(screen.getByTestId("login-submit"));
    expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
    expect(screen.getByText("This field is required.")).toBeInTheDocument();

    const passwordInput = screen.getByLabelText("Password");
    expect(passwordInput).toHaveAttribute("type", "password");
    await user.click(screen.getByTestId("password-toggle"));
    expect(passwordInput).toHaveAttribute("type", "text");

    await user.type(screen.getByLabelText("Email"), "rajeshlaptoprepairs@gmail.com");
    await user.type(passwordInput, "Rajesh2026");
    await user.click(screen.getByTestId("login-submit"));

    await waitFor(() => {
      expect(mockSignInWithEmailAndPassword).toHaveBeenCalledWith({}, "rajeshlaptoprepairs@gmail.com", "Rajesh2026");
    });
    expect(mockCompleteSignIn).toHaveBeenCalledWith({ remember: true });
    expect(navigationState.router.replace).toHaveBeenCalledWith("/admin/dashboard");
  });
});
