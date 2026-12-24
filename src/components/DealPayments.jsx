import React, { useEffect, useState } from "react";
import { Card } from "./DetailLayout";
import { useAuth } from "../auth/AuthContext";
import { methodLabel } from "./RecordPaymentModal";

// Payments on a deal (client feedback 23 Dec: "I can't see that a payment was recorded", and
// deals paid in two parts). Paid so far vs the deal value, each payment with its method, and a
// button for the next payment. GET /invoices?dealId=
const money = (v) => `HK$${Number(v || 0).toLocaleString("en-HK", { maximumFractionDigits: 2 })}`;
const day = (v) => (v ? new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Hong_Kong" }) : "");

export function useDealPayments(dealId, refreshKey) {
  const { request } = useAuth();
  const [state, setState] = useState({ items: [], loading: true, error: "" });
  useEffect(() => {
    if (!dealId) return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    request("/invoices", { query: { dealId, page: 1, limit: 50, sort: "createdAt", order: "desc" } })
      .then((r) => alive && setState({ items: r.data?.items || r.data || [], loading: false, error: "" }))
      .catch((e) => alive && setState({ items: [], loading: false, error: e.message || "Could not load the payments." }));
    return () => { alive = false; };
  }, [dealId, refreshKey, request]);
  const paid = state.items.filter((i) => i.status === "paid");
  const paidTotal = paid.reduce((sum, i) => sum + Number(i.total || 0), 0);
  return { ...state, paid, paidTotal };
}

export default function DealPayments({ deal, payments, onRecord }) {
  const value = Number(deal?.value || 0);
  const left = Math.max(0, value - payments.paidTotal);
  const unpaid = payments.items.filter((i) => i.status === "awaiting" || i.status === "overdue");
  return (
    <Card title="Payments" actions={onRecord && <button type="button" className="btn ghost" onClick={onRecord}>{payments.paid.length ? "Record another payment" : "Record payment"}</button>}>
      {payments.loading ? <p className="muted">Loading…</p> : payments.error ? <p className="lk-warn-text">{payments.error}</p> : (
        <>
          <p className="dp-summary">
            {payments.paid.length
              ? <>Paid <b>{money(payments.paidTotal)}</b>{value > 0 && <> of {money(value)}{left > 0 ? <> · <b>{money(left)}</b> left to pay</> : " · fully paid"}</>}</>
              : "No payment recorded yet."}
          </p>
          {payments.paid.length > 0 && (
            <ul className="rr-list">
              {payments.paid.map((i) => (
                <li key={i._id} className="rr-item-main dp-row">
                  <b>{money(i.total)}</b>
                  <small>{[i.paymentMethod && i.paymentMethod !== "xero" ? methodLabel(i.paymentMethod) : null, day(i.paidAt || i.updatedAt), i.invoiceNumber, i.description].filter(Boolean).join(" · ")}</small>
                </li>
              ))}
            </ul>
          )}
          {unpaid.length > 0 && <p className="muted">{unpaid.length} unpaid {unpaid.length === 1 ? "invoice" : "invoices"} on this deal: see the Invoices tab.</p>}
        </>
      )}
    </Card>
  );
}
