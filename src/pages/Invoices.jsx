import React, { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";

import { Page, Empty } from "./Dashboard";

import Badge from "../components/Badge";

import Modal from "../components/Modal";
import XeroInvoiceSync from "../components/XeroInvoiceSync";

import { useAuth } from "../auth/AuthContext";
import { fromHkInput, toHkInput } from "../utils/hkTime";
import { REVENUE_TYPES } from "../xero/revenue";
import { methodLabel } from "../components/RecordPaymentModal";
import { xeroUrl } from "../components/RecordInvoices";
import { openInvoicePdf } from "../utils/invoicePdf";



const EMPTY_FORM = {

  contactId: "",

  companyId: "",

  dealId: "",

  membershipId: "",



  invoiceNumber: "",

  provider: "xero",

  externalId: "",

  description: "",
  revenueType: "",



  subtotal: "",

  tax: "",

  total: "",



  currency: "HKD",

  dueAt: "",



  status: "awaiting",

  recurring: false,

  source: "manual",

};



const INVOICE_STATUSES = ["draft", "awaiting", "overdue", "paid", "cancelled"];



const PROVIDERS = ["xero", "stripe"];



// Hong Kong time for date inputs, whatever the browser time zone.
function toDateTimeLocal(value) {
  return toHkInput(value);
}



// Reads a date input as Hong Kong time.
function toISOStringOrUndefined(value) {
  const date = fromHkInput(value);
  return date ? date.toISOString() : undefined;
}



function getItems(response) {
  // Normalize the supported API list-response shapes.
  const candidates = [
    response?.data?.items,
    response?.items,
    response?.data?.data?.items,
    response?.data?.contacts,
    response?.data?.companies,
    response?.data?.deals,
    response?.data?.memberships,
    response?.data?.results,
    response?.results,
    Array.isArray(response?.data) ? response.data : null,
    Array.isArray(response) ? response : null,
  ];

  return candidates.find(Array.isArray) || [];
}



function getContactName(contact) {

  if (!contact) return "Unknown contact";



  const fullName = [contact.firstName, contact.lastName]

    .filter(Boolean)

    .join(" ")

    .trim();



  return fullName || contact.email || contact._id;

}



function getCompanyName(company) {

  if (!company) return "Unknown company";



  return company.name || company.legalName || company._id;

}



function getDealName(deal) {

  if (!deal) return "Unknown deal";



  return deal.title || deal.name || deal._id;

}



function getMembershipName(member) {

  if (!member) return "Unknown membership";



  return member.memberCode || member.name || member.planName || member._id;

}



function MetricX({ label, value }) {

  return (

    <div className="metric">

      <span className="eyebrow">{label}</span>

      <strong>{value}</strong>

    </div>

  );

}



export default function Invoices() {

  const { request, accessToken, refreshSession } = useAuth();



  const [rows, setRows] = useState([]);
  // Search, status filter and paging (client feedback 18 Dec: the search box at the top
  // searches contacts, not invoices; the list only showed the first 100).
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get("search") || "");
  const [statusFilter, setStatusFilter] = useState("");
  // The top search bar links here with ?search=; pick it up even when this page is already open.
  const location = useLocation();
  useEffect(() => {
    const fromUrl = new URLSearchParams(location.search).get("search");
    if (fromUrl !== null) { setSearch(fromUrl); setListPage(1); }
  }, [location.search]);
  const [listPage, setListPage] = useState(1);
  const [pageInfo, setPageInfo] = useState({ total: 0, pages: 1 });
  const [counts, setCounts] = useState({ total: 0, awaiting: 0, overdue: 0, paid: 0 });



  const [contacts, setContacts] = useState([]);

  const [companies, setCompanies] = useState([]);

  const [deals, setDeals] = useState([]);

  const [memberships, setMemberships] = useState([]);



  const [modal, setModal] = useState(false);

  const [editingId, setEditingId] = useState(null);



  const [form, setForm] = useState(EMPTY_FORM);



  const [error, setError] = useState("");

  const [stripeNotice, setStripeNotice] = useState("");
  const [xeroNotice, setXeroNotice] = useState("");
  const [sendingXero, setSendingXero] = useState("");
  const [payingInvoiceId, setPayingInvoiceId] = useState("");
  const [paymentLinks, setPaymentLinks] = useState({});

  const [formError, setFormError] = useState("");

  const [loading, setLoading] = useState(false);

  const [saving, setSaving] = useState(false);



  const isEditing = Boolean(editingId);



  async function loadInvoices() {

    try {

      setLoading(true);



      const term = search.trim();
      const response = await request("/invoices", {
        query: {
          page: listPage,
          limit: 50,
          sort: "dueAt",
          order: "desc",
          ...(term ? { search: term } : {}),
          ...(statusFilter ? { status: statusFilter } : {}),
        },
      });
      setRows(getItems(response));
      const pg = response?.data?.pagination || response?.pagination || {};
      setPageInfo({ total: Number(pg.total) || 0, pages: Math.max(1, Number(pg.pages || pg.totalPages) || 1) });
      const countOf = async (status) => {
        const r = await request("/invoices", { query: { page: 1, limit: 1, ...(status ? { status } : {}) } });
        return Number((r?.data?.pagination || r?.pagination || {}).total) || 0;
      };
      const [total, awaiting, overdue, paid] = await Promise.all(["", "awaiting", "overdue", "paid"].map(countOf));
      setCounts({ total, awaiting, overdue, paid });

      setError("");

    } catch (e) {

      setError(e.message || "Failed to load invoices.");

    } finally {

      setLoading(false);

    }

  }



  async function loadDropdowns() {

    try {

      const [

        contactsResponse,

        companiesResponse,

        dealsResponse,

        membersResponse,

      ] = await Promise.all([

        request("/contacts", {

          query: {

            page: 1,

            limit: 100,

          },

        }),



        request("/companies", {

          query: {

            page: 1,

            limit: 100,

          },

        }),



        request("/deals", {

          query: {

            page: 1,

            limit: 100,

          },

        }),



        request("/memberships", {

          query: {

            page: 1,

            limit: 100,

            sort: "renewalAt",

            order: "asc",

          },

        }),

      ]);



      setContacts(getItems(contactsResponse));

      setCompanies(getItems(companiesResponse));

      setDeals(getItems(dealsResponse));

      setMemberships(getItems(membersResponse));

    } catch (e) {

      setError(

        e.message ||

          "Failed to load contacts, companies, deals, or memberships.",

      );

    }

  }



  async function load() {

    await Promise.all([loadInvoices(), loadDropdowns()]);

  }



  useEffect(() => {

    load();

  }, []);

  const [searchReady, setSearchReady] = useState(false);
  useEffect(() => {
    if (!searchReady) { setSearchReady(true); return undefined; }
    const t = setTimeout(() => loadInvoices(), 300);
    return () => clearTimeout(t);
  }, [search, statusFilter, listPage]);

  // Stripe Checkout redirects back here, but the verified webhook is the source
  // of truth for invoice status. Poll the backend instead of trusting URL params.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const succeededReturn = params.get("stripe_success") === "1";
    const cancelledReturn = params.get("stripe_cancelled") === "1";
    if (!succeededReturn && !cancelledReturn) return undefined;

    const invoiceId = params.get("invoiceId");
    // Defer URL cleanup by one task so React StrictMode's development effect
    // replay can restart the polling effect after its first cleanup.
    const cleanUrl = new URL(window.location.href);
    ["stripe_success", "stripe_cancelled", "invoiceId", "session_id"].forEach(
      (key) => cleanUrl.searchParams.delete(key),
    );
    const cleanUrlTimer = window.setTimeout(() => {
      window.history.replaceState(
        {},
        document.title,
        `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`,
      );
    }, 0);

    if (cancelledReturn) {
      setStripeNotice("Checkout was cancelled. No successful payment was confirmed; you can try again from this invoice.");
      loadInvoices();
      return () => window.clearTimeout(cleanUrlTimer);
    }

    if (!invoiceId) {
      setStripeNotice("Stripe returned to the CRM. Refresh invoices to verify the final payment status.");
      loadInvoices();
      return () => window.clearTimeout(cleanUrlTimer);
    }

    let stopped = false;
    setStripeNotice("Checkout returned successfully. Waiting for Stripe's verified webhook to update the invoice...");

    (async () => {
      for (let attempt = 0; attempt < 20 && !stopped; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
        if (stopped) return;

        try {
          const response = await request(`/invoices/${invoiceId}`);
          const latestInvoice =
            response?.data?.data || response?.data?.invoice || response?.data;
          if (latestInvoice?.status === "paid") {
            setStripeNotice("Payment confirmed. Stripe's webhook has marked this invoice as paid.");
            await loadInvoices();
            return;
          }
        } catch {
          // Keep polling briefly; a transient request failure should not mark paid.
        }
      }

      if (!stopped) {
        await loadInvoices();
        setStripeNotice("Payment was submitted, but the webhook has not marked this invoice as paid yet. Confirm the Stripe webhook endpoint is reachable; for local testing, keep Stripe CLI forwarding and refresh the status shortly.");
      }
    })();

    return () => {
      stopped = true;
      window.clearTimeout(cleanUrlTimer);
    };
  }, [request]);




  function openCreate() {

    setEditingId(null);

    setForm({ ...EMPTY_FORM });

    setFormError("");

    setError("");

    setModal(true);

  }



    // 23 Dec: send one unpaid CRM invoice to Xero (staff confirm each time). Paid invoices can't be
  // sent this way yet: Xero needs the payment recorded against a bank account too.
  async function sendToXero(invoice) {
    const label = invoice.invoiceNumber || "this invoice";
    if (!window.confirm("Send " + label + " to Xero? It is created in Xero as an invoice awaiting payment.")) return;
    setSendingXero(invoice._id); setError(""); setXeroNotice("");
    try {
      await request("/integrations/xero/invoices/" + invoice._id + "/sync", { method: "POST", body: {} });
      setXeroNotice(label + " was sent to Xero.");
      await loadInvoices();
    } catch (e) {
      setError(e.message || "Could not send the invoice to Xero.");
    } finally {
      setSendingXero("");
    }
  }

