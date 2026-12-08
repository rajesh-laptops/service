import { FieldValue, type Timestamp } from "firebase-admin/firestore";
import { writeAuditNow } from "../audit";
import { actorOf, type CommandContext } from "../context";
import { AppError } from "../errors";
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

export function gbpClient(env: Record<string, string | undefined> = process.env) {
  return { clientId: env.GBP_CLIENT_ID?.trim() || null, clientSecret: env.GBP_CLIENT_SECRET?.trim() || null };
}

/** OAuth redirect URI registered in Google Cloud Console (exactly this value). */
export function gbpRedirectUri(env: Record<string, string | undefined> = process.env): string {
  const explicit = env.GBP_REDIRECT_URI?.trim();
  if (explicit) return explicit;
  const base = (env.NEXT_PUBLIC_APP_URL || env.NEXT_PUBLIC_SITE_URL || "https://laptoprefix.in").trim().replace(/\/+$/, "");
  return `${base}/api/google/oauth/callback`;
}

export async function resolveGbpConfig(env: Record<string, string | undefined> = process.env): Promise<GbpResolvedConfig> {
  const { clientId, clientSecret } = gbpClient(env);
  const envToken = env.GBP_REFRESH_TOKEN?.trim() || null;
  const stored = envToken ? null : ((await secretRef().get()).data() as StoredGbp | undefined) ?? null;
  const refreshToken = envToken ?? stored?.refreshToken ?? null;
  const accountId = env.GBP_ACCOUNT_ID?.trim() || stored?.accountId || null;
  const locationId = env.GBP_LOCATION_ID?.trim() || stored?.locationId || null;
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
  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", gbpRedirectUri(env));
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
  if (status === 400 && /invalid_grant/.test(reason)) return "Google access has expired or was removed. Click “Connect Google” again.";
  if (status === 401) return "Google rejected the access token. Click “Connect Google” again.";
  if (status === 403) return `Google denied access (${reason || "permission denied"}). Make sure the Google account manages this Business Profile and the Business Profile APIs are enabled and approved for your Cloud project.`;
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
  const res = await googleFetch(fetcher, TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: gbpRedirectUri(), grant_type: "authorization_code" }),
  });
  const tokens = (await res.json()) as { refresh_token?: string; scope?: string };
  if (!tokens.refresh_token) throw new AppError("INTERNAL", "Google did not return a refresh token. Remove the app's access at myaccount.google.com/permissions and connect again.", { expose: true });
  if (tokens.scope && !tokens.scope.includes(GBP_SCOPE)) throw new AppError("FORBIDDEN", "The Business Profile permission was not granted. Connect again and allow access.", { expose: true });
  await secretRef().set({ refreshToken: tokens.refresh_token, connectedAt: FieldValue.serverTimestamp(), connectedBy: actor.uid }, { merge: true });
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
