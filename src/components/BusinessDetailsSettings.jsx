import React, { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { usePermissions } from "../utils/permissions";

// Name and address printed on invoice and receipt PDFs. GET / PATCH /workspace/business-details { name, address }.
export default function BusinessDetailsSettings() {
  const { request } = useAuth();
  const canManage = usePermissions().can("workspace.manage");
  const [form, setForm] = useState({ name: "", address: "" });
  const [state, setState] = useState({ loading: true, saving: false, error: "", saved: "" });

  useEffect(() => {
    let alive = true;
    request("/workspace/business-details")
      .then((r) => alive && (setForm({ name: r.data?.name || "", address: r.data?.address || "" }), setState((s) => ({ ...s, loading: false }))))
      .catch((e) => alive && setState((s) => ({ ...s, loading: false, error: e.message })));
    return () => { alive = false; };
  }, [request]);

  async function save(e) {
    e.preventDefault();
    setState((s) => ({ ...s, saving: true, error: "", saved: "" }));
    try {
      await request("/workspace/business-details", { method: "PATCH", body: { name: form.name.trim(), address: form.address.trim() } });
      setState((s) => ({ ...s, saving: false, saved: "Saved. New invoice and receipt PDFs use these details." }));
    } catch (err) {
      setState((s) => ({ ...s, saving: false, error: err.message || "Could not save." }));
    }
  }

  const off = !canManage || state.loading || state.saving;
  return (
    <section className="panel">
      <h2>Business details on invoices</h2>
      <p className="muted">Printed at the top of invoice and receipt PDFs.</p>
      <form className="form-grid" onSubmit={save}>
        <label className="form-span-2">Business name<input value={form.name} maxLength={200} disabled={off} placeholder="Banyan Workspace" onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="form-span-2">Address<textarea rows={3} value={form.address} maxLength={500} disabled={off} placeholder={"Street and building\nDistrict, Hong Kong"} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label>
        {state.error && <p className="lk-warn-text form-span-2">{state.error}</p>}
        {state.saved && <p className="form-span-2 notice green"><span>{state.saved}</span></p>}
        {canManage && <div className="actions form-span-2"><button className="btn primary" disabled={state.loading || state.saving}>{state.saving ? "Saving…" : "Save details"}</button></div>}
      </form>
    </section>
  );
}
