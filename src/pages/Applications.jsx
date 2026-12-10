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

// Virtual Office applications (phase 2, round 9 Dec): the website sign-up form with documents.
//   GET   /applications?type=virtual_office&status=
//   GET   /applications/:id → { …, documents: [{ _id, kind, name, size, contentType }] }
//   GET   /documents/:id/download → { url, expiresAt }   (short-lived link; every open is logged)
//   PATCH /applications/:id { status, notes }
//   POST  /applications/:id/approve { planId, startDate } → { membershipId, contactId, companyId, promptId }
//   POST  /applications/:id/request-info { message } → { promptId }   (a suggested message, not sent)
const STATUSES = [["submitted", "New"], ["in_review", "In review"], ["needs_info", "Waiting for documents"], ["approved", "Approved"], ["rejected", "Rejected"]];
const statusLabel = (s) => (STATUSES.find(([k]) => k === s) || [s, s])[1];
const DOC_KIND = { id_document: "ID / passport", br_certificate: "Business registration (BR)", ci_certificate: "Certificate of incorporation", address_proof: "Proof of address", other: "Other" };
const MAIL = { hold: "Keep for pick-up", forward: "Forward", scan: "Scan and email" };
const day = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Hong_Kong" }) : "—");
const size = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`);

export default function Applications() {
  const { request } = useAuth();
  const [status, setStatus] = useState("open");
  const [state, setState] = useState({ items: [], loading: true, error: "", missing: false });
  const [openId, setOpenId] = useState(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const r = await request("/applications", { query: { type: "virtual_office", status, limit: 200 } });
      setState({ items: r.data?.items || r.data || [], loading: false, error: "", missing: false });
    } catch (e) {
      // Read-only users get 403: applications hold ID documents, so only staff who can edit records see them.
      setState({ items: [], loading: false, missing: e.status === 404, error: e.status === 404 ? "" : e.status === 403 ? "Applications contain identity documents, so only staff who can edit records can see them." : e.message || "Could not load applications." });
    }
  }, [request, status]);
  useEffect(() => { load(); }, [load]);

  return (
    <Page title="Virtual Office applications" kicker="Website sign-ups">
      {state.missing ? <div className="notice"><b>Applications</b><span>This needs the latest server update (round 9 Dec).</span></div> : <>
        <p className="lk-muted sm-intro">Virtual Office sign-ups from the website, with their documents. Check the documents, then approve (this creates the membership) or ask for what's missing.</p>
        {notice && <div className="notice green"><b>Applications</b><span>{notice}</span></div>}
        <div className="wl-filters">
          <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="open">To do (new, in review, waiting)</option>
            {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            <option value="all">All</option>
          </select>
        </div>
        <section className="panel lk-table-wrap">
          <DataState loading={state.loading} error={state.error} onRetry={load} empty={!state.items.length} emptyText="No applications here.">
            <table className="lk-table">
              <thead><tr><th>Received</th><th>Applicant</th><th>Company</th><th>Plan</th><th>Documents</th><th>Status</th><th aria-label="Actions" /></tr></thead>
              <tbody>
                {state.items.map((a) => {
                  const c = a.contactId && typeof a.contactId === "object" ? a.contactId : null;
                  return (
                    <tr key={a._id}>
                      <td>{day(a.createdAt)}</td>
                      <td>{c ? <Link to={recordHref.contact(c._id)}>{contactName(c)}</Link> : a.applicantName || "—"}</td>
                      <td>{a.companyName || "—"}</td>
                      <td>{a.planName || "—"}</td>
                      <td>{a.documentCount ?? a.documents?.length ?? 0}</td>
                      <td>{statusLabel(a.status)}</td>
                      <td className="lk-row-actions"><button type="button" className="av-link" onClick={() => setOpenId(a._id)}>Open</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DataState>
        </section>
      </>}
      {openId && <ApplicationModal id={openId} onClose={() => setOpenId(null)} onChanged={(msg) => { setNotice(msg); load(); }} />}
    </Page>
  );
}

function ApplicationModal({ id, onClose, onChanged }) {
  const { request } = useAuth();
  const canWrite = usePermissions().can("records.write");
  const [app, setApp] = useState(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState("");          // "" | "approve" | "info" | "reject"
  const [plans, setPlans] = useState([]);
  const [planId, setPlanId] = useState("");
  const [startDate, setStartDate] = useState(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Hong_Kong" }));
  const [message, setMessage] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    request(`/applications/${id}`).then((r) => { setApp(r.data); setNotes(r.data?.notes || ""); }).catch((e) => setError(e.message || "Could not load the application."));
  }, [id, request]);
  useEffect(() => {
    if (mode !== "approve" || plans.length) return;
    request("/membership-plans", { query: { limit: 200 } }).then((r) => {
      const all = (r.data?.items || r.data || []).filter((p) => p.isActive !== false);
      const vo = all.filter((p) => p.type === "virtual_office" || /virtual[\s_]*office/i.test(p.name || ""));
      setPlans(vo.length ? vo : all);
      const wanted = (vo.length ? vo : all).find((p) => p._id === app?.planId || p.name === app?.planName);
      setPlanId(wanted?._id || "");
    }).catch(() => setPlans([]));
  }, [mode, plans.length, request, app]);

  // Opens the short-lived link in a new tab. If the browser blocks the tab, show the link here
  // instead of leaving the CRM (report 10 Dec, F6).
  const [docLink, setDocLink] = useState(null);
  async function openDoc(doc) {
    setError(""); setDocLink(null);
    const w = window.open("about:blank", "_blank");
    try {
      const r = await request(`/documents/${doc._id}/download`);
      if (!r.data?.url) throw new Error("The server did not return a link.");
      if (w && !w.closed) { w.opener = null; w.location.href = r.data.url; }
      else setDocLink({ url: r.data.url, label: DOC_KIND[doc.kind] || doc.name || "document" });
    } catch (e) { if (w) w.close(); setError(e.message || "Could not open the document."); }
  }

  async function act(path, body, msg) {
    setError(""); setBusy(true);
    try {
      const r = await request(`/applications/${id}${path}`, { method: path ? "POST" : "PATCH", body });
      onChanged(typeof msg === "function" ? msg(r.data || {}) : msg);
      onClose();
    } catch (e) {
      const code = e.payload?.code || e.payload?.error?.code;
      setError(code === "APPLICATION_CLOSED" ? "This application was already approved or rejected." : e.message || "Not saved.");
    } finally { setBusy(false); }
  }

  const c = app?.contactId && typeof app.contactId === "object" ? app.contactId : null;
  const closed = app && (app.status === "approved" || app.status === "rejected");
  const actions = !app ? <button type="button" className="btn ghost" onClick={onClose}>Close</button>
    : mode === "approve" ? <><button type="button" className="btn ghost" onClick={() => setMode("")}>Back</button>
        <button type="button" className="btn primary" disabled={busy || !planId || !startDate} onClick={() => act("/approve", { planId, startDate }, "Approved. The membership was created, and a welcome message is waiting in Suggested messages.")}>{busy ? "Approving…" : "Approve and create membership"}</button></>
    : mode === "info" ? <><button type="button" className="btn ghost" onClick={() => setMode("")}>Back</button>
        <button type="button" className="btn primary" disabled={busy || !message.trim()} onClick={() => act("/request-info", { message: message.trim() }, "Marked as waiting for documents. Your message is in Suggested messages for review.")}>{busy ? "Saving…" : "Add to Suggested messages"}</button></>
    : mode === "reject" ? <><button type="button" className="btn ghost" onClick={() => setMode("")}>Back</button>
        <button type="button" className="btn primary" disabled={busy} onClick={() => act("", { status: "rejected", notes: notes.trim() || null }, "Application rejected. Nothing was sent.")}>{busy ? "Saving…" : "Reject application"}</button></>
    : <>
        <button type="button" className="btn ghost" onClick={onClose}>Close</button>
        {canWrite && !closed && <>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => act("", { status: app.status, notes: notes.trim() || null }, "Notes saved.")}>Save notes</button>
          <button type="button" className="btn ghost" onClick={() => setMode("reject")}>Reject</button>
          <button type="button" className="btn ghost" onClick={() => { setMessage(`Hi ${c?.firstName || ""}, thank you for your Virtual Office application. To finish it we still need: `); setMode("info"); }}>Ask for documents</button>
          <button type="button" className="btn primary" onClick={() => setMode("approve")}>Approve</button>
        </>}
      </>;

  return (
    <Modal title="Virtual Office application" onClose={onClose} className="sm-modal" actions={actions}>
      {error && <div className="notice error"><b>Application</b><span>{error}</span></div>}
      {!app ? (!error && <p className="lk-muted">Loading…</p>) : mode === "approve" ? (
        <div className="form-grid">
          <p className="form-span-2">Creates a Virtual Office membership for <b>{app.companyName || contactName(c)}</b> and adds a welcome message to Suggested messages. Nothing is sent yet.</p>
          <label>Plan
            <select value={planId} onChange={(e) => setPlanId(e.target.value)}>
              <option value="">Choose a plan</option>
              {plans.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
            </select>
          </label>
          <label>Start date<input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label>
        </div>
      ) : mode === "info" ? (
        <label>Message to the applicant (you'll review it in Suggested messages before it's sent)
          <textarea rows={5} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>
      ) : mode === "reject" ? (
        <label>Reason (internal, not sent)
          <textarea rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      ) : (
        <>
          <dl className="dl-fields">
            <div className="dl-field"><dt>Status</dt><dd>{statusLabel(app.status)}{app.reviewedBy?.name ? ` · ${app.reviewedBy.name}` : ""}</dd></div>
            <div className="dl-field"><dt>Received</dt><dd>{day(app.createdAt)}</dd></div>
            <div className="dl-field"><dt>Applicant</dt><dd>{c ? <Link to={recordHref.contact(c._id)}>{contactName(c)}</Link> : app.applicantName || "—"}{c?.email ? ` · ${c.email}` : ""}{c?.phone ? ` · ${c.phone}` : ""}</dd></div>
            <div className="dl-field"><dt>Company</dt><dd>{app.companyName || "—"}{app.brNumber ? ` · BR ${app.brNumber}` : ""}</dd></div>
            <div className="dl-field"><dt>Business</dt><dd>{app.businessNature || "—"}</dd></div>
            <div className="dl-field"><dt>Directors / owners</dt><dd>{(app.directors || []).join(", ") || "—"}</dd></div>
            <div className="dl-field"><dt>Plan wanted</dt><dd>{app.planName || "—"}{app.startDate ? ` · from ${day(app.startDate)}` : ""}</dd></div>
            <div className="dl-field"><dt>Mail</dt><dd>{MAIL[app.mailHandling] || app.mailHandling || "—"}{app.forwardAddress ? ` · ${app.forwardAddress}` : ""}</dd></div>
            {app.message && <div className="dl-field"><dt>Their message</dt><dd>{app.message}</dd></div>}
          </dl>
          <h4>Documents</h4>
          {(app.documents || []).length ? (
            <ul className="ap-docs">
              {app.documents.map((d) => (
                <li key={d._id}><button type="button" className="av-link" onClick={() => openDoc(d)}>{DOC_KIND[d.kind] || d.kind || "Document"}</button> <small className="lk-muted">{d.name}{d.size ? ` · ${size(d.size)}` : ""}</small></li>
              ))}
            </ul>
          ) : <p className="lk-muted">No documents uploaded.</p>}
          {docLink && <div className="notice green"><b>Document</b><span>Your browser blocked the new tab. <a href={docLink.url} target="_blank" rel="noopener noreferrer">Open {docLink.label}</a> (link valid for 10 minutes).</span></div>}
          <p className="lk-muted ap-privacy">Documents are private. Each open is logged; don't download copies to personal devices.</p>
          {canWrite && !closed && <label>Internal notes<textarea rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>}
        </>
      )}
    </Modal>
  );
}
