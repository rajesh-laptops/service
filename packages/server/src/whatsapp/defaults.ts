import type { Locale, NotificationEvent } from "@lsc/constants";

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
    variables: ["customer_name", "booking_code", "date", "slot", "business_name"],
    body: {
      en: "Hi {{1}}, we have received your laptop repair booking {{2}} for {{3}} at {{4}}. We will confirm shortly. – {{5}}",
      te: "నమస్తే {{1}}, మీ ల్యాప్‌టాప్ రిపేర్ బుకింగ్ {{2}} ({{3}}, {{4}}) మాకు అందింది. త్వరలో నిర్ధారిస్తాము. – {{5}}",
      hi: "नमस्ते {{1}}, आपकी लैपटॉप रिपेयर बुकिंग {{2}} ({{3}}, {{4}}) हमें मिल गई है। हम जल्द ही पुष्टि करेंगे। – {{5}}",
    },
  },
  {
    event: "booking_confirmed",
    variables: ["customer_name", "booking_code", "date", "slot", "business_name"],
    body: {
      en: "Hi {{1}}, your booking {{2}} is confirmed for {{3}} at {{4}}. Please bring your laptop and charger. – {{5}}",
      te: "నమస్తే {{1}}, మీ బుకింగ్ {{2}} {{3}} న {{4}} కు నిర్ధారించబడింది. దయచేసి ల్యాప్‌టాప్ మరియు ఛార్జర్ తీసుకురండి. – {{5}}",
      hi: "नमस्ते {{1}}, आपकी बुकिंग {{2}} {{3}} को {{4}} बजे के लिए पक्की है। कृपया लैपटॉप और चार्जर साथ लाएँ। – {{5}}",
    },
  },
  {
    event: "booking_rescheduled",
    variables: ["customer_name", "booking_code", "date", "slot", "business_name"],
    body: {
      en: "Hi {{1}}, your booking {{2}} has been rescheduled to {{3}} at {{4}}. – {{5}}",
      te: "నమస్తే {{1}}, మీ బుకింగ్ {{2}} {{3}} న {{4}} కు మార్చబడింది. – {{5}}",
      hi: "नमस्ते {{1}}, आपकी बुकिंग {{2}} का समय बदलकर {{3}} को {{4}} कर दिया गया है। – {{5}}",
    },
  },
  {
    event: "laptop_received",
    variables: ["customer_name", "laptop", "service_code", "business_name"],
    body: {
      en: "Hi {{1}}, we have received your {{2}}. Your Service ID is {{3}}. – {{4}}",
      te: "నమస్తే {{1}}, మీ {{2}} మాకు అందింది. మీ సర్వీస్ ID {{3}}. – {{4}}",
      hi: "नमस्ते {{1}}, आपका {{2}} हमें मिल गया है। आपकी सर्विस ID {{3}} है। – {{4}}",
    },
  },
  {
    event: "service_id_generated",
    variables: ["customer_name", "service_code", "laptop", "business_name"],
    body: {
      en: "Hi {{1}}, Service ID {{2}} has been created for your {{3}}. Use it to track your repair. – {{4}}",
      te: "నమస్తే {{1}}, మీ {{3}} కోసం సర్వీస్ ID {{2}} సృష్టించబడింది. రిపేర్ ట్రాక్ చేయడానికి దీన్ని ఉపయోగించండి. – {{4}}",
      hi: "नमस्ते {{1}}, आपके {{3}} के लिए सर्विस ID {{2}} बनाई गई है। रिपेयर ट्रैक करने के लिए इसका उपयोग करें। – {{4}}",
    },
  },
  {
    event: "diagnosis_completed",
    variables: ["customer_name", "service_code", "business_name"],
    body: {
      en: "Hi {{1}}, diagnosis for {{2}} is complete. We will share the estimate shortly. – {{3}}",
      te: "నమస్తే {{1}}, {{2}} కోసం పరిశీలన పూర్తయింది. త్వరలో అంచనా పంపుతాము. – {{3}}",
      hi: "नमस्ते {{1}}, {{2}} की जाँच पूरी हो गई है। हम जल्द ही अनुमान भेजेंगे। – {{3}}",
    },
  },
  {
    event: "estimate_sent",
    variables: ["customer_name", "service_code", "amount", "valid_until", "business_name"],
    body: {
      en: "Hi {{1}}, the repair estimate for {{2}} is Rs. {{3}} (valid until {{4}}). Please approve or reject it in your customer portal. – {{5}}",
      te: "నమస్తే {{1}}, {{2}} రిపేర్ అంచనా రూ. {{3}} ({{4}} వరకు చెల్లుతుంది). దయచేసి మీ కస్టమర్ పోర్టల్‌లో ఆమోదించండి లేదా తిరస్కరించండి. – {{5}}",
      hi: "नमस्ते {{1}}, {{2}} के रिपेयर का अनुमान रु. {{3}} है ({{4}} तक मान्य)। कृपया अपने ग्राहक पोर्टल में स्वीकृत या अस्वीकृत करें। – {{5}}",
    },
  },
  {
    event: "estimate_approval_required",
    variables: ["customer_name", "service_code", "business_name"],
    body: {
      en: "Hi {{1}}, a reminder: the estimate for {{2}} is waiting for your approval. – {{3}}",
      te: "నమస్తే {{1}}, గుర్తు: {{2}} అంచనా మీ ఆమోదం కోసం వేచి ఉంది. – {{3}}",
      hi: "नमस्ते {{1}}, याद दिलाना: {{2}} का अनुमान आपकी स्वीकृति की प्रतीक्षा में है। – {{3}}",
    },
  },
  {
    event: "estimate_approved",
    variables: ["customer_name", "service_code", "business_name"],
    body: {
      en: "Thank you {{1}}. Your approval for {{2}} is recorded and the repair is scheduled. – {{3}}",
      te: "ధన్యవాదాలు {{1}}. {{2}} కోసం మీ ఆమోదం నమోదైంది, రిపేర్ షెడ్యూల్ చేయబడింది. – {{3}}",
      hi: "धन्यवाद {{1}}। {{2}} के लिए आपकी स्वीकृति दर्ज हो गई है और रिपेयर तय कर दी गई है। – {{3}}",
    },
  },
  {
    event: "estimate_rejected",
    variables: ["customer_name", "service_code", "business_name"],
    body: {
      en: "Hi {{1}}, we have noted that you declined the estimate for {{2}}. Your laptop will be kept ready for collection. – {{3}}",
      te: "నమస్తే {{1}}, {{2}} అంచనాను మీరు తిరస్కరించారని నమోదు చేశాము. మీ ల్యాప్‌టాప్ తీసుకెళ్లడానికి సిద్ధంగా ఉంచుతాము. – {{3}}",
      hi: "नमस्ते {{1}}, हमने नोट किया कि आपने {{2}} का अनुमान अस्वीकार किया है। आपका लैपटॉप ले जाने के लिए तैयार रखा जाएगा। – {{3}}",
    },
  },
  {
    event: "repair_started",
    variables: ["customer_name", "service_code", "business_name"],
    body: {
      en: "Hi {{1}}, repair work on {{2}} has started. – {{3}}",
      te: "నమస్తే {{1}}, {{2}} రిపేర్ పని ప్రారంభమైంది. – {{3}}",
      hi: "नमस्ते {{1}}, {{2}} पर रिपेयर का काम शुरू हो गया है। – {{3}}",
    },
  },
  {
    event: "parts_required",
    variables: ["customer_name", "service_code", "business_name"],
    body: {
      en: "Hi {{1}}, a spare part is required for {{2}}. We are arranging it and will update you. – {{3}}",
      te: "నమస్తే {{1}}, {{2}} కోసం ఒక విడిభాగం అవసరం. ఏర్పాటు చేస్తున్నాము, అప్‌డేట్ ఇస్తాము. – {{3}}",
      hi: "नमस्ते {{1}}, {{2}} के लिए एक स्पेयर पार्ट की ज़रूरत है। हम इसकी व्यवस्था कर रहे हैं और आपको बताएँगे। – {{3}}",
    },
  },
  {
    event: "parts_delayed",
    variables: ["customer_name", "service_code", "business_name"],
    body: {
      en: "Hi {{1}}, the spare part for {{2}} is delayed. We apologise and will update you as soon as it arrives. – {{3}}",
      te: "నమస్తే {{1}}, {{2}} విడిభాగం ఆలస్యమవుతోంది. క్షమించండి, రాగానే తెలియజేస్తాము. – {{3}}",
      hi: "नमस्ते {{1}}, {{2}} का स्पेयर पार्ट देर से आ रहा है। असुविधा के लिए खेद है, आते ही सूचित करेंगे। – {{3}}",
    },
  },
  {
    event: "repair_completed",
    variables: ["customer_name", "service_code", "business_name"],
    body: {
      en: "Hi {{1}}, the repair of {{2}} is complete and is now in quality testing. – {{3}}",
      te: "నమస్తే {{1}}, {{2}} రిపేర్ పూర్తయింది, ఇప్పుడు నాణ్యత తనిఖీలో ఉంది. – {{3}}",
      hi: "नमस्ते {{1}}, {{2}} की रिपेयर पूरी हो गई है और अब गुणवत्ता जाँच में है। – {{3}}",
    },
  },
  {
    event: "testing_started",
    variables: ["customer_name", "service_code", "business_name"],
    body: {
      en: "Hi {{1}}, final testing of {{2}} has started. – {{3}}",
      te: "నమస్తే {{1}}, {{2}} తుది పరీక్ష ప్రారంభమైంది. – {{3}}",
      hi: "नमस्ते {{1}}, {{2}} की अंतिम जाँच शुरू हो गई है। – {{3}}",
    },
  },
  {
    event: "testing_passed",
    variables: ["customer_name", "service_code", "business_name"],
    body: {
      en: "Good news {{1}}! {{2}} passed all quality checks. – {{3}}",
      te: "శుభవార్త {{1}}! {{2}} అన్ని నాణ్యత తనిఖీల్లో ఉత్తీర్ణమైంది. – {{3}}",
      hi: "खुशखबरी {{1}}! {{2}} सभी गुणवत्ता जाँचों में पास हो गया है। – {{3}}",
    },
  },
  {
    event: "ready_for_collection",
    variables: ["customer_name", "laptop", "service_code", "amount", "business_name"],
    body: {
      en: "Hi {{1}}, your {{2}} ({{3}}) is ready for collection. Amount due: Rs. {{4}}. – {{5}}",
      te: "నమస్తే {{1}}, మీ {{2}} ({{3}}) తీసుకెళ్లడానికి సిద్ధంగా ఉంది. చెల్లించాల్సిన మొత్తం: రూ. {{4}}. – {{5}}",
      hi: "नमस्ते {{1}}, आपका {{2}} ({{3}}) ले जाने के लिए तैयार है। देय राशि: रु. {{4}}। – {{5}}",
    },
  },
  {
    event: "payment_received",
    variables: ["customer_name", "amount", "service_code", "balance", "business_name"],
    body: {
      en: "Thank you {{1}}. We received Rs. {{2}} for {{3}}. Balance: Rs. {{4}}. – {{5}}",
      te: "ధన్యవాదాలు {{1}}. {{3}} కోసం రూ. {{2}} అందింది. బాకీ: రూ. {{4}}. – {{5}}",
      hi: "धन्यवाद {{1}}। {{3}} के लिए रु. {{2}} प्राप्त हुए। शेष: रु. {{4}}। – {{5}}",
    },
  },
  {
    event: "invoice_generated",
    variables: ["customer_name", "invoice_code", "service_code", "amount", "business_name"],
    body: {
      en: "Hi {{1}}, invoice {{2}} for {{3}} (Rs. {{4}}) is available in your customer portal. – {{5}}",
      te: "నమస్తే {{1}}, {{3}} కోసం ఇన్వాయిస్ {{2}} (రూ. {{4}}) మీ కస్టమర్ పోర్టల్‌లో అందుబాటులో ఉంది. – {{5}}",
      hi: "नमस्ते {{1}}, {{3}} का इनवॉइस {{2}} (रु. {{4}}) आपके ग्राहक पोर्टल में उपलब्ध है। – {{5}}",
    },
  },
  {
    event: "laptop_delivered",
    variables: ["customer_name", "laptop", "service_code", "business_name"],
    body: {
      en: "Hi {{1}}, your {{2}} ({{3}}) has been delivered. Thank you for choosing us! – {{4}}",
      te: "నమస్తే {{1}}, మీ {{2}} ({{3}}) అందజేయబడింది. మమ్మల్ని ఎంచుకున్నందుకు ధన్యవాదాలు! – {{4}}",
      hi: "नमस्ते {{1}}, आपका {{2}} ({{3}}) सौंप दिया गया है। हमें चुनने के लिए धन्यवाद! – {{4}}",
    },
  },
  {
    event: "warranty_information",
    variables: ["customer_name", "service_code", "warranty_days", "business_name"],
    body: {
      en: "Hi {{1}}, the repair for {{2}} is covered by a {{3}}-day warranty. Keep your invoice for warranty claims. – {{4}}",
      te: "నమస్తే {{1}}, {{2}} రిపేర్‌కు {{3}} రోజుల వారంటీ ఉంది. వారంటీ కోసం మీ ఇన్వాయిస్ దాచుకోండి. – {{4}}",
      hi: "नमस्ते {{1}}, {{2}} की रिपेयर पर {{3}} दिन की वारंटी है। वारंटी के लिए अपना इनवॉइस संभालकर रखें। – {{4}}",
    },
  },
];

export const META_LANGUAGE_CODE: Record<Locale, string> = { en: "en", te: "te", hi: "hi" };

export function defaultMetaName(event: NotificationEvent): string {
  return `lsc_${event}`;
}
