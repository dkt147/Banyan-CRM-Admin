// Suggested messages (client meeting 8 Dec): the CRM suggests messages, Jojo reviews them every
// day and edits, sends or ignores each one. Nothing goes to customers on its own.
// Server contract: docs/CRM_BACKEND_ROUND_2026-12-08.md, section A (backend repo).

export const KINDS = {
  vo_mail: { label: "Mail received", group: "Virtual Office" },
  vo_parcel: { label: "Parcel received", group: "Virtual Office" },
  vo_presence_balance: { label: "Monthly meeting room balance", group: "Virtual Office" },
  renewal: { label: "Renewal reminder", group: "Memberships" },
  daypass_upgrade: { label: "Suggest the 10-day pack", group: "Day passes" },
  membership_offer: { label: "Offer a membership", group: "Day passes" },
  desk_upgrade: { label: "Suggest an upgrade", group: "Coworking desks" },
  inactive_30: { label: "No visit for 30 days", group: "Day passes" },
  room_returning: { label: "Returning-customer discount", group: "Meeting rooms" },
  room_review: { label: "Ask for a review", group: "Meeting rooms" },
  tour_day_pass: { label: "Free day pass after a tour", group: "Tours" },
  tour_followup: { label: "Tour follow-up", group: "Tours" },
  tour_no_reply: { label: "Follow-up: no reply", group: "Tours" },
  membership_ended: { label: "Alumni offer", group: "Memberships" },
  waitlist_match: { label: "Space available (waitlist)", group: "Memberships" },
  promotion: { label: "Promotion", group: "Memberships" },
  tour_confirmation: { label: "Tour confirmation", group: "Tours" },
  vo_welcome: { label: "Virtual Office welcome", group: "Virtual Office" },
  vo_documents_needed: { label: "Virtual Office: documents needed", group: "Virtual Office" },
  // 16 Dec (client scenarios): a blank message to write from a deal or contact, a payment receipt,
  // and the day-after feedback request for a first day pass.
  general_message: { label: "Write your own message", group: "General" },
  payment_receipt: { label: "Payment receipt", group: "Payments" },
  daypass_feedback: { label: "How was your visit?", group: "Day passes" },
};
export const kindLabel = (k) => KINDS[k]?.label || String(k || "").replace(/_/g, " ");

// Labels for the rule settings the client can change (section A, rules table).
export const SETTING_LABELS = {
  dayOfMonth: "Day of the month",
  planMatch: "Plan name contains",
  fromMatch: "Plan name contains",
  daysBefore: "Days before the end date",
  count: "Number of day passes",
  days: "Days",
  visits: "Visits in a month",
  months: "Months on the plan",
};

export const CHANNEL_LABEL = { email: "Email", whatsapp: "WhatsApp" };

export const hkToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Hong_Kong" });

/** "2026-12-08" → "Today" / "Tomorrow" / "2 days overdue" / "Wed 10 Dec". */
export function dueText(day) {
  if (!day) return "";
  const today = hkToday();
  const diff = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff < 0) return `${-diff} day${diff === -1 ? "" : "s"} overdue`;
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

export const contactName = (c) => (c ? [c.firstName, c.lastName].filter(Boolean).join(" ") || c.email || "Contact" : "Contact");

/** Readable message for a failed send (codes from the WhatsApp service and section A). */
export function sendError(e) {
  const code = e?.payload?.code || e?.payload?.error?.code;
  if (code === "WHATSAPP_WINDOW_CLOSED") return "This person hasn't messaged Banyan in the last 24 hours, so WhatsApp only allows an approved template. Choose a template, or send by email.";
  if (code === "WHATSAPP_NOT_ON_WHATSAPP") return "This number isn't on WhatsApp. Send by email instead.";
  if (code === "NO_EMAIL") return "This contact has no email address. Add one on the contact, or send by WhatsApp.";
  if (code === "NO_WHATSAPP") return "This contact has no WhatsApp or phone number. Add one on the contact, or send by email.";
  if (code === "PROMPT_CLOSED") return "This message was already sent or ignored. Refresh the list.";
  if (code === "INTEGRATION_NOT_CONFIGURED" || e?.status === 503) return "That channel isn't connected on the server yet (Settings → Integrations).";
  return e?.message || "The message could not be sent.";
}
