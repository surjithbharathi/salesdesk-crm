const { send, h, prettyPhone, digits } = SD;
const $ = (id) => document.getElementById(id);

async function showStatus() {
  const r = await send("status");
  $("dot").className = "dot " + (r.ok && r.data.signedIn ? "on" : "off");
  $("status").textContent = !r.ok ? r.error : r.data.signedIn ? `Connected: ${r.data.user?.name || "signed in"}${r.data.company ? " · " + r.data.company : ""}` : "Login aagala — CRM open panni login pannunga.";
}

async function showConfig() {
  const r = await send("config");
  if (r.ok) $("url").value = r.data.crmUrl;
}

$("openWa").onclick = async () => {
  const [tab] = await chrome.tabs.query({ url: "https://web.whatsapp.com/*" });
  if (tab) {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    chrome.tabs.sendMessage(tab.id, { op: "showPanel" }).catch(() => {});
  } else await chrome.tabs.create({ url: "https://web.whatsapp.com/" });
  window.close();
};
$("openCrm").onclick = () => send("openCrm", {}).then(() => window.close());

async function find() {
  const out = $("result");
  const d = digits($("q").value);
  if (d.length < 10) { out.replaceChildren("Full mobile number type pannunga."); return; }
  out.replaceChildren("Checking…");
  const r = await send("lookup", { phone: d });
  if (!r.ok) { out.replaceChildren(r.error); return; }
  const x = r.data;
  if (!x.found) { out.replaceChildren(h("div", {}, `${prettyPhone(x.phone || d)} lead illa.`), h("div", { class: "muted" }, "WhatsApp Web-la andha chat open panni panel-la “Add as new lead” pannalaam.")); return; }
  const l = x.lead;
  out.replaceChildren(
    h("div", {}, h("b", {}, l.name || prettyPhone(l.phone))),
    h("div", { class: "muted" }, [l.deal || l.stage, l.ownerName && "Owner: " + l.ownerName, l.company].filter(Boolean).join(" · ")),
    x.viewOnly ? h("div", { class: "muted" }, "Vera oruthar-oda lead (view only).") : h("div", { class: "row" }, h("button", { class: "primary", onclick: () => send("openCrm", { leadId: l.id }).then(() => window.close()) }, "Open in CRM")),
  );
}
$("find").onclick = find;
$("q").addEventListener("keydown", (e) => e.key === "Enter" && find());

$("saveUrl").onclick = async () => {
  let origin;
  try { origin = new URL($("url").value.trim()).origin; } catch { $("status").textContent = "Address sariyilla."; return; }
  if (!/^https:\/\//.test(origin) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) { $("status").textContent = "https:// address venum."; return; }
  const granted = await chrome.permissions.request({ origins: [origin + "/*"] }).catch(() => false);
  if (!granted) { $("status").textContent = "Permission kudukkala."; return; }
  await chrome.storage.local.set({ crmUrl: origin });
  showStatus();
};
$("resetUrl").onclick = async () => { await chrome.storage.local.remove("crmUrl"); await showConfig(); showStatus(); };

showConfig();
showStatus();
