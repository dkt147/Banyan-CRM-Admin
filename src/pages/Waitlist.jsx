import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Page } from "./Dashboard";
import Modal from "../components/Modal";
import { DataState } from "../components/ListKit";
import { useAuth } from "../auth/AuthContext";
import { usePermissions } from "../utils/permissions";
import { recordHref } from "../utils/recordLinks";
import { contactName } from "../prompts/prompts";
import "../prompts/prompts.css";

// Waitlist (client, 8 Dec): "We are full house at the moment but we want to reach out to people
// once an office is available (same for Dedicated Desk)."
//   GET    /waitlist?product=&status=&seatsMin=&seatsMax=
//   POST   /waitlist { contactId, companyId?, product, seats, budget?, moveFrom?, notes? }   409 ALREADY_WAITING
//   PATCH  /waitlist/:id { …, status }
//   POST   /waitlist/notify { product, seatsMin?, seatsMax?, entryIds? } → { created } suggested messages

export const PRODUCTS = [["private_office", "Private office"], ["dedicated_desk", "Dedicated desk"], ["hot_desk", "Hot desk"], ["other", "Other"]];
const productLabel = (p) => (PRODUCTS.find(([k]) => k === p) || [p, p])[1];
const STATUSES = [["waiting", "Waiting"], ["offered", "Offered"], ["joined", "Joined"], ["removed", "Removed"]];
const statusLabel = (s) => (STATUSES.find(([k]) => k === s) || [s, s])[1];
const day = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Hong_Kong" }) : "—");
const money = (n) => (n ? `HK$${Number(n).toLocaleString("en-HK")}` : "—");

