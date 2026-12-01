import type { ProblemCategory } from "@lsc/constants";

export type ServiceGroup =
  | "Motherboard & Power"
  | "Hardware & Display"
  | "Upgrades & Software"
  | "MacBook & Accessories";

export interface ServiceFaq {
  question: string;
  answer: string;
}

export interface ServiceCatalogItem {
  slug: string;
  title: string;
  shortTitle: string;
  group: ServiceGroup;
  bookingCategory: ProblemCategory;
  image: string;
  imageAlt: string;
  summary: string;
  overview: string;
  symptoms: string[];
  repairProcess: string[];
  faqs: ServiceFaq[];
}

export const SERVICE_GROUPS: readonly ServiceGroup[] = [
  "Motherboard & Power",
  "Hardware & Display",
  "Upgrades & Software",
  "MacBook & Accessories",
] as const;

export const SERVICES_CATALOG: readonly ServiceCatalogItem[] = [
  {
    slug: "chip-level-motherboard-repair",
    title: "Chip-Level Motherboard Repair",
    shortTitle: "Chip-Level Motherboard",
    group: "Motherboard & Power",
    bookingCategory: "motherboard",
    image: "/images/service-motherboard-ic.jpg",
    imageAlt: "Illustrative technical photo of precision laptop motherboard micro-soldering",
    summary: "Component-level circuit tracing, shorted rail isolation, SMD rework, and IC replacement instead of costly full board swaps.",
    overview:
      "When a laptop suffers a sudden power rail short, liquid spill, or burned MOSFET, replacing the entire motherboard is often unnecessary. At Rajesh Laptop Repairs in Karimnagar, we inspect the logic board under magnification, measure voltage rails, isolate faulty SMD components, and perform precision micro-soldering after sharing a clear diagnosis and estimate.",
    symptoms: [
      "Dead laptop with no LED indicator or response to charger",
      "Shorted motherboard after power surge or liquid spill",
      "Power light turns on briefly then shuts down immediately",
      "Burn smell, overheating IC, or intermittent booting",
      "USB ports, audio, or charging circuit stopped working on the board",
    ],
    repairProcess: [
      "Full board visual inspection under stereo microscope for corrosion or heat marks",
      "Voltage rail and impedance testing across 3.3V, 5V, CPU Vcore, and charging lines",
      "Faulty capacitor, MOSFET, controller IC, or trace repair using hot-air and micro-soldering",
      "Multi-hour thermal and load stability verification before delivery",
    ],
    faqs: [
      {
        question: "Is chip-level repair better than replacing the entire motherboard?",
        answer: "In many cases, repairing the faulty component on your original motherboard is significantly more affordable and preserves your laptop's exact hardware configuration. We always inspect first and advise honestly if board replacement makes more sense.",
      },
      {
        question: "Will I receive a cost estimate before motherboard repair begins?",
        answer: "Yes. After bench diagnosis, we share a written estimate explaining the fault and repair cost. Work starts only after your approval.",
      },
      {
        question: "Do you handle liquid-damaged laptop motherboards?",
        answer: "Yes. Switch off the laptop immediately, disconnect the charger, and bring it in as soon as possible so we can clean corrosion before further trace damage occurs.",
      },
    ],
  },
  {
    slug: "laptop-not-powering-on",
    title: "Laptop Not Powering On",
    shortTitle: "No Power / Dead Laptop",
    group: "Motherboard & Power",
    bookingCategory: "not_turning_on",
    image: "/images/hero-chip-level-lab.jpg",
    imageAlt: "Illustrative technical photo of a laptop power diagnostic workstation",
    summary: "Structured power diagnostics for completely dead laptops, blinking power LEDs, or laptops that turn on with a blank screen.",
    overview:
      "A laptop refusing to turn on can be caused by a faulty adapter, loose DC jack, shorted battery, corrupted BIOS, or a motherboard power-rail fault. We isolate the exact cause step by step so you only pay for the actual repair required.",
    symptoms: [
      "Zero response when pressing the power button",
      "Charging LED blinks or stays off when adapter is plugged in",
      "Fan spins for a second and shuts off",
      "Keyboard lights come on but screen remains completely black",
    ],
    repairProcess: [
      "Adapter voltage and current draw measurement using a bench power supply",
      "Battery, RAM, CMOS, and peripheral isolation checks",
      "BIOS chip inspection and motherboard primary power-rail diagnostics",
      "Component repair or replacement followed by cold-boot and sleep-wake tests",
    ],
    faqs: [
      {
        question: "Should I bring my charger when my laptop is not turning on?",
        answer: "Yes, please bring your original adapter and power cord so we can rule out charger failure immediately at intake.",
      },
      {
        question: "Will my personal files be deleted during a no-power repair?",
        answer: "Power and motherboard repairs generally do not touch your SSD or hard drive data. We also recommend keeping backups and let you know before any storage work.",
      },
      {
        question: "How long does dead-laptop diagnosis take?",
        answer: "Basic power-adapter and peripheral checks are fast, while deeper board-level tracing is completed after bench inspection and communicated via your Service ID.",
      },
    ],
  },
  {
    slug: "charging-port-dc-jack-repair",
    title: "Charging Port & DC Jack Repair",
    shortTitle: "Charging Port & DC Jack",
    group: "Motherboard & Power",
    bookingCategory: "charging",
    image: "/images/service-motherboard-ic.jpg",
    imageAlt: "Illustrative technical photo of laptop power connector soldering",
    summary: "Repair and replacement for loose barrel DC jacks, damaged USB-C charging ports, and intermittent battery charging.",
    overview:
      "Wiggling the charger cable to keep your laptop powered puts stress on the charging socket and can short the motherboard. We replace worn cable-harness DC jacks and micro-solder damaged USB-C power delivery ports cleanly.",
    symptoms: [
      "Charger only connects when held at a specific angle",
      "Charging port feels loose, recessed, or physically cracked",
      "Laptop shows 'plugged in, not charging' or disconnects on movement",
      "Sparks, heat, or burnt smell near the charging socket",
    ],
    repairProcess: [
      "Testing with a known-good adapter to confirm port vs charger fault",
      "Disassembly and inspection of the DC jack harness or board-mounted USB-C port",
      "Precision replacement and solder-joint reinforcement",
      "Charging amperage and stability verification under load",
    ],
    faqs: [
      {
        question: "Do you repair USB-C charging ports on newer laptops and MacBooks?",
        answer: "Yes. We repair and replace both traditional barrel DC jacks and USB-C Type-C charging ports across Windows laptops and MacBooks.",
      },
      {
        question: "Can a loose charging port damage the motherboard?",
        answer: "Yes. Continued arcing or bending can lift solder pads or short the charging IC. Getting a loose port repaired early prevents larger board issues.",
      },
      {
        question: "What if the problem is the charger instead of the port?",
        answer: "We test your adapter first. If only the adapter is faulty, we can supply a compatible replacement charger instead of opening your laptop.",
      },
    ],
  },
  {
    slug: "power-ic-motherboard-diagnosis",
    title: "Power IC & Motherboard Diagnosis",
    shortTitle: "Power IC Diagnosis",
    group: "Motherboard & Power",
    bookingCategory: "motherboard",
    image: "/images/service-motherboard-ic.jpg",
    imageAlt: "Illustrative technical photo of Power IC circuit inspection on a laptop board",
    summary: "Dedicated bench diagnosis for charging ICs, buck converters, Super I/O controllers, and standby voltage faults.",
    overview:
      "Modern laptop motherboards depend on tightly regulated standby, charging, and core voltage ICs. Using schematic-guided diagnostics, multimeter probing, and controlled current injection, we pinpoint failed power management ICs accurately.",
    symptoms: [
      "Adapter LED turns off immediately when plugged into the laptop",
      "Battery refuses to charge even with a new battery and adapter",
      "Sudden shutdowns under moderate load or random power loss",
      "Motherboard draws abnormal standby current on bench supply",
    ],
    repairProcess: [
      "Current-limited DC bench testing to spot short circuits safely",
      "Checking 19V main rail, 3V/5V always-on regulators, and charger IC signals",
      "Precision IC replacement and surrounding resistor/capacitor verification",
      "Post-repair voltage verification and extended soak testing",
    ],
    faqs: [
      {
        question: "Why does my charger light switch off when connected to the laptop?",
        answer: "That is usually a protective shutdown inside the charger caused by a direct short circuit on the laptop's main 19V power rail or input MOSFETs.",
      },
      {
        question: "Do you replace Super I/O and BIOS chips?",
        answer: "Yes. We diagnose, reprogram, and replace faulty BIOS chips, charging ICs, and power controller ICs where parts are available.",
      },
      {
        question: "Can I get a clear diagnosis report before deciding?",
        answer: "Yes. Every job receives a diagnosis summary and written estimate so you can approve or decline the repair with full transparency.",
      },
    ],
  },
  {
    slug: "laptop-screen-replacement",
    title: "Laptop Screen Replacement",
    shortTitle: "Screen Replacement",
    group: "Hardware & Display",
    bookingCategory: "display",
    image: "/images/service-screen-display.jpg",
    imageAlt: "Illustrative technical photo of laptop display panel replacement and calibration",
    summary: "Replacement of cracked, flickering, dim, or lined LED/IPS/FHD/touchscreen laptop panels matched to your exact model.",
    overview:
      "A cracked or flickering screen makes daily work impossible. We match the exact panel size, connector pin count, mounting brackets, and resolution (HD, Full HD IPS, high-refresh, or touchscreen) and inspect display cables and hinges before reassembly.",
    symptoms: [
      "Cracked glass, ink-like black spots, or bleeding colors",
      "Vertical or horizontal lines across the display",
      "Dim backlight or screen visible only under a flashlight",
      "Screen flickers when adjusting the lid angle",
    ],
    repairProcess: [
      "Panel model verification (size, resolution, refresh rate, eDP pin layout)",
      "Display cable and backlight circuit check to rule out cable/board faults",
      "Clean installation of the matched replacement display panel",
      "Dead-pixel, brightness, hinge tension, and webcam checks",
    ],
    faqs: [
      {
        question: "Can you check whether the issue is the display cable or the screen?",
        answer: "Yes. Flickering when moving the lid can sometimes be a damaged eDP cable rather than the panel itself. We verify before recommending replacement.",
      },
      {
        question: "Do you replace Full HD IPS and gaming laptop high-refresh screens?",
        answer: "Yes, we source compatible HD, Full HD IPS, matte/glossy, touchscreen, and higher-refresh display panels based on your laptop's exact part code.",
      },
      {
        question: "Will my data be affected during a screen replacement?",
        answer: "No. Screen replacement is purely a display assembly repair and does not affect your storage drive or files.",
      },
    ],
  },
  {
    slug: "battery-replacement",
    title: "Laptop Battery Replacement",
    shortTitle: "Battery Replacement",
    group: "Hardware & Display",
    bookingCategory: "battery",
    image: "/images/service-ssd-ram-upgrade.jpg",
    imageAlt: "Illustrative technical photo of internal laptop battery and hardware servicing",
    summary: "Safe removal of swollen or weak internal batteries and replacement with compatible, tested laptop batteries.",
    overview:
      "Degraded laptop batteries drain within minutes, cause sudden shutdowns, or swell and press against the trackpad and keyboard. We safely remove worn internal and external batteries and install model-matched replacements with charging calibration.",
    symptoms: [
      "Battery drains rapidly or drops from 40% to 0% suddenly",
      "Swollen battery lifting the trackpad or palm rest",
      "Laptop works only while plugged into power",
      "BIOS or OS warning indicating battery health failure",
    ],
    repairProcess: [
      "Battery health report and charging circuit check",
      "Safe disconnection and removal of worn or swollen battery cells",
      "Installation of exact-match replacement battery for your laptop model",
      "Charge/discharge cycle check and BIOS recognition verification",
    ],
    faqs: [
      {
        question: "Is a swollen laptop battery dangerous to keep using?",
        answer: "Yes. A swollen battery can damage your trackpad, keyboard, or motherboard and poses a safety risk. Stop charging it and bring the laptop in for safe removal.",
      },
      {
        question: "Do you check the charging circuit before replacing the battery?",
        answer: "Yes. We verify that the laptop's charging port and charging IC are delivering proper current so a new battery charges reliably.",
      },
      {
        question: "Do you replace internal batteries in thin ultrabooks and MacBooks?",
        answer: "Yes, we replace both removable and internal screwed or adhesive-mounted batteries across major laptop brands and MacBooks.",
      },
    ],
  },
  {
    slug: "hinge-body-panel-repair",
    title: "Hinge & Body Panel Repair",
    shortTitle: "Hinge & Body Repair",
    group: "Hardware & Display",
    bookingCategory: "physical_damage",
    image: "/images/service-screen-display.jpg",
    imageAlt: "Illustrative technical photo of laptop lid and hinge structural repair",
    summary: "Structural hinge reinforcement, broken bezel and back-cover repair, and chassis restoration to protect your screen.",
    overview:
      "Stiff laptop hinges frequently rip brass screw inserts out of the palm rest or display back cover. Left unfixed, a broken hinge can crack the LCD panel or snap Wi-Fi and display cables. We repair, reinforce, or replace hinges and body panels cleanly.",
    symptoms: [
      "Display lid separates or pops open at the corner when folding",
      "Cracking sound or excessive stiffness while opening the screen",
      "Loose screen that cannot stay upright at a normal viewing angle",
      "Cracked top cover, screen bezel, or bottom base panel",
    ],
    repairProcess: [
      "Full lid and chassis teardown to inspect broken mounting posts and cables",
      "Hinge tension adjustment so opening feels smooth without straining mounts",
      "Precision structural fabrication/reinforcement or new bezel/panel replacement",
      "Repeated open-close alignment checks and screen cable routing inspection",
    ],
    faqs: [
      {
        question: "Can broken laptop hinges be repaired without replacing the entire body?",
        answer: "Depending on the damage, we can often reinforce broken mounts and adjust hinge tension, or replace only the damaged bezel/cover when needed.",
      },
      {
        question: "Why should I fix a loose hinge quickly?",
        answer: "A loose hinge transfers mechanical stress straight to the glass LCD panel and display cable, which can quickly turn an affordable hinge repair into a screen replacement.",
      },
      {
        question: "Will the repaired lid open smoothly?",
        answer: "Yes. We adjust hinge stiffness and test smooth opening and closing before handover.",
      },
    ],
  },
  {
    slug: "cooling-fan-overheating-repair",
    title: "Cooling Fan & Overheating Repair",
    shortTitle: "Cooling & Overheating",
    group: "Hardware & Display",
    bookingCategory: "overheating",
    image: "/images/hero-chip-level-lab.jpg",
    imageAlt: "Illustrative technical photo of laptop cooling assembly and fan servicing",
    summary: "Noisy or jammed fan replacement, clogged heatsink clearing, and thermal throttling diagnostics for cool, quiet operation.",
    overview:
      "Dust buildup and worn fan bearings trap heat inside your laptop, causing sluggish performance, loud buzzing, and abrupt thermal shutdowns. We clean heatsinks, replace failed CPU/GPU cooling fans, and check fan controller circuits.",
    symptoms: [
      "Laptop gets unusually hot near the keyboard or vents",
      "Loud grinding, rattling, or whirring fan noise",
      "Sudden shutdowns during video calls, editing, or gaming",
      "BIOS 'Fan Error' message at startup or noticeable CPU slowdown",
    ],
    repairProcess: [
      "Baseline CPU/GPU temperature and fan RPM diagnostics",
      "Full heatsink fin clearing and blocked exhaust vent cleaning",
      "Replacement of seized or noisy cooling fan modules",
      "Stress test to confirm stable temperatures and quiet fan curve",
    ],
    faqs: [
      {
        question: "Why does my laptop slow down when it gets hot?",
        answer: "Modern processors reduce their speed (thermal throttling) to prevent heat damage. Cleaning the cooling system and restoring airflow brings back normal performance.",
      },
      {
        question: "Can a faulty fan cause motherboard damage over time?",
        answer: "Yes. Sustained overheating stresses solder joints, batteries, and power components. Servicing cooling issues early extends laptop life.",
      },
      {
        question: "Do you replace dual fans on gaming laptops like MSI, ASUS ROG, and HP Victus?",
        answer: "Yes. We service both single-fan everyday laptops and dual-fan gaming or workstation cooling systems.",
      },
    ],
  },
  {
    slug: "thermal-paste-internal-cleaning",
    title: "Thermal Paste & Internal Cleaning",
    shortTitle: "Thermal Paste & Cleaning",
    group: "Hardware & Display",
    bookingCategory: "overheating",
    image: "/images/service-ssd-ram-upgrade.jpg",
    imageAlt: "Illustrative technical photo of laptop internal dust cleaning and thermal servicing",
    summary: "Preventive internal dust removal, heatsink cleaning, and fresh thermal paste application to keep temperatures low.",
    overview:
      "Factory thermal compound dries out over time, reducing heat transfer between your processor/graphics chip and copper heat pipes. Periodic internal cleaning and fresh thermal paste help keep temperatures lower and fan noise quieter.",
    symptoms: [
      "Fan runs constantly at high speed even during light browsing",
      "Laptop feels warmer than it used to when new",
      "Visible lint or dust blocking intake and exhaust vents",
      "Over a year since the last internal thermal service",
    ],
    repairProcess: [
      "Anti-static internal disassembly and safe battery disconnection",
      "Clearing dust from fans, heatsink fins, and motherboard surfaces",
      "Cleaning dried paste with isopropyl alcohol and applying fresh quality thermal compound",
      "Post-service idle and load temperature verification",
    ],
    faqs: [
      {
        question: "How often should a laptop get internal cleaning and thermal paste service?",
        answer: "For everyday laptops, every 12–18 months is a good interval; for gaming laptops or dusty work environments, every 8–12 months helps maintain peak cooling.",
      },
      {
        question: "Does internal cleaning include cleaning the heatsink vents?",
        answer: "Yes. We clean the fan blades, exhaust fins, air channels, and replace the thermal paste on the CPU (and dedicated GPU if present).",
      },
      {
        question: "Can I combine thermal servicing with an SSD or RAM upgrade?",
        answer: "Yes. Combining internal cleaning with a RAM or SSD upgrade in one visit is convenient and saves disassembly time.",
      },
    ],
  },
  {
    slug: "keyboard-replacement",
    title: "Laptop Keyboard Replacement",
    shortTitle: "Keyboard Replacement",
    group: "Hardware & Display",
    bookingCategory: "keyboard",
    image: "/images/service-screen-display.jpg",
    imageAlt: "Illustrative technical photo of laptop keyboard and palmrest service",
    summary: "Replacement of sticky, dead, ghost-typing, or spill-damaged standard and backlit laptop keyboards.",
    overview:
      "When multiple keys stop responding, type repeatedly on their own, or fail after a liquid spill, replacing the keyboard assembly restores comfortable typing. We handle both top-mount keyboards and riveted palm-rest keyboard replacements.",
    symptoms: [
      "Certain keys or an entire row stopped working",
      "Keys stick, repeat endlessly, or trigger wrong characters",
      "Liquid spill made the keyboard unresponsive or erratic",
      "Broken keycaps or non-working keyboard backlight",
    ],
    repairProcess: [
      "Testing keyboard inputs in BIOS/OS to separate hardware vs driver faults",
      "Matching exact layout, connector ribbon, and backlit/non-backlit specification",
      "Careful installation (including riveted top-case keyboards where required)",
      "Full key-by-key verification and touchpad check before handover",
    ],
    faqs: [
      {
        question: "Can you replace keyboards that are riveted to the palm rest?",
        answer: "Yes. Many thin modern laptops use internally mounted keyboards beneath the motherboard. We perform full teardown replacements cleanly.",
      },
      {
        question: "Do you replace backlit keyboards?",
        answer: "Yes. We match backlit and standard layouts according to your laptop model.",
      },
      {
        question: "What if water spilled on the keyboard?",
        answer: "Turn off the laptop right away. We inspect both the keyboard and the motherboard underneath to ensure no liquid reached internal circuits.",
      },
    ],
  },
  {
    slug: "ssd-hdd-upgrades",
    title: "SSD & HDD Upgrades",
    shortTitle: "SSD & HDD Upgrades",
    group: "Upgrades & Software",
    bookingCategory: "slow_performance",
    image: "/images/service-ssd-ram-upgrade.jpg",
    imageAlt: "Illustrative technical photo of NVMe M.2 SSD installation in a laptop",
    summary: "NVMe M.2 and 2.5-inch SATA SSD upgrades, storage expansion, and safe OS/data migration for dramatically faster boot times.",
    overview:
      "Upgrading from a mechanical hard drive (HDD) or small SSD to a fast NVMe or SATA SSD is one of the highest-impact upgrades for any laptop. We verify slot compatibility, install the drive, and help migrate your OS and important files cleanly.",
    symptoms: [
      "Laptop takes minutes to boot or freezes at 100% disk usage",
      "Running out of storage space for work files, photos, or projects",
      "Clicking noise or slow file transfers from an aging hard drive",
      "Need dual-drive setup (SSD for OS + HDD for storage) where supported",
    ],
    repairProcess: [
      "Checking laptop motherboard slots (M.2 NVMe, M.2 SATA, or 2.5-inch SATA)",
      "Installing compatible SSD/HDD hardware securely",
      "Clean OS installation or disk cloning and partition setup as requested",
      "Read/write health verification and boot speed check",
    ],
    faqs: [
      {
        question: "Can you move my existing Windows and files to the new SSD?",
        answer: "In most healthy-drive cases, yes — we can clone your existing system or perform a clean OS install and transfer your personal folders.",
      },
      {
        question: "How do I know if my laptop supports an NVMe M.2 SSD?",
        answer: "Bring your laptop or share the exact model number on WhatsApp and we will verify whether it has an M.2 NVMe slot, SATA bay, or both.",
      },
      {
        question: "Will an SSD upgrade actually make an older laptop faster?",
        answer: "Yes. Replacing a traditional hard drive with an SSD noticeably speeds up startup, app launches, and everyday responsiveness.",
      },
    ],
  },
  {
    slug: "ram-upgrades",
    title: "RAM Upgrades",
    shortTitle: "RAM Upgrades",
    group: "Upgrades & Software",
    bookingCategory: "slow_performance",
    image: "/images/service-ssd-ram-upgrade.jpg",
    imageAlt: "Illustrative technical photo of laptop DDR4/DDR5 RAM memory upgrade",
    summary: "Compatible DDR3, DDR4, and DDR5 SO-DIMM memory upgrades for smoother multitasking, browsing, coding, and design work.",
    overview:
      "Running modern browsers, office suites, accounting tools, or development apps on 4 GB or 8 GB RAM causes constant lag. We inspect your available slots and maximum supported capacity, install matched memory modules, and run stability tests.",
    symptoms: [
      "System slows down with multiple browser tabs or apps open",
      "Memory usage stays above 85–90% in Task Manager",
      "Lag during video conferencing, coding, Tally, or photo editing",
      "Need 8 GB, 16 GB, or 32 GB dual-channel memory expansion",
    ],
    repairProcess: [
      "Checking installed RAM speed, voltage, free slots, and motherboard limit",
      "Installing matched SO-DIMM memory modules with ESD precautions",
      "BIOS recognition and dual-channel verification",
      "Memory stability test to confirm error-free operation",
    ],
    faqs: [
      {
        question: "Can every laptop have its RAM upgraded?",
        answer: "Most laptops have one or two upgradeable SO-DIMM slots, though some ultrabooks and MacBooks have soldered RAM. We check your exact model before advising.",
      },
      {
        question: "Does RAM speed and generation matter?",
        answer: "Yes. Matching DDR generation (DDR3L/DDR4/DDR5) and frequency prevents boot errors and ensures optimal dual-channel stability.",
      },
      {
        question: "Will upgrading RAM erase any data on my laptop?",
        answer: "No. RAM is temporary working memory; upgrading it does not touch your files or installed programs.",
      },
    ],
  },
  {
    slug: "os-software-troubleshooting",
    title: "Operating System & Software Troubleshooting",
    shortTitle: "OS & Software Repair",
    group: "Upgrades & Software",
    bookingCategory: "software",
    image: "/images/hero-chip-level-lab.jpg",
    imageAlt: "Illustrative technical photo of laptop operating system and driver troubleshooting",
    summary: "Fixing boot loops, blue screens (BSOD), slow startup, corrupted Windows/macOS updates, driver conflicts, and malware cleanup.",
    overview:
      "Software corruption, failed updates, or missing chipset drivers can make a healthy laptop unusable. We diagnose whether crashes are software or hardware related, resolve OS errors cleanly, install official drivers, and keep your data safety first.",
    symptoms: [
      "Windows stuck in Automatic Repair or infinite boot loop",
      "Frequent Blue Screen (BSOD) errors or unexpected restarts",
      "Missing Wi-Fi, audio, graphics, or touchpad drivers",
      "Severe sluggishness, pop-ups, or suspected malware infection",
    ],
    repairProcess: [
      "Storage health check first to ensure the SSD/HDD is not failing",
      "Backing up requested user files before major OS repair or reinstall",
      "Clean OS troubleshooting, driver installation, and essential system updates",
      "Verification of Wi-Fi, sound, graphics, webcam, and startup speed",
    ],
    faqs: [
      {
        question: "Can you fix Windows boot errors without losing my data?",
        answer: "Whenever the storage drive is readable, we prioritize backing up or preserving your user folders before repairing or reinstalling the operating system.",
      },
      {
        question: "How do you know if a Blue Screen is software or hardware?",
        answer: "We inspect crash behavior along with RAM and SSD health diagnostics so hardware faults are not misdiagnosed as software glitches.",
      },
      {
        question: "Do you set up official drivers after OS reinstallation?",
        answer: "Yes. We install proper chipset, graphics, Wi-Fi, Bluetooth, audio, and touchpad drivers matched to your laptop model.",
      },
    ],
  },
  {
    slug: "data-recovery-enquiries",
    title: "Data Recovery Enquiries",
    shortTitle: "Data Recovery Enquiries",
    group: "Upgrades & Software",
    bookingCategory: "data_recovery",
    image: "/images/service-ssd-ram-upgrade.jpg",
    imageAlt: "Illustrative technical photo of laptop SSD and hard drive inspection",
    summary: "Careful evaluation and data retrieval assistance for non-booting laptops, inaccessible partitions, and failing drives.",
    overview:
      "When a laptop stops booting or a drive becomes inaccessible, panicked formatting or repeated restarts can worsen data loss. Bring your laptop or drive for a careful initial assessment—we explain clearly what can be safely recovered in-house and handle your files privately.",
    symptoms: [
      "Laptop will not boot but contains critical documents or photos",
      "Drive shows as RAW, asks to format, or disappears intermittently",
      "Accidental partition issues or corrupted OS preventing file access",
      "Need safe extraction of data from a dead laptop onto an external drive",
    ],
    repairProcess: [
      "Non-destructive evaluation of drive health and readability",
      "Read-only imaging/extraction attempt onto a healthy target drive where feasible",
      "Clear communication of recoverable folders before handover",
      "Strict customer data privacy with no unauthorized retention",
    ],
    faqs: [
      {
        question: "What should I do if my hard drive or SSD starts failing?",
        answer: "Stop using the laptop immediately and do not run format or aggressive disk-repair tools. Powering it down preserves the best chance of recovery.",
      },
      {
        question: "Can you recover files from a laptop whose motherboard is dead?",
        answer: "Yes, in most cases where the SSD or HDD is removable and undamaged, we can extract your files safely onto another drive.",
      },
      {
        question: "Is data recovery guaranteed on every damaged drive?",
        answer: "No reputable technician can guarantee 100% recovery before inspection. We inspect first and give you an honest assessment of what is recoverable.",
      },
    ],
  },
  {
    slug: "macbook-repair",
    title: "Apple MacBook Repair",
    shortTitle: "MacBook Repair",
    group: "MacBook & Accessories",
    bookingCategory: "motherboard",
    image: "/images/service-macbook-repair.jpg",
    imageAlt: "Illustrative technical photo of Apple MacBook logic board and display servicing",
    summary: "MacBook Air & MacBook Pro diagnostics, logic board repair, battery, screen, keyboard, USB-C port, and macOS servicing.",
    overview:
      "Apple MacBook Air and MacBook Pro laptops require specialized tools, careful flex-cable handling, and deep logic board knowledge. At Rajesh Laptop Repairs in Karimnagar, we diagnose and service MacBook power issues, charging ports, batteries, displays, trackpads, and macOS troubleshooting with transparent estimates.",
    symptoms: [
      "MacBook not turning on or not charging via MagSafe / USB-C",
      "Cracked Retina display, flexgate backlight lines, or dim screen",
      "Service Recommended battery warning or swollen trackpad",
      "Liquid spill, overheating fan, or macOS startup folder icon",
    ],
    repairProcess: [
      "Model identifier check (Intel and Apple Silicon MacBook Air / Pro)",
      "Precision internal diagnosis of USB-C controller, battery, and logic board rails",
      "Clean component repair or compatible part replacement after estimate approval",
      "Full functional test of display, keyboard, Touch ID/trackpad, ports, and charging",
    ],
    faqs: [
      {
        question: "Do you repair both MacBook Air and MacBook Pro models?",
        answer: "Yes. We service both Intel-based and Apple Silicon MacBook Air and MacBook Pro models for power, charging, battery, display, keyboard, and software issues.",
      },
      {
        question: "Can you fix MacBook USB-C charging issues?",
        answer: "Yes. We test the USB-C port board, adapter, and power-delivery controller circuits to fix charging faults accurately.",
      },
      {
        question: "Are you an official Apple Authorized Service Provider?",
        answer: "We are an independent specialist laptop and chip-level repair center in Karimnagar, offering transparent diagnostics and repair options for out-of-warranty MacBooks.",
      },
    ],
  },
  {
    slug: "laptop-adapters-chargers",
    title: "Laptop Adapters & Chargers",
    shortTitle: "Adapters & Chargers",
    group: "MacBook & Accessories",
    bookingCategory: "charging",
    image: "/images/service-refurbished-laptops.jpg",
    imageAlt: "Illustrative technical photo of tested laptops and accessories",
    summary: "Exact voltage and wattage-matched laptop power adapters and USB-C chargers tested with your laptop on the spot.",
    overview:
      "Using an under-powered or poor-quality charger causes slow charging, screen flicker, battery wear, and motherboard power-IC failures. We match the exact voltage, amperage, wattage, and connector pin for Dell, HP, Lenovo, ASUS, Acer, MSI, and MacBook models and test it on your laptop before purchase.",
    symptoms: [
      "Frayed charger cable, loose pin, or overheating adapter brick",
      "Adapter not detected or BIOS warning about unrecognized wattage",
      "Slow battery charging or charger cutting off under load",
      "Lost original charger and need an exact compatible replacement",
    ],
    repairProcess: [
      "Checking your laptop's required voltage, amperage, wattage, and tip size",
      "Live charging and voltage-stability test on your laptop in store",
      "Guidance on safe power usage to protect your battery and DC jack",
    ],
    faqs: [
      {
        question: "Can I bring my laptop to test the charger before buying?",
        answer: "Yes! We strongly recommend bringing your laptop so we can confirm exact pin fit, wattage recognition, and stable charging right at the counter.",
      },
      {
        question: "Do you carry USB-C PD chargers as well as pin adapters?",
        answer: "Yes, we arrange compatible pin adapters and USB-C PD chargers for Dell, HP, Lenovo, ASUS, Acer, MSI, and Apple MacBook laptops.",
      },
      {
        question: "What if the new charger still does not charge my laptop?",
        answer: "Testing with a verified adapter immediately tells us if the real fault is inside the DC jack, battery, or motherboard charging IC.",
      },
    ],
  },
  {
    slug: "refurbished-laptops-accessories",
    title: "Refurbished Laptops & Accessories",
    shortTitle: "Refurbished Laptops",
    group: "MacBook & Accessories",
    bookingCategory: "other",
    image: "/images/service-refurbished-laptops.jpg",
    imageAlt: "Illustrative technical photo of quality-checked refurbished business laptops",
    summary: "Quality-tested pre-owned business and everyday laptops, plus essential accessories, inspected by our own technicians.",
    overview:
      "Looking for a dependable laptop for studies, office work, accounting, or home use without paying brand-new prices? Every refurbished laptop we offer is inspected on our bench—checking battery health, SSD speed, display, keyboard, ports, and thermals—with honest condition grading and live stock availability.",
    symptoms: [
      "Students and professionals needing reliable budget-friendly laptops",
      "Business-class Dell Latitude, HP EliteBook, and Lenovo ThinkPad availability",
      "Laptop accessories including chargers, bags, keyboards, mice, and upgrades",
      "Direct in-store inspection before you buy in Karimnagar",
    ],
    repairProcess: [
      "Multi-point hardware, display, battery, port, and thermal bench inspection",
      "Fresh OS setup, driver updates, and optional RAM/SSD customization",
      "Transparent grading and warranty terms explained clearly before purchase",
    ],
    faqs: [
      {
        question: "How can I check which refurbished laptops are currently in stock?",
        answer: "Browse our Refurbished page for live listings, or call/WhatsApp us with your budget and usage needs for current store stock.",
      },
      {
        question: "Can I customize RAM or SSD on a refurbished laptop before buying?",
        answer: "Yes. We can upgrade RAM or SSD storage right at our Karimnagar shop to match your workflow.",
      },
      {
        question: "Can I inspect and test the laptop in person before purchasing?",
        answer: "Absolutely. Visit Rajesh Laptop Repairs at Sai Shikara Plaza, Karimnagar to test any available unit before deciding.",
      },
    ],
  },
] as const;

