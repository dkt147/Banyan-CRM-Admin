import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Page } from "./Dashboard";
import Modal from "../components/Modal";
import { DataState, Pager } from "../components/ListKit";
import { useAuth } from "../auth/AuthContext";
import { usePermissions } from "../utils/permissions";
import { recordHref } from "../utils/recordLinks";
import PromptReview from "../prompts/PromptReview";
import { CHANNEL_LABEL, KINDS, SETTING_LABELS, contactName, dueText, hkToday, kindLabel } from "../prompts/prompts";
import "../prompts/prompts.css";

// Suggested messages (client meeting 8 Dec). Every day Jojo sees the messages the CRM suggests
// (renewals, upgrades, 30-day inactivity, tour follow-ups, mail received…) and decides to edit,
// send as is, or ignore. Nothing is sent to customers without her.
//   GET  /prompts?status=&due=&kind=&page=&limit=  → { items, total, counts: { byKind, today, overdue } }
//   GET  /prompts/rules, PATCH /prompts/rules/:kind, POST /prompts/rules/run?dryRun=
//   POST /prompts/bulk { kind: "promotion", planIds, templateId, title }

const TABS = [
  ["review", "To review", { status: "open", due: "all" }],
  ["upcoming", "Coming up", { status: "open", due: "upcoming" }],
  ["sent", "Sent", { status: "sent" }],
  ["ignored", "Ignored", { status: "ignored" }],
];
const LIMIT = 50;
const when = (d) => (d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Hong_Kong" }) : "");

export default function SuggestedMessages() {
  const { request, user } = useAuth();
  const perms = usePermissions();
  const canWrite = perms.can("records.write");
  const isAdmin = user?.role === "admin";
  const [tab, setTab] = useState("review");
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ items: [], total: 0, counts: {}, loading: true, error: "", missing: false });
  const [open, setOpen] = useState(null);
  const [notice, setNotice] = useState("");
  const [showRules, setShowRules] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    const q = TABS.find(([k]) => k === tab)[2];
    try {
      const r = await request("/prompts", { query: { ...q, kind: kind || undefined, page, limit: LIMIT } });
      const d = r.data || {};
      setState({ items: d.items || [], total: d.total ?? (d.items || []).length, counts: d.counts || {}, loading: false, error: "", missing: false });
    } catch (e) {
      setState({ items: [], total: 0, counts: {}, loading: false, missing: e.status === 404, error: e.status === 404 ? "" : e.message || "Could not load the suggested messages." });
    }
  }, [request, tab, kind, page]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [tab, kind]);

  async function quickIgnore(p) {
    setBusyId(p._id);
    try { await request(`/prompts/${p._id}/ignore`, { method: "POST", body: {} }); setNotice(`Ignored: ${kindLabel(p.kind)} for ${contactName(p.contactId)}.`); await load(); }
    catch (e) { setNotice(e.message || "Could not ignore it."); }
    finally { setBusyId(""); }
  }
  async function reopen(p) {
    setBusyId(p._id);
    try { await request(`/prompts/${p._id}/reopen`, { method: "POST" }); setNotice("Moved back to the review list."); await load(); }
    catch (e) { setNotice(e.message || "Could not reopen it."); }
    finally { setBusyId(""); }
  }

  const byKind = state.counts.byKind || {};
  const kindsShown = useMemo(() => Object.keys({ ...byKind, ...(kind ? { [kind]: 0 } : {}) }), [byKind, kind]);
  const pages = Math.max(1, Math.ceil((state.total || 0) / LIMIT));
  const today = hkToday();

  return (
    <Page title="Suggested messages" kicker={`Review before anything is sent · ${new Date(`${today}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}`}
      actions={<>
        {canWrite && <button type="button" className="btn ghost" onClick={() => setBulk(true)}>Promotion to a group</button>}
        <button type="button" className={`btn ghost${showRules ? " active" : ""}`} onClick={() => setShowRules((v) => !v)}>{showRules ? "Hide rules" : "Rules"}</button>
      </>}>
      {state.missing ? (
        <div className="notice"><b>Suggested messages</b><span>This needs the latest server update (round 8 Dec). The list appears here as soon as it's live.</span></div>
      ) : <>
        <p className="lk-muted sm-intro">The CRM suggests a message when something happens (a renewal is due, someone could upgrade, a tour took place…). Nothing is sent until you open it and click Send. Ignore anything that doesn't fit; it won't come back.</p>
        {notice && <div className="notice"><b>Done</b><span>{notice}</span></div>}

        {showRules && <RulesPanel isAdmin={isAdmin} onRan={load} />}

        <section className="rp-toolbar">
          <div className="av-seg" role="tablist" aria-label="Messages">
            {TABS.map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>
                {l}{k === "review" && state.counts.today != null && tab === "review" ? ` (${state.total})` : ""}
              </button>
            ))}
          </div>
          {tab === "review" && state.counts.overdue > 0 && <span className="sm-overdue">{state.counts.overdue} overdue</span>}
        </section>

        {kindsShown.length > 0 && (
          <div className="lk-chips sm-kinds" role="group" aria-label="Type">
            <button type="button" className={`lk-chip${!kind ? " active" : ""}`} onClick={() => setKind("")}>All</button>
            {kindsShown.map((k) => (
              <button key={k} type="button" className={`lk-chip${kind === k ? " active" : ""}`} onClick={() => setKind(kind === k ? "" : k)}>
                {kindLabel(k)}{byKind[k] ? ` · ${byKind[k]}` : ""}
              </button>
            ))}
          </div>
        )}

        <section className="panel lk-table-wrap">
          <DataState loading={state.loading} error={state.error} onRetry={load} empty={!state.items.length}
            emptyText={tab === "review" ? "Nothing to review. You're all caught up." : tab === "upcoming" ? "Nothing scheduled for the coming days." : "Nothing here yet."}>
            <ul className="sm-list">
              {state.items.map((p) => {
                const c = p.contactId && typeof p.contactId === "object" ? p.contactId : null;
                const overdue = p.status === "open" && p.dueDate && p.dueDate < today;
                return (
                  <li key={p._id} className={`sm-item${overdue ? " is-overdue" : ""}`}>
                    <div className="sm-main">
                      <span className="sm-kind">{p.kindLabel || kindLabel(p.kind)}{KINDS[p.kind]?.group ? <small> · {KINDS[p.kind].group}</small> : null}</span>
                      <b>{c ? <Link to={recordHref.contact(c._id)}>{contactName(c)}</Link> : "Contact removed"}{c?.companyId?.name ? <small> · {c.companyId.name}</small> : null}</b>
                      <span className="sm-title">{p.title}</span>
                    </div>
                    <div className="sm-meta">
                      <span className={`sm-channel ch-${p.sentChannel || p.channel}`}>{CHANNEL_LABEL[p.sentChannel || p.channel] || "—"}{c?.preferredChannel && c.preferredChannel === (p.sentChannel || p.channel) ? " · preferred" : ""}</span>
                      <span className={overdue ? "sm-due is-overdue" : "sm-due"}>
                        {p.status === "sent" ? `Sent ${when(p.sentAt)}${p.sentBy?.name ? ` by ${p.sentBy.name}` : ""}`
                          : p.status === "ignored" ? `Ignored ${when(p.ignoredAt)}${p.ignoreReason ? `: ${p.ignoreReason}` : ""}`
                            : dueText(p.dueDate)}
                      </span>
                    </div>
                    <div className="sm-actions">
                      {p.status === "open" && canWrite && <>
                        <button type="button" className="btn ghost" disabled={busyId === p._id} onClick={() => quickIgnore(p)}>Ignore</button>
                        <button type="button" className="btn primary" onClick={() => setOpen(p)}>Review</button>
                      </>}
                      {p.status === "ignored" && canWrite && <button type="button" className="btn ghost" disabled={busyId === p._id} onClick={() => reopen(p)}>Review again</button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </DataState>
          {pages > 1 && <Pager page={page} pages={pages} total={state.total} onPage={setPage} loading={state.loading} />}
        </section>
      </>}

      {open && <PromptReview prompt={open} onClose={() => setOpen(null)}
        onDone={(what) => { setNotice(what === "send" ? `Sent to ${contactName(open.contactId)}. It's on their Emails or WhatsApp tab.` : what === "ignore" ? "Ignored." : "Draft saved."); setOpen(null); load(); }} />}
      {bulk && <BulkPromotion onClose={() => setBulk(false)} onCreated={(n, skipped) => { setBulk(false); setNotice(`${n} message${n === 1 ? "" : "s"} added to the review list${skipped ? ` (${skipped} already had one today)` : ""}.`); setTab("review"); setKind("promotion"); load(); }} />}
    </Page>
  );
}

