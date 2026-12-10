import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Page } from "./Dashboard";
import Modal from "../components/Modal";
import { DataState } from "../components/ListKit";
import { useAuth } from "../auth/AuthContext";
import { usePermissions } from "../utils/permissions";
import { recordHref } from "../utils/recordLinks";
import { fromHkInput, toHkInput } from "../utils/hkTime";
import { contactName } from "../prompts/prompts";
import "../prompts/prompts.css";

// Tours (phase 2, round 9 Dec): requests from the website "Book a tour" page and tours logged
// on a contact page. Nothing is sent automatically: confirming or finishing a tour adds a
// suggested message for Jojo to review.
//   GET   /tours?view=requests|upcoming|past&status=
//   PATCH /tours/:id { status, startAt, endAt, notes, outcome }
//   → status "confirmed" adds a "Tour confirmation" suggested message; "done" adds the tour follow-up.
const VIEWS = [["requests", "Requests"], ["upcoming", "Upcoming"], ["past", "Past"]];
const STATUS = { requested: "Requested", confirmed: "Confirmed", done: "Done", no_show: "No show", cancelled: "Cancelled" };
const INTEREST = { hot_desk: "Hot desk", dedicated_desk: "Dedicated desk", private_office: "Private office", virtual_office: "Virtual Office", meeting_room: "Meeting rooms", events: "Events", other: "Other" };
const when = (d) => (d ? new Date(d).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Hong_Kong" }) : "—");

export default function Tours() {
  const { request } = useAuth();
  const canWrite = usePermissions().can("records.write");
  const [view, setView] = useState("requests");
  const [state, setState] = useState({ items: [], loading: true, error: "", missing: false });
  const [edit, setEdit] = useState(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const r = await request("/tours", { query: { view, limit: 200 } });
      setState({ items: r.data?.items || r.data || [], loading: false, error: "", missing: false });
    } catch (e) {
      setState({ items: [], loading: false, missing: e.status === 404, error: e.status === 404 ? "" : e.message || "Could not load tours." });
    }
  }, [request, view]);
  useEffect(() => { load(); }, [load]);

  async function quick(t, status) {
    const label = STATUS[status].toLowerCase();
    if (!window.confirm(`Mark the tour with ${contactName(t.contactId)} as ${label}?`)) return;
    try {
      const r = await request(`/tours/${t._id}`, { method: "PATCH", body: { status } });
      setNotice(r.data?.promptId ? `Marked as ${label}. A follow-up message is waiting in Suggested messages.` : `Marked as ${label}.`);
      load();
    } catch (e) { setNotice(e.message || "Not saved."); }
  }

  return (
    <Page title="Tours" kicker="Visits to the space">
      {state.missing ? <div className="notice"><b>Tours</b><span>This needs the latest server update (round 9 Dec).</span></div> : <>
        <p className="lk-muted sm-intro">Tour requests from the website, and tours logged on a contact page. Confirming a request, or marking a tour as done, adds a message to Suggested messages for you to review. Nothing is sent automatically.</p>
        {notice && <div className="notice green"><b>Tours</b><span>{notice}</span></div>}
        <div className="wl-filters">
          <div className="av-seg" role="tablist" aria-label="Tours">
            {VIEWS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={view === k} className={view === k ? "active" : ""} onClick={() => setView(k)}>{l}</button>)}
          </div>
        </div>
        <section className="panel lk-table-wrap">
          <DataState loading={state.loading} error={state.error} onRetry={load} empty={!state.items.length}
            emptyText={view === "requests" ? "No tour requests waiting." : view === "upcoming" ? "No tours booked." : "No past tours."}>
            <table className="lk-table">
              <thead><tr><th>When</th><th>Contact</th><th>Interested in</th><th>Status</th><th>From</th><th>Notes</th>{canWrite && <th aria-label="Actions" />}</tr></thead>
              <tbody>
                {state.items.map((t) => {
                  const c = t.contactId && typeof t.contactId === "object" ? t.contactId : null;
                  return (
                    <tr key={t._id}>
                      <td>{t.status === "requested" && t.requestedNote ? t.requestedNote : when(t.startAt)}{t.status === "requested" && <small className="lk-muted"> (asked for)</small>}</td>
                      <td>{c ? <Link to={recordHref.contact(c._id)}>{contactName(c)}</Link> : "—"}{c?.companyId?.name && <small className="lk-muted"> · {c.companyId.name}</small>}
                        {(t.teamSize || c?.phone) && <small className="lk-muted tr-sub">{[t.teamSize ? `Team of ${t.teamSize}` : "", c?.phone || ""].filter(Boolean).join(" · ")}</small>}</td>
                      <td>{INTEREST[t.interest] || t.interest || "—"}</td>
                      <td>{STATUS[t.status] || t.status}</td>
                      <td>{t.source === "website" ? "Website" : "CRM"}</td>
                      <td className="lk-muted">{t.outcome || t.notes || ""}</td>
                      {canWrite && <td className="lk-row-actions">
                        {t.status === "requested" && <button type="button" className="av-link" onClick={() => setEdit({ tour: t, confirm: true })}>Confirm</button>}
                        {t.status === "confirmed" && <button type="button" className="av-link" onClick={() => setEdit({ tour: t, done: true })}>Done</button>}
                        {t.status === "confirmed" && <button type="button" className="av-link" onClick={() => quick(t, "no_show")}>No show</button>}
                        <button type="button" className="av-link" onClick={() => setEdit({ tour: t })}>Edit</button>
                        {(t.status === "requested" || t.status === "confirmed") && <button type="button" className="av-link" onClick={() => quick(t, "cancelled")}>Cancel tour</button>}
                      </td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DataState>
        </section>
      </>}
      {edit && <TourModal {...edit} onClose={() => setEdit(null)} onSaved={(msg) => { setEdit(null); setNotice(msg); load(); }} />}
    </Page>
  );
}

function TourModal({ tour, confirm, done, onClose, onSaved }) {
  const { request } = useAuth();
  const minutes = tour.startAt && tour.endAt ? Math.round((new Date(tour.endAt) - new Date(tour.startAt)) / 60000) : 30;
  const [form, setForm] = useState({
    startAt: tour.startAt ? toHkInput(tour.startAt) : "", minutes: String(minutes > 0 ? minutes : 30),
    notes: tour.notes || "", outcome: tour.outcome || "",
    status: confirm ? "confirmed" : done ? "done" : tour.status,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (p) => setForm((f) => ({ ...f, ...p }));

  async function save() {
    setError("");
    const start = form.startAt ? fromHkInput(form.startAt) : null;
    if (form.status === "confirmed" && !start) { setError("Choose the date and time of the tour."); return; }
    const body = { status: form.status, notes: form.notes.trim() || null, outcome: form.outcome.trim() || null };
    if (start) { body.startAt = start; body.endAt = new Date(new Date(start).getTime() + Number(form.minutes || 30) * 60000).toISOString(); }
    setBusy(true);
    try {
      const r = await request(`/tours/${tour._id}`, { method: "PATCH", body });
      onSaved(r.data?.promptId ? "Saved. A message is waiting in Suggested messages for you to review." : "Saved.");
    } catch (e) {
      const code = e.payload?.code || e.payload?.error?.code;
      setError(code === "SLOT_BUSY" ? "Someone else has a tour at that time. Choose another time." : e.message || "Not saved.");
    } finally { setBusy(false); }
  }

  return (
    <Modal title={confirm ? "Confirm tour" : done ? "Tour done" : "Edit tour"} onClose={onClose}
      actions={<><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button type="button" className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : confirm ? "Confirm tour" : "Save"}</button></>}>
      <p><b>{contactName(tour.contactId)}</b>{tour.requestedNote ? <span className="lk-muted"> · asked: {tour.requestedNote}</span> : null}</p>
      <div className="form-grid">
        {!done && <>
          <label>Date and time (HK)<input type="datetime-local" value={form.startAt} onChange={(e) => set({ startAt: e.target.value })} /></label>
          <label>Length
            <select value={form.minutes} onChange={(e) => set({ minutes: e.target.value })}>{["15", "30", "45", "60"].map((m) => <option key={m} value={m}>{m} minutes</option>)}</select>
          </label>
        </>}
        {!confirm && !done && <label>Status
          <select value={form.status} onChange={(e) => set({ status: e.target.value })}>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>}
        {(done || form.status === "done") && <label className="form-span-2">How did it go?
          <textarea rows={3} maxLength={1000} value={form.outcome} onChange={(e) => set({ outcome: e.target.value })} placeholder="e.g. Liked the private office, deciding by Friday" />
        </label>}
        <label className="form-span-2">Notes<textarea rows={2} maxLength={1000} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
      </div>
      {confirm && <p className="lk-muted">A confirmation message is added to Suggested messages. Review it there and send it by the contact's preferred channel.</p>}
      {done && <p className="lk-muted">A follow-up message is added to Suggested messages for you to review.</p>}
      {error && <div className="notice error"><b>Tour</b><span>{error}</span></div>}
    </Modal>
  );
}
