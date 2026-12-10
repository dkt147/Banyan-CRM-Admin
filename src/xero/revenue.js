// Xero revenue types (round 9 Dec). Each invoice line goes to the Xero sales account for its
// type. Banyan's chart of accounts (sent by the client on 9 Dec) gives the suggested codes; the
// saved mapping lives on the server (GET/PATCH /integrations/xero/settings).
export const REVENUE_TYPES = [
  ["meeting_room", "Meeting rooms", "Small and Large meeting rooms", "40002"],
  ["venue_hire", "Venue hire", "Library, entire venue, photoshoots", "40003"],
  ["individual_membership", "Individual memberships", "Hot desk, dedicated desk, Library membership", "40052"],
  ["private_office", "Private office memberships", "", "40053"],
  ["day_pass", "Day passes", "Hour, half day, full day and packages", "40054"],
  ["additional_services", "Additional services", "Virtual Office, lockers, printing", "40055"],
  ["events", "Event tickets", "", "40076"],
  ["other", "Anything else", "Used when nothing above fits", "40001"],
];

export const revenueLabel = (k) => (REVENUE_TYPES.find(([key]) => key === k) || [k, k || "Automatic"])[1];

export const SUGGESTED_CODES = Object.fromEntries(REVENUE_TYPES.map(([k, , , code]) => [k, code]));
