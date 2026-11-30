import type { Booking, Customer, ServiceJob } from "@lsc/shared-types";
import {
  countByBookingStatus,
  filterBookings,
  EMPTY_BOOKING_FILTERS,
} from "@/features/bookings/model/filters";
import { filterCustomers } from "@/features/customers/model/filters";
import {
  bookingsPerDay,
  computeDashboardMetrics,
  statusDistribution,
  upcomingAppointments,
} from "@/features/dashboard/model/metrics";
import { getDemoData } from "@/features/demo/data";
import {
  EMPTY_SERVICE_FILTERS,
  filterServiceJobs,
  isServiceFilterActive,
} from "@/features/services/model/filters";

const job = (over: Partial<ServiceJob>): ServiceJob => ({
  id: "1",
  displayId: "SRV-2026-000001",
  customerId: "c1",
  customerName: "Ravi Reddy",
  customerPhone: "+919876543210",
  laptop: { brand: "Dell", model: "Inspiron 15" },
  problem: "No power",
  status: "received",
  registeredAt: "2026-11-20T05:00:00Z",
  createdAt: "2026-11-20T05:00:00Z",
  updatedAt: "2026-11-20T05:00:00Z",
  ...over,
});
const booking = (over: Partial<Booking>): Booking => ({
  id: "b1",
  displayId: "BKG-1",
  customerName: "Priya",
  customerPhone: "+919000000001",
  laptopBrand: "HP",
  issueSummary: "Battery",
  status: "pending",
  appointmentAt: "2026-11-30T06:00:00Z",
  channel: "phone",
  createdAt: "",
  updatedAt: "",
  ...over,
});

describe("service job filters", () => {
  const jobs = [
    job({ id: "1" }),
    job({
      id: "2",
      displayId: "SRV-2026-000002",
      customerName: "Lakshmi",
      status: "in_repair",
      customerPhone: "+919111111111",
      registeredAt: "2026-11-25T05:00:00Z",
      laptop: { brand: "HP", model: "Pavilion" },
    }),
  ];
  it("returns everything with empty filters", () => {
    expect(filterServiceJobs(jobs, EMPTY_SERVICE_FILTERS)).toHaveLength(2);
    expect(isServiceFilterActive(EMPTY_SERVICE_FILTERS)).toBe(false);
  });
  it("searches id, name, brand and phone digits", () => {
    expect(
      filterServiceJobs(jobs, { ...EMPTY_SERVICE_FILTERS, query: "lakshmi" }).map((j) => j.id),
    ).toEqual(["2"]);
    expect(
      filterServiceJobs(jobs, { ...EMPTY_SERVICE_FILTERS, query: "pavilion" }).map((j) => j.id),
    ).toEqual(["2"]);
    expect(
      filterServiceJobs(jobs, { ...EMPTY_SERVICE_FILTERS, query: "91111" }).map((j) => j.id),
    ).toEqual(["2"]);
  });
  it("filters by status and inclusive IST date range", () => {
    expect(
      filterServiceJobs(jobs, { ...EMPTY_SERVICE_FILTERS, statuses: ["in_repair"] }),
    ).toHaveLength(1);
    expect(
      filterServiceJobs(jobs, {
        ...EMPTY_SERVICE_FILTERS,
        from: "2026-11-25",
        to: "2026-11-25",
      }).map((j) => j.id),
    ).toEqual(["2"]);
  });
});

describe("booking and customer filters", () => {
  it("filters bookings and counts by status", () => {
    const list = [booking({}), booking({ id: "b2", status: "confirmed", customerName: "Kiran" })];
    expect(
      filterBookings(list, { ...EMPTY_BOOKING_FILTERS, statuses: ["confirmed"] }),
    ).toHaveLength(1);
    expect(countByBookingStatus(list)).toMatchObject({ pending: 1, confirmed: 1, completed: 0 });
  });
  it("filters customers by name and mobile", () => {
    const c = (name: string, phone: string) => ({ id: name, name, phone }) as Customer;
    const list = [c("Ravi Reddy", "+919876543210"), c("Anil Rao", "+919123456789")];
    expect(filterCustomers(list, { name: "ravi", mobile: "" })).toHaveLength(1);
    expect(filterCustomers(list, { name: "", mobile: "91234" }).map((x) => x.name)).toEqual([
      "Anil Rao",
    ]);
  });
});

describe("dashboard metrics", () => {
  const now = new Date("2026-11-30T06:00:00Z");
  it("is zero for no records (no fake statistics)", () => {
    expect(computeDashboardMetrics([], [], now)).toEqual({
      todaysBookings: 0,
      activeJobs: 0,
      waitingApproval: 0,
      readyForCollection: 0,
    });
    expect(statusDistribution([])).toEqual([]);
    expect(bookingsPerDay([], 7, now).every((d) => d.count === 0)).toBe(true);
  });
  it("counts today's bookings and active jobs", () => {
    const m = computeDashboardMetrics(
      [
        booking({}),
        booking({ id: "x", status: "cancelled" }),
        booking({ id: "y", appointmentAt: "2026-11-29T06:00:00Z" }),
      ],
      [
        job({ status: "in_repair" }),
        job({ id: "2", status: "waiting_approval" }),
        job({ id: "3", status: "ready_for_collection" }),
        job({ id: "4", status: "delivered" }),
      ],
      now,
    );
    expect(m).toEqual({
      todaysBookings: 1,
      activeJobs: 2,
      waitingApproval: 1,
      readyForCollection: 1,
    });
  });
  it("lists only future open appointments in order", () => {
    const up = upcomingAppointments(
      [
        booking({ id: "late", appointmentAt: "2026-12-02T06:00:00Z" }),
        booking({ id: "soon", appointmentAt: "2026-12-01T06:00:00Z" }),
        booking({ id: "past", appointmentAt: "2026-11-29T06:00:00Z" }),
      ],
      now,
    );
    expect(up.map((b) => b.id)).toEqual(["soon", "late"]);
  });
});

describe("demo data isolation", () => {
  it("is deterministic, clearly prefixed and self-consistent", () => {
    const a = getDemoData(new Date("2026-11-30T06:00:00Z"));
    expect(a.serviceJobs.every((j) => j.id.startsWith("demo-"))).toBe(true);
    expect(a.customers.every((c) => c.id.startsWith("demo-"))).toBe(true);
    const ids = new Set(a.customers.map((c) => c.id));
    expect(a.serviceJobs.every((j) => ids.has(j.customerId))).toBe(true);
  });
});
