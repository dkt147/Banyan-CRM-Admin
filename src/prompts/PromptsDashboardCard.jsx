import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { kindLabel } from "./prompts";
import "./prompts.css";

// Dashboard: "every day on her dashboard she should see all the prompts for template emails of
// the day" (client, 7 Dec). GET /prompts/summary → { open, today, overdue, byKind }.
// Hidden until the server has the endpoint, and when there's nothing to review.
export default function PromptsDashboardCard() {
  const { request } = useAuth();
  const [s, setS] = useState(null);
  useEffect(() => {
    let alive = true;
    request("/prompts/summary").then((r) => alive && setS(r.data || null)).catch(() => alive && setS(null));
    return () => { alive = false; };
  }, [request]);
  if (!s || !s.open) return null;
  const kinds = Object.entries(s.byKind || {}).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return (
    <section className="panel sm-dash">
      <div>
        <b>{s.open} suggested message{s.open === 1 ? "" : "s"} to review</b>
        <div className="lk-muted">{s.overdue ? `${s.overdue} overdue · ` : ""}Nothing is sent until you review it.</div>
        {kinds.length > 0 && <div className="sm-dash-kinds">{kinds.map(([k, n]) => <span key={k} className="lk-chip">{kindLabel(k)} · {n}</span>)}</div>}
      </div>
      <Link className="btn primary" to="/suggested">Review messages</Link>
    </section>
  );
}
