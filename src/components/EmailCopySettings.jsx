import React, { useEffect, useState } from "react";
import { SectionTitle } from "../pages/Dashboard";
import { useAuth } from "../auth/AuthContext";
import { usePermissions } from "../utils/permissions";

// Copy of customer emails (client, 9 Dec): "can we cc jojo@ in the automatic emails".
//   GET   /workspace/email-copy → { enabled, address, mode: "cc" | "bcc", includeManual }
//   PATCH /workspace/email-copy { enabled, address, mode, includeManual }   (admin)
// The server adds the copy to every automatic customer email the CRM sends (website form replies,
// day pass emails, renewal emails when turned on). With includeManual it also copies emails sent
// by hand from Suggested messages. WordPress booking confirmations have their own setting.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function EmailCopySettings() {
  const { request } = useAuth();
  const isAdmin = usePermissions().can("workspace.manage");
  const [form, setForm] = useState({ enabled: false, address: "", mode: "cc", includeManual: false });
  const [state, setState] = useState({ loading: true, missing: false });
  const [msg, setMsg] = useState({ text: "", error: false });
  const [busy, setBusy] = useState(false);
  const set = (p) => setForm((f) => ({ ...f, ...p }));

  useEffect(() => {
    request("/workspace/email-copy")
      .then((r) => { setForm((f) => ({ ...f, ...(r.data || {}), address: r.data?.address || "" })); setState({ loading: false, missing: false }); })
      .catch((e) => setState({ loading: false, missing: e.status === 404 }));
  }, [request]);

  async function save() {
    setMsg({ text: "", error: false });
    const address = form.address.trim();
    if (form.enabled && !EMAIL.test(address)) { setMsg({ text: "Enter the email address to copy, e.g. jojo@banyanworkspace.com.", error: true }); return; }
    setBusy(true);
    try {
      await request("/workspace/email-copy", { method: "PATCH", body: { enabled: form.enabled, address: address || null, mode: form.mode, includeManual: form.includeManual } });
      setMsg({ text: form.enabled ? `Saved. ${address} gets a copy of customer emails.` : "Saved. No copies are sent.", error: false });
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
            <label>Copy to
              <input type="email" value={form.address} onChange={(e) => set({ address: e.target.value })} placeholder="jojo@banyanworkspace.com" disabled={!form.enabled} />
            </label>
            <label>How
              <select value={form.mode} onChange={(e) => set({ mode: e.target.value })} disabled={!form.enabled}>
                <option value="cc">CC (the customer sees this address)</option>
                <option value="bcc">BCC (hidden from the customer)</option>
              </select>
            </label>
          </div>
          <label className="ec-inline"><input type="checkbox" checked={!!form.includeManual} onChange={(e) => set({ includeManual: e.target.checked })} disabled={!form.enabled} /> Also copy emails sent by hand from Suggested messages</label>
          <small className="form-help">Covers emails the CRM sends: website form replies, day pass emails and renewal emails. Website booking confirmations are copied by the booking plugin's own setting. Stripe receipts can't be copied.</small>
        </fieldset>
        {isAdmin && <div className="actions workspace-save-actions"><button type="button" className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save email copy"}</button></div>}
      </>}
    </section>
  );
}
