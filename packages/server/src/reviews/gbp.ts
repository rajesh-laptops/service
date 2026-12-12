import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { FieldValue, type Timestamp } from "firebase-admin/firestore";
import { writeAuditNow } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { AppError } from "../errors";
import { COLLECTIONS } from "@lsc/constants";
import { db } from "../firebase";

/**
 * Google Business Profile (GBP) connection.
 *
 * The OAuth client (GBP_CLIENT_ID / GBP_CLIENT_SECRET) lives in server environment variables only.
 * The admin connects once with "Connect Google" (OAuth 2.0, offline access, business.manage scope);
 * the resulting refresh token is stored server-side in `serverSecrets/gbp`, a collection that the
 * Firestore rules never expose to any client. GBP_REFRESH_TOKEN / GBP_ACCOUNT_ID / GBP_LOCATION_ID
 * in the environment still work and take precedence (manual setup).
 */

export const GBP_SCOPE = "https://www.googleapis.com/auth/business.manage";
export const EXPECTED_PRODUCTION_REDIRECT_URI = "https://laptoprefix.in/api/google/oauth/callback";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";

const secretRef = () => db().collection("serverSecrets").doc("gbp");

interface StoredGbp {
  refreshToken?: string | null;
  accountId?: string | null;
  locationId?: string | null;
  locationTitle?: string | null;
  connectedAt?: Timestamp;
  connectedBy?: string | null;
}

export interface GbpResolvedConfig {
  clientId: string | null;
  clientSecret: string | null;
  refreshToken: string | null;
  accountId: string | null;
  locationId: string | null;
  locationTitle: string | null;
  /** Where the refresh token / location came from. */
  source: "env" | "connected" | null;
  clientConfigured: boolean;
  connected: boolean;
  configured: boolean;
}

export interface GbpOAuthDiagnostics {
  redirectUri: string;
  redirectUriSource: "GBP_REDIRECT_URI" | "NEXT_PUBLIC_APP_URL" | "NEXT_PUBLIC_SITE_URL" | "default";
  expectedProductionRedirectUri: string;
  matchesExpectedProduction: boolean;
  clientIdPreview: string | null;
  clientSecretConfigured: boolean;
  scope: string;
  issues: string[];
}

function cleanEnvValue(raw?: string): string | null {
  if (!raw) return null;
  let v = raw.replace(/[\r\n]+/g, "").trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1).trim();
  }
  return v || null;
}

function normalizeUrlOrigin(raw: string): URL | null {
  const withScheme = /^https?:\/\//i.test(raw)
    ? raw
    : /^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(raw)
      ? `http://${raw}`
      : `https://${raw}`;
  try {
    const u = new URL(withScheme);
    // Prevent apex vs www and http vs https mismatch on production domain.
    if (u.hostname.toLowerCase() === "www.laptoprefix.in" || u.hostname.toLowerCase() === "laptoprefix.in") {
      u.protocol = "https:";
      u.hostname = "laptoprefix.in";
      u.port = "";
    }
    return u;
  } catch {
    return null;
  }
}

export function gbpClient(env: Record<string, string | undefined> = process.env) {
  return { clientId: cleanEnvValue(env.GBP_CLIENT_ID), clientSecret: cleanEnvValue(env.GBP_CLIENT_SECRET) };
}

/** OAuth redirect URI registered in Google Cloud Console (exactly this value). */
export function gbpRedirectUri(env: Record<string, string | undefined> = process.env): string {
  const explicit = cleanEnvValue(env.GBP_REDIRECT_URI);
  if (explicit) {
    const parsed = normalizeUrlOrigin(explicit);
    if (!parsed) return explicit.replace(/\/+$/, "");
    let pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    if (parsed.hostname === "laptoprefix.in" && pathname === "/") {
      pathname = "/api/google/oauth/callback";
    }
    return `${parsed.origin}${pathname}`;
  }
  const rawBase = cleanEnvValue(env.NEXT_PUBLIC_APP_URL) || cleanEnvValue(env.NEXT_PUBLIC_SITE_URL) || "https://laptoprefix.in";
  const parsed = normalizeUrlOrigin(rawBase);
  const origin = parsed ? parsed.origin : "https://laptoprefix.in";
  return `${origin}/api/google/oauth/callback`;
}

