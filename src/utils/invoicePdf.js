import { API_BASE_URL } from "../api";

// Opens GET /invoices/:id/pdf in a new tab. The endpoint needs the staff sign-in, so the PDF is
// fetched with the token and shown from a blob URL. If the token has expired, refresh and retry once.
export async function openInvoicePdf({ accessToken, refreshSession }, invoiceId) {
  const tab = window.open("", "_blank");
  const get = (token) => fetch(`${API_BASE_URL}/invoices/${encodeURIComponent(invoiceId)}/pdf`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: "include",
  });
  try {
    let res = await get(accessToken);
    if (res.status === 401 && refreshSession) res = await get(await refreshSession());
    if (!res.ok) throw new Error(res.status === 404 ? "This invoice's PDF isn't available." : `Could not load the PDF (${res.status}).`);
    const url = URL.createObjectURL(await res.blob());
    if (tab) tab.location.href = url; else window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    if (tab) tab.close();
    throw e;
  }
}
