import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { DataState } from "../../components/ListKit";
import { formatMoney } from "../detail/DealDetail";
import { recordHref } from "../../utils/recordLinks";
import "../../prompts/prompts.css";

// Key results the client asked for on 8 Dec:
// response time, lifecycle, quote turnaround, renewal / referral / conversion per membership type,
// revenue per company, repeat booking rate and active memberships.
//   GET /reports/kpis?from=YYYY-MM&to=YYYY-MM   (HK months; test payments never count)
// A number the server can't calculate comes back as null with a `note`; it shows as "—".

const pct = (v) => (v == null ? "—" : `${Math.round(Number(v) * 100)}%`);   // rates are 0–1
const num = (v, digits = 1) => (v == null ? "—" : Number(v).toLocaleString("en-HK", { maximumFractionDigits: digits }));
const RANGES = [["3", "Last 3 months"], ["6", "Last 6 months"], ["12", "Last 12 months"], ["ytd", "This year"]];

function monthsBack(n) {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Hong_Kong" }));
  const to = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  if (n === "ytd") return { from: `${now.getFullYear()}-01`, to };
  const d = new Date(now.getFullYear(), now.getMonth() - (Number(n) - 1), 1);
  return { from: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, to };
}

export default function Kpis() {
  const { request } = useAuth();
  const [range, setRange] = useState("6");
  const [state, setState] = useState({ data: null, loading: true, error: "", missing: false });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const r = await request("/reports/kpis", { query: monthsBack(range) });
      setState({ data: r.data || {}, loading: false, error: "", missing: false });
    } catch (e) {
      setState({ data: null, loading: false, missing: e.status === 404, error: e.status === 404 ? "" : e.message || "Could not load the key results." });
    }
  }, [request, range]);
  useEffect(() => { load(); }, [load]);

  const d = state.data || {};
  const tip = (block) => [block?.definition, block?.note].filter(Boolean).join(" ");

  return (
    <section className="kpi-section">
      <div className="rp-toolbar">
        <h3 className="rp-section-title" style={{ margin: 0 }}>Key results</h3>
        <select aria-label="Range" value={range} onChange={(e) => setRange(e.target.value)}>{RANGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      {state.missing ? <div className="notice"><b>Key results</b><span>These need the latest server update (round 8 Dec).</span></div> : (
        <DataState loading={state.loading} error={state.error} onRetry={load} empty={false}>
          <div className="kpi-grid">
            <div className="panel kpi-card" title={tip(d.enquiryResponse)}>
              <span>Enquiry response time</span>
              <b>{d.enquiryResponse?.medianHours == null ? "—" : `${num(d.enquiryResponse.medianHours)} h`}</b>
              <small>Median · {pct(d.enquiryResponse?.withinOneDayRate)} answered within a day · {num(d.enquiryResponse?.count, 0)} enquiries</small>
            </div>
            <div className="panel kpi-card" title={tip(d.quoteTurnaround)}>
              <span>Quote turnaround</span>
              <b>{d.quoteTurnaround?.medianDays == null ? "—" : `${num(d.quoteTurnaround.medianDays)} days`}</b>
              <small>Median from enquiry to quote sent · {num(d.quoteTurnaround?.count, 0)} quotes</small>
            </div>
            <div className="panel kpi-card" title={tip(d.activeMemberships)}>
              <span>Active memberships</span>
              <b>{num(d.activeMemberships?.total, 0)}</b>
              <small>{(d.activeMemberships?.byType || []).map((t) => `${t.label || t.type} ${t.count}`).join(" · ") || "Right now"}</small>
            </div>
          </div>

          <div className="kpi-tables">
            <KpiTable title="Renewal rate per membership type" rows={d.renewalRate} cols={[["Due", "due"], ["Renewed", "renewed"], ["Rate", "rate", pct]]} />
            <KpiTable title="Conversion per membership type" rows={d.conversion} cols={[["Deals", "deals"], ["Won", "won"], ["Rate", "rate", pct]]} />
            <KpiTable title="Referral rate per membership type" rows={d.referralRate} cols={[["New members", "newMembers"], ["Referred", "referred"], ["Rate", "rate", pct]]} />
            <KpiTable title="How long members stay" rows={d.lifecycle} cols={[["Ended", "endedCount"], ["Avg. months", "averageMonths", num], ["Still active", "activeCount"], ["Months so far", "averageMonthsActiveSoFar", num]]} />
            <KpiTable title="Repeat booking rate" rows={(d.repeatBooking || []).map((r) => ({ ...r, label: r.label || r.product }))} cols={[["Customers", "customers"], ["Came back", "repeatCustomers"], ["Rate", "rate", pct]]} />
            <section className="panel">
              <h4>Revenue per company</h4>
              {(d.revenueByCompany || []).length ? (
                <table className="lk-table rp-table">
                  <thead><tr><th>Company</th><th>Revenue</th><th>Invoices</th></tr></thead>
                  <tbody>{d.revenueByCompany.slice(0, 15).map((r) => (
                    <tr key={r.companyId || r.name}><td>{r.companyId ? <Link to={recordHref.company(r.companyId)}>{r.name}</Link> : r.name}</td><td>{formatMoney(r.revenue || 0)}</td><td>{r.invoices ?? "—"}</td></tr>
                  ))}</tbody>
                </table>
              ) : <p className="kpi-note">No paid revenue linked to a company in this range.</p>}
            </section>
          </div>
        </DataState>
      )}
    </section>
  );
}

function KpiTable({ title, rows, cols }) {
  const list = Array.isArray(rows) ? rows : [];
  return (
    <section className="panel">
      <h4>{title}</h4>
      {list.length ? (
        <table className="lk-table rp-table">
          <thead><tr><th>Type</th>{cols.map(([l]) => <th key={l}>{l}</th>)}</tr></thead>
          <tbody>{list.map((r) => (
            <tr key={r.type || r.product || r.label} title={r.note || ""}>
              <td>{r.label || r.type}</td>
              {cols.map(([l, k, f]) => <td key={l}>{f ? f(r[k]) : r[k] ?? "—"}</td>)}
            </tr>
          ))}</tbody>
        </table>
      ) : <p className="kpi-note">No data in this range yet.</p>}
    </section>
  );
}