/** Non-secret diagnostic snapshot showing the exact URI and OAuth client settings sent to Google. */
export function gbpDiagnostics(env: Record<string, string | undefined> = process.env): GbpOAuthDiagnostics {
  const { clientId, clientSecret } = gbpClient(env);
  const redirectUri = gbpRedirectUri(env);
  const redirectUriSource: GbpOAuthDiagnostics["redirectUriSource"] = cleanEnvValue(env.GBP_REDIRECT_URI)
    ? "GBP_REDIRECT_URI"
    : cleanEnvValue(env.NEXT_PUBLIC_APP_URL)
      ? "NEXT_PUBLIC_APP_URL"
      : cleanEnvValue(env.NEXT_PUBLIC_SITE_URL)
        ? "NEXT_PUBLIC_SITE_URL"
        : "default";

  const issues: string[] = [];
  if (!clientId) issues.push("Missing GBP_CLIENT_ID in server environment.");
  else if (!clientId.endsWith(".apps.googleusercontent.com")) {
    issues.push("GBP_CLIENT_ID does not look like a Google Web OAuth Client ID (*.apps.googleusercontent.com).");
  }
  if (!clientSecret) issues.push("Missing GBP_CLIENT_SECRET in server environment.");
  if (redirectUri !== EXPECTED_PRODUCTION_REDIRECT_URI) {
    issues.push(`Active redirect_uri (${redirectUri}) differs from ${EXPECTED_PRODUCTION_REDIRECT_URI}. Ensure Google Cloud Console Authorized redirect URIs matches character-for-character.`);
  }

  const clientIdPreview = clientId
    ? clientId.length > 24
      ? `${clientId.slice(0, 12)}…${clientId.slice(-26)}`
      : `${clientId.slice(0, 6)}…`
    : null;

  return {
    redirectUri,
    redirectUriSource,
    expectedProductionRedirectUri: EXPECTED_PRODUCTION_REDIRECT_URI,
    matchesExpectedProduction: redirectUri === EXPECTED_PRODUCTION_REDIRECT_URI,
    clientIdPreview,
    clientSecretConfigured: !!clientSecret,
    scope: GBP_SCOPE,
    issues,
  };
}

function oauthStateKey(env: Record<string, string | undefined> = process.env): string {
  return cleanEnvValue(env.GBP_CLIENT_SECRET) || cleanEnvValue(env.SESSION_SECRET) || cleanEnvValue(env.CRON_SECRET) || "lsc-gbp-oauth-state";
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Creates an HMAC-bound OAuth state token tied to the exact redirect_uri. */
export function createGbpOAuthState(redirectUri: string = gbpRedirectUri(), env: Record<string, string | undefined> = process.env): string {
  const nonce = randomBytes(20).toString("base64url");
  const sig = createHmac("sha256", oauthStateKey(env)).update(`${nonce}|${redirectUri}`).digest("base64url").slice(0, 24);
  return `v1.${nonce}.${sig}`;
}

/** Constant-time cookie equality + HMAC state verification bound to redirect_uri. */
export function verifyGbpOAuthState(
  state: string,
  expectedCookie: string,
  redirectUri: string = gbpRedirectUri(),
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!state || !expectedCookie || !safeEqual(state, expectedCookie)) return false;
  if (state.startsWith("v1.")) {
    const parts = state.split(".");
    if (parts.length !== 3 || !parts[1] || !parts[2]) return false;
    const expectedSig = createHmac("sha256", oauthStateKey(env)).update(`${parts[1]}|${redirectUri}`).digest("base64url").slice(0, 24);
    return safeEqual(parts[2], expectedSig);
  }
  return true;
}

export async function resolveGbpConfig(env: Record<string, string | undefined> = process.env): Promise<GbpResolvedConfig> {
  const { clientId, clientSecret } = gbpClient(env);
  const envToken = cleanEnvValue(env.GBP_REFRESH_TOKEN);
  const stored = envToken ? null : ((await secretRef().get()).data() as StoredGbp | undefined) ?? null;
  const refreshToken = envToken ?? stored?.refreshToken ?? null;
  const accountId = cleanEnvValue(env.GBP_ACCOUNT_ID) || stored?.accountId || null;
  const locationId = cleanEnvValue(env.GBP_LOCATION_ID) || stored?.locationId || null;
  const clientConfigured = !!(clientId && clientSecret);
  return {
    clientId,
    clientSecret,
    refreshToken,
    accountId,
    locationId,
    locationTitle: stored?.locationTitle ?? null,
    source: envToken ? "env" : stored?.refreshToken ? "connected" : null,
    clientConfigured,
    connected: clientConfigured && !!refreshToken,
    configured: clientConfigured && !!refreshToken && !!accountId && !!locationId,
  };
}

