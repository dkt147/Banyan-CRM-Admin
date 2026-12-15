import React, { useEffect, useState } from "react";
import { SectionTitle } from "../pages/Dashboard";
import { useAuth } from "../auth/AuthContext";
import { usePermissions } from "../utils/permissions";

// Copy of customer emails (client, 9 Dec: "cc jojo@"; 15 Dec: "both Jojo@ and Info@").
//   GET   /workspace/email-copy → { enabled, addresses: string[], address, mode: "cc" | "bcc", includeManual }
//   PATCH /workspace/email-copy { enabled, addresses (1–3), mode, includeManual }   (admin; backend acc78bb)
// The server adds the copies to every automatic customer email the CRM sends (website form replies,
// day pass emails, renewal emails when turned on), skipping any address that is
// already a recipient. With includeManual it also copies emails sent by hand from Suggested messages.
// WordPress booking confirmations have their own setting.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX = 3;
const splitAddresses = (text) => [...new Set(String(text || "").split(/[\s,;]+/).map((a) => a.trim().toLowerCase()).filter(Boolean))];

export default function EmailCopySettings() {
  const { request } = useAuth();
  const isAdmin = usePermissions().can("workspace.manage");
  const [form, setForm] = useState({ enabled: false, addresses: "", mode: "cc", includeManual: false });
  const [state, setState] = useState({ loading: true, missing: false });
  const [msg, setMsg] = useState({ text: "", error: false });
  const [busy, setBusy] = useState(false);
  const set = (p) => setForm((f) => ({ ...f, ...p }));

  useEffect(() => {
    request("/workspace/email-copy")
      .then((r) => {
        const d = r.data || {};
        const list = Array.isArray(d.addresses) ? d.addresses : d.address ? [d.address] : [];
        setForm((f) => ({ ...f, enabled: !!d.enabled, mode: d.mode || "cc", includeManual: !!d.includeManual, addresses: list.join(", ") }));
        setState({ loading: false, missing: false });
      })
      .catch((e) => setState({ loading: false, missing: e.status === 404 }));
  }, [request]);

  async function save() {
    setMsg({ text: "", error: false });
    const list = splitAddresses(form.addresses);
    const bad = list.find((a) => !EMAIL.test(a));
    if (bad) { setMsg({ text: `${bad} isn't a valid email address.`, error: true }); return; }
    if (list.length > MAX) { setMsg({ text: `Up to ${MAX} copy addresses.`, error: true }); return; }
    if (form.enabled && !list.length) { setMsg({ text: "Enter at least one email address, e.g. jojo@banyanworkspace.com.", error: true }); return; }
    setBusy(true);
    try {
      const r = await request("/workspace/email-copy", { method: "PATCH", body: { enabled: form.enabled, addresses: list, mode: form.mode, includeManual: form.includeManual } });
      const saved = r.data?.after?.addresses || r.data?.addresses || list;
      set({ addresses: saved.join(", ") });
      setMsg({ text: form.enabled ? `Saved. ${saved.join(" and ")} ${saved.length === 1 ? "gets" : "get"} a copy of customer emails.` : "Saved. No copies are sent.", error: false });
    } catch (e) { setMsg({ text: e.message || "Not saved.", error: true }); }
    finally { setBusy(false); }
  }

  if (state.loading) return null;
  return (
    <section className="panel workspace-panel">
      <SectionTitle title="Copy of customer emails" note="Keep the team in the loop on what customers receive" />
      {state.missing ? <div className="notice"><b>Email copy</b><span>This needs the latest server update (round 9 Dec).</span></div> : <>
        {msg.text && <div className={`notice ${msg.error ? "error" : "green"}`}><b>Email copy</b><span>{msg.text}</span></div>}
        <fieldset className="ec-fields" disabled={!isAdmin}>
          <label className="ec-inline"><input type="checkbox" checked={!!form.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> Send a copy of automatic customer emails</label>
          <div className="form-grid">
            <label>Copy to (up to {MAX}, separated by commas)
              <input type="text" inputMode="email" autoComplete="off" value={form.addresses} onChange={(e) => set({ addresses: e.target.value })} placeholder="jojo@banyanworkspace.com, info@banyanworkspace.com" disabled={!form.enabled} />
            </label>
            <label>How
              <select value={form.mode} onChange={(e) => set({ mode: e.target.value })} disabled={!form.enabled}>
                <option value="cc">CC (the customer sees these addresses)</option>
                <option value="bcc">BCC (hidden from the customer)</option>
              </select>
            </label>
          </div>
          <label className="ec-inline"><input type="checkbox" checked={!!form.includeManual} onChange={(e) => set({ includeManual: e.target.checked })} disabled={!form.enabled} /> Also copy emails sent by hand from Suggested messages (tour confirmations are sent this way)</label>
          <small className="form-help">Covers emails the CRM sends by itself: website form replies, day pass emails and renewal emails. Tour confirmations and other suggested messages are copied only when the second box is ticked. Website booking confirmations are copied by the booking plugin's own setting. Stripe receipts can't be copied.</small>
        </fieldset>
        {isAdmin && <div className="actions workspace-save-actions"><button type="button" className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save email copy"}</button></div>}
      </>}
    </section>
  );
}