function openEdit(invoice) {

    setEditingId(invoice._id);



    setForm({

      contactId:

        typeof invoice.contactId === "object"

          ? invoice.contactId?._id || ""

          : invoice.contactId || "",



      companyId:

        typeof invoice.companyId === "object"

          ? invoice.companyId?._id || ""

          : invoice.companyId || "",



      dealId:

        typeof invoice.dealId === "object"

          ? invoice.dealId?._id || ""

          : invoice.dealId || "",



      membershipId:

        typeof invoice.membershipId === "object"

          ? invoice.membershipId?._id || ""

          : invoice.membershipId || "",



      invoiceNumber: invoice.invoiceNumber || "",

      provider: invoice.provider || "xero",

      externalId: invoice.externalId || "",

      description: invoice.description || "",
      revenueType: invoice.revenueType || "",



      subtotal:

        invoice.subtotal === undefined || invoice.subtotal === null

          ? ""

          : invoice.subtotal,



      tax: invoice.tax === undefined || invoice.tax === null ? "" : invoice.tax,



      total:

        invoice.total === undefined || invoice.total === null

          ? ""

          : invoice.total,



      currency: invoice.currency || "HKD",

      dueAt: toDateTimeLocal(invoice.dueAt),



      status: invoice.status || "awaiting",

      recurring: Boolean(invoice.recurring),

      source: invoice.source || "manual",

    });



    setFormError("");

    setError("");

    setModal(true);

  }



  function closeModal() {

    if (saving) return;



    setModal(false);

    setEditingId(null);

    setForm({ ...EMPTY_FORM });

    setFormError("");

  }



  function updateField(field, value) {

    setForm((current) => ({

      ...current,

      [field]: value,

    }));

  }



  function validateForm() {

    const subtotal = Number(form.subtotal);

    const tax = Number(form.tax);

    const total = Number(form.total);



    if (!form.invoiceNumber.trim()) {

      return "Invoice number is required.";

    }



    if (!form.provider) {

      return "Provider is required.";

    }



    if (!form.currency.trim()) {

      return "Currency is required.";

    }



    if (!Number.isFinite(subtotal) || subtotal < 0) {

      return "Subtotal must be a valid number greater than or equal to 0.";

    }



    if (!Number.isFinite(tax) || tax < 0) {

      return "Tax must be a valid number greater than or equal to 0.";

    }



    if (!Number.isFinite(total) || total < 0) {

      return "Total must be a valid number greater than or equal to 0.";

    }



    if (!form.dueAt) {

      return "Due date is required.";

    }



    if (!INVOICE_STATUSES.includes(form.status)) {

      return "Invalid invoice status.";

    }



    if (!form.source.trim()) {

      return "Source is required.";

    }



    return "";

  }



  function buildPayload() {

    return {

      contactId: form.contactId,

      companyId: form.companyId,

      dealId: form.dealId,

      membershipId: form.membershipId,



      invoiceNumber: form.invoiceNumber.trim(),

      provider: form.provider,

      externalId: form.externalId.trim() || undefined,

      description: form.description.trim(),
      revenueType: form.revenueType || null,



      subtotal: Number(form.subtotal) || 0,

      tax: Number(form.tax) || 0,

      total: Number(form.total) || 0,



      currency: form.currency.trim().toUpperCase(),



      dueAt: toISOStringOrUndefined(form.dueAt),



      status: form.status,

      recurring: Boolean(form.recurring),

      source: form.source.trim(),



      metadata: {},

    };

  }



  async function saveInvoice() {

    const validationError = validateForm();



    if (validationError) {

      setFormError(validationError);

      return;

    }



    try {

      setSaving(true);

      setFormError("");



      const payload = buildPayload();



      if (isEditing) {

        await request(`/invoices/${editingId}`, {

          method: "PATCH",

          body: payload,

        });

      } else {

        await request("/invoices", {

          method: "POST",

          body: payload,

        });

      }



      closeModal();

      await loadInvoices();

    } catch (e) {

      setFormError(e.message || "Failed to save invoice.");

    } finally {

      setSaving(false);

    }

  }



  async function deleteInvoice(invoice) {

    const invoiceName =

      invoice.invoiceNumber || invoice._id?.slice(-8) || "this invoice";



    if (!window.confirm(`Delete ${invoiceName}?`)) {

      return;

    }



    try {

      setError("");



      await request(`/invoices/${invoice._id}`, {

        method: "DELETE",

      });



      await loadInvoices();

    } catch (e) {

      setError(e.message || "Failed to delete invoice.");

    }

  }



  async function createOrCopyPaymentLink(invoice) {
    if (!invoice?._id || payingInvoiceId) return;

    const existingLink = paymentLinks[invoice._id];
    if (existingLink) {
      try {
        await navigator.clipboard.writeText(existingLink);
        setStripeNotice(`Payment link copied for invoice ${invoice.invoiceNumber || invoice._id}.`);
      } catch {
        window.prompt("Copy this public invoice payment link:", existingLink);
      }
      return;
    }

    try {
      setError("");
      setStripeNotice("");
      setPayingInvoiceId(invoice._id);
      const response = await request(`/invoices/${invoice._id}/payment-link`, {
        method: "POST",
        body: {},
      });
      const data = response?.data?.data || response?.data || response;
      let paymentUrl = data?.paymentUrl || data?.publicUrl || data?.url;
      if (!paymentUrl && data?.token) {
        paymentUrl = `${window.location.origin}/pay/${encodeURIComponent(data.token)}`;
      }
      if (!paymentUrl) {
        throw new Error("The backend did not return a public payment link. Implement POST /invoices/:id/payment-link in the backend.");
      }
      const parsedUrl = new URL(paymentUrl, window.location.origin);
      if (parsedUrl.protocol !== "https:" && parsedUrl.hostname !== "localhost" && parsedUrl.hostname !== "127.0.0.1") {
        throw new Error("The backend returned an invalid payment link.");
      }
      const normalizedUrl = parsedUrl.toString();
      setPaymentLinks((current) => ({ ...current, [invoice._id]: normalizedUrl }));
      try {
        await navigator.clipboard.writeText(normalizedUrl);
        setStripeNotice(`Public payment link created and copied for invoice ${invoice.invoiceNumber || invoice._id}. Send it to your customer.`);
      } catch {
        setStripeNotice(`Public payment link created for invoice ${invoice.invoiceNumber || invoice._id}. Copy the link from the prompt and send it to your customer.`);
        window.prompt("Copy this public invoice payment link:", normalizedUrl);
      }
    } catch (e) {
      setError(e.message || "Could not create the public payment link.");
    } finally {
      setPayingInvoiceId("");
    }
  }

  async function markOverdue() {

    try {

      setError("");



      await request("/invoices/mark-overdue", {

        method: "POST",

      });



      await loadInvoices();

    } catch (e) {

      setError(e.message || "Failed to mark invoices overdue.");

    }

  }



  const metrics = counts;



  function formatMoney(value, currency = "HKD") {

    return `${currency} ${Number(value || 0).toLocaleString()}`;

  }



  function formatDate(value) {

    if (!value) return "—";



    const date = new Date(value);



    if (Number.isNaN(date.getTime())) {

      return "—";

    }



    return date.toLocaleDateString();

  }



  return (

    <Page

      title="Invoices"

      kicker="Xero-ready invoice records"

      actions={

        <>

          <XeroInvoiceSync onDone={() => loadInvoices()} />
          <button

            className="btn ghost"

            onClick={markOverdue}

            disabled={loading}

          >

            Mark overdue

          </button>



          <button className="btn primary" onClick={openCreate}>

            Create invoice

          </button>

        </>

      }

    >

      {error && (

        <div className="notice error">

          <b>Invoices</b>

          <span>{error}</span>

        </div>

      )}



      {stripeNotice && (
        <div className="notice green">
          <b>Stripe payment</b>
          <span>{stripeNotice}</span>
        </div>
      )}
      {xeroNotice && (
        <div className="notice green">
          <b>Xero</b>
          <span>{xeroNotice}</span>
        </div>
      )}

      <div className="metrics five">

        <MetricX label="Total" value={metrics.total} />

        <MetricX label="Awaiting" value={metrics.awaiting} />

        <MetricX label="Overdue" value={metrics.overdue} />

        <MetricX label="Paid" value={metrics.paid} />

      </div>



            <div className="inv-toolbar">
        <input
          type="search"
          placeholder="Search by invoice number, client, email or company"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setListPage(1); }}
          aria-label="Search invoices"
        />
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setListPage(1); }} aria-label="Filter by status">
          <option value="">All statuses</option>
          <option value="awaiting">Awaiting</option>
          <option value="overdue">Overdue</option>
          <option value="paid">Paid</option>
          <option value="draft">Draft</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <span className="muted">{pageInfo.total} {pageInfo.total === 1 ? "invoice" : "invoices"}</span>
      </div>

