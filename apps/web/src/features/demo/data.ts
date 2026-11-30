/**
 * DEMO DATA — FOR DESIGN PREVIEW ONLY.
 *
 * These records are fictional, generated deterministically in the browser, displayed only
 * when an admin turns on "Demo preview", and are NEVER written to Firebase or any API.
 * Names and phone numbers are invented. Do not import this module from repositories'
 * live code paths or from server code.
 */
import { addDays, subDays, subHours, subMinutes } from "date-fns";
import type { BookingStatus, ServiceJobStatus, StaffRole } from "@lsc/constants";
import { toBusinessDateKey } from "@/lib/utils/format";
import type {
  ActivityLogEntry,
  Booking,
  Customer,
  Dealer,
  ServiceJob,
  StaffMember,
  WhatsAppTemplate,
} from "@lsc/shared-types";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

const FIRST = [
  "Ravi",
  "Lakshmi",
  "Suresh",
  "Priya",
  "Anil",
  "Kavya",
  "Mahesh",
  "Sravani",
  "Rahul",
  "Divya",
  "Venkat",
  "Anjali",
  "Kiran",
  "Meena",
  "Arjun",
  "Swathi",
  "Naveen",
  "Pooja",
  "Sandeep",
  "Keerthi",
  "Vijay",
  "Neha",
  "Harsha",
  "Deepika",
];
const LAST = [
  "Reddy",
  "Sharma",
  "Rao",
  "Kumar",
  "Naidu",
  "Verma",
  "Gupta",
  "Patel",
  "Chowdary",
  "Iyer",
  "Singh",
  "Varma",
];
const MODELS: Record<string, string[]> = {
  Dell: ["Inspiron 15 3520", "Latitude 5420", "Vostro 3510", "XPS 13 9310"],
  HP: ["Pavilion 15", "EliteBook 840 G8", "Victus 16", "ProBook 450 G9"],
  Lenovo: ["IdeaPad Slim 3", "ThinkPad E14", "Legion 5", "ThinkBook 15"],
  Asus: ["VivoBook 15", "TUF Gaming F15", "ZenBook 14"],
  Acer: ["Aspire 7", "Nitro 5", "Swift 3"],
  Apple: ["MacBook Air M1", "MacBook Pro 14"],
};
const PROBLEMS = [
  "Display flickering",
  "Battery not charging",
  "Keyboard keys not working",
  "Overheating and shutdown",
  "No power",
  "Broken hinge",
  "Slow performance, SSD upgrade",
  "Liquid spill damage",
  "Wi-Fi not detecting",
  "Blue screen on boot",
  "Charging port loose",
  "Fan noise",
];

const pick = <T>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length)]!;
const phone = (r: () => number) => `+919${Math.floor(100000000 + r() * 899999999)}`.slice(0, 13);

/** An instant at hh:mm on the given day in Asia/Kolkata, independent of the viewer's timezone. */
function istAt(day: Date, hour: number, minute: number): Date {
  return new Date(
    `${toBusinessDateKey(day)}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+05:30`,
  );
}

let cache: ReturnType<typeof build> | null = null;
let cacheDay = "";

