import React, { useEffect, useState } from "react";
import Modal from "./Modal";
import { useAuth } from "../auth/AuthContext";
import { invalidateLookups, personLabel, useLookups } from "../utils/useLookups";
import { parseMoney, moneyInputProps } from "../utils/money";
import { LEAD_SOURCES, leadSourceLabel } from "../utils/leadSources";
import { NewContactFields, blankContact, createContact } from "./NewContactModal";
import ContactSearchSelect from "./ContactSearchSelect";

// "New deal" from the dashboard, a contact or company page, and the Deals list. POST /deals.
//   contact  – fixed contact (contact page)
//   contacts – contacts to choose from (company page: the company's people)
//   company  – company to link the deal to
// 15 Dec (client scenarios): a new contact can be created right here; the lead source defaults to
// the contact's source; walk-in passes are in the product list, with their usual prices.
export const PRODUCT_GROUPS = [
  ["Memberships", [["membership", "Coworking membership"], ["private_office", "Private office"], ["virtual_office", "Virtual office"]]],
  ["Passes", [["half_day_pass", "Half day pass"], ["day_pass", "Day pass"], ["day_pass_package", "Day pass package (10 days)"], ["hour_pass", "Hour pass"]]],
  ["Rooms and events", [["meeting_room", "Meeting room"], ["venue_hire", "Venue hire"], ["event_space", "Event space"], ["podcast", "Podcast studio"]]],
  ["Other", [["other", "Other"]]],
];
export const PRODUCT_TYPES = PRODUCT_GROUPS.flatMap(([, items]) => items);
// Website prices (WP Admin → Website forms → passes). Only used to prefill an empty value.
const PRODUCT_PRICES = { half_day_pass: 150, day_pass: 250, day_pass_package: 2188 };
// The product that fits each pipeline, chosen when the pipeline changes.
const PIPELINE_PRODUCT = { membership: "membership", "private-office": "private_office", "virtual-office": "virtual_office", transactional: "day_pass", "venue-hire": "venue_hire" };
// 23 Dec: the product picks its pipeline (passes, meeting rooms and podcast → Transactional).
export const PRODUCT_PIPELINE = {
  membership: "membership", private_office: "private-office", virtual_office: "virtual-office",
  half_day_pass: "transactional", day_pass: "transactional", day_pass_package: "transactional", hour_pass: "transactional",
  meeting_room: "transactional", podcast: "transactional", venue_hire: "venue-hire", event_space: "venue-hire",
};
// Kept for older imports.
export const DEAL_SOURCES = LEAD_SOURCES;