/** Consent screen URL. `prompt=consent` + offline access always returns a refresh token. */
export function buildGbpAuthUrl(state: string, env: Record<string, string | undefined> = process.env): string {
  const { clientId } = gbpClient(env);
  if (!clientId) throw new AppError("NOT_CONFIGURED", "Set GBP_CLIENT_ID and GBP_CLIENT_SECRET in Vercel first.", { expose: true });
  const redirectUri = gbpRedirectUri(env);
  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GBP_SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  return url.toString();
}

/** Explains Google API failures in words the owner can act on. */
export function explainGoogleError(status: number, body: string): string {
  const reason = (() => {
    try {
      const j = JSON.parse(body) as { error?: { message?: string; status?: string } | string; error_description?: string };
      if (typeof j.error === "string") return j.error_description ? `${j.error}: ${j.error_description}` : j.error;
      return j.error?.message ?? "";
    } catch {
      return body.slice(0, 200);
    }
  })();
  if (/redirect_uri_mismatch/.test(reason)) {
    return `redirect_uri_mismatch: Google Cloud Console must authorise the exact redirect URI ${gbpRedirectUri()}.`;
  }
  if (/invalid_client/.test(reason)) {
    return "invalid_client: Verify GBP_CLIENT_ID and GBP_CLIENT_SECRET in Vercel match the Web OAuth Client in Google Cloud Console.";
  }
  if (status === 400 && /invalid_grant/.test(reason)) return "Google access has expired or was removed. Click “Connect Google” again.";
  if (status === 401) return "Google rejected the access token. Click “Connect Google” again.";
  if (status === 403 && /SERVICE_DISABLED|has not been used in project|is disabled/i.test(body)) {
    return `A Business Profile API is not enabled in your Google Cloud project (${reason.slice(0, 160)}). Enable it in APIs & Services → Library and try again.`;
  }
  if (status === 403) return `Google denied access (${reason || "permission denied"}). Make sure the Google account manages this Business Profile and the Business Profile APIs are enabled and approved for your Cloud project.`;
  // A brand-new Cloud project has quota 0 until Google approves Business Profile API access.
  if (status === 429 && /limit[^0-9]{0,40}\b0\b|quota_limit_value"?\s*[:=]\s*"?0\b|Requests per minute/i.test(body)) {
    return "Google has not approved Business Profile API access for this Cloud project yet (quota is 0). Apply with the GBP API contact form → “Application for Basic API Access”; syncing starts once the quota shows 300.";
  }
  if (status === 429) return "Google API quota reached. Try again later.";
  return `Google API error ${status}${reason ? `: ${reason}` : ""}`;
}

async function googleFetch(fetcher: typeof fetch, input: string | URL, init?: RequestInit) {
  // Retry Google's temporary failures (429 / 5xx / network) before giving up.
  let res: Response | null = null;
  for (const wait of [0, 600, 1800]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      res = await fetcher(input, init);
    } catch (e) {
      if (wait === 1800) throw e;
      continue;
    }
    if (res.status !== 429 && res.status < 500) break;
    // Quota 0 (project not approved yet) never clears by retrying.
    if (res.status === 429 && /limit[^0-9]{0,40}\b0\b|quota_limit_value"?\s*[:=]\s*"?0\b/i.test(await res.clone().text().catch(() => ""))) break;
  }
  if (!res) throw new AppError("INTERNAL", "Could not reach Google. Try again.", { expose: true });
  if (!res.ok) throw new AppError(res.status === 429 ? "RATE_LIMITED" : "INTERNAL", explainGoogleError(res.status, await res.text().catch(() => "")), { expose: true });
  return res;
}

/** Fresh access token from the stored/env refresh token. */
export async function gbpAccessToken(cfg: GbpResolvedConfig, fetcher: typeof fetch = fetch): Promise<string> {
  if (!cfg.clientConfigured) throw new AppError("NOT_CONFIGURED", "Set GBP_CLIENT_ID and GBP_CLIENT_SECRET in Vercel.", { expose: true });
  if (!cfg.refreshToken) throw new AppError("NOT_CONFIGURED", "Google Business Profile is not connected. Click “Connect Google”.", { expose: true });
  const res = await googleFetch(fetcher, TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cfg.clientId!, client_secret: cfg.clientSecret!, refresh_token: cfg.refreshToken, grant_type: "refresh_token" }),
  });
  return ((await res.json()) as { access_token: string }).access_token;
}

