import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card } from "./DetailLayout";
import { useAuth } from "../auth/AuthContext";
import { recordHref } from "../utils/recordLinks";
import { contactName } from "../prompts/prompts";

// Personal referral link (phase 2, round 9 Dec). Someone who books through the link gets a
// one-time day pass discount; the referral is recorded on both contacts.
//   GET  /contacts/:id/referral → { code, link, referredBy?: contact, referred: [{ contact, at, firstPurchaseAt, discountUsedAt }] }
//   POST /contacts/:id/referral → creates the code (idempotent) and returns the same shape
const day = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Hong_Kong" }) : "");

export default function ReferralCard({ contactId, canWrite }) {
  const { request } = useAuth();
  const [data, setData] = useState(null);
  const [missing, setMissing] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    request(`/contacts/${contactId}/referral`).then((r) => setData(r.data || {})).catch((e) => { if (e.status === 404) setMissing(true); else setMsg(e.message || ""); });
  }, [contactId, request]);
  useEffect(() => { load(); }, [load]);

  async function create() {
    setBusy(true); setMsg("");
    try { setData((await request(`/contacts/${contactId}/referral`, { method: "POST" })).data || {}); }
    catch (e) { setMsg(e.message || "Could not create the link."); }
    finally { setBusy(false); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(data.link); setMsg("Link copied."); }
    catch { setMsg("Couldn't copy: select the link and copy it."); }
  }

  if (missing) return null;
  if (!data) return null;
  const referred = data.referred || [];
  return (
    <Card title="Referrals">
      {data.referredBy && <p>Referred by <Link to={recordHref.contact(data.referredBy._id)}>{contactName(data.referredBy)}</Link></p>}
      {data.link ? (
        <div className="rf-link">
          <input readOnly value={data.link} aria-label="Referral link" onFocus={(e) => e.target.select()} />
          <button type="button" className="btn ghost" onClick={copy}>Copy link</button>
        </div>
      ) : canWrite ? (
        <p><button type="button" className="btn ghost" disabled={busy} onClick={create}>{busy ? "Creating…" : "Create referral link"}</button>{" "}
          <small className="lk-muted">People who book through it get a one-time day pass discount.</small></p>
      ) : <p className="lk-muted">No referral link yet.</p>}
      {msg && <p className="lk-muted" role="status">{msg}</p>}
      {referred.length > 0 && (
        <ul className="rf-list">
          {referred.map((r) => (
            <li key={r.contact?._id || r.at}>
              {r.contact ? <Link to={recordHref.contact(r.contact._id)}>{contactName(r.contact)}</Link> : "Someone"}
              <small className="lk-muted"> · joined {day(r.at)}{r.firstPurchaseAt ? ` · first purchase ${day(r.firstPurchaseAt)}` : " · no purchase yet"}</small>
            </li>
          ))}
        </ul>
      )}
      {data.link && !referred.length && <p className="lk-muted">Nobody has used this link yet.</p>}
    </Card>
  );
}
