import { sourceLabel } from "./sourceLabel";

// One list for "how they found Banyan" (client, 15 Dec: three fields for the same thing).
// Used by the contact's Source and the deal's Lead source (which defaults to the contact's).
// The backend adds the matching Sources tag when a contact's source is set (round 16 Dec b).
export const LEAD_SOURCES = [
  ["walk_in", "Walk-in"], ["phone", "Phone call"], ["referral", "Referral"], ["website", "Website"],
  ["email", "Email"], ["whatsapp", "WhatsApp"], ["instagram", "Instagram"], ["facebook", "Facebook"],
  ["linkedin", "LinkedIn"], ["broker", "Broker / agent"], ["event", "Event"], ["other", "Other"],
];

/** Options for a source <select>; keeps an older free-typed value so editing doesn't lose it. */
export function leadSourceOptions(current) {
  const value = String(current || "").trim();
  if (!value || LEAD_SOURCES.some(([k]) => k === value)) return LEAD_SOURCES;
  return [[value, `${sourceLabel(value)} (typed earlier)`], ...LEAD_SOURCES];
}

export const leadSourceLabel = (value) => (LEAD_SOURCES.find(([k]) => k === value) || [])[1] || sourceLabel(value);
