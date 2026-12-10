import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { usePermissions } from "../utils/permissions";
import { REVENUE_TYPES, SUGGESTED_CODES } from "./revenue";

// Xero sales accounts per revenue type (round 9 Dec).
//   GET   /integrations/xero/settings → { connected, organisationName, accountCodes: {type: code}, defaultAccountCode, taxType }
//   PATCH /integrations/xero/settings { accountCodes, defaultAccountCode }            (admin)
//   GET   /integrations/xero/accounts → { items: [{ code, name, type, status }] }    (409 XERO_NOT_CONNECTED)
export default function XeroSettingsCard() {
  const { request } = useAuth();
  const isAdmin = usePermissions().can("workspace.manage");
  const [state, setState] = useState({ loading: true, missing: false, error: "", data: null });
  const [codes, setCodes] = useState({});
  const [fallback, setFallback] = useState("");
  const [accounts, setAccounts] = useState([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await request("/integrations/xero/settings");
      const d = r.data || {};
      setState({ loading: false, missing: false, error: "", data: d });
      setCodes(d.accountCodes || {});
      setFallback(d.defaultAccountCode || "");
      if (d.connected) {
        request("/integrations/xero/accounts")
          .then((a) => setAccounts((a.data?.items || []).filter((x) => x.status !== "ARCHIVED")))
          .catch(() => setAccounts([]));
      }
    } catch (e) {
      setState({ loading: false, missing: e.status === 404, error: e.status === 404 ? "" : e.message || "Could not load the Xero settings.", data: null });
    }
  }, [request]);
  useEffect(() => { load(); }, [load]);

  const known = new Set(accounts.map((a) => a.code));
  const unknown = accounts.length ? REVENUE_TYPES.filter(([k]) => codes[k] && !known.has(codes[k])).map(([, l]) => l) : [];

  async function save() {
    setNotice(""); setBusy(true);
    try {
      const clean = Object.fromEntries(Object.entries(codes).map(([k, v]) => [k, String(v || "").trim()]).filter(([, v]) => v));
      await request("/integrations/xero/settings", { method: "PATCH", body: { accountCodes: clean, defaultAccountCode: fallback.trim() || null } });
      setNotice("Xero account codes saved.");
      await load();
    } catch (e) {
      const code = e.payload?.code || e.payload?.error?.code;
      setNotice(code === "INVALID_ACCOUNT_CODE" ? e.message || "One of the codes isn't a sales account in Xero." : e.message || "Not saved.");
    } finally { setBusy(false); }
  }

  if (state.loading) return null;
  if (state.missing) return <div className="notice"><b>Xero account codes</b><span>This needs the latest server update (round 9 Dec).</span></div>;

  const d = state.data || {};
  return (
    <section className="panel xr-card" aria-labelledby="xr-title">
      <div className="xr-head">
        <div>
          <h3 id="xr-title">Xero sales accounts</h3>
          <p className="lk-muted">Each invoice goes to the Xero account for its type. {d.connected ? <>Connected to <b>{d.organisationName || "Xero"}</b>.</> : "Xero isn't connected yet: use Connect Xero above, then check these codes."}</p>
        </div>
        {isAdmin && <button type="button" className="btn ghost" onClick={() => { setCodes({ ...SUGGESTED_CODES }); setFallback(SUGGESTED_CODES.other); }}>Use Banyan's codes</button>}
      </div>
      {state.error && <div className="notice error"><b>Xero</b><span>{state.error}</span></div>}
      {notice && <div className="notice green"><b>Xero</b><span>{notice}</span></div>}
      {unknown.length > 0 && <div className="notice error"><b>Check</b><span>These codes aren't active sales accounts in Xero: {unknown.join(", ")}.</span></div>}
      {accounts.length > 0 && <datalist id="xr-accounts">{accounts.map((a) => <option key={a.code} value={a.code}>{`${a.code} ${a.name}`}</option>)}</datalist>}
      <table className="lk-table xr-table">
        <thead><tr><th>Type of sale</th><th>Xero account code</th></tr></thead>
        <tbody>
          {REVENUE_TYPES.filter(([k]) => k !== "other").map(([k, label, hint]) => (
            <tr key={k}>
              <td><b>{label}</b>{hint && <small className="lk-muted xr-hint">{hint}</small>}</td>
              <td>
                <input aria-label={`${label} account code`} list="xr-accounts" inputMode="numeric" maxLength={10} disabled={!isAdmin}
                  value={codes[k] || ""} onChange={(e) => setCodes((c) => ({ ...c, [k]: e.target.value }))} placeholder="e.g. 40002" />
                {codes[k] && accounts.length > 0 && <small className="lk-muted xr-hint">{accounts.find((a) => a.code === codes[k])?.name || ""}</small>}
              </td>
            </tr>
          ))}
          <tr>
            <td><b>Anything else</b><small className="lk-muted xr-hint">Used when an invoice has no type, or its type has no code</small></td>
            <td>
              <input aria-label="Fallback account code" list="xr-accounts" inputMode="numeric" maxLength={10} disabled={!isAdmin}
                value={fallback} onChange={(e) => setFallback(e.target.value)} placeholder="e.g. 40001" />
              {fallback && accounts.length > 0 && <small className="lk-muted xr-hint">{accounts.find((a) => a.code === fallback)?.name || ""}</small>}
            </td>
          </tr>
        </tbody>
      </table>
      <p className="lk-muted xr-foot">No tax rate is set: Hong Kong has no sales tax, so Xero uses each account's own default. Invoices are sent to Xero as drafts.</p>
      {isAdmin && <div className="actions"><button type="button" className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save account codes"}</button></div>}
    </section>
  );
}