/** OAuth callback: exchange the code and store the refresh token server-side. */
export async function completeGbpOAuth(code: string, actor: { uid: string; name: string }, fetcher: typeof fetch = fetch) {
  const { clientId, clientSecret } = gbpClient();
  if (!clientId || !clientSecret) throw new AppError("NOT_CONFIGURED", "Set GBP_CLIENT_ID and GBP_CLIENT_SECRET in Vercel first.", { expose: true });
  const redirectUri = gbpRedirectUri();
  const res = await googleFetch(fetcher, TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }),
  });
  const tokens = (await res.json()) as { refresh_token?: string; scope?: string };
  if (!tokens.refresh_token) throw new AppError("INTERNAL", "Google did not return a refresh token. Remove the app's access at myaccount.google.com/permissions and connect again.", { expose: true });
  if (tokens.scope && !tokens.scope.includes(GBP_SCOPE)) throw new AppError("FORBIDDEN", "The Business Profile permission was not granted. Connect again and allow access.", { expose: true });
  await secretRef().set({ refreshToken: tokens.refresh_token, connectedAt: FieldValue.serverTimestamp(), connectedBy: actor.uid }, { merge: true });
  // Errors saved before connecting ("Click Connect Google…", "access expired") no longer apply.
  await db().collection(COLLECTIONS.reviewSync).doc("status").set({ lastError: null, needsReconnect: false }, { merge: true });
  await writeAuditNow({ action: "reviews.gbp_connect", actor: { uid: actor.uid, name: actor.name, role: "admin" } as never, targetType: "settings", targetId: "gbp", summary: "Connected Google Business Profile" });
  // Pick the location automatically when the account manages exactly one.
  const locations = await listGbpLocationsInternal(fetcher).catch(() => []);
  if (locations.length === 1) await saveLocation(locations[0]!);
  return { locations: locations.length };
}

export interface GbpLocation {
  accountId: string;
  accountName: string;
  locationId: string;
  title: string;
  address: string | null;
}

async function listGbpLocationsInternal(fetcher: typeof fetch = fetch): Promise<GbpLocation[]> {
  const cfg = await resolveGbpConfig();
  const token = await gbpAccessToken(cfg, fetcher);
  const auth = { headers: { Authorization: `Bearer ${token}` } };
  const accountsRes = await googleFetch(fetcher, "https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20", auth);
  const accounts = ((await accountsRes.json()) as { accounts?: { name: string; accountName?: string }[] }).accounts ?? [];
  const out: GbpLocation[] = [];
  for (const a of accounts) {
    const url = new URL(`https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations`);
    url.searchParams.set("readMask", "name,title,storefrontAddress");
    url.searchParams.set("pageSize", "100");
    const res = await googleFetch(fetcher, url, auth);
    const locs = ((await res.json()) as { locations?: { name: string; title?: string; storefrontAddress?: { addressLines?: string[]; locality?: string } }[] }).locations ?? [];
    for (const l of locs) {
      out.push({
        accountId: a.name.replace(/^accounts\//, ""),
        accountName: a.accountName ?? a.name,
        locationId: l.name.replace(/^locations\//, ""),
        title: l.title ?? l.name,
        address: l.storefrontAddress ? [...(l.storefrontAddress.addressLines ?? []), l.storefrontAddress.locality].filter(Boolean).join(", ") : null,
      });
    }
  }
  return out;
}

async function saveLocation(l: Pick<GbpLocation, "accountId" | "locationId" | "title">) {
  await secretRef().set({ accountId: l.accountId, locationId: l.locationId, locationTitle: l.title }, { merge: true });
}

/** Admin: locations the connected Google account manages (for choosing which one to sync). */
export async function listGbpLocations(_ctx: CommandContext) {
  return { locations: await listGbpLocationsInternal() };
}

export async function selectGbpLocation(ctx: CommandContext, input: { accountId: string; locationId: string }) {
  const locations = await listGbpLocationsInternal();
  const match = locations.find((l) => l.accountId === input.accountId && l.locationId === input.locationId);
  if (!match) throw new AppError("NOT_FOUND", "That location is not managed by the connected Google account.", { expose: true });
  await saveLocation(match);
  await writeAuditNow({ action: "reviews.gbp_location", actor: actorOf(ctx), targetType: "settings", targetId: "gbp", summary: `Google reviews location: ${match.title}`, requestId: ctx.requestId });
  return { title: match.title };
}

export async function disconnectGbp(ctx: CommandContext) {
  await secretRef().delete();
  await writeAuditNow({ action: "reviews.gbp_disconnect", actor: actorOf(ctx), targetType: "settings", targetId: "gbp", summary: "Disconnected Google Business Profile", requestId: ctx.requestId });
  return { disconnected: true };
}
