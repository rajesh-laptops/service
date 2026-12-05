import type { AccountStatus, DealerPermission, Locale, Permission, UserRole } from "@lsc/constants";
import type { Actor } from "@lsc/shared-types";

/** The verified identity behind a command. Never derived from client-supplied fields. */
export interface Caller {
  uid: string;
  role: UserRole;
  status: AccountStatus;
  permissions: Permission[];
  dealerPermissions: DealerPermission[];
  displayName: string;
  email: string | null;
  phone: string | null;
  customerId: string | null;
  dealerId: string | null;
  preferredLocale: Locale;
}

export interface CommandContext {
  caller: Caller | null;
  requestId: string;
  ip: string | null;
  now: Date;
}

export function actorOf(ctx: CommandContext): Actor {
  if (!ctx.caller) return { uid: "public", name: "Website", role: "public" };
  return { uid: ctx.caller.uid, name: ctx.caller.displayName, role: ctx.caller.role };
}

export const SYSTEM_ACTOR: Actor = { uid: "system", name: "System", role: "system" };