function build(now: Date) {
  const r = rng(20261130);
  const staff: StaffMember[] = [
    ["Prakash Reddy", "manager"],
    ["Sai Teja", "technician"],
    ["Imran Khan", "technician"],
    ["Bhavani Devi", "front_desk"],
    ["Ramesh Babu", "technician"],
    ["Gopi Krishna", "technician"],
    ["Sunitha Rao", "front_desk"],
    ["Ajay Varma", "technician"],
  ].map(([name, role], i) => ({
    id: `demo-stf-${i + 1}`,
    displayId: `STF-${String(i + 1).padStart(3, "0")}`,
    name: name!,
    phone: phone(r),
    email: `${name!.split(" ")[0]!.toLowerCase()}@example.com`,
    staffRole: role as StaffRole,
    status: i === 7 ? "inactive" : "active",
    joinedAt: subDays(now, 90 + i * 70).toISOString(),
    activeJobCount: role === "technician" && i !== 7 ? 2 + (i % 4) : 0,
    createdAt: subDays(now, 90 + i * 70).toISOString(),
    updatedAt: subDays(now, i).toISOString(),
  }));
  const technicians = staff.filter((s) => s.staffRole === "technician" && s.status === "active");

  const dealers: Dealer[] = [
    ["Sri Sai Computers", "Srinivas Rao", "Vijayawada"],
    ["Tech Point Solutions", "Mohammed Ali", "Hyderabad"],
    ["Laxmi Laptop World", "Laxman Naidu", "Guntur"],
    ["Digital Care Hub", "Pavan Kumar", "Warangal"],
    ["Krishna Infotech", "Krishna Murthy", "Nellore"],
    ["Royal Systems", "Rajesh Gupta", "Visakhapatnam"],
  ].map(([business, owner, city], i) => ({
    id: `demo-dlr-${i + 1}`,
    displayId: `DLR-${String(i + 1).padStart(3, "0")}`,
    businessName: business!,
    ownerName: owner!,
    phone: phone(r),
    email: `contact${i + 1}@example.com`,
    address: `${12 + i * 7}-${3 + i}, Main Road`,
    city: city!,
    status: i === 5 ? "inactive" : "active",
    totalSubmissions: 4 + Math.floor(r() * 40),
    pendingSettlementPaise: Math.floor(r() * 60) * 50000,
    createdAt: subDays(now, 200 + i * 30).toISOString(),
    updatedAt: subDays(now, i).toISOString(),
  }));

  const customers: Customer[] = Array.from({ length: 26 }, (_, i) => {
    const name = `${FIRST[i % FIRST.length]} ${pick(r, LAST)}`;
    const created = subDays(now, Math.floor(r() * 300) + 1);
    return {
      id: `demo-cus-${i + 1}`,
      displayId: `CUS-${String(1000 + i)}`,
      name,
      phone: phone(r),
      email: r() > 0.4 ? `${name.split(" ")[0]!.toLowerCase()}${i}@example.com` : undefined,
      address: r() > 0.5 ? `Flat ${100 + i}, Benz Circle, Vijayawada` : undefined,
      preferredLocale: pick(r, ["en", "te", "te", "hi"] as const),
      whatsappOptIn: r() > 0.2,
      totalServices: 0,
      createdAt: created.toISOString(),
      updatedAt: created.toISOString(),
      dealerId: r() > 0.75 ? pick(r, dealers).id : undefined,
    };
  });

  const statuses: ServiceJobStatus[] = [
    "received",
    "diagnosing",
    "waiting_approval",
    "approved",
    "in_repair",
    "waiting_parts",
    "quality_check",
    "ready_for_collection",
    "delivered",
    "cancelled",
  ];
  const weights = [3, 4, 4, 2, 6, 3, 2, 4, 8, 1];
  const weightedStatus = () => {
    let x = r() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < statuses.length; i++) {
      x -= weights[i]!;
      if (x <= 0) return statuses[i]!;
    }
    return "received";
  };

  const serviceJobs: ServiceJob[] = Array.from({ length: 38 }, (_, i) => {
    const customer = pick(r, customers);
    const brand = pick(r, Object.keys(MODELS));
    const registered = subHours(now, Math.floor(r() * 24 * 21));
    const status = weightedStatus();
    const tech = status === "received" ? undefined : pick(r, technicians);
    customer.totalServices += 1;
    if (!customer.lastServiceAt || customer.lastServiceAt < registered.toISOString())
      customer.lastServiceAt = registered.toISOString();
    return {
      id: `demo-srv-${i + 1}`,
      displayId: `SRV-2026-${String(410 + i).padStart(6, "0")}`,
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      dealerId: customer.dealerId,
      laptop: { brand, model: pick(r, MODELS[brand]!), serialNumber: `SN${Math.floor(r() * 1e8)}` },
      problem: pick(r, PROBLEMS),
      status,
      assignedTechnicianId: tech?.id,
      assignedTechnicianName: tech?.name,
      estimatedCostPaise: Math.floor(r() * 80 + 10) * 10000,
      registeredAt: registered.toISOString(),
      createdAt: registered.toISOString(),
      updatedAt: registered.toISOString(),
    };
  });

  const bookingStatuses: BookingStatus[] = [
    "pending",
    "confirmed",
    "rescheduled",
    "completed",
    "cancelled",
  ];
  const bookings: Booking[] = Array.from({ length: 34 }, (_, i) => {
    const customer = pick(r, customers);
    const dayOffset = Math.floor(r() * 24) - 12;
    const at = istAt(addDays(now, dayOffset), 10 + Math.floor(r() * 8), pick(r, [0, 30]));
    const past = at < now;
    const status: BookingStatus = past
      ? pick(r, ["completed", "completed", "cancelled", "completed"] as const)
      : pick(r, bookingStatuses.slice(0, 3));
    const brand = pick(r, Object.keys(MODELS));
    return {
      id: `demo-bkg-${i + 1}`,
      displayId: `BKG-2026-${String(820 + i).padStart(6, "0")}`,
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      laptopBrand: brand,
      laptopModel: pick(r, MODELS[brand]!),
      issueSummary: pick(r, PROBLEMS),
      status,
      appointmentAt: at.toISOString(),
      channel: pick(r, ["walk_in", "phone", "whatsapp", "web", "dealer"] as const),
      notes: r() > 0.6 ? "Customer requested a call before starting repair." : undefined,
      createdAt: subDays(at, 2).toISOString(),
      updatedAt: subDays(at, 1).toISOString(),
    };
  });
  // A few bookings for today so the dashboard has a "today" signal.
  bookings.slice(0, 4).forEach((b, i) => {
    b.appointmentAt = istAt(now, 10 + i * 2, 0).toISOString();
    b.status = i === 0 ? "completed" : "confirmed";
  });

  const activity: ActivityLogEntry[] = [
    {
      type: "service_status_changed",
      message: `${serviceJobs[0]!.displayId} moved to In repair`,
      actorName: "Sai Teja",
      actorRole: "staff",
      minutes: 12,
    },
    {
      type: "booking_created",
      message: `New booking ${bookings[5]!.displayId} for ${bookings[5]!.customerName}`,
      actorName: "Bhavani Devi",
      actorRole: "staff",
      minutes: 38,
    },
    {
      type: "service_registered",
      message: `Laptop registered: ${serviceJobs[1]!.laptop.brand} ${serviceJobs[1]!.laptop.model}`,
      actorName: "Sunitha Rao",
      actorRole: "staff",
      minutes: 75,
    },
    {
      type: "whatsapp_sent",
      message: `Pickup reminder sent to ${serviceJobs[2]!.customerName}`,
      actorName: "Automation",
      actorRole: "admin",
      minutes: 130,
    },
    {
      type: "dealer_created",
      message: `Dealer submission from ${dealers[1]!.businessName}`,
      actorName: dealers[1]!.ownerName,
      actorRole: "dealer",
      minutes: 220,
    },
    {
      type: "customer_created",
      message: `Customer profile created for ${customers[3]!.name}`,
      actorName: "Bhavani Devi",
      actorRole: "staff",
      minutes: 310,
    },
  ].map((a, i) => ({
    id: `demo-act-${i}`,
    type: a.type as ActivityLogEntry["type"],
    message: a.message,
    actorName: a.actorName,
    actorRole: a.actorRole as ActivityLogEntry["actorRole"],
    at: subMinutes(now, a.minutes).toISOString(),
  }));

  const templates: WhatsAppTemplate[] = [
    {
      id: "demo-tpl-1",
      name: "booking_confirmation",
      language: "en",
      category: "utility",
      status: "approved",
      bodyPreview:
        "Hi {{1}}, your laptop service appointment is confirmed for {{2}}. Booking ID: {{3}}.",
      variables: ["name", "time", "booking_id"],
    },
    {
      id: "demo-tpl-2",
      name: "job_status_update",
      language: "te",
      category: "utility",
      status: "approved",
      bodyPreview: "నమస్తే {{1}}, మీ ల్యాప్‌టాప్ ({{2}}) స్థితి: {{3}}.",
      variables: ["name", "job_id", "status"],
    },
    {
      id: "demo-tpl-3",
      name: "estimate_approval",
      language: "en",
      category: "utility",
      status: "pending",
      bodyPreview: "Hi {{1}}, the repair estimate for {{2}} is {{3}}. Reply YES to approve.",
      variables: ["name", "job_id", "amount"],
    },
    {
      id: "demo-tpl-4",
      name: "ready_for_collection",
      language: "hi",
      category: "utility",
      status: "approved",
      bodyPreview: "नमस्ते {{1}}, आपका लैपटॉप ({{2}}) तैयार है। कृपया इसे ले जाएँ।",
      variables: ["name", "job_id"],
    },
    {
      id: "demo-tpl-5",
      name: "festival_offer",
      language: "en",
      category: "marketing",
      status: "rejected",
      bodyPreview: "Get 10% off on laptop servicing this festive season!",
      variables: [],
    },
  ];

  return { staff, dealers, customers, serviceJobs, bookings, activity, templates };
}

/** Returns the demo dataset, regenerated once per day so relative dates stay current. */
export function getDemoData(now: Date = new Date()) {
  const day = now.toISOString().slice(0, 10);
  if (!cache || cacheDay !== day) {
    cache = build(now);
    cacheDay = day;
  }
  return cache;
}