export function findServiceBySlug(slug: string): ServiceCatalogItem | undefined {
  return SERVICES_CATALOG.find((s) => s.slug === slug);
}

export interface BrandCatalogItem {
  slug: string;
  name: string;
  bookingBrand: string;
  series: string;
  summary: string;
  commonRepairs: string[];
  image: string;
}

export const BRANDS_CATALOG: readonly BrandCatalogItem[] = [
  {
    slug: "dell",
    name: "Dell",
    bookingBrand: "Dell",
    series: "Inspiron, Latitude, Vostro, XPS, Alienware & G-Series",
    summary: "Complete chip-level motherboard, screen, battery, hinge, keyboard, charging port, and SSD/RAM upgrade service for Dell laptops in Karimnagar.",
    commonRepairs: ["Adapter not recognized & DC jack repair", "Chip-level motherboard & power IC faults", "Hinge, back-cover & bezel repair", "FHD/IPS screen & battery replacement", "NVMe SSD & DDR4/DDR5 RAM upgrades"],
    image: "/images/service-motherboard-ic.jpg",
  },
  {
    slug: "hp",
    name: "HP",
    bookingBrand: "HP",
    series: "Pavilion, EliteBook, ProBook, Envy, Victus & Omen",
    summary: "Dedicated diagnostics and hardware servicing for HP consumer, business, and gaming laptops with transparent repair estimates.",
    commonRepairs: ["Hinge & top-cover structural repair", "No-power & blinking Caps Lock diagnosis", "Cooling fan & thermal paste servicing", "Screen, battery & backlit keyboard replacement", "Windows boot repair & SSD upgrades"],
    image: "/images/service-screen-display.jpg",
  },
  {
    slug: "lenovo",
    name: "Lenovo",
    bookingBrand: "Lenovo",
    series: "IdeaPad, ThinkPad, Yoga, ThinkBook & Legion",
    summary: "Precision component-level repair, USB-C charging port soldering, display replacement, and upgrades for Lenovo ThinkPad, IdeaPad, and Legion laptops.",
    commonRepairs: ["USB-C & slim-tip charging port repair", "IdeaPad hinge reinforcement & bezel repair", "ThinkPad motherboard & power rail diagnostics", "Keyboard, display & internal battery replacement", "Dual-channel RAM & NVMe SSD upgrades"],
    image: "/images/service-ssd-ram-upgrade.jpg",
  },
  {
    slug: "asus",
    name: "ASUS",
    bookingBrand: "ASUS",
    series: "VivoBook, ZenBook, TUF Gaming & ROG Strix",
    summary: "Chip-level logic board repair, dual-fan thermal servicing, high-refresh screen replacement, and hardware upgrades for ASUS laptops.",
    commonRepairs: ["No-power & gaming GPU/CPU power rail diagnosis", "Dual cooling fan & thermal paste service", "High-refresh FHD/IPS screen replacement", "Keyboard, hinge & charging socket repair", "SSD expansion & OS troubleshooting"],
    image: "/images/hero-chip-level-lab.jpg",
  },
  {
    slug: "acer",
    name: "Acer",
    bookingBrand: "Acer",
    series: "Aspire, Swift, TravelMate, Nitro & Predator",
    summary: "Reliable diagnostics and part replacement for Acer everyday and gaming laptops in Karimnagar.",
    commonRepairs: ["No-power & charging IC repair", "Aspire & Nitro hinge and body repair", "Overheating & cooling fan replacement", "Display panel, battery & keyboard replacement", "SSD, HDD & RAM performance upgrades"],
    image: "/images/service-motherboard-ic.jpg",
  },
  {
    slug: "msi",
    name: "MSI",
    bookingBrand: "MSI",
    series: "Modern, Prestige, Katana, GF/GL & Stealth Gaming Series",
    summary: "Specialized high-wattage power diagnostics, multi-fan cooling maintenance, hinge repair, and upgrades for MSI laptops.",
    commonRepairs: ["Gaming motherboard power-rail & DC jack repair", "High-performance thermal paste & fan service", "Hinge reinforcement & lid alignment", "High-refresh display & battery replacement", "NVMe SSD & RAM upgrades"],
    image: "/images/hero-chip-level-lab.jpg",
  },
  {
    slug: "apple-macbook",
    name: "Apple MacBook",
    bookingBrand: "Apple",
    series: "MacBook Air & MacBook Pro (Intel & Apple Silicon)",
    summary: "Independent specialist diagnostics and servicing for MacBook Air and MacBook Pro logic boards, USB-C ports, batteries, displays, and macOS issues.",
    commonRepairs: ["No-power & liquid-spill logic board repair", "USB-C & MagSafe charging port diagnosis", "Retina display assembly & backlight repair", "Swollen battery & trackpad replacement", "Keyboard service & macOS troubleshooting"],
    image: "/images/service-macbook-repair.jpg",
  },
] as const;

