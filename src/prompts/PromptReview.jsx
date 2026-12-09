import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Modal from "../components/Modal";
import { useAuth } from "../auth/AuthContext";
import { recordHref } from "../utils/recordLinks";
import { CHANNEL_LABEL, contactName, dueText, kindLabel, sendError } from "./prompts";

// Review one suggested message: pick the channel, edit the draft, then Send, Save or Ignore.
//   PATCH /prompts/:id        { channel, subject, body, whatsapp }
//   POST  /prompts/:id/send   (same body: saved, then sent)
//   POST  /prompts/:id/ignore { reason }
// WhatsApp (Meta rule): a business can only start a conversation with an approved template;
// free text works only within 24 hours of the customer's last message.

const isHtml = (s) => /<\/?(p|div|table|br|span|a|h\d|ul|li|img)\b/i.test(String(s || ""));

export default function PromptReview({ prompt, onClose, onDone }) {
  const { request } = useAuth();
  const c = prompt.contactId && typeof prompt.contactId === "object" ? prompt.contactId : null;
  const [channel, setChannel] = useState(prompt.channel || (c?.email ? "email" : "whatsapp"));
  const [subject, setSubject] = useState(prompt.subject || "");
  const [body, setBody] = useState(prompt.body || "");
  const [waMode, setWaMode] = useState(prompt.whatsapp?.templateName ? "template" : "text");
  const [waText, setWaText] = useState(prompt.whatsapp?.text || "");
  const [tpl, setTpl] = useState(prompt.whatsapp?.templateName ? `${prompt.whatsapp.templateName}|${prompt.whatsapp.language || ""}` : "");
  const [params, setParams] = useState(prompt.whatsapp?.params || []);
  const [wa, setWa] = useState({ loading: true, templates: [], configured: null });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [ignoring, setIgnoring] = useState(false);
  const [reason, setReason] = useState("");

  useEffect(() => {
    let alive = true;
    request("/integrations/whatsapp/status")
      .then((r) => alive && setWa({ loading: false, configured: r.data?.configured !== false, templates: (r.data?.templates || []).filter((t) => String(t.status).toUpperCase() === "APPROVED") }))
      .catch(() => alive && setWa({ loading: false, templates: [], configured: false }));
    return () => { alive = false; };
  }, [request]);

  const chosen = useMemo(() => wa.templates.find((t) => `${t.name}|${t.language}` === tpl || (tpl.endsWith("|") && t.name === tpl.slice(0, -1))) || null, [wa.templates, tpl]);
  useEffect(() => {
    if (!chosen) return;
    setParams((old) => Array.from({ length: chosen.paramCount || 0 }, (_, i) => old[i] ?? (i === 0 ? c?.firstName || "" : "")));
  }, [chosen]); // eslint-disable-line react-hooks/exhaustive-deps

  const hasEmail = Boolean(c?.email);
  const hasWa = Boolean(c?.whatsapp || c?.phone);
  const preview = chosen ? String(chosen.body || "").replace(/\{\{(\d+)\}\}/g, (m, n) => params[Number(n) - 1] || m) : "";

  function draft() {
    return {
      channel,
      subject,
      body,
      whatsapp: waMode === "template" && chosen
        ? { templateName: chosen.name, language: chosen.language, params: params.map((p) => String(p).trim()) }
        : { text: waText },
    };
  }
  function check() {
    if (channel === "email") {
      if (!hasEmail) return "This contact has no email address.";
      if (!subject.trim()) return "Add a subject.";
      if (!body.trim()) return "Write the message.";
    } else {
      if (!hasWa) return "This contact has no WhatsApp or phone number.";
      if (waMode === "template" && !chosen) return "Choose a WhatsApp template.";
      if (waMode === "template" && params.some((p) => !String(p).trim())) return "Fill in every blank in the template.";
      if (waMode === "text" && !waText.trim()) return "Write the message.";
    }
    return "";
  }

  async function run(kind) {
    setError("");
    if (kind === "send") { const msg = check(); if (msg) { setError(msg); return; } }
    setBusy(kind);
    try {
      if (kind === "save") await request(`/prompts/${prompt._id}`, { method: "PATCH", body: draft() });
      if (kind === "send") await request(`/prompts/${prompt._id}/send`, { method: "POST", body: draft() });
      if (kind === "ignore") await request(`/prompts/${prompt._id}/ignore`, { method: "POST", body: { reason: reason.trim() || undefined } });
      onDone?.(kind);
    } catch (e) {
      setError(kind === "send" ? sendError(e) : e.message || "That didn't work.");
      if (e?.payload?.code === "WHATSAPP_WINDOW_CLOSED" && wa.templates.length) setWaMode("template");
    } finally { setBusy(""); }
  }

  const why = prompt.data && typeof prompt.data === "object" ? Object.entries(prompt.data).filter(([, v]) => v != null && typeof v !== "object") : [];
  const preferred = c?.preferredChannel;

  return (
    <Modal title={`${kindLabel(prompt.kind)}: ${contactName(c)}`} onClose={onClose} className="sm-modal"
      actions={ignoring ? <>
        <button type="button" className="btn ghost" onClick={() => setIgnoring(false)} disabled={!!busy}>Back</button>
        <button type="button" className="btn primary" onClick={() => run("ignore")} disabled={!!busy}>{busy === "ignore" ? "Ignoring…" : "Ignore this message"}</button>
      </> : <>
        <button type="button" className="btn ghost" onClick={() => setIgnoring(true)} disabled={!!busy}>Ignore</button>
        <button type="button" className="btn ghost" onClick={() => run("save")} disabled={!!busy}>{busy === "save" ? "Saving…" : "Save draft"}</button>
        <button type="button" className="btn primary" onClick={() => run("send")} disabled={!!busy || (channel === "whatsapp" && wa.configured === false)}>
          {busy === "send" ? "Sending…" : `Send by ${CHANNEL_LABEL[channel]}`}
        </button>
      </>}>
      <div className="form-grid sm-review">
        <div className="sm-why form-span-2">
          <b>{prompt.title || kindLabel(prompt.kind)}</b>
          <span>
            {c && <Link to={recordHref.contact(c._id)}>{contactName(c)}</Link>}
            {c?.companyId?.name ? ` · ${c.companyId.name}` : ""} · {dueText(prompt.dueDate)}
          </span>
          {why.length > 0 && <small>{why.map(([k, v]) => `${k.replace(/([A-Z])/g, " $1").toLowerCase()}: ${v}`).join(" · ")}</small>}
        </div>

        {ignoring ? (
          <label className="form-span-2">Why ignore it? (optional, helps us tune the suggestions)
            <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Already spoke to them at the front desk" autoFocus />
          </label>
        ) : <>
          <div className="form-span-2">
            <div className="rt-filters" role="group" aria-label="Send by">
              {["email", "whatsapp"].map((ch) => (
                <button key={ch} type="button" className={channel === ch ? "active" : ""} aria-pressed={channel === ch} onClick={() => setChannel(ch)}
                  disabled={ch === "email" ? !hasEmail : !hasWa}>
                  {CHANNEL_LABEL[ch]}{preferred === ch ? " (preferred)" : ""}
                </button>
              ))}
            </div>
            <small className="lk-muted">
              {preferred ? `${contactName(c)} prefers ${CHANNEL_LABEL[preferred]}.` : "No preferred channel recorded on the contact."}
              {channel === "email" && c?.email ? ` To ${c.email}.` : ""}
              {channel === "whatsapp" && (c?.whatsapp || c?.phone) ? ` To ${c.whatsapp || c.phone}.` : ""}
            </small>
          </div>

          {channel === "email" ? <>
            <label className="form-span-2">Subject
              <input value={subject} maxLength={998} onChange={(e) => setSubject(e.target.value)} />
            </label>
            <label className="form-span-2">Message
              <textarea rows={isHtml(body) ? 14 : 10} value={body} onChange={(e) => setBody(e.target.value)} className={isHtml(body) ? "sm-html" : ""} />
            </label>
            {isHtml(body) && <p className="lk-muted form-span-2">This draft comes from an HTML template. Edit the text between the tags carefully.</p>}
          </> : <>
            {wa.configured === false && <div className="notice error form-span-2"><b>Not connected</b><span>WhatsApp Business isn't connected on the server yet, so this can't be sent by WhatsApp. Send by email, or wait for the connection.</span></div>}
            {wa.templates.length > 0 && (
              <div className="rt-filters form-span-2" role="group" aria-label="WhatsApp message type">
                <button type="button" className={waMode === "template" ? "active" : ""} aria-pressed={waMode === "template"} onClick={() => setWaMode("template")}>Template</button>
                <button type="button" className={waMode === "text" ? "active" : ""} aria-pressed={waMode === "text"} onClick={() => setWaMode("text")}>Free text</button>
              </div>
            )}
            {waMode === "template" ? <>
              <label className="form-span-2">WhatsApp template
                <select value={chosen ? `${chosen.name}|${chosen.language}` : ""} onChange={(e) => setTpl(e.target.value)}>
                  <option value="">Choose…</option>
                  {wa.templates.map((t) => <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{t.name} ({t.language})</option>)}
                </select>
              </label>
              {params.map((p, i) => (
                <label key={i}>{`Blank {{${i + 1}}}`}
                  <input value={p} onChange={(e) => setParams((list) => list.map((x, j) => (j === i ? e.target.value : x)))} />
                </label>
              ))}
              {chosen && <blockquote className="wa-preview form-span-2">{preview}</blockquote>}
            </> : <>
              <label className="form-span-2">Message
                <textarea rows={8} maxLength={4096} value={waText} onChange={(e) => setWaText(e.target.value)} />
              </label>
              <p className="lk-muted form-span-2">Free text only reaches people who messaged Banyan in the last 24 hours. Otherwise use an approved template.</p>
            </>}
          </>}
        </>}
        {error && <div className="notice error form-span-2"><b>Not sent</b><span>{error}</span></div>}
      </div>
    </Modal>
  );
}