export default function Waitlist() {
  const { request } = useAuth();
  const canWrite = usePermissions().can("records.write");
  const [product, setProduct] = useState("private_office");
  const [status, setStatus] = useState("waiting");
  const [seatsMax, setSeatsMax] = useState("");
  const [state, setState] = useState({ items: [], loading: true, error: "", missing: false });
  const [selected, setSelected] = useState([]);
  const [edit, setEdit] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const r = await request("/waitlist", { query: { product: product || undefined, status: status || "all", seatsMax: seatsMax || undefined, limit: 200 } });
      setState({ items: r.data?.items || r.data || [], loading: false, error: "", missing: false });
    } catch (e) {
      setState({ items: [], loading: false, missing: e.status === 404, error: e.status === 404 ? "" : e.message || "Could not load the waitlist." });
    }
  }, [request, product, status, seatsMax]);
  useEffect(() => { load(); setSelected([]); }, [load]);

  async function notify() {
    const ids = selected.length ? selected : state.items.filter((x) => x.status === "waiting").map((x) => x._id);
    if (!ids.length) return;
    if (!window.confirm(`Add a "space available" message for ${ids.length} ${ids.length === 1 ? "person" : "people"} to Suggested messages? Nothing is sent until you review it.`)) return;
    setBusy(true);
    try {
      const r = await request("/waitlist/notify", { method: "POST", body: { product, entryIds: ids } });
      const n = Number(r.data?.created ?? ids.length), skipped = Number(r.data?.skipped || 0);
      setNotice(`${n} message${n === 1 ? "" : "s"} added to Suggested messages, and marked as offered${skipped ? ` (${skipped} skipped)` : ""}. Nothing has been sent yet.`);
      setSelected([]); await load();
    } catch (e) { setNotice(e.message || "Could not create the messages."); }
    finally { setBusy(false); }
  }
  async function setEntryStatus(entry, next) {
    try { await request(`/waitlist/${entry._id}`, { method: "PATCH", body: { status: next } }); await load(); }
    catch (e) { setNotice(e.message || "Not saved."); }
  }

  const waiting = state.items.filter((x) => x.status === "waiting");
  const toggle = (id) => setSelected((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  return (
    <Page title="Waitlist" kicker="Offices and desks"
      actions={canWrite && !state.missing && <>
        <button type="button" className="btn ghost" disabled={busy || !waiting.length} onClick={notify}>
          {selected.length ? `Space available: message ${selected.length}` : "Space available: message all waiting"}
        </button>
        <button type="button" className="btn primary" onClick={() => setEdit({})}>Add to waitlist</button>
      </>}>
      {state.missing ? (
        <div className="notice"><b>Waitlist</b><span>This needs the latest server update (round 8 Dec).</span></div>
      ) : <>
        <p className="lk-muted sm-intro">People waiting for an office or desk, first come first served. When a space frees up, filter by the team size it fits and add a "space available" message for them to Suggested messages.</p>
        {notice && <div className="notice green"><b>Waitlist</b><span>{notice}</span></div>}
        <div className="wl-filters">
          <div className="av-seg" role="tablist" aria-label="Product">
            {PRODUCTS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={product === k} className={product === k ? "active" : ""} onClick={() => setProduct(k)}>{l}</button>)}
          </div>
          <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <label className="lk-muted">Fits up to <input type="number" min={1} max={100} value={seatsMax} onChange={(e) => setSeatsMax(e.target.value)} style={{ width: 70 }} aria-label="Seats available" /> seats</label>
        </div>
        <section className="panel lk-table-wrap">
          <DataState loading={state.loading} error={state.error} onRetry={load} empty={!state.items.length} emptyText="Nobody on this waitlist.">
            <table className="lk-table">
              <thead><tr>
                {canWrite && <th aria-label="Select" />}
                <th>Contact</th><th>Seats</th><th>Budget / month</th><th>Move from</th><th>Added</th><th>Status</th><th>Notes</th>{canWrite && <th aria-label="Actions" />}
              </tr></thead>
              <tbody>
                {state.items.map((x) => {
                  const c = x.contactId && typeof x.contactId === "object" ? x.contactId : null;
                  return (
                    <tr key={x._id}>
                      {canWrite && <td>{x.status === "waiting" && <input type="checkbox" aria-label="Select" checked={selected.includes(x._id)} onChange={() => toggle(x._id)} />}</td>}
                      <td>{c ? <Link to={recordHref.contact(c._id)}>{contactName(c)}</Link> : "—"}{(x.companyId?.name || c?.companyId?.name) && <small className="lk-muted"> · {x.companyId?.name || c.companyId.name}</small>}</td>
                      <td>{x.seats}</td>
                      <td>{money(x.budget)}</td>
                      <td>{x.moveFrom ? day(x.moveFrom) : "—"}</td>
                      <td>{day(x.createdAt)}</td>
                      <td className={`wl-status-${x.status}`}>{statusLabel(x.status)}{x.offeredAt && x.status === "offered" ? ` · ${day(x.offeredAt)}` : ""}</td>
                      <td className="lk-muted">{x.notes || ""}</td>
                      {canWrite && <td className="lk-row-actions">
                        <button type="button" className="av-link" onClick={() => setEdit(x)}>Edit</button>
                        {x.status !== "joined" && <button type="button" className="av-link" onClick={() => setEntryStatus(x, "joined")}>Joined</button>}
                        {x.status !== "removed" && <button type="button" className="av-link" onClick={() => setEntryStatus(x, "removed")}>Remove</button>}
                      </td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DataState>
        </section>
      </>}
      {edit && <WaitlistModal entry={edit} defaultProduct={product} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </Page>
  );
}

/** Add or edit an entry. With `contact` given (contact page), the contact is fixed. */
export function WaitlistModal({ entry = {}, contact, defaultProduct = "private_office", onClose, onSaved }) {
  const { request } = useAuth();
  const fixed = contact || (entry.contactId && typeof entry.contactId === "object" ? entry.contactId : null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [picked, setPicked] = useState(fixed);
  const [form, setForm] = useState({
    product: entry.product || defaultProduct, seats: entry.seats || 1, budget: entry.budget || "",
    moveFrom: entry.moveFrom ? String(entry.moveFrom).slice(0, 10) : "", notes: entry.notes || "", status: entry.status || "waiting",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (p) => setForm((f) => ({ ...f, ...p }));

  useEffect(() => {
    if (fixed || q.trim().length < 2) { setResults([]); return undefined; }
    const t = setTimeout(() => {
      request("/contacts", { query: { search: q.trim(), limit: 8 } }).then((r) => setResults(r.data?.items || r.data || [])).catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q, fixed, request]);

  async function save() {
    setError("");
    if (!picked) { setError("Choose the contact."); return; }
    const seats = Number(form.seats);
    if (!Number.isInteger(seats) || seats < 1 || seats > 100) { setError("Seats must be a whole number from 1 to 100."); return; }
    const budget = form.budget === "" ? undefined : Number(form.budget);
    if (budget !== undefined && (!Number.isFinite(budget) || budget < 0)) { setError("Budget must be a number."); return; }
    const companyId = picked.companyId && typeof picked.companyId === "object" ? picked.companyId._id : picked.companyId || undefined;
    const body = { contactId: picked._id, companyId, product: form.product, seats, budget, moveFrom: form.moveFrom || undefined, notes: form.notes.trim() || undefined, ...(entry._id ? { status: form.status } : {}) };
    setBusy(true);
    try {
      if (entry._id) await request(`/waitlist/${entry._id}`, { method: "PATCH", body });
      else await request("/waitlist", { method: "POST", body });
      onSaved?.();
    } catch (e) {
      const code = e.payload?.code || e.payload?.error?.code;
      setError(code === "ALREADY_WAITING" ? `${contactName(picked)} is already waiting for a ${productLabel(form.product).toLowerCase()}. Edit that entry instead.` : e.status === 404 ? "The waitlist needs the latest server update." : e.message || "Not saved.");
    } finally { setBusy(false); }
  }

  return (
    <Modal title={entry._id ? "Edit waitlist entry" : "Add to waitlist"} onClose={onClose}
      actions={<><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button type="button" className="btn primary" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button></>}>
      <div className="form-grid">
        {fixed ? <p className="form-span-2"><b>{contactName(fixed)}</b></p> : (
          <label className="form-span-2">Contact
            {picked ? <span className="lk-chip active">{contactName(picked)} <button type="button" className="av-link" onClick={() => setPicked(null)}>Change</button></span> : <>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or phone" autoFocus />
              {results.length > 0 && <ul className="sm-pick-list">{results.map((c) => <li key={c._id}><button type="button" className="av-link" onClick={() => { setPicked(c); setQ(""); }}>{contactName(c)}{c.email ? ` · ${c.email}` : ""}</button></li>)}</ul>}
            </>}
          </label>
        )}
        <label>Looking for
          <select value={form.product} onChange={(e) => set({ product: e.target.value })}>{PRODUCTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <label>Seats (team size)
          <input type="number" min={1} max={100} value={form.seats} onChange={(e) => set({ seats: e.target.value })} />
        </label>
        <label>Budget (HK$ / month, optional)
          <input type="number" min={0} value={form.budget} onChange={(e) => set({ budget: e.target.value })} />
        </label>
        <label>Move from (optional)
          <input type="date" value={form.moveFrom} onChange={(e) => set({ moveFrom: e.target.value })} />
        </label>
        {entry._id && <label>Status
          <select value={form.status} onChange={(e) => set({ status: e.target.value })}>{STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>}
        <label className="form-span-2">Notes
          <textarea rows={3} maxLength={1000} value={form.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="e.g. Needs a window, flexible on dates" />
        </label>
        {error && <div className="notice error form-span-2"><b>Waitlist</b><span>{error}</span></div>}
      </div>
    </Modal>
  );
}
