import React, { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { usePermissions } from "../utils/permissions";

// Desk and office capacity for the dashboard occupancy card (client feedback 23 Dec: "Configure
// desk & office capacity → how?"). GET / PATCH /workspace/capacity { desks, offices }.
export default function CapacitySettings() {
  const { request } = useAuth();
  const canManage = usePermissions().can("workspace.manage");
  const [form, setForm] = useState({ desks: "", offices: "" });
  const [state, setState] = useState({ loading: true, saving: false, error: "", saved: "" });

  useEffect(() => {
    let alive = true;
    request("/workspace/capacity")
      .then((r) => alive && (setForm({ desks: r.data?.desks ?? "", offices: r.data?.offices ?? "" }), setState((s) => ({ ...s, loading: false }))))
      .catch((e) => alive && setState((s) => ({ ...s, loading: false, error: e.status === 404 ? "This setting arrives with the next server update." : e.message })));
    return () => { alive = false; };
  }, [request]);

  async function save(e) {
    e.preventDefault();
    const desks = Number(form.desks), offices = Number(form.offices);
    if (!Number.isInteger(desks) || desks < 0 || !Number.isInteger(offices) || offices < 0) {
      setState((s) => ({ ...s, error: "Enter whole numbers, 0 or more.", saved: "" })); return;
    }
    setState((s) => ({ ...s, saving: true, error: "", saved: "" }));
    try {
      await request("/workspace/capacity", { method: "PATCH", body: { desks, offices } });
      setState((s) => ({ ...s, saving: false, saved: "Saved. The dashboard occupancy uses these numbers now." }));
    } catch (err) {
      setState((s) => ({ ...s, saving: false, error: err.message || "Could not save." }));
    }
  }

  return (
    <section className="panel">
      <h2>Desk and office capacity</h2>
      <p className="muted">Used for the occupancy card on the dashboard. Desks: all hot and dedicated desks. Offices: the number of private offices.</p>
      <form className="form-grid" onSubmit={save}>
        <label>Desks<input type="number" min="0" step="1" value={form.desks} disabled={!canManage || state.loading || state.saving} onChange={(e) => setForm({ ...form, desks: e.target.value })} /></label>
        <label>Private offices<input type="number" min="0" step="1" value={form.offices} disabled={!canManage || state.loading || state.saving} onChange={(e) => setForm({ ...form, offices: e.target.value })} /></label>
        {state.error && <p className="lk-warn-text form-span-2">{state.error}</p>}
        {state.saved && <p className="form-span-2 notice green"><span>{state.saved}</span></p>}
        {canManage && <div className="actions form-span-2"><button className="btn primary" disabled={state.loading || state.saving}>{state.saving ? "Saving…" : "Save capacity"}</button></div>}
      </form>
    </section>
  );
}
