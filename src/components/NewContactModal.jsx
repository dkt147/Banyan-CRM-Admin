import React, { useState } from "react";
import Modal from "./Modal";
import { useAuth } from "../auth/AuthContext";
import { invalidateLookups, useLookups } from "../utils/useLookups";
import { LEAD_SOURCES } from "../utils/leadSources";

// Quick "New contact" (client, 15 Dec): from the dashboard, and from inside the New deal window.
// POST /contacts. onCreated(contact) gets the new contact.
export function NewContactFields({ form, setForm, busy, companies }) {
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <>
      <label>First name *<input autoFocus value={form.firstName} disabled={busy} maxLength={100} onChange={set("firstName")} /></label>
      <label>Last name<input value={form.lastName} disabled={busy} maxLength={100} onChange={set("lastName")} /></label>
      <label>Email<input type="email" value={form.email} disabled={busy} onChange={set("email")} /></label>
      <label>Phone / WhatsApp<input value={form.phone} disabled={busy} placeholder="+852 …" onChange={set("phone")} /></label>
      <label>How did they find us?
        <select value={form.source} disabled={busy} onChange={set("source")}>
          <option value="">Not set</option>
          {LEAD_SOURCES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      {companies && (
        <label>Company
          <select value={form.companyId} disabled={busy} onChange={set("companyId")}>
            <option value="">No company</option>
            {companies.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
        </label>
      )}
    </>
  );
}

export const blankContact = { firstName: "", lastName: "", email: "", phone: "", source: "", companyId: "" };

/** Validates and creates the contact; returns it. Throws an Error with a readable message. */
export async function createContact(request, form) {
  if (!form.firstName.trim()) throw new Error("Enter at least a first name.");
  if (!form.email.trim() && !form.phone.trim()) throw new Error("Add an email or a phone number, so you can reach them.");
  const body = { firstName: form.firstName.trim(), lastName: form.lastName.trim() };
  if (form.email.trim()) body.email = form.email.trim().toLowerCase();
  if (form.phone.trim()) { body.phone = form.phone.trim(); body.whatsapp = form.phone.trim(); }
  if (form.source) body.source = form.source;
  if (form.companyId) body.companyId = form.companyId;
  const r = await request("/contacts", { method: "POST", body });
  invalidateLookups("contacts");
  return r.data;
}

export default function NewContactModal({ onClose, onCreated }) {
  const { request } = useAuth();
  const { companies } = useLookups(["companies"]);
  const [form, setForm] = useState(blankContact);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try { onCreated(await createContact(request, form)); }
    catch (err) { setError(err.message || "The contact could not be created."); setBusy(false); }
  }

  return (
    <Modal title="New contact" onClose={onClose} actions={<>
      <button type="submit" form="new-contact-form" className="btn primary" disabled={busy}>{busy ? "Creating…" : "Create contact"}</button>
      <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
    </>}>
      <form id="new-contact-form" className="form-grid" onSubmit={submit}>
        <NewContactFields form={form} setForm={setForm} busy={busy} companies={companies || []} />
        {error && <p className="lk-warn-text form-span-2">{error}</p>}
      </form>
    </Modal>
  );
}
