// Salesdesk extension service worker. Every CRM call goes through here: it runs with the extension's host permission,
// so the browser sends the person's own Salesdesk sign-in cookie. No password or key is ever asked for or kept.
const DEFAULT_CRM = "https://crm.deviindustries.com";

async function crmBase() {
  const { crmUrl } = await chrome.storage.local.get("crmUrl");
  return (crmUrl || DEFAULT_CRM).replace(/\/+$/, "");
}

async function api(path, method = "GET", body) {
  const base = await crmBase();
  let r;
  try {
    r = await fetch(`${base}/api/${path}`, {
      method,
      credentials: "include",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, error: "Salesdesk server-ku connect aagala. Internet check pannunga." };
  }
  let data = null;
  try { data = await r.json(); } catch { /* not JSON */ }
  if (!r.ok) {
    const error = r.status === 401 ? "Salesdesk-la login pannunga." : data?.error || data?.message || `Salesdesk error ${r.status}`;
    return { ok: false, status: r.status, error };
  }
  return { ok: true, data };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// The phone answers within seconds; report how the call request ended.
async function watchCall(id) {
  for (let i = 0; i < 10; i++) {
    await wait(1500);
    const s = await api(`click-to-call/status/${id}`);
    if (!s.ok) return { ok: true, data: { status: "Sent" } };
    const status = s.data.status;
    if (status === "Company SIM missing") return { ok: false, error: "Phone call pannala: company SIM phone-la illa, illa choose pannala. Salesdesk app → Preferences open pannunga." };
    if (status === "Failed") return { ok: false, error: "Phone-la call pogala. Phone-la irundhu try pannunga." };
    if (status === "Expired") return { ok: false, error: "Phone response pannala. Salesdesk app open-la irukka, 'Call from web CRM' on-la irukka check pannunga." };
    if (status !== "Pending" && status !== "Claimed") return { ok: true, data: { status } };
  }
  return { ok: true, data: { status: "Sent" } };
}

const ops = {
  async config() { return { ok: true, data: { crmUrl: await crmBase(), defaultUrl: DEFAULT_CRM } }; },
  async status() {
    const r = await api("auth/status");
    if (!r.ok) return r;
    const signedIn = !r.data.configured || Boolean(r.data.user);
    return { ok: true, data: { signedIn, user: r.data.user || null, company: r.data.company || "" } };
  },
  lookup: ({ phone }) => api(`extension/lookup?phone=${encodeURIComponent(String(phone || ""))}`),
  createLead: ({ lead }) => api("leads", "POST", lead),
  updateLead: ({ id, patch }) => api(`leads/${encodeURIComponent(id)}`, "PATCH", patch),
  addNote: ({ leadId, text }) => api("activities", "POST", { leadId, type: "Note", text }),
  addTask: ({ leadId, title, due }) => api("tasks", "POST", { leadId, title, due, status: "Open" }),
  completeTask: ({ id }) => api(`tasks/${encodeURIComponent(id)}`, "PATCH", { status: "Done" }),
  async call({ leadId }) {
    const d = await api("click-to-call/devices");
    if (!d.ok) return d;
    const ready = (d.data || []).filter((x) => x.ready);
    if (!ready.length) return { ok: false, error: "Ungal phone ready illa. Salesdesk app → Settings → \"Call from web CRM\" on pannunga, app open-la vechirunga." };
    const sent = await api("click-to-call/request", "POST", { leadId, deviceId: ready[0].id, requestId: crypto.randomUUID(), confirmed: true });
    if (!sent.ok) return sent;
    const done = await watchCall(sent.data.id);
    return done.ok ? { ok: true, data: { phone: ready[0].name || "phone", status: done.data.status } } : done;
  },
  async openCrm({ leadId }) {
    const base = await crmBase();
    const url = leadId ? `${base}/next/#/leads?lead=${encodeURIComponent(leadId)}` : `${base}/next/`;
    // reuse an open CRM tab when there is one, so every "Open lead" does not add a tab
    const [tab] = await chrome.tabs.query({ url: `${base}/*` }).catch(() => []);
    if (tab) {
      await chrome.tabs.update(tab.id, { url, active: true });
      await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    } else await chrome.tabs.create({ url });
    return { ok: true };
  },
};

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const op = ops[msg?.op];
  if (!op) { reply({ ok: false, error: "Unknown request" }); return false; }
  Promise.resolve(op(msg)).then(reply, (e) => reply({ ok: false, error: String(e?.message || e) }));
  return true;
});
