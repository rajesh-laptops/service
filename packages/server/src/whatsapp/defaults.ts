import { NOTIFICATION_EVENTS, SUPPORTED_LOCALES, type Locale, type NotificationEvent } from "@lsc/constants";

/**
 * Default UTILITY templates for every automated event in English, Telugu and Hindi.
 * Admin installs them locally, then creates them in Meta WhatsApp Manager with the SAME names and
 * text, and syncs approval status. A template is only used after Meta marks it APPROVED.
 * `{{n}}` placeholders map, in order, to `variables`.
 */
export interface DefaultTemplate {
  event: NotificationEvent;
  variables: string[];
  body: Record<Locale, string>;
}

export const DEFAULT_TEMPLATES: DefaultTemplate[] = [
  {
    event: "booking_received",
    variables: ["customer_first_name", "repair_id", "laptop", "problem_summary", "booking_date_slot", "tracking_url"],
    body: {
      en: "Hi {{1}}, your laptop repair booking is received. Repair ID: {{2}} | Laptop: {{3}} | Issue: {{4}} | Slot: {{5}}. Track your repair anytime: {{6}} – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, మీ ల్యాప్‌టాప్ రిపేర్ బుకింగ్ అందింది. రిపేర్ ID: {{2}} | ల్యాప్‌టాప్: {{3}} | సమస్య: {{4}} | స్లాట్: {{5}}. మీ రిపేర్‌ను ఇక్కడ ట్రాక్ చేయండి: {{6}} – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, आपकी लैपटॉप रिपेयर बुकिंग मिल गई है। रिपेयर ID: {{2}} | लैपटॉप: {{3}} | समस्या: {{4}} | स्लॉट: {{5}}। अपनी रिपेयर यहाँ ट्रैक करें: {{6}} – Rajesh Laptop Repairs",
    },
  },
  {
    event: "booking_confirmed",
    variables: ["customer_name", "repair_id", "date", "slot"],
    body: {
      en: "Hi {{1}}, your booking (Repair ID {{2}}) is confirmed for {{3}} at {{4}}. Please bring your laptop and charger. – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, మీ బుకింగ్ (రిపేర్ ID {{2}}) {{3}} న {{4}} కు నిర్ధారించబడింది. దయచేసి ల్యాప్‌టాప్ మరియు ఛార్జర్ తీసుకురండి. – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, आपकी बुकिंग (रिपेयर ID {{2}}) {{3}} को {{4}} बजे के लिए पक्की है। कृपया लैपटॉप और चार्जर साथ लाएँ। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "booking_rescheduled",
    variables: ["customer_name", "repair_id", "date", "slot"],
    body: {
      en: "Hi {{1}}, your booking (Repair ID {{2}}) has been rescheduled to {{3}} at {{4}}. – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, మీ బుకింగ్ (రిపేర్ ID {{2}}) {{3}} న {{4}} కు మార్చబడింది. – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, आपकी बुकिंग (रिपेयर ID {{2}}) का समय बदलकर {{3}} को {{4}} कर दिया गया है। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "laptop_received",
    variables: ["customer_name", "laptop", "repair_id"],
    body: {
      en: "Hi {{1}}, we have received your {{2}}. Your Repair ID is {{3}}. – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, మీ {{2}} మాకు అందింది. మీ రిపేర్ ID {{3}}. – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, आपका {{2}} हमें मिल गया है। आपकी रिपेयर ID {{3}} है। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "service_id_generated",
    variables: ["customer_name", "repair_id", "laptop"],
    body: {
      en: "Hi {{1}}, Repair ID {{2}} has been created for your {{3}}. Use this Repair ID on our tracking page to check repair status. – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, మీ {{3}} కోసం రిపేర్ ID {{2}} సృష్టించబడింది. మా ట్రాకింగ్ పేజీలో రిపేర్ స్టేటస్ చూడటానికి దీన్ని ఉపయోగించండి. – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, आपके {{3}} के लिए रिपेयर ID {{2}} बनाई गई है। हमारे ट्रैकिंग पेज पर रिपेयर स्टेटस देखने के लिए इसका उपयोग करें। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "diagnosis_completed",
    variables: ["customer_name", "repair_id"],
    body: {
      en: "Hi {{1}}, diagnosis for Repair ID {{2}} is complete. We will share the estimate shortly. – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, రిపేర్ ID {{2}} పరిశీలన పూర్తయింది. త్వరలో అంచనా పంపుతాము. – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, रिपेयर ID {{2}} की जाँच पूरी हो गई है। हम जल्द ही अनुमान भेजेंगे। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "estimate_sent",
    variables: ["customer_first_name", "repair_id", "amount", "valid_until", "approval_url"],
    body: {
      en: "Hi {{1}}, the repair estimate for {{2}} is Rs. {{3}} (valid until {{4}}). Review and approve or decline securely: {{5}} – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, {{2}} రిపేర్ అంచనా రూ. {{3}} ({{4}} వరకు చెల్లుతుంది). సురక్షితంగా ఆమోదించండి లేదా తిరస్కరించండి: {{5}} – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, {{2}} के रिपेयर का अनुमान रु. {{3}} है ({{4}} तक मान्य)। सुरक्षित रूप से स्वीकृत या अस्वीकृत करें: {{5}} – Rajesh Laptop Repairs",
    },
  },
  {
    event: "estimate_approval_required",
    variables: ["customer_name", "repair_id"],
    body: {
      en: "Hi {{1}}, a reminder: the repair estimate for Repair ID {{2}} is awaiting your approval. Please use the secure approval link we sent or contact us. – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, గుర్తు: రిపేర్ ID {{2}} అంచనా మీ ఆమోదం కోసం వేచి ఉంది. మేము పంపిన సురక్షిత లింక్ ఉపయోగించండి లేదా మమ్మల్ని సంప్రదించండి. – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, याद दिलाना: रिपेयर ID {{2}} का अनुमान आपकी स्वीकृति की प्रतीक्षा में है। कृपया भेजे गए सुरक्षित लिंक का उपयोग करें या हमसे संपर्क करें। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "estimate_approved",
    variables: ["customer_name", "repair_id"],
    body: {
      en: "Thank you {{1}}. Your approval for Repair ID {{2}} is recorded and the repair is scheduled. – Rajesh Laptop Repairs",
      te: "ధన్యవాదాలు {{1}}. రిపేర్ ID {{2}} కోసం మీ ఆమోదం నమోదైంది, రిపేర్ షెడ్యూల్ చేయబడింది. – Rajesh Laptop Repairs",
      hi: "धन्यवाद {{1}}। रिपेयर ID {{2}} के लिए आपकी स्वीकृति दर्ज हो गई है और रिपेयर तय कर दी गई है। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "estimate_rejected",
    variables: ["customer_name", "repair_id"],
    body: {
      en: "Hi {{1}}, we have noted that you declined the estimate for Repair ID {{2}}. Your laptop will be kept ready for collection. – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, రిపేర్ ID {{2}} అంచనాను మీరు తిరస్కరించారని నమోదు చేశాము. మీ ల్యాప్‌టాప్ తీసుకెళ్లడానికి సిద్ధంగా ఉంచుతాము. – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, हमने नोट किया कि आपने रिपेयर ID {{2}} का अनुमान अस्वीकार किया है। आपका लैपटॉप ले जाने के लिए तैयार रखा जाएगा। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "technician_assigned",
    variables: ["customer_name", "repair_id", "laptop", "tracking_url"],
    body: {
      en: "Hi {{1}}, your {{3}} (Repair ID {{2}}) has been assigned to our technician. Track it here: {{4}} – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, మీ {{3}} (రిపేర్ ID {{2}}) మా టెక్నీషియన్‌కు కేటాయించబడింది. ఇక్కడ ట్రాక్ చేయండి: {{4}} – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, आपका {{3}} (रिपेयर ID {{2}}) हमारे टेक्नीशियन को सौंप दिया गया है। यहाँ ट्रैक करें: {{4}} – Rajesh Laptop Repairs",
    },
  },
  {
    event: "repair_started",
    variables: ["customer_name", "repair_id"],
    body: {
      en: "Hi {{1}}, repair work on Repair ID {{2}} has started. – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, రిపేర్ ID {{2}} పని ప్రారంభమైంది. – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, रिपेयर ID {{2}} पर रिपेयर का काम शुरू हो गया है। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "repair_progress_update",
    variables: ["customer_name", "repair_id", "update_summary"],
    body: {
      en: "Hi {{1}}, update on Repair ID {{2}}: {{3}} – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, రిపేర్ ID {{2}} అప్‌డేట్: {{3}} – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, रिपेयर ID {{2}} का अपडेट: {{3}} – Rajesh Laptop Repairs",
    },
  },
  {
    event: "parts_required",
    variables: ["customer_name", "repair_id"],
    body: {
      en: "Hi {{1}}, a spare part is required for Repair ID {{2}}. We are arranging it and will update you. – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, రిపేర్ ID {{2}} కోసం ఒక విడిభాగం అవసరం. ఏర్పాటు చేస్తున్నాము, అప్‌డేట్ ఇస్తాము. – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, रिपेयर ID {{2}} के लिए एक स्पेयर पार्ट की ज़रूरत है। हम इसकी व्यवस्था कर रहे हैं और आपको बताएँगे। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "parts_delayed",
    variables: ["customer_name", "repair_id"],
    body: {
      en: "Hi {{1}}, the spare part for Repair ID {{2}} is delayed. We apologise and will update you as soon as it arrives. – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, రిపేర్ ID {{2}} విడిభాగం ఆలస్యమవుతోంది. క్షమించండి, రాగానే తెలియజేస్తాము. – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, रिपेयर ID {{2}} का स्पेयर पार्ट देर से आ रहा है। असुविधा के लिए खेद है, आते ही सूचित करेंगे। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "repair_completed",
    variables: ["customer_name", "repair_id"],
    body: {
      en: "Hi {{1}}, the repair of Repair ID {{2}} is complete and is now in quality testing. – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, రిపేర్ ID {{2}} రిపేర్ పూర్తయింది, ఇప్పుడు నాణ్యత తనిఖీలో ఉంది. – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, रिपेयर ID {{2}} की रिपेयर पूरी हो गई है और अब गुणवत्ता जाँच में है। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "testing_started",
    variables: ["customer_name", "repair_id"],
    body: {
      en: "Hi {{1}}, final testing of Repair ID {{2}} has started. – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, రిపేర్ ID {{2}} తుది పరీక్ష ప్రారంభమైంది. – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, रिपेयर ID {{2}} की अंतिम जाँच शुरू हो गई है। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "testing_passed",
    variables: ["customer_name", "repair_id"],
    body: {
      en: "Good news {{1}}! Repair ID {{2}} passed all quality checks. – Rajesh Laptop Repairs",
      te: "శుభవార్త {{1}}! రిపేర్ ID {{2}} అన్ని నాణ్యత తనిఖీల్లో ఉత్తీర్ణమైంది. – Rajesh Laptop Repairs",
      hi: "खुशखबरी {{1}}! रिपेयर ID {{2}} सभी गुणवत्ता जाँचों में पास हो गया है। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "ready_for_collection",
    variables: ["customer_name", "laptop", "repair_id", "amount"],
    body: {
      en: "Hi {{1}}, your {{2}} (Repair ID {{3}}) is ready for collection. Amount due: Rs. {{4}}. – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, మీ {{2}} (రిపేర్ ID {{3}}) తీసుకెళ్లడానికి సిద్ధంగా ఉంది. చెల్లించాల్సిన మొత్తం: రూ. {{4}}. – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, आपका {{2}} (रिपेयर ID {{3}}) ले जाने के लिए तैयार है। देय राशि: रु. {{4}}। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "payment_received",
    variables: ["customer_name", "amount", "repair_id", "balance"],
    body: {
      en: "Thank you {{1}}. We received Rs. {{2}} for Repair ID {{3}}. Balance: Rs. {{4}}. – Rajesh Laptop Repairs",
      te: "ధన్యవాదాలు {{1}}. రిపేర్ ID {{3}} కోసం రూ. {{2}} అందింది. బాకీ: రూ. {{4}}. – Rajesh Laptop Repairs",
      hi: "धन्यवाद {{1}}। रिपेयर ID {{3}} के लिए रु. {{2}} प्राप्त हुए। शेष: रु. {{4}}। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "invoice_generated",
    variables: ["customer_name", "invoice_code", "repair_id", "amount"],
    body: {
      en: "Hi {{1}}, invoice {{2}} for Repair ID {{3}} (Rs. {{4}}) has been generated and is ready at our service desk. – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, రిపేర్ ID {{3}} కోసం ఇన్వాయిస్ {{2}} (రూ. {{4}}) సిద్ధమైంది. మా సర్వీస్ డెస్క్ వద్ద పొందవచ్చు. – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, रिपेयर ID {{3}} का इनवॉइस {{2}} (रु. {{4}}) तैयार हो गया है और हमारे सर्विस डेस्क पर उपलब्ध है। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "laptop_delivered",
    variables: ["customer_name", "laptop", "repair_id"],
    body: {
      en: "Hi {{1}}, your {{2}} (Repair ID {{3}}) has been delivered. Thank you for choosing us! – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, మీ {{2}} (రిపేర్ ID {{3}}) అందజేయబడింది. మమ్మల్ని ఎంచుకున్నందుకు ధన్యవాదాలు! – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, आपका {{2}} (रिपेयर ID {{3}}) सौंप दिया गया है। हमें चुनने के लिए धन्यवाद! – Rajesh Laptop Repairs",
    },
  },
  {
    event: "warranty_information",
    variables: ["customer_name", "repair_id", "warranty_days"],
    body: {
      en: "Hi {{1}}, the repair for Repair ID {{2}} is covered by a {{3}}-day warranty. Keep your invoice for warranty claims. – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, రిపేర్ ID {{2}} రిపేర్‌కు {{3}} రోజుల వారంటీ ఉంది. వారంటీ కోసం మీ ఇన్వాయిస్ దాచుకోండి. – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, रिपेयर ID {{2}} की रिपेयर पर {{3}} दिन की वारंटी है। वारंटी के लिए अपना इनवॉइस संभालकर रखें। – Rajesh Laptop Repairs",
    },
  },
  {
    event: "estimated_delivery_updated",
    variables: ["customer_first_name", "repair_id", "laptop", "estimated_delivery", "tracking_url"],
    body: {
      en: "Hi {{1}}, the estimated delivery date for your {{3}} (Repair ID {{2}}) has been updated to {{4}}. Track status: {{5}} – Rajesh Laptop Repairs",
      te: "నమస్తే {{1}}, మీ {{3}} (రిపేర్ ID {{2}}) అంచనా డెలివరీ తేదీ {{4}} కు అప్‌డేట్ చేయబడింది. స్టేటస్ ట్రాక్ చేయండి: {{5}} – Rajesh Laptop Repairs",
      hi: "नमस्ते {{1}}, आपके {{3}} (रिपेयर ID {{2}}) की अनुमानित डिलीवरी तारीख {{4}} कर दी गई है। स्टेटस ट्रैक करें: {{5}} – Rajesh Laptop Repairs",
    },
  },
  {
    event: "staff_invitation",
    variables: ["staff_name", "designation", "invitation_link", "expiry_date"],
    body: {
      en: "Hello {{1}}! You have been invited to join Rajesh Laptop Repairs as a {{2}}. Complete your registration using your secure invitation link: {{3}} (Expires: {{4}}).",
      te: "నమస్తే {{1}}! మిమ్మల్ని రాజేష్ ల్యాప్‌టాప్ రిపేర్స్‌లో {{2}} గా ఆహ్వానించాము. మీ సురక్షిత ఆహ్వాన లింక్ ద్వారా రిజిస్ట్రేషన్ పూర్తి చేయండి: {{3}} (గడువు: {{4}}).",
      hi: "नमस्ते {{1}}! आपको राजेश लैपटॉप रिपेयर्स में {{2}} के रूप में आमंत्रित किया गया है। अपने सुरक्षित आमंत्रण लिंक से पंजीकरण पूरा करें: {{3}} (समाप्ति: {{4}})।",
    },
  },
];

export const META_LANGUAGE_CODE: Record<Locale, string> = { en: "en", te: "te", hi: "hi" };

/**
 * Realistic sample values Meta requires with every submitted template (`example.body_text`).
 * They are shown only to Meta's reviewers, never to customers.
 */
const SAMPLE_VALUES: Record<string, string> = {
  customer_first_name: "Ravi",
  customer_name: "Ravi Kumar",
  staff_name: "Suresh",
  repair_id: "RLR-7K3M-9P2Q",
  laptop: "HP Pavilion 15",
  problem_summary: "Battery not charging",
  booking_date_slot: "5 Dec 2026, 11:00",
  date: "5 Dec 2026",
  slot: "11:00",
  estimated_delivery: "8 Dec 2026",
  valid_until: "10 Dec 2026",
  expiry_date: "11 Dec 2026",
  amount: "1,500",
  balance: "0",
  invoice_code: "INV-2026-0042",
  warranty_days: "90",
  designation: "Technician",
  update_summary: "Display replaced, now testing",
  business_name: "Rajesh Laptop Repairs",
  tracking_url: "https://laptoprefix.in/track?id=RLR-7K3M-9P2Q",
  approval_url: "https://laptoprefix.in/track?id=RLR-7K3M-9P2Q",
  invitation_link: "https://laptoprefix.in/invite?token=sample",
};

export function sampleValueFor(variable: string): string {
  return SAMPLE_VALUES[variable] ?? "Sample";
}

export function defaultMetaName(event: NotificationEvent): string {
  return `lsc_${event}`;
}

/** Verifies every default template covers all locales and matches {{1}}..{{N}} placeholders to `variables`. */
export function validateDefaultTemplates(): { valid: boolean; issues: string[] } {
  const issues: string[] = [];
  const seen = new Set<NotificationEvent>();
  for (const t of DEFAULT_TEMPLATES) {
    seen.add(t.event);
    for (const locale of SUPPORTED_LOCALES) {
      const body = t.body[locale];
      if (!body || !body.trim()) {
        issues.push(`${t.event}.${locale}: empty body`);
        continue;
      }
      const indices = new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])));
      for (let i = 1; i <= t.variables.length; i++) {
        if (!indices.has(i)) issues.push(`${t.event}.${locale}: missing placeholder {{${i}}} (${t.variables[i - 1]})`);
      }
      for (const idx of indices) {
        if (idx < 1 || idx > t.variables.length) issues.push(`${t.event}.${locale}: out-of-range placeholder {{${idx}}}`);
      }
      // Meta WhatsApp Manager rejects templates that break these rules, so check them before submitting.
      if (/^\s*\{\{\d+\}\}/.test(body)) issues.push(`${t.event}.${locale}: starts with a variable (Meta rejects this)`);
      if (/\{\{\d+\}\}\s*$/.test(body)) issues.push(`${t.event}.${locale}: ends with a variable (Meta rejects this)`);
      if (/\}\}\s*\{\{/.test(body)) issues.push(`${t.event}.${locale}: two variables next to each other (Meta rejects this)`);
      if (body.length > 1024) issues.push(`${t.event}.${locale}: longer than 1024 characters`);
    }
  }
  for (const event of NOTIFICATION_EVENTS) {
    if (!seen.has(event)) issues.push(`Missing default template for event ${event}`);
  }
  return { valid: issues.length === 0, issues };
}
