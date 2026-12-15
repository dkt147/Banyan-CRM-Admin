import React, { useState } from "react";
import Modal from "./Modal";
import { useAuth } from "../auth/AuthContext";
import PromptReview from "../prompts/PromptReview";
import { KINDS, contactName } from "../prompts/prompts";

// "Send a message" from a deal or contact (client, 15 Dec: "how can I start emailing or messaging
// the contact if nothing has been sent yet? Can we select templates?").
// Picks a template (a suggested-message kind), creates it for this contact (POST /prompts, as the
// Mail received button does), then opens the usual review window to edit and send by email or
// WhatsApp. Nothing is sent until staff click Send.
const FIRST = ["general_message", "payment_receipt", "daypass_feedback"];
const order = Object.keys(KINDS).sort((a, b) => (FIRST.includes(b) - FIRST.includes(a)) || 0);
const GROUPS = order.reduce((acc, k) => {
  const g = KINDS[k].group;
  (acc[g] = acc[g] || []).push(k);
  return acc;
}, {});

export default function SendMessageModal({ contact, deal = null, data = null, initialKind = "general_message", onClose, onDone }) {
  const { request } = useAuth();
  const [kind, setKind] = useState(initialKind);
  const [channel, setChannel] = useState(contact?.preferredChannel || (contact?.email ? "email" : "whatsapp"));
  const [prompt, setPrompt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const hasEmail = Boolean(contact?.email);
  const hasWhatsApp = Boolean(contact?.whatsapp || contact?.phone);

  async function start(e) {
    e.preventDefault();
    if (channel === "email" && !hasEmail) { setError(`${contactName(contact)} has no email address. Add one on the contact, or choose WhatsApp.`); return; }
    if (channel === "whatsapp" && !hasWhatsApp) { setError(`${contactName(contact)} has no WhatsApp or phone number. Add one on the contact, or choose Email.`); return; }
    setBusy(true); setError("");
    try {
      const body = { contactId: contact._id, kind, channel, data: { ...(data || {}), ...(deal ? { dealId: deal._id, dealTitle: deal.title } : {}) } };
      const r = await request("/prompts", { method: "POST", body });
      const p = r.data || {};
      setPrompt({ ...p, contactId: p.contactId && typeof p.contactId === "object" ? p.contactId : contact });
    } catch (err) {
      const unknownKind = err.payload?.code === "INVALID_PROMPT_KIND";
      setError(unknownKind ? `"${KINDS[kind].label}" needs the next server update. Choose another template for now.` : err.message || "Could not prepare the message.");
      setBusy(false);
    }
  }

  if (prompt) return (
    <PromptReview prompt={prompt} onClose={onClose}
      onDone={(what) => onDone?.(what === "send" ? `Sent to ${contactName(contact)}.` : what === "ignore" ? "Not sent." : "Saved in Suggested messages; you can send it later.")} />
  );

  return (
    <Modal title={`Message ${contactName(contact)}`} onClose={onClose} actions={<>
      <button type="submit" form="send-message-form" className="btn primary" disabled={busy}>{busy ? "Preparing…" : "Next: review the message"}</button>
      <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
    </>}>
      <form id="send-message-form" className="form-grid" onSubmit={start}>
        <label className="form-span-2">Template
          <select value={kind} disabled={busy} onChange={(e) => setKind(e.target.value)}>
            {Object.entries(GROUPS).map(([g, kinds]) => <optgroup key={g} label={g}>{kinds.map((k) => <option key={k} value={k}>{KINDS[k].label}</option>)}</optgroup>)}
          </select>
        </label>
        <fieldset className="form-span-2 sm-channel">
          <legend>Send by</legend>
          <label className="ec-inline"><input type="radio" name="sm-channel" checked={channel === "email"} disabled={busy} onChange={() => setChannel("email")} /> Email{hasEmail ? ` (${contact.email})` : " (no email on file)"}</label>
          <label className="ec-inline"><input type="radio" name="sm-channel" checked={channel === "whatsapp"} disabled={busy} onChange={() => setChannel("whatsapp")} /> WhatsApp{hasWhatsApp ? ` (${contact.whatsapp || contact.phone})` : " (no number on file)"}</label>
        </fieldset>
        <p className="lk-muted form-span-2">You'll see the message before anything is sent, and can edit it.</p>
        {error && <p className="lk-warn-text form-span-2">{error}</p>}
      </form>
    </Modal>
  );
}
