import { randomUUID } from "node:crypto";
import { executeCommand, setWhatsAppProvider, type WhatsAppProvider } from "../src/index";

export const PROJECT = process.env.GCLOUD_PROJECT ?? "demo-lsc";
const AUTH = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099"}`;
const FS = `http://${process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080"}`;
const KEY = "fake-api-key";

export async function resetEmulators(): Promise<void> {
  await fetch(`${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
  await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" });
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/${path}?key=${KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json()) as T & { error?: { message: string } };
  if (!res.ok) throw new Error(`Auth emulator ${path}: ${json.error?.message}`);
  return json;
}

export async function signInWithPassword(email: string, password: string): Promise<string> {
  return (await post<{ idToken: string }>("accounts:signInWithPassword", { email, password, returnSecureToken: true })).idToken;
}

/** Real phone-OTP flow against the Auth emulator (the emulator exposes the SMS code). */
export async function signInWithPhone(phone: string): Promise<string> {
  const { sessionInfo } = await post<{ sessionInfo: string }>("accounts:sendVerificationCode", { phoneNumber: phone, recaptchaToken: "emulator" });
  const codes = (await (await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/verificationCodes`)).json()) as { verificationCodes: { sessionInfo: string; code: string }[] };
  const code = codes.verificationCodes.find((c) => c.sessionInfo === sessionInfo)!.code;
  return (await post<{ idToken: string }>("accounts:signInWithPhoneNumber", { sessionInfo, code })).idToken;
}

/** Google (Gmail) sign-in through the Auth emulator's fake IdP. */
export async function signInWithGoogle(email: string): Promise<string> {
  const claims = { sub: `g-${email}`, email, email_verified: true, name: email.split("@")[0] };
  const res = await post<{ idToken: string }>("accounts:signInWithIdp", { postBody: `id_token=${encodeURIComponent(JSON.stringify(claims))}&providerId=google.com`, requestUri: "http://localhost", returnSecureToken: true, returnIdpCredential: true });
  return res.idToken;
}

export function call<T = Record<string, unknown>>(token: string | null, name: string, input: unknown = {}): Promise<T> {
  return executeCommand(name, input, { idToken: token, ip: "10.0.0.1", requestId: randomUUID() }) as Promise<T>;
}

/** Expect a command to fail with an AppError code (and optionally a business-rule code). */
export async function expectError(p: Promise<unknown>, code: string, rule?: string): Promise<void> {
  try {
    await p;
  } catch (e) {
    const err = e as { code?: string; rule?: string; message?: string };
    if (err.code !== code || (rule && err.rule !== rule)) throw new Error(`Expected ${code}${rule ? `/${rule}` : ""}, got ${err.code}/${err.rule}: ${err.message}`);
    return;
  }
  throw new Error(`Expected ${code}${rule ? `/${rule}` : ""} but the command succeeded`);
}

export const rid = () => randomUUID().replace(/-/g, "");

/** In-memory Meta provider for tests (real credentials are never used in CI). */
export class FakeWhatsApp implements WhatsAppProvider {
  sent: { to: string; kind: string; name?: string; params?: string[]; body?: string }[] = [];
  failNext = 0;
  async sendTemplate(to: string, name: string, _lang: string, params: string[]) {
    if (this.failNext > 0) {
      this.failNext--;
      return { ok: false, error: { code: "META_131000", message: "Something went wrong", retryable: true } };
    }
    this.sent.push({ to, kind: "template", name, params });
    return { ok: true, waMessageId: `wamid.${rid()}` };
  }
  async sendText(to: string, body: string) {
    this.sent.push({ to, kind: "text", body });
    return { ok: true, waMessageId: `wamid.${rid()}` };
  }
  templates: { name: string; language: string; status: string; category: string }[] = [];
  async listTemplates() {
    return this.templates;
  }
  webhookUrl: string | null = null;
  async connectWebhook(url: string) {
    this.webhookUrl = url;
    return { ok: true };
  }
  async createTemplate(t: { name: string; languageCode: string; category: string; body: string; examples: string[] }) {
    if (this.templates.some((x) => x.name === t.name && x.language === t.languageCode)) return { ok: false, alreadyExists: true, error: "already exists" };
    this.templates.push({ name: t.name, language: t.languageCode, status: "PENDING", category: t.category });
    return { ok: true, status: "PENDING" };
  }
}

export function installFakeWhatsApp(): FakeWhatsApp {
  const fake = new FakeWhatsApp();
  setWhatsAppProvider(fake);
  return fake;
}

export const futureDate = (days: number) => {
  const d = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
};

/** Next date (from tomorrow) that is not a Sunday — default working hours close on Sunday. */
export function nextWorkingDay(offset = 1): string {
  for (let i = offset; i < offset + 7; i++) {
    const key = futureDate(i);
    if (new Date(`${key}T12:00:00+05:30`).getUTCDay() !== 0) return key;
  }
  return futureDate(offset);
}
