import React, { useMemo, useRef, useState } from "react";
import Modal from "../components/Modal";
import { useAuth } from "../auth/AuthContext";
import { parseCsv, parseDate, toCsv } from "./csv";

// Member import (client, 9 Dec: "Jojo is working on the list of members").
//   POST /imports/members { rows: [...], dryRun: true|false }
//   → { summary: { rows, contactsCreated, contactsMatched, companiesCreated, companiesMatched, membershipsCreated, skipped, errors },
//       results: [{ row, status: "create"|"update"|"skip"|"error", message, contactId?, membershipId? }] }
// The server matches contacts by email, then phone; never sends emails or runs automations; max 1000 rows.
const FIELDS = [
  ["firstName", "First name", ["first name", "firstname", "first", "given name"]],
  ["lastName", "Last name", ["last name", "lastname", "surname", "family name"]],
  ["name", "Full name (if no first/last)", ["name", "full name", "member", "member name", "contact"]],
  ["email", "Email", ["email", "e-mail", "email address", "mail"]],
  ["phone", "Phone", ["phone", "mobile", "phone number", "tel", "telephone", "whatsapp"]],
  ["company", "Company", ["company", "company name", "organisation", "organization", "business"]],
  ["plan", "Plan", ["plan", "membership", "plan name", "product", "membership plan"]],
  ["startDate", "Start date", ["start date", "start", "from", "joined", "start of contract"]],
  ["endDate", "End date", ["end date", "end", "to", "until", "expiry", "end of contract"]],
  ["price", "Monthly price (HK$)", ["price", "monthly price", "fee", "monthly fee", "rate", "amount"]],
  ["seats", "Seats", ["seats", "desks", "people", "pax"]],
  ["meetingRoomHours", "Meeting room hours / month", ["meeting room hours", "meeting room credit", "meetng room credit", "meeting room credits", "credits", "hours"]],
  // 16 Dec: Flex (day pass package) customers on the members list: days left on their package.
  ["dayPassDays", "Day pass days left", ["day pass days left", "days left", "day pass balance", "balance", "days remaining"]],
  ["notes", "Notes", ["notes", "note", "comments", "remarks"]],
];
const TEMPLATE = [
  ["First name", "Last name", "Email", "Phone", "Company", "Plan", "Start date", "End date", "Monthly price", "Seats", "Meeting room hours", "Notes"],
  ["Ada", "Chan", "ada@example.com", "+852 9123 4567", "Example Ltd", "Hot Desk – Full time", "01/12/2026", "", "2500", "1", "", ""],
];
const norm = (h) => String(h || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const count = (n, one, many) => `${Number(n) || 0} ${Number(n) === 1 ? one : many}`;
const STATUS_LABEL = { create: "New", update: "Matched", skip: "Skipped", error: "Problem" };

function autoMap(headers) {
  const map = {};
  FIELDS.forEach(([key, , aliases]) => {
    const i = headers.findIndex((h) => aliases.map(norm).includes(norm(h)));
    if (i >= 0) map[key] = String(i);
  });
  return map;
}

export default function MemberImport({ onClose, onDone }) {
  const { request } = useAuth();
  const fileRef = useRef(null);
  const [file, setFile] = useState(null);           // { name, headers, rows }
  const [map, setMap] = useState({});
  const [check, setCheck] = useState(null);         // dry-run response
  const [done, setDone] = useState(null);           // import response
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([toCsv(TEMPLATE)], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = "banyan-members-template.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function pick(e) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setError(""); setCheck(null); setDone(null);
    if (!/\.(csv|txt)$/i.test(f.name)) { setError("Choose a CSV file. In Excel or Google Sheets: File → Save as / Download → CSV."); return; }
    if (f.size > 2 * 1024 * 1024) { setError("That file is over 2 MB. Split it into smaller files."); return; }
    const parsed = parseCsv(await f.text());
    if (!parsed.headers.length || !parsed.rows.length) { setError("That file has no rows under the header line."); return; }
    if (parsed.rows.length > 1000) { setError(`That file has ${parsed.rows.length} rows. The limit is 1000 per import.`); return; }
    setFile({ name: f.name, ...parsed });
    setMap(autoMap(parsed.headers));
  }

  // Rows as the server receives them, with problems we can spot here.
  const rows = useMemo(() => {
    if (!file) return [];
    const get = (r, k) => (map[k] !== undefined && map[k] !== "" ? r[Number(map[k])] || "" : "");
    return file.rows.map((r, i) => {
      const problems = [];
      let firstName = get(r, "firstName"), lastName = get(r, "lastName");
      if (!firstName && get(r, "name")) {
        const parts = get(r, "name").split(/\s+/);
        firstName = parts.shift() || ""; lastName = lastName || parts.join(" ");
      }
      const start = parseDate(get(r, "startDate")), end = parseDate(get(r, "endDate"));
      const price = get(r, "price").replace(/[^0-9.]/g, "");
      const seats = get(r, "seats");
      const hours = get(r, "meetingRoomHours").trim();
      const days = get(r, "dayPassDays").trim();
      if (!firstName) problems.push("No name");
      if (days && !/^[0-9]+([.]5)?$/.test(days)) problems.push("Day pass days left isn’t a number (whole or .5)");
      if (hours && !/^\d+(\.5)?$/.test(hours)) problems.push("Meeting room hours isn't a number (whole or .5)");
      if (!get(r, "email") && !get(r, "phone")) problems.push("No email or phone");
      if (!start.ok) problems.push(`Start date "${start.value}" not understood`);
      if (!end.ok) problems.push(`End date "${end.value}" not understood`);
      if (seats && !/^\d+$/.test(seats)) problems.push("Seats isn't a whole number");
      return {
        row: i + 2, problems,
        data: {
          firstName, lastName, email: get(r, "email").toLowerCase(), phone: get(r, "phone"), company: get(r, "company"),
          plan: get(r, "plan"), startDate: start.ok ? start.value : "", endDate: end.ok ? end.value : "",
          price: price ? Number(price) : undefined, seats: seats && /^\d+$/.test(seats) ? Number(seats) : undefined,
          // 15 Dec: the members list gives each membership's monthly hours; blank = the plan's usual rule.
          dayPassDays: days && /^[0-9]+([.]5)?$/.test(days) ? Number(days) : undefined,
          meetingRoomHours: hours && /^\d+(\.5)?$/.test(hours) ? Number(hours) : undefined, notes: get(r, "notes"),
        },
      };
    });
  }, [file, map]);
  const localProblems = rows.filter((r) => r.problems.length);
  const mappedOk = (map.firstName || map.name) && (map.email || map.phone);

  async function send(dryRun) {
    setError(""); setBusy(dryRun ? "check" : "import");
    try {
      const body = { dryRun, rows: rows.filter((r) => !r.problems.length).map((r) => ({ row: r.row, ...r.data })) };
      const r = await request("/imports/members", { method: "POST", body });
      if (dryRun) setCheck(r.data || {}); else { setDone(r.data || {}); onDone?.(); }
    } catch (e) {
      setError(e.status === 404 ? "Importing members needs the latest server update (round 9 Dec)." : e.message || "The server could not read the rows.");
    } finally { setBusy(""); }
  }

  const results = [...(check?.results || [])].sort((a, b) => a.row - b.row);
  const summary = (done || check)?.summary || {};
  const willImport = Number(summary.membershipsCreated || 0) + Number(summary.contactsCreated || 0);

  return (
    <Modal title="Import members" onClose={onClose} className="im-modal"
      actions={done ? <button type="button" className="btn primary" onClick={onClose}>Close</button> : <>
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        {file && !check && <button type="button" className="btn primary" disabled={!!busy || !mappedOk} onClick={() => send(true)}>{busy === "check" ? "Checking…" : "Check rows"}</button>}
        {check && <button type="button" className="btn ghost" disabled={!!busy} onClick={() => setCheck(null)}>Back</button>}
        {check && willImport > 0 && <button type="button" className="btn primary" disabled={!!busy} onClick={() => send(false)}>{busy === "import" ? "Importing…" : "Import now"}</button>}
      </>}>
      {error && <div className="notice error"><b>Import</b><span>{error}</span></div>}

      {done ? (
        <div className="notice green"><b>Imported</b><span>
          {count(summary.contactsCreated, "new contact", "new contacts")}, {count(summary.contactsMatched, "existing contact", "existing contacts")} matched, {count(summary.companiesCreated, "new company", "new companies")}, {count(summary.membershipsCreated, "membership", "memberships")} added{summary.skipped ? `, ${summary.skipped} skipped` : ""}{summary.errors ? `, ${count(summary.errors, "row", "rows")} with problems` : ""}. No emails were sent.
        </span></div>
      ) : !file ? (
        <div className="im-start">
          <p>Upload the members list as a CSV file. Each row is one person and their membership. Existing contacts are matched by email, then phone, so nobody is added twice. <b>Nothing is sent to members.</b></p>
          <ol className="im-steps">
            <li>Start from the template, or use your own columns: you can match them in the next step.</li>
            <li>Dates are day first: 14/03/2026. Plan names must match a plan under Memberships → Plans.</li>
            <li>In Excel or Google Sheets, save or download the sheet as <b>CSV</b>.</li>
          </ol>
          <div className="actions">
            <button type="button" className="btn ghost" onClick={downloadTemplate}>Download template</button>
            <button type="button" className="btn primary" onClick={() => fileRef.current?.click()}>Choose CSV file</button>
          </div>
          <input ref={fileRef} type="file" accept=".csv,text/csv,.txt" hidden onChange={pick} />
        </div>
      ) : !check ? (
        <>
          <p className="lk-muted"><b>{file.name}</b>: {file.rows.length} rows. Match each field to a column of the file.{" "}
            <button type="button" className="av-link" onClick={() => { setFile(null); setMap({}); }}>Choose another file</button></p>
          <div className="form-grid im-map">
            {FIELDS.map(([key, label]) => (
              <label key={key}>{label}
                <select value={map[key] ?? ""} onChange={(e) => setMap((m) => ({ ...m, [key]: e.target.value }))}>
                  <option value="">Not in the file</option>
                  {file.headers.map((h, i) => <option key={i} value={String(i)}>{h || `Column ${i + 1}`}</option>)}
                </select>
              </label>
            ))}
          </div>
          {!mappedOk && <div className="notice error"><b>Columns</b><span>Match a name column, and an email or phone column.</span></div>}
          {localProblems.length > 0 && (
            <div className="notice error"><b>{localProblems.length} {localProblems.length === 1 ? "row" : "rows"} will be left out</b>
              <span>{localProblems.slice(0, 8).map((r) => `Row ${r.row}: ${r.problems.join(", ")}`).join(" · ")}{localProblems.length > 8 ? " · …" : ""}</span></div>
          )}
          <div className="lk-table-wrap im-preview">
            <table className="lk-table">
              <thead><tr><th>Row</th><th>Name</th><th>Email</th><th>Phone</th><th>Company</th><th>Plan</th><th>Start</th><th>End</th><th>Price</th></tr></thead>
              <tbody>
                {rows.slice(0, 10).map((r) => (
                  <tr key={r.row} className={r.problems.length ? "im-bad" : ""}>
                    <td>{r.row}</td><td>{[r.data.firstName, r.data.lastName].filter(Boolean).join(" ") || "—"}</td><td>{r.data.email || "—"}</td><td>{r.data.phone || "—"}</td>
                    <td>{r.data.company || "—"}</td><td>{r.data.plan || "—"}</td><td>{r.data.startDate || "—"}</td><td>{r.data.endDate || "—"}</td><td>{r.data.price ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 10 && <p className="lk-muted">Showing the first 10 of {rows.length} rows.</p>}
          </div>
        </>
      ) : (
        <>
          <div className="notice green"><b>Check</b><span>
            Ready to import: {count(summary.contactsCreated, "new contact", "new contacts")}, {count(summary.contactsMatched, "existing contact", "existing contacts")} matched, {count(summary.companiesCreated, "new company", "new companies")}, {count(summary.membershipsCreated, "membership", "memberships")}.
            {summary.skipped ? ` ${count(summary.skipped, "row", "rows")} will be skipped.` : ""}{summary.errors ? ` ${count(summary.errors, "row has", "rows have")} problems and won't be imported.` : ""} Nothing has been saved yet.
          </span></div>
          {results.length > 0 && (
            <div className="lk-table-wrap im-preview">
              <table className="lk-table">
                <thead><tr><th>Row</th><th>Result</th><th>Why</th></tr></thead>
                <tbody>{results.map((x) => <tr key={x.row} className={x.status === "error" ? "im-bad" : ""}><td>{x.row}</td><td>{STATUS_LABEL[x.status] || x.status}</td><td>{x.message || ""}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          {!willImport && <p className="lk-muted">There's nothing new to import.</p>}
        </>
      )}
    </Modal>
  );
}
