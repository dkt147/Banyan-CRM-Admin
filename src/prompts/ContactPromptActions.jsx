import React, { useState } from "react";
import Modal from "../components/Modal";
import { useAuth } from "../auth/AuthContext";
import PromptReview from "./PromptReview";
import { contactName } from "./prompts";

// Contact page actions from the 8 Dec round:
// - "Mail received" / "Parcel received" (Virtual Office): creates the suggested message from the
//   mail or parcel template and opens it straight away, so Jojo can send it by the member's
//   preferred channel (pick up, or forward).
// - "Log a tour": a CalendarEvent type "tour". It feeds the tour follow-up suggestions
//   (free day pass, follow-up, no reply after 4 days). Saved in the CRM only (no Google sync).

export function useMailPrompt(contact, onDone) {
  const { request } = useAuth();
  const [prompt, setPrompt] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  async function start(kind) {
    setError(""); setBusy(kind);
    try {
      const r = await request("/prompts", { method: "POST", body: { contactId: contact._id, kind } });
      const p = r.data || {};
      // The review window needs the contact's details even if the server didn't populate them.
      setPrompt({ ...p, contactId: p.contactId && typeof p.contactId === "object" ? p.contactId : contact });
    } catch (e) {
      setError(e.status === 404 ? "Mail and parcel messages need the latest server update (round 8 Dec)." : e.message || "Could not prepare the message.");
    } finally { setBusy(""); }
  }
  const modal = prompt && (
    <PromptReview prompt={prompt} onClose={() => setPrompt(null)}
      onDone={(what) => { setPrompt(null); onDone?.(what === "send" ? `Sent to ${contactName(contact)}.` : what === "ignore" ? "Ignored." : "Saved in Suggested messages; you can send it later."); }} />
  );
  return { start, busy, error, modal };
}

const hkInputNow = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hong_Kong", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${String(Number(p.hour) % 24).padStart(2, "0")}:00`;
};
const fromHk = (v) => new Date(`${v}:00+08:00`);

export function LogTourModal({ contact, onClose, onSaved }) {
  const { request, user } = useAuth();
  const [at, setAt] = useState(hkInputNow());
  const [minutes, setMinutes] = useState(30);
  const [interest, setInterest] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setError("");
    const start = fromHk(at);
    if (!at || Number.isNaN(start.getTime())) { setError("Choose the date and time of the tour."); return; }
    setBusy(true);
    try {
      const companyId = contact.companyId && typeof contact.companyId === "object" ? contact.companyId._id : contact.companyId || undefined;
      await request("/calendar-events", {
        method: "POST",
        body: {
          type: "tour", title: `Tour: ${contactName(contact)}`, status: start < new Date() ? "completed" : "scheduled",
          startAt: start.toISOString(), endAt: new Date(start.getTime() + Number(minutes) * 60000).toISOString(), timezone: "Asia/Hong_Kong",
          contactId: contact._id, companyId, assignedTo: user?._id, notes: notes.trim() || undefined,
          metadata: interest ? { interest } : {},
        },
      });
      onSaved?.(start < new Date() ? "Tour logged. Follow-up suggestions will appear in Suggested messages tomorrow." : "Tour booked in the CRM. Follow-up suggestions appear the day after.");
    } catch (e) { setError(e.message || "Not saved."); }
    finally { setBusy(false); }
  }

  return (
    <Modal title={`Log a tour: ${contactName(contact)}`} onClose={onClose}
      actions={<><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button type="button" className="btn primary" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save tour"}</button></>}>
      <div className="form-grid">
        <label>Date and time (Hong Kong)
          <input type="datetime-local" step={900} value={at} onChange={(e) => setAt(e.target.value)} />
        </label>
        <label>Length
          <select value={minutes} onChange={(e) => setMinutes(e.target.value)}>{[15, 30, 45, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}</select>
        </label>
        <label className="form-span-2">Interested in
          <select value={interest} onChange={(e) => setInterest(e.target.value)}>
            <option value="">Not sure yet</option>
            <option value="hot_desk">Hot desk</option>
            <option value="dedicated_desk">Dedicated desk</option>
            <option value="private_office">Private office</option>
            <option value="virtual_office">Virtual Office</option>
            <option value="day_pass">Day passes</option>
          </select>
        </label>
        <label className="form-span-2">Notes
          <textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What they're looking for, team size, timing…" />
        </label>
        <p className="lk-muted form-span-2">Saved in the CRM only; nothing is added to Google Calendar and no invite is sent.</p>
        {error && <div className="notice error form-span-2"><b>Tour</b><span>{error}</span></div>}
      </div>
    </Modal>
  );
}
