import React, { useEffect, useState } from "react";
import { SectionTitle } from "../pages/Dashboard";
import { useAuth } from "../auth/AuthContext";
import { usePermissions } from "../utils/permissions";

// Referral discount (phase 2, round 9 Dec).
//   GET   /referrals/settings → { discountPercent }      0 = referral links give no discount
//   PATCH /referrals/settings { discountPercent }        (admin) whole number 0–100
export default function ReferralSettings() {
  const { request } = useAuth();
  const isAdmin = usePermissions().can("workspace.manage");
  const [pct, setPct] = useState("");
  const [state, setState] = useState({ loading: true, missing: false });
  const [msg, setMsg] = useState({ text: "", error: false });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    request("/referrals/settings")
      .then((r) => { setPct(String(r.data?.discountPercent ?? 0)); setState({ loading: false, missing: false }); })
      .catch((e) => setState({ loading: false, missing: e.status === 404 }));
  }, [request]);

  async function save() {
    const n = Number(pct);
    if (!Number.isInteger(n) || n < 0 || n > 100) { setMsg({ text: "Enter a whole number from 0 to 100.", error: true }); return; }
    setBusy(true); setMsg({ text: "", error: false });
    try {
      await request("/referrals/settings", { method: "PATCH", body: { discountPercent: n } });
      setMsg({ text: n ? `Saved. Referred customers get ${n}% off one day pass.` : "Saved. Referral links are tracked but give no discount.", error: false });
    } catch (e) { setMsg({ text: e.message || "Not saved.", error: true }); }
    finally { setBusy(false); }
  }

  if (state.loading) return null;
  return (
    <section className="panel workspace-panel">
      <SectionTitle title="Referral links" note="Each contact can have a personal link (on their contact page)" />
      {state.missing ? <div className="notice"><b>Referrals</b><span>This needs the latest server update (round 9 Dec).</span></div> : <>
        {msg.text && <div className={`notice ${msg.error ? "error" : "green"}`}><b>Referrals</b><span>{msg.text}</span></div>}
        <div className="form-grid">
          <label>Discount on the first day pass (%)
            <input type="number" min={0} max={100} step={1} value={pct} disabled={!isAdmin} onChange={(e) => setPct(e.target.value)} />
            <small className="form-help">Once per new customer who comes through someone's link. 0 turns the discount off.</small>
          </label>
        </div>
        {isAdmin && <div className="actions workspace-save-actions"><button type="button" className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save referral discount"}</button></div>}
      </>}
    </section>
  );
}