<section className="panel table-wrap">

        <table>

          <thead>

            <tr>

              <th>Invoice</th>

              <th>Contact</th>

              <th>Company</th>

              <th>Deal</th>

              <th>Membership</th>

              <th>Total</th>

              <th>Status</th>

              <th>Created</th>
              <th>Due</th>

              <th>Actions</th>

            </tr>

          </thead>



          <tbody>

            {rows.map((invoice) => (

              <tr key={invoice._id}>

                <td>

                  <b>{invoice.invoiceNumber || invoice._id?.slice(-8)}</b>
                  {xeroUrl(invoice) ? <a className="inv-xero-link" href={xeroUrl(invoice)} target="_blank" rel="noreferrer">Open in Xero ↗</a> : <small className="muted" style={{ display: "block" }}>Not in Xero</small>}
                  {invoice.paymentMethod && invoice.paymentMethod !== "xero" && <small className="muted" style={{ display: "block" }}>Paid by {methodLabel(invoice.paymentMethod)}</small>}

                </td>



                <td>

                  {typeof invoice.contactId === "object"

                    ? getContactName(invoice.contactId)

                    : invoice.metadata?.xeroContactName
                      ? <span title="Name from Xero (not linked to a CRM contact)">{invoice.metadata.xeroContactName} <small className="muted">(Xero)</small></span>
                      : invoice.contactId || "—"}

                </td>



                <td>

                  {typeof invoice.companyId === "object"

                    ? getCompanyName(invoice.companyId)

                    : invoice.companyId || "—"}

                </td>



                <td>

                  {typeof invoice.dealId === "object"

                    ? getDealName(invoice.dealId)

                    : invoice.dealId || "—"}

                </td>



                <td>

                  {typeof invoice.membershipId === "object"

                    ? getMembershipName(invoice.membershipId)

                    : invoice.membershipId || "—"}

                </td>



                <td>{formatMoney(invoice.total, invoice.currency)}</td>



                <td>

                  <Badge tone={invoice.status === "overdue" ? "warn" : ""}>

                    {invoice.status}

                  </Badge>

                </td>



                <td>{formatDate(invoice.createdAt)}</td>
                <td>{formatDate(invoice.dueAt)}</td>



                <td>

                  <div

                    style={{

                      display: "flex",

                      gap: "6px",

                      flexWrap: "wrap",

                    }}

                  >

                    <button

                      className="btn ghost"

                      onClick={() => openEdit(invoice)}

                    >

                      Update

                    </button>



                    {invoice.provider !== "xero" && (
                      <button className="btn ghost" onClick={() => openInvoicePdf({ accessToken, refreshSession }, invoice._id).catch((e) => setError(e.message))}>PDF</button>
                    )}
                    {["awaiting", "overdue", "draft"].includes(invoice.status) && invoice.provider !== "xero" && !xeroUrl(invoice) && (
                      <button className="btn ghost" disabled={Boolean(sendingXero)} onClick={() => sendToXero(invoice)}>
                        {sendingXero === invoice._id ? "Sending…" : "Send to Xero"}
                      </button>
                    )}
                    {["awaiting", "overdue"].includes(invoice.status) && (
                      <button
                        className="btn primary"
                        onClick={() => createOrCopyPaymentLink(invoice)}
                        disabled={Boolean(payingInvoiceId)}
                      >
                        {payingInvoiceId === invoice._id
                          ? "Creating link..."
                          : paymentLinks[invoice._id]
                            ? "Copy payment link"
                            : "Create payment link"}
                      </button>
                    )}

                    <button

                      className="btn ghost"

                      onClick={() => deleteInvoice(invoice)}

                    >

                      Delete

                    </button>

                  </div>

                </td>

              </tr>

            ))}

          </tbody>

        </table>



        {rows.length === 0 && (

          <Empty text={loading ? "Loading invoices..." : search.trim() || statusFilter ? "No invoices match this search." : "No invoices."} />
        )}

        {pageInfo.pages > 1 && (
          <div className="inv-pager">
            <button type="button" className="btn secondary" disabled={listPage <= 1 || loading} onClick={() => setListPage((p) => Math.max(1, p - 1))}>Previous</button>
            <span>Page {listPage} of {pageInfo.pages}</span>
            <button type="button" className="btn secondary" disabled={listPage >= pageInfo.pages || loading} onClick={() => setListPage((p) => p + 1)}>Next</button>
          </div>
        )}

      </section>



      {modal && (

        <Modal

          title={isEditing ? "Update invoice" : "Create invoice"}

          onClose={closeModal}

          actions={

            <>

              <button

                className="btn ghost"

                onClick={closeModal}

                disabled={saving}

              >

                Cancel

              </button>



              <button

                className="btn primary"

                onClick={saveInvoice}

                disabled={saving}

              >

                {saving

                  ? "Saving..."

                  : isEditing

                    ? "Update invoice"

                    : "Create invoice"}

              </button>

            </>

          }

        >

          {formError && <div className="notice error">{formError}</div>}



          <div className="form-grid">

            <label>

              Contact

              <select

                value={form.contactId}

                onChange={(e) => updateField("contactId", e.target.value)}

              >

                <option value="">Select contact</option>



                {contacts.map((contact) => (

                  <option key={contact._id} value={contact._id}>

                    {getContactName(contact)}

                    {contact.email ? ` · ${contact.email}` : ""}

                  </option>

                ))}

              </select>

            </label>



            <label>

              Company

              <select

                value={form.companyId}

                onChange={(e) => updateField("companyId", e.target.value)}

              >

                <option value="">Select company</option>



                {companies.map((company) => (

                  <option key={company._id} value={company._id}>

                    {getCompanyName(company)}

                  </option>

                ))}

              </select>

            </label>



            <label>

              Deal

              <select

                value={form.dealId}

                onChange={(e) => updateField("dealId", e.target.value)}

              >

                <option value="">Select deal</option>



                {deals.map((deal) => (

                  <option key={deal._id} value={deal._id}>

                    {getDealName(deal)}

                  </option>

                ))}

              </select>

            </label>



            <label>

              Membership

              <select

                value={form.membershipId}

                onChange={(e) => updateField("membershipId", e.target.value)}

              >

                <option value="">Select membership</option>



                {memberships.map((membership) => (

                  <option key={membership._id} value={membership._id}>

                    {getMembershipName(membership)}

                  </option>

                ))}

              </select>

            </label>

          </div>



          <div className="form-grid">

            <label>

              Invoice number

              <input

                value={form.invoiceNumber}

                onChange={(e) => updateField("invoiceNumber", e.target.value)}

                placeholder="INV-001"

              />

            </label>



            <label>

              Provider

              <select

                value={form.provider}

                onChange={(e) => updateField("provider", e.target.value)}

              >

                {PROVIDERS.map((provider) => (

                  <option key={provider} value={provider}>

                    {provider}

                  </option>

                ))}

              </select>

            </label>



            <label>

              External ID

              <input

                value={form.externalId}

                onChange={(e) => updateField("externalId", e.target.value)}

                placeholder="xero-invoice-id"

              />

            </label>



            <label>

              Currency

              <input

                value={form.currency}

                onChange={(e) => updateField("currency", e.target.value)}

                maxLength={3}

                placeholder="HKD"

              />

            </label>

          </div>



          <div className="form-grid">

            <label>

              Subtotal

              <input

                type="number"

                min="0"

                step="0.01"

                value={form.subtotal}

                onChange={(e) => updateField("subtotal", e.target.value)}

              />

            </label>



            <label>

              Tax

              <input

                type="number"

                min="0"

                step="0.01"

                value={form.tax}

                onChange={(e) => updateField("tax", e.target.value)}

              />

            </label>



            <label>

              Total

              <input

                type="number"

                min="0"

                step="0.01"

                value={form.total}

                onChange={(e) => updateField("total", e.target.value)}

              />

            </label>



            <label>

              Due date

              <input

                type="datetime-local"

                value={form.dueAt}

                onChange={(e) => updateField("dueAt", e.target.value)}

              />

            </label>

          </div>



          <div className="form-grid">

            <label>

              Status

              <select

                value={form.status}

                onChange={(e) => updateField("status", e.target.value)}

              >

                {INVOICE_STATUSES.filter((status) => status !== "paid").map((status) => (

                  <option key={status} value={status}>

                    {status}

                  </option>

                ))}

              {form.status === "paid" && (
                  <option value="paid" disabled>
                    paid (confirmed by payment webhook)
                  </option>
                )}
                </select>

            </label>



            <label>
              Xero account type
              <select value={form.revenueType} onChange={(e) => updateField("revenueType", e.target.value)}>
                <option value="">Automatic (from the membership or booking)</option>
                {REVENUE_TYPES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>

            <label>

              Source

              <input

                value={form.source}

                onChange={(e) => updateField("source", e.target.value)}

                placeholder="manual"

              />

            </label>



            <label

              style={{

                display: "flex",

                alignItems: "center",

                gap: "8px",

                marginTop: "24px",

              }}

            >

              <input

                type="checkbox"

                checked={form.recurring}

                onChange={(e) => updateField("recurring", e.target.checked)}

              />

              Recurring invoice

            </label>

          </div>



          <label>

            Description

            <textarea

              value={form.description}

              onChange={(e) => updateField("description", e.target.value)}

              placeholder="Invoice description"

              rows={4}

            />

          </label>

        </Modal>

      )}

    </Page>

  );

}
