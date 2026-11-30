import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Card } from "./DetailLayout";

// "If the contact is an active member we should see what membership they use" (client, 26 Nov).
// GET /memberships?contactId=|companyId=&sort=createdAt&order=desc → current ones first.

const LIVE = ["active", "trial", "paused"];
const STATUS = { active: "Active", trial: "Trial", paused: "Paused", expired: "Ended", cancelled: "Cancelled" };
const day = (v) => {
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Hong_Kong" }) : "";
};
const money = (v, cur = "HKD") => `${cur === "HKD" ? "HK$" : `${cur} `}${Number(v || 0).toLocaleString("en-HK")}`;
export const planName = (m) => (m?.planId && typeof m.planId === "object" ? m.planId.name : "") || m?.metadata?.planName || "Membership";

// On a contact page, companyId also brings in the company's team memberships (30 Nov: a
// 5-person team shares one membership on the company, so its people show as members too).
export function useMemberships(type, id, companyId) {
  const { request } = useAuth();
  const [state, setState] = useState({ items: [], loading: true, error: "" });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!id) return undefined;
    let alive = true;
    const list = (r) => r.data?.items || (Array.isArray(r.data) ? r.data : []);
    const own = request("/memberships", { query: { [`${type}Id`]: id, sort: "createdAt", order: "desc", limit: 20 } }).then(list);
    const team = type === "contact" && companyId
      ? request("/memberships", { query: { companyId, sort: "createdAt", order: "desc", limit: 20 } }).then(list).catch(() => [])
      : Promise.resolve([]);
    Promise.all([own, team])
      .then(([mine, theirs]) => {
        if (!alive) return;
        const seen = new Set(mine.map((m) => m._id));
        const viaTeam = theirs.filter((m) => !seen.has(m._id)).map((m) => ({ ...m, viaCompany: true }));
        setState({ items: [...mine, ...viaTeam], loading: false, error: "" });
      })
      .catch((e) => alive && setState({ items: [], loading: false, error: e.status === 403 ? "" : e.message || "Could not load memberships." }));
    return () => { alive = false; };
  }, [request, type, id, companyId, version]);
  return { ...state, reload: () => setVersion((v) => v + 1) };
}

export default function MembershipCard({ state, forCompany = false, onAdd }) {
  const { items, loading, error } = state;
  const current = items.filter((m) => LIVE.includes(m.status));
  const past = items.filter((m) => !LIVE.includes(m.status));
  if (loading) return null;
  return (
    <Card title={forCompany ? "Memberships" : "Membership"} actions={<span className="dl-card-actions ms-card-links">{onAdd && <button type="button" className="av-link" onClick={onAdd}>Add membership</button>}<Link className="av-link" to="/memberships">All memberships</Link></span>}>
      {error && <p className="lk-warn-text">{error}</p>}
      {!current.length && <p className="lk-muted">{past.length ? `Not a member now. Last membership: ${planName(past[0])} (${STATUS[past[0].status] || past[0].status}${past[0].endAt ? `, ended ${day(past[0].endAt)}` : ""}).` : forCompany ? "No memberships for this company." : "Not a member."}</p>}
      {current.map((m) => (
        <div key={m._id} className="ms-row">
          <div className="ms-head">
            <b>{planName(m)}</b>
            <span className={`ms-status ms-${m.status}`}>{STATUS[m.status] || m.status}</span>
          </div>
          {m.viaCompany && <p className="lk-muted">Team membership through {m.companyId?.name || "their company"}{m.contactId && typeof m.contactId === "object" ? `, main contact ${[m.contactId.firstName, m.contactId.lastName].filter(Boolean).join(" ") || m.contactId.email}` : ""}.</p>}
          <dl className="dl-fields">
            {forCompany && m.contactId && typeof m.contactId === "object" && <div className="dl-field"><dt>Member</dt><dd>{[m.contactId.firstName, m.contactId.lastName].filter(Boolean).join(" ") || m.contactId.email}</dd></div>}
            <div className="dl-field"><dt>Since</dt><dd>{day(m.startAt) || "—"}</dd></div>
            <div className="dl-field"><dt>{m.endAt ? "Ends" : "Renews"}</dt><dd>{day(m.endAt || m.renewalAt) || "—"}</dd></div>
            <div className="dl-field"><dt>Monthly</dt><dd>{m.monthlyValue ? money(m.monthlyValue, m.currency) : "—"}</dd></div>
            <div className="dl-field"><dt>Seats</dt><dd>{m.seats || 1}</dd></div>
            {m.meetingRoomHours > 0 && <div className="dl-field"><dt>Meeting rooms</dt><dd>{m.meetingRoomHours} h / month</dd></div>}
            {m.memberCode && <div className="dl-field"><dt>Member code</dt><dd>{m.memberCode}</dd></div>}
          </dl>
        </div>
      ))}
    </Card>
  );
}
