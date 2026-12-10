import React, { useEffect, useState } from "react";
import { Page, Empty } from "./Dashboard";
import Badge from "../components/Badge";
import Modal from "../components/Modal";
import { useAuth } from "../auth/AuthContext";
import FlodeskStatus from "../components/FlodeskStatus";
import XeroSettingsCard from "../xero/XeroSettingsCard";
import { EventbriteStatus, GmailDeliveryCheck, WhatsAppStatus } from "../components/IntegrationStatusCards";
import { GOOGLE_POPUP_HINT, clearGoogleOAuthParams, listenForGoogleOAuth, openGoogleOAuth, readGoogleOAuthReturn } from "../utils/googleOAuth";
const providers = [
  "gmail",
  "whatsapp",
  "google_calendar",
  "xero",
  "stripe",
  "docusign",
  "wordpress",
  "access_control",
];
export default function Integrations() {
  const { request } = useAuth();
  const [rows, setRows] = useState([]),
    [modal, setModal] = useState(false),
    [form, setForm] = useState({
      provider: "gmail",
      status: "pending",
      accountName: "",
      externalAccountId: "",
      config: {},
    }),
    [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [connectingXero, setConnectingXero] = useState(false);
  async function load() {
    try {
      const r = await request("/integrations", { query: { limit: 100 } });
      setRows(r.data?.items || []);
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
    // Only reached when the whole tab went to Google (popup blocked); the popup case is
    // handled in main.jsx before the CRM renders.
    const result = readGoogleOAuthReturn();
    if (result) {
      if (result.success) setNotice(result.message);
      else setError(result.message);
      clearGoogleOAuthParams();
    }
  }, []);
  useEffect(() => listenForGoogleOAuth((result) => {
    setConnectingGoogle(false);
    if (result.success) {
      setError("");
      setNotice(result.message || "Google Workspace and Calendar connected.");
      load();
    } else {
      setError(result.message || "Google authorization was not completed.");
    }
  }, () => load()), []);
  async function connectGoogle() {
    setConnectingGoogle(true);
    setError("");
    setNotice("");
    try {
      const r = await openGoogleOAuth(request);
      setConnectingGoogle(false);
      if (r.inPopup) setNotice(GOOGLE_POPUP_HINT);
    } catch (e) {
      setConnectingGoogle(false);
      setError(e.message || "Could not start Google authorization.");
    }
  }
  // Xero (report 27 Nov: invoices couldn't sync because there was no way to connect Xero).
  // GET /integrations/xero/connect → { authorizationUrl }. Xero's own page then says whether it worked;
  // this page re-checks when the person comes back to it.
  async function connectXero() {
    const popup = window.open("about:blank", "banyan-xero-oauth", "popup,width=620,height=760,resizable=yes,scrollbars=yes");
    setConnectingXero(true); setError(""); setNotice("");
    try {
      const r = await request("/integrations/xero/connect");
      const url = r.data?.authorizationUrl;
      if (!url) throw new Error("The server did not return a Xero sign-in link.");
      if (popup && !popup.closed) {
        popup.location.href = url;
        setNotice("Xero sign-in opened in a new window. Sign in with the Xero account that owns Banyan's books and choose the organisation. When it says connected, close that window.");
        const onFocus = () => { if (popup.closed) { window.removeEventListener("focus", onFocus); load(); } };
        window.addEventListener("focus", onFocus);
      } else {
        window.location.assign(url);
      }
    } catch (e) {
      if (popup && !popup.closed) popup.close();
      setError(e.status === 404 ? "Connecting Xero needs the latest server update." : /XERO_CLIENT/.test(e.message || "") ? "Xero isn't set up on the server yet. Your developer needs to add the Xero app details first; then this button will work." : e.message || "Could not start the Xero sign-in.");
    } finally { setConnectingXero(false); }
  }
  function open(i) {
    setForm(
      i
        ? { ...form, ...i, config: i.config || {} }
        : {
            provider: "gmail",
            status: "pending",
            accountName: "",
            externalAccountId: "",
            config: {},
          },
    );
    setModal(i || "new");
  }
  async function save() {
    try {
      const body = {
        provider: form.provider,
        status: form.status,
        accountName: form.accountName,
        externalAccountId: form.externalAccountId,
        config: form.config || {},
      };
      await request(
        modal && modal._id ? `/integrations/${modal._id}` : "/integrations",
        { method: modal && modal._id ? "PATCH" : "POST", body },
      );
      setModal(false);
      load();
    } catch (e) {
      setError(e.message);
    }
  }
  async function remove(id) {
    if (!confirm("Delete integration record?")) return;
    try {
      await request(`/integrations/${id}`, { method: "DELETE" });
      load();
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <Page
      title="Integrations"
      kicker="Provider connection records"
      actions={
        <>
          <button className="btn ghost" onClick={connectGoogle} disabled={connectingGoogle}>
            {connectingGoogle ? "Opening Google…" : "Connect Google Workspace + Calendar"}
          </button>
          <button className="btn ghost" onClick={connectXero} disabled={connectingXero}>
            {connectingXero ? "Opening Xero…" : rows.some((i) => i.provider === "xero" && i.status === "connected") ? "Reconnect Xero" : "Connect Xero"}
          </button>
          <button className="btn primary" onClick={() => open()}>
            Add connection
          </button>
        </>
      }
    >
      {error && <div className="notice error">{error}</div>}
      {notice && <div className="notice"><b>Google</b><span>{notice}</span></div>}
      <FlodeskStatus />
      <WhatsAppStatus />
      <GmailDeliveryCheck />
      <EventbriteStatus />
      <XeroSettingsCard />
      <section className="panel table-wrap">
        <table>
          <thead>
            <tr>
              <th>Provider</th>
              <th>Account</th>
              <th>Status</th>
              <th>Last sync</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i._id}>
                <td>
                  <b>{i.provider}</b>
                </td>
                <td>{i.accountName || i.externalAccountId || "—"}</td>
                <td>
                  <Badge tone={i.status === "connected" ? "" : "warn"}>
                    {i.status}
                  </Badge>
                </td>
                <td>
                  {i.lastSyncedAt
                    ? new Date(i.lastSyncedAt).toLocaleString()
                    : "Never"}
                </td>
                <td>
                  <button className="btn ghost" onClick={() => open(i)}>
                    Edit
                  </button>{" "}
                  <button className="btn ghost" onClick={() => remove(i._id)}>
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <Empty text="No integrations configured." />}
      </section>
      {modal && (
        <Modal
          title={modal._id ? "Edit integration" : "Add integration"}
          onClose={() => setModal(false)}
          actions={
            <>
              <button className="btn ghost" onClick={() => setModal(false)}>
                Cancel
              </button>
              <button className="btn primary" onClick={save}>
                Save
              </button>
            </>
          }
        >
          <div className="form-grid">
            <label>
              Provider
              <select
                value={form.provider}
                onChange={(e) => setForm({ ...form, provider: e.target.value })}
              >
                {providers.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {["connected", "disconnected", "error", "pending"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Account name
              <input
                value={form.accountName || ""}
                onChange={(e) =>
                  setForm({ ...form, accountName: e.target.value })
                }
              />
            </label>
            <label>
              External account ID
              <input
                value={form.externalAccountId || ""}
                onChange={(e) =>
                  setForm({ ...form, externalAccountId: e.target.value })
                }
              />
            </label>
          </div>
          <p className="muted">
            Connect Google Workspace and Google Calendar with the button at the top. This record editor is for administration only; it does not authorize a provider or replace OAuth consent.
          </p>
        </Modal>
      )}
    </Page>
  );
}
