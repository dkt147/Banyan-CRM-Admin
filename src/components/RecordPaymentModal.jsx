import React, { useState } from "react";
import Modal from "./Modal";
import { useAuth } from "../auth/AuthContext";
import { parseMoney, moneyInputProps } from "../utils/money";
import { REVENUE_TYPES } from "../xero/revenue";

// Record a payment taken at the desk (client, 15 Dec: walk-in pays by cash, PayMe, FPS or card;
// "add the payment record and issue the invoice, then send it or keep it for records").
//   1. POST /invoices        { contact, company, deal, description, total, status: "awaiting", provider: "manual" }
//      (the API never accepts status "paid" on create)
//   2. PATCH /invoices/:id/pay { provider: <method>, amount } → a Payment record; the invoice is paid,
//      and the server marks the deal won with payment confirmed.
// Nothing is sent to Xero or to the customer here. onRecorded({ invoice, method, amount, sendReceipt }).
export const PAYMENT_METHODS = [["cash", "Cash"], ["payme", "PayMe"], ["fps", "FPS"], ["card", "Card (terminal)"], ["bank_transfer", "Bank transfer"]];
export const methodLabel = (k) => (PAYMENT_METHODS.find(([v]) => v === k) || [k, k])[1];

const REVENUE_FOR_PRODUCT = {
  half_day_pass: "day_pass", day_pass: "day_pass", day_pass_package: "day_pass", hour_pass: "day_pass",
  meeting_room: "meeting_room", venue_hire: "venue_hire", event_space: "venue_hire", podcast: "venue_hire",
  membership: "individual_membership", private_office: "private_office", virtual_office: "additional_services",
};

export default function RecordPaymentModal({ deal, contact, company, defaultAmount = null, onClose, onRecorded }) {
  const { request } = useAuth();
  const [v, setV] = useState({
    description: deal?.title || "",
    amount: defaultAmount != null ? String(defaultAmount) : deal?.value ? String(deal.value) : "",
    method: "cash",
    revenueType: REVENUE_FOR_PRODUCT[deal?.productType] || "",
    sendReceipt: Boolean(contact?.email || contact?.whatsapp || contact?.phone),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (p) => setV((x) => ({ ...x, ...p }));

  async function submit(e) {
    e.preventDefault();
    const amount = parseMoney(v.amount);
    if (!v.description.trim()) { setError("Say what was paid for, e.g. Half day pass."); return; }
    if (!Number.isFinite(amount) || amount <= 0) { setError("Enter the amount paid, for example 150."); return; }
    setBusy(true); setError("");
    let invoice = null;
    try {
      const created = await request("/invoices", {
        method: "POST",
        body: {
          contactId: contact?._id || undefined,
          companyId: company?._id || undefined,
          dealId: deal?._id || undefined,
          description: v.description.trim(),
          revenueType: v.revenueType || null,
          subtotal: amount, tax: 0, total: amount, currency: "HKD",
          dueAt: new Date().toISOString(),
          status: "awaiting", provider: "manual", source: "desk_payment",
          metadata: { paymentMethod: v.method },
        },
      });
      invoice = created.data;
      const paid = await request(`/invoices/${invoice._id}/pay`, { method: "PATCH", body: { provider: v.method, amount } });
      onRecorded({ invoice: paid.data?.invoice || invoice, method: v.method, amount, description: v.description.trim(), sendReceipt: v.sendReceipt });
    } catch (err) {
      setError(invoice
        ? `The invoice was created but not marked as paid: ${err.message}. Open it in Invoices to finish.`
        : err.message || "The payment could not be recorded.");
      setBusy(false);
    }
  }

  return (
    <Modal title="Record a payment" onClose={onClose} actions={<>
      <button type="submit" form="record-payment-form" className="btn primary" disabled={busy}>{busy ? "Saving…" : "Record payment"}</button>
      <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
    </>}>
      <form id="record-payment-form" className="form-grid" onSubmit={submit}>
        <label className="form-span-2">What was paid for<input autoFocus value={v.description} maxLength={300} disabled={busy} placeholder="e.g. Half day pass" onChange={(e) => set({ description: e.target.value })} /></label>
        <label>Amount (HK$)<input {...moneyInputProps} value={v.amount} disabled={busy} placeholder="e.g. 150" onChange={(e) => set({ amount: e.target.value })} /></label>
        <label>Paid by
          <select value={v.method} disabled={busy} onChange={(e) => set({ method: e.target.value })}>
            {PAYMENT_METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="form-span-2">Xero account type
          <select value={v.revenueType} disabled={busy} onChange={(e) => set({ revenueType: e.target.value })}>
            <option value="">Automatic</option>
            {REVENUE_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="ec-inline form-span-2"><input type="checkbox" checked={v.sendReceipt} disabled={busy} onChange={(e) => set({ sendReceipt: e.target.checked })} /> Next, prepare a receipt to send by email or WhatsApp (you'll review it first)</label>
        <p className="lk-muted form-span-2">Saves a paid invoice in Invoices and marks this deal as won. Nothing is sent to the customer or to Xero unless you choose to.</p>
        {error && <p className="lk-warn-text form-span-2">{error}</p>}
      </form>
    </Modal>
  );
}