export default function NewDealModal({ contact = null, contacts = null, company = null, pipelineId: initialPipelineId = "", onClose, onCreated }) {
  const { request } = useAuth();
  const lookups = useLookups(["pipelines"]);
  const pipelines = lookups.pipelines || [];
  const [extraContacts, setExtraContacts] = useState([]); // created here, kept if the deal then failed
  // Company page: choose from its people (a short list). Elsewhere: type to search all contacts.
  const contactOptions = contact ? [contact] : contacts ? [...extraContacts, ...contacts] : [];
  const [searched, setSearched] = useState(null);
  const canAddContact = !contact;
  const [v, setV] = useState({
    title: "", contactId: contact?._id || contacts?.[0]?._id || "", pipelineId: initialPipelineId || "", stageId: "",
    value: "", productType: "membership", source: "", expectedCloseDate: "",
  });
  const [addingContact, setAddingContact] = useState(false);
  const [newContact, setNewContact] = useState({ ...blankContact });
  const [stages, setStages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Default pipeline: Membership if there is one, otherwise the first.
  useEffect(() => {
    if (v.pipelineId || !pipelines.length) return;
    const p = pipelines.find((x) => x.key === "membership") || pipelines[0];
    setV((x) => ({ ...x, pipelineId: p._id }));
  }, [pipelines, v.pipelineId]);
  useEffect(() => {
    if (!v.pipelineId) return;
    let alive = true;
    request(`/pipelines/${v.pipelineId}/stages`, { query: { isActive: true, sort: "sortOrder", order: "asc" } })
      .then((r) => {
        if (!alive) return;
        const rows = (r.data?.items || r.data || []).filter((s) => s.isActive !== false);
        setStages(Array.isArray(rows) ? rows : []);
        setV((x) => ({ ...x, stageId: rows.some?.((s) => s._id === x.stageId) ? x.stageId : rows[0]?._id || "" }));
      })
      .catch((e) => alive && setError(e.message || "Could not load the stages."));
    return () => { alive = false; };
  }, [v.pipelineId, request]);
  useEffect(() => { if (contacts && !v.contactId && contactOptions[0]) setV((x) => ({ ...x, contactId: contactOptions[0]._id })); }, [contacts, contactOptions, v.contactId]);

  const stageId = stages.some((s) => s._id === v.stageId) ? v.stageId : stages[0]?._id || "";
  const picked = contact || contacts ? contactOptions.find((c) => c._id === v.contactId) : searched;
  // The deal's lead source follows the chosen contact unless staff pick one.
  const contactSource = addingContact ? newContact.source : picked?.source || "";

  function pickPipeline(id) {
    const key = pipelines.find((p) => p._id === id)?.key;
    const productType = PIPELINE_PRODUCT[key] || v.productType;
    setV({ ...v, pipelineId: id, stageId: "", productType, value: v.value || (PRODUCT_PRICES[productType] ? String(PRODUCT_PRICES[productType]) : "") });
  }
  function pickProduct(productType) {
    const prev = PRODUCT_PRICES[v.productType];
    const keepValue = v.value && !(prev && parseMoney(v.value) === prev);
    const match = pipelines.find((p) => p.key === PRODUCT_PIPELINE[productType]);
    const pipelineId = match && match._id !== v.pipelineId ? match._id : v.pipelineId;
    setV({ ...v, productType, pipelineId, stageId: pipelineId === v.pipelineId ? v.stageId : "", value: keepValue ? v.value : PRODUCT_PRICES[productType] ? String(PRODUCT_PRICES[productType]) : v.value && !prev ? v.value : "" });
  }

  async function submit(e) {
    e.preventDefault();
    if (!v.title.trim()) { setError("Give the deal a title, e.g. “Half day pass – walk-in”."); return; }
    if (!addingContact && !(contact || contacts ? v.contactId : searched?._id)) { setError(company ? "Add a contact to this company first: every deal needs a contact." : "Choose a contact, or create a new one."); return; }
    if (!v.pipelineId || !stageId) { setError("Choose a pipeline and stage."); return; }
    const value = String(v.value).trim() === "" ? 0 : parseMoney(v.value);
    if (!Number.isFinite(value) || value < 0) { setError("Value must be 0 or more."); return; }
    setBusy(true); setError("");
    let made = null;
    try {
      let contactId = contact || contacts ? v.contactId : searched?._id, chosen = picked;
      if (addingContact) {
        made = await createContact(request, { ...newContact, companyId: company?._id || "" });
        contactId = made._id; chosen = made;
      }
      const body = { title: v.title.trim(), contactId, pipelineId: v.pipelineId, stageId, value, productType: v.productType };
      const companyId = company?._id || (chosen?.companyId && typeof chosen.companyId === "object" ? chosen.companyId._id : chosen?.companyId);
      if (companyId) body.companyId = companyId;
      const source = v.source || contactSource;
      if (source) body.source = source;
      if (v.expectedCloseDate) body.expectedCloseDate = new Date(`${v.expectedCloseDate}T12:00:00+08:00`).toISOString();
      const r = await request("/deals", { method: "POST", body });
      invalidateLookups("deals");
      onCreated(r.data);
    } catch (err) {
      // The contact was created but the deal wasn't: keep it selected so a retry doesn't make a duplicate.
      if (made) { setAddingContact(false); setV((x) => ({ ...x, contactId: made._id })); setExtraContacts((x) => [made, ...x]); setSearched(made); }
      setError(made ? `${personLabel(made)} was added as a contact, but the deal wasn't created: ${err.message}` : err.message || "The deal could not be created.");
      setBusy(false);
    }
  }

  return (
    <Modal title="New deal" onClose={onClose} actions={<>
      <button type="submit" form="new-deal-form" className="btn primary" disabled={busy}>{busy ? "Creating…" : addingContact ? "Create contact and deal" : "Create deal"}</button>
      <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
    </>}>
      <form id="new-deal-form" className="form-grid" onSubmit={submit}>
        <label className="form-span-2">Title<input autoFocus value={v.title} maxLength={200} disabled={busy} placeholder="e.g. Half day pass – walk-in" onChange={(e) => setV({ ...v, title: e.target.value })} /></label>
        {addingContact ? (
          <fieldset className="form-span-2 nd-contact">
            <legend>New contact <button type="button" className="btn-link" disabled={busy} onClick={() => setAddingContact(false)}>Choose an existing contact instead</button></legend>
            <div className="form-grid">
              <NewContactFields form={newContact} setForm={setNewContact} busy={busy} />
            </div>
          </fieldset>
        ) : <>
          <label>Contact
            {contact ? <input value={personLabel(contact)} disabled readOnly />
              : contacts ? <select value={v.contactId} disabled={busy} onChange={(e) => setV({ ...v, contactId: e.target.value })}>
                {!contactOptions.length && <option value="">No contacts</option>}
                {[...contactOptions].sort((a, b) => personLabel(a).localeCompare(personLabel(b))).map((c) => <option key={c._id} value={c._id}>{personLabel(c)}</option>)}
              </select>
              : <ContactSearchSelect value={searched} onChange={setSearched} disabled={busy} />}
            {canAddContact && <button type="button" className="btn-link nd-add-contact" disabled={busy} onClick={() => setAddingContact(true)}>+ New contact</button>}
          </label>
          <label>Company<input value={company?.name || (picked?.companyId && typeof picked.companyId === "object" ? picked.companyId.name : "") || "From the contact"} disabled readOnly /></label>
        </>}
        <label>Product
          <select value={v.productType} disabled={busy} onChange={(e) => pickProduct(e.target.value)}>
            {PRODUCT_GROUPS.map(([group, items]) => <optgroup key={group} label={group}>{items.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</optgroup>)}
          </select>
        </label>
        <label>Pipeline
          <select value={v.pipelineId} disabled={busy} onChange={(e) => pickPipeline(e.target.value)}>
            {pipelines.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
          </select>
        </label>
        <label>Stage
          <select value={stageId} disabled={busy} onChange={(e) => setV({ ...v, stageId: e.target.value })}>
            {!stages.length && <option value="">Loading…</option>}
            {stages.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
          </select>
        </label>
        <label>Value (HK$)<input {...moneyInputProps} value={v.value} disabled={busy} placeholder="0" onChange={(e) => setV({ ...v, value: e.target.value })} /></label>
        <label>Lead source
          <select value={v.source} disabled={busy} onChange={(e) => setV({ ...v, source: e.target.value })}>
            <option value="">{contactSource ? `Same as the contact (${leadSourceLabel(contactSource)})` : "Not set"}</option>
            {LEAD_SOURCES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label>Expected close<input type="date" value={v.expectedCloseDate} disabled={busy} onChange={(e) => setV({ ...v, expectedCloseDate: e.target.value })} /></label>
        {error && <p className="lk-warn-text form-span-2">{error}</p>}
      </form>
    </Modal>
  );
}
