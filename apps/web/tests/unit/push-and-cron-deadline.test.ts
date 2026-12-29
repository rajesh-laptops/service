/** 10 AM reminder timeouts: pushes use HTTP/1.1 (no lingering HTTP/2 session); jobs have a deadline. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "../setup/fake-firestore";

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb, legacy: 0, sent: 0 }));
vi.mock("../../../../packages/server/src/firebase", async (orig) => ({ ...(await orig<object>()), db: () => h.db, getAdminApp: () => ({}) }));
vi.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({
    enableLegacyHttpTransport: () => void h.legacy++,
    sendEachForMulticast: async ({ tokens }: { tokens: string[] }) => {
      h.sent += tokens.length;
      return { successCount: tokens.length, failureCount: 0, responses: tokens.map(() => ({ success: true })) };
    },
  }),
}));

import { deliverPushForNotification } from "../../../../packages/server/src/notifications/push";
import { withDeadline } from "@/lib/cron/deadline";

afterEach(() => vi.useRealTimers());

describe("push delivery", () => {
  it("uses the HTTP/1.1 transport once per process and sends", async () => {
    h.db = new FakeDb();
    await h.db.doc("notifications/n1").set({ id: "n1", recipientUid: "s1", recipientRole: null, title: "TEST – Claude – delete me", body: "x", link: "/staff/attendance" });
    await h.db.doc("notifications/n2").set({ id: "n2", recipientUid: "s1", recipientRole: null, title: "TEST – Claude – delete me", body: "y", link: "/staff/attendance" });
    await h.db.doc("pushTokens/t1").set({ uid: "s1", token: "tok-1", role: "staff" });
    expect((await deliverPushForNotification("n1")).sent).toBe(1);
    expect((await deliverPushForNotification("n2")).sent).toBe(1);
    expect(h.legacy).toBe(1);
  });
});

describe("cron deadline", () => {
  it("ends a stuck job with a clear error before the platform limit", async () => {
    vi.useFakeTimers();
    const p = withDeadline(new Promise(() => undefined), 90_000, "sendAttendanceReminders");
    const check = expect(p).rejects.toThrow("sendAttendanceReminders did not finish within 90 s");
    await vi.advanceTimersByTimeAsync(90_000);
    await check;
  });
  it("passes a finished job's result through", async () => {
    await expect(withDeadline(Promise.resolve({ sent: 3 }), 90_000, "x")).resolves.toEqual({ sent: 3 });
  });
});