/* ---------- Rules: which suggestions the CRM makes, with which template ---------- */
function RulesPanel({ isAdmin, onRan }) {
  const { request } = useAuth();
  const [state, setState] = useState({ rules: [], loading: true, error: "" });
  const [settings, setSettings] = useState(null);   // { expiryDays, automaticRenewalEmails }
  const [preview, setPreview] = useState(null);     // dry run: { kind: [{ contactName, title }] }
  const [templates, setTemplates] = useState([]);
  const [waTemplates, setWaTemplates] = useState([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await request("/prompts/rules");
      const d = r.data || {};
      setState({ rules: Array.isArray(d) ? d : d.rules || [], loading: false, error: "" });
      setSettings({ expiryDays: d.expiryDays ?? 14, automaticRenewalEmails: Boolean(d.automaticRenewalEmails) });
    }
    catch (e) { setState({ rules: [], loading: false, error: e.status === 404 ? "Rules need the latest server update." : e.message }); }
  }, [request]);
  useEffect(() => {
    load();
    request("/templates", { query: { limit: 200 } }).then((r) => setTemplates(r.data?.items || r.data || [])).catch(() => setTemplates([]));
    request("/integrations/whatsapp/status").then((r) => setWaTemplates((r.data?.templates || []).filter((t) => String(t.status).toUpperCase() === "APPROVED"))).catch(() => setWaTemplates([]));
  }, [load, request]);

  async function save(rule, patch) {
    setBusy(rule.kind); setMsg("");
    try {
      const r = await request(`/prompts/rules/${rule.kind}`, { method: "PATCH", body: patch });
      setState((s) => ({ ...s, rules: s.rules.map((x) => (x.kind === rule.kind ? { ...x, ...(r.data || patch) } : x)) }));
    } catch (e) { setMsg(e.message || "Not saved."); }
    finally { setBusy(""); }
  }
  async function saveSettings(patch) {
    setBusy("settings"); setMsg("");
    try { const r = await request("/prompts/settings", { method: "PATCH", body: patch }); setSettings(r.data || { ...settings, ...patch }); }
    catch (e) { setMsg(e.message || "Not saved."); }
    finally { setBusy(""); }
  }
  async function run(dryRun) {
    setBusy("run"); setMsg(""); setPreview(null);
    try {
      const r = await request("/prompts/rules/run", { method: "POST", query: { dryRun: dryRun ? "true" : undefined } });
      const created = r.data?.created || {};
      const total = Object.values(created).reduce((s, n) => s + Number(n || 0), 0);
      const parts = Object.entries(created).filter(([, n]) => n).map(([k, n]) => `${kindLabel(k)}: ${n}`).join(", ");
      setMsg(`${dryRun ? "Would add" : "Added"} ${total} message${total === 1 ? "" : "s"}${parts ? ` (${parts})` : ""}.`);
      if (dryRun && r.data?.wouldCreate) setPreview(r.data.wouldCreate);
      if (!dryRun) onRan?.();
    } catch (e) { setMsg(e.message || "Could not run the rules."); }
    finally { setBusy(""); }
  }

  return (
    <section className="panel sm-rules">
      <div className="sm-rules-head">
        <div><h3>Rules</h3><p className="lk-muted">The CRM checks these every morning (Hong Kong time) and adds suggestions to the list. Choose the template each one starts from; Jojo can still edit every message before it goes.</p></div>
        {isAdmin && <div className="actions">
          <button type="button" className="btn ghost" disabled={!!busy} onClick={() => run(true)}>{busy === "run" ? "Checking…" : "Preview today's run"}</button>
          <button type="button" className="btn ghost" disabled={!!busy} onClick={() => run(false)}>Run now</button>
        </div>}
      </div>
      {msg && <p className="lk-muted"><b>{msg}</b></p>}
      {preview && Object.values(preview).some((l) => l?.length) && (
        <ul className="sm-preview">
          {Object.entries(preview).flatMap(([k, list]) => (list || []).map((x) => <li key={x.dedupeKey || `${k}${x.contactId}`}><b>{kindLabel(k)}</b>: {x.contactName || "Contact"}{x.title ? ` · ${x.title}` : ""}</li>))}
        </ul>
      )}
      {settings && (
        <div className="sm-settings sm-global">
          <label>Unanswered suggestions expire after (days)
            <input type="number" min={1} max={365} defaultValue={settings.expiryDays} key={settings.expiryDays} disabled={!isAdmin || busy === "settings"}
              onBlur={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n !== settings.expiryDays) saveSettings({ expiryDays: n }); }} />
          </label>
          <label className="sm-inline">
            <input type="checkbox" checked={settings.automaticRenewalEmails} disabled={!isAdmin || busy === "settings"}
              onChange={(e) => { if (!e.target.checked || window.confirm("Turn the automatic Virtual Office renewal emails back on? They are sent 60 and 30 days before the end date without review.")) saveSettings({ automaticRenewalEmails: e.target.checked }); }} />
            Also send the old automatic Virtual Office renewal emails (60 and 30 days, no review)
          </label>
        </div>
      )}
      <DataState loading={state.loading} error={state.error} onRetry={load} empty={!state.rules.length} emptyText="No rules yet.">
        <table className="lk-table sm-rules-table">
          <thead><tr><th>On</th><th>Suggestion</th><th>Settings</th><th>Email template</th><th>WhatsApp template</th></tr></thead>
          <tbody>
            {state.rules.map((rule) => (
              <tr key={rule.kind} className={rule.enabled ? "" : "lk-muted"}>
                <td>{rule.automatic === false ? <small className="lk-muted" title="Created by a button (e.g. Mail received), not by the daily check">Manual</small>
                  : <input type="checkbox" aria-label={`${kindLabel(rule.kind)} on`} checked={!!rule.enabled} disabled={!isAdmin || busy === rule.kind} onChange={(e) => save(rule, { enabled: e.target.checked })} />}</td>
                <td><b>{rule.label || kindLabel(rule.kind)}</b>{rule.description && <small className="sm-rule-desc">{rule.description}</small>}</td>
                <td><RuleSettings rule={rule} disabled={!isAdmin || busy === rule.kind} onSave={(settings) => save(rule, { settings })} /></td>
                <td>
                  <select value={rule.templateId || ""} disabled={!isAdmin || busy === rule.kind} onChange={(e) => save(rule, { templateId: e.target.value || null })} aria-label="Email template">
                    <option value="">Default for this type</option>
                    {templates.filter((t) => t.isActive !== false).map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                  </select>
                </td>
                <td>
                  <select value={rule.whatsappTemplateName || ""} disabled={!isAdmin || busy === rule.kind} onChange={(e) => save(rule, { whatsappTemplateName: e.target.value || null })} aria-label="WhatsApp template">
                    <option value="">{waTemplates.length ? "None (free text)" : "WhatsApp not connected"}</option>
                    {waTemplates.map((t) => <option key={`${t.name}|${t.language}`} value={t.name}>{t.name} ({t.language})</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataState>
      {!isAdmin && <p className="lk-muted">Only admins can change the rules.</p>}
    </section>
  );
}

function RuleSettings({ rule, disabled, onSave }) {
  const entries = Object.entries(rule.settings || {});
  const [draft, setDraft] = useState(rule.settings || {});
  useEffect(() => { setDraft(rule.settings || {}); }, [rule.settings]);
  if (!entries.length) return <span className="lk-muted">—</span>;
  const changed = JSON.stringify(draft) !== JSON.stringify(rule.settings || {});
  return (
    <div className="sm-settings">
      {entries.map(([k, v]) => (
        <label key={k}>{SETTING_LABELS[k] || k}
          <input value={draft[k] ?? ""} disabled={disabled} size={typeof v === "number" ? 4 : 12} inputMode={typeof v === "number" ? "numeric" : undefined}
            onChange={(e) => setDraft((d) => ({ ...d, [k]: typeof v === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value }))} />
        </label>
      ))}
      {changed && <button type="button" className="btn ghost" disabled={disabled} onClick={() => onSave(draft)}>Save</button>}
    </div>
  );
}

/* ---------- Promotion to a group (e.g. VO tiers 1 and 2: upgrade, new company, refer a friend) ---------- */
function BulkPromotion({ onClose, onCreated }) {
  const { request } = useAuth();
  const [plans, setPlans] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [planIds, setPlanIds] = useState([]);
  const [templateId, setTemplateId] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    request("/membership-plans", { query: { limit: 200 } }).then((r) => setPlans((r.data?.items || r.data || []).filter((p) => p.isActive !== false))).catch(() => setPlans([]));
    request("/templates", { query: { limit: 200 } }).then((r) => setTemplates((r.data?.items || r.data || []).filter((t) => t.isActive !== false))).catch(() => setTemplates([]));
  }, [request]);

  async function create() {
    setError("");
    if (!planIds.length) { setError("Choose at least one plan."); return; }
    if (!templateId) { setError("Choose the email template the messages start from."); return; }
    setBusy(true);
    try {
      const r = await request("/prompts/bulk", { method: "POST", body: { kind: "promotion", planIds, templateId, title: title.trim() || undefined } });
      onCreated(Number(r.data?.created || 0), Number(r.data?.skipped || 0));
    } catch (e) {
      const code = e.payload?.code || e.payload?.error?.code;
      setError(code === "BULK_TOO_LARGE" ? `That matches ${e.payload?.matched || e.payload?.details?.matched || "more than 500"} people; the limit is 500 at a time. Choose fewer plans.` : e.status === 404 ? "This needs the latest server update." : e.message || "Not created.");
    }
    finally { setBusy(false); }
  }
  const toggle = (id) => setPlanIds((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  return (
    <Modal title="Promotion to a group" onClose={onClose}
      actions={<><button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="btn primary" onClick={create} disabled={busy}>{busy ? "Adding…" : "Add to the review list"}</button></>}>
      <div className="form-grid">
        <p className="lk-muted form-span-2">Adds one suggested message for each active member on the chosen plans. Nothing is sent yet: you review them in the list, like the others. Example: Virtual Office tiers 1 and 2, inviting them to upgrade, register a new company or refer someone.</p>
        <fieldset className="form-span-2 sm-plan-pick">
          <legend>Plans</legend>
          {plans.map((p) => <label key={p._id}><input type="checkbox" checked={planIds.includes(p._id)} onChange={() => toggle(p._id)} /> {p.name}</label>)}
          {!plans.length && <span className="lk-muted">Loading plans…</span>}
        </fieldset>
        <label className="form-span-2">Email template
          <select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
            <option value="">Choose…</option>
            {templates.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
          </select>
        </label>
        <label className="form-span-2">Short reason shown in the list (optional)
          <input value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. December upgrade offer" />
        </label>
        {error && <div className="notice error form-span-2"><b>Promotion</b><span>{error}</span></div>}
      </div>
    </Modal>
  );
}