export function findBrandBySlug(slug: string): BrandCatalogItem | undefined {
  return BRANDS_CATALOG.find((b) => b.slug === slug);
}

export const HOME_FAQS: readonly ServiceFaq[] = [
  {
    question: "Where is Rajesh Laptop Repairs located in Karimnagar?",
    answer:
      "We are located on the Ground Floor, Sai Shikara Plaza, Vemulawada Road, beside Jafri Masjid Lane, near Geetha Bhavan, Mukarampura, Karimnagar, Telangana – 505001. You can open exact directions via our Google Maps link.",
  },
  {
    question: "What are your opening hours?",
    answer:
      "We are open Monday to Sunday from 9:00 AM to 9:00 PM (IST). You can walk in directly or book a preferred drop-off slot online.",
  },
  {
    question: "Do I need to create an account to book or track my laptop repair?",
    answer:
      "No. Customers never need an account, password, Gmail login, or SMS OTP. When you book or submit a laptop, you receive a unique Repair ID that lets you track live status and approve estimates anytime on our Track Repair page.",
  },
  {
    question: "Will you share the repair cost before starting the work?",
    answer:
      "Yes. After inspecting your laptop and identifying the root cause, we share a transparent itemized estimate. Repair work proceeds only after your approval.",
  },
  {
    question: "Which laptop brands do you repair?",
    answer:
      "We service Dell, HP, Lenovo, ASUS, Acer, MSI, and Apple MacBook laptops for chip-level motherboard faults, screens, batteries, keyboards, hinges, cooling, upgrades, and software issues.",
  },
  {
    question: "Do you handle chip-level motherboard repair in Karimnagar?",
    answer:
      "Yes. We perform in-house motherboard diagnostics, short-circuit isolation, charging/power IC repair, DC jack micro-soldering, and component-level rework.",
  },
  {
    question: "Can I call or WhatsApp before visiting the shop?",
    answer:
      "Yes. Call us on +91 91824 57516, +91 81848 27166, or +91 99591 28316, or message us on WhatsApp with your laptop model and issue for quick guidance.",
  },
] as const;
