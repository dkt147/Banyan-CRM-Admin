import React, { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { personLabel } from "../utils/useLookups";

// Type-to-search contact picker (client feedback 23 Dec: the New deal contact list was a long
// unsorted dropdown). Searches the server by name, email or phone; with an empty box it shows the
// first contacts A–Z. value = the picked contact object (or null).
export default function ContactSearchSelect({ value, onChange, disabled = false, id = "contact-search" }) {
  const { request } = useAuth();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const term = q.trim();
    let active = true;
    setLoading(true);
    const t = setTimeout(() => {
      request("/contacts", { query: { page: 1, limit: 12, isArchived: false, sort: "firstName", order: "asc", ...(term ? { search: term } : {}) } })
        .then((res) => active && setRows(res.data?.items || res.data || []))
        .catch(() => active && setRows([]))
        .finally(() => active && setLoading(false));
    }, term ? 250 : 0);
    return () => { active = false; clearTimeout(t); };
  }, [q, open, request]);

  if (value && !open) {
    return (
      <div className="csel-picked">
        <span><b>{personLabel(value)}</b>{value.email ? <small> · {value.email}</small> : null}</span>
        <button type="button" className="btn-link" disabled={disabled} onClick={() => { setQ(""); setOpen(true); }}>Change</button>
      </div>
    );
  }

  return (
    <div className="csel" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <input id={id} type="search" value={q} autoComplete="off" disabled={disabled} autoFocus={open}
        placeholder="Type a name, email or phone"
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }} />
      {open && (
        <ul className="csel-list" role="listbox">
          {loading && !rows && <li className="csel-empty">Searching…</li>}
          {rows && rows.length === 0 && <li className="csel-empty">No matching contacts. Use “+ New contact” below.</li>}
          {(rows || []).map((c) => (
            <li key={c._id}>
              <button type="button" onClick={() => { onChange(c); setQ(""); setOpen(false); }}>
                <span>{personLabel(c)}</span>
                <small>{[c.email, c.phone, c.companyId && typeof c.companyId === "object" ? c.companyId.name : ""].filter(Boolean).join(" · ")}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
