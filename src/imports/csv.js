// Small CSV reader for the member import (round 9 Dec). Handles quoted fields, "" escapes,
// commas/newlines inside quotes, CRLF, a UTF-8 BOM, and ; or tab separated exports.
export function parseCsv(text) {
  const src = String(text || "").replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] || "";
  const counts = { ",": 0, ";": 0, "\t": 0 };
  let inQ = false;
  for (const ch of firstLine) {
    if (ch === '"') inQ = !inQ;
    else if (!inQ && ch in counts) counts[ch] += 1;
  }
  const [best, bestCount] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const sep = bestCount ? best : ",";

  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const clean = rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ""));
  const [headers = [], ...data] = clean;
  return { headers, rows: data };
}

export function toCsv(rows) {
  return rows.map((r) => r.map((c) => {
    const v = String(c ?? "");
    return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  }).join(",")).join("\r\n");
}

/** 14/03/2026, 14-03-2026, 2026-03-14 or 14 Mar 2026 → "2026-03-14". Day first (Hong Kong). */
export function parseDate(value) {
  const v = String(value || "").trim();
  if (!v) return { ok: true, value: "" };
  let y, m, d;
  let x = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v);
  if (x) [, y, m, d] = x;
  else if ((x = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(v))) [, d, m, y] = x;
  else if ((x = /^(\d{1,2})[\s-]([A-Za-z]{3,9})[\s-,]+(\d{4})$/.exec(v))) {
    const idx = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(x[2].slice(0, 3).toLowerCase());
    if (idx < 0) return { ok: false, value: v };
    [d, m, y] = [x[1], String(idx + 1), x[3]];
  } else return { ok: false, value: v };
  if (String(y).length === 2) y = `20${y}`;
  const dt = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (dt.getUTCMonth() !== Number(m) - 1 || dt.getUTCDate() !== Number(d)) return { ok: false, value: v };
  return { ok: true, value: dt.toISOString().slice(0, 10) };
}
