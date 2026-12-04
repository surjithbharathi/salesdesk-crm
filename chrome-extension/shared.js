// Shared by the WhatsApp Web panel and the toolbar popup.
/* exported SD */
var SD = (() => {
  // the CRM's pipeline steps (pipeline.mjs); a step decides the lead's basic stage on the server
  const PIPELINE = ["Interested Customer", "Requirement Discussion", "Quotation Shared", "Loan Document Collected", "Loan in Process", "Advance Received", "Machine Dispatched", "Machine Delivered - Need to Start", "Won", "Later Purchase", "Lost"];

  const send = (op, args = {}) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ op, ...args }, (r) => {
          if (chrome.runtime.lastError) resolve({ ok: false, error: "Extension reload aagiruku. Page-a refresh pannunga (F5)." });
          else resolve(r || { ok: false, error: "No answer" });
        });
      } catch {
        resolve({ ok: false, error: "Extension reload aagiruku. Page-a refresh pannunga (F5)." });
      }
    });

  // h("div", { class: "x", onclick }, "text", child) — text is always set as text, never as HTML
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "value") el.value = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
    return el;
  }

  const digits = (s) => String(s || "").replace(/\D/g, "");
  function prettyPhone(p) {
    const d = digits(p);
    if (d.length === 12 && d.startsWith("91")) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
    return p ? (String(p).startsWith("+") ? p : "+" + d) : "";
  }
  function ago(iso) {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return "";
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return "ippo";
    if (m < 60) return `${m} min munnadi`;
    if (m < 1440) return `${Math.round(m / 60)} hr munnadi`;
    const d = new Date(t);
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
  }
  function when(iso) {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return "";
    return new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  }
  // tomorrow 10:00 local, as the value of a datetime-local input
  function tomorrowAt10() {
    const d = new Date(Date.now() + 86400000);
    d.setHours(10, 0, 0, 0);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T10:00`;
  }

  return { PIPELINE, send, h, digits, prettyPhone, ago, when, tomorrowAt10 };
})();
