// End-to-end check of the Salesdesk Chrome extension against a throwaway local CRM and a mock WhatsApp Web page.
// usage (from the repo root): node chrome-extension/test/e2e.mjs [screenshot dir]
// Needs Google Chrome installed; loads the unpacked extension through a CDP pipe (Chrome 126+).
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const out = process.argv[2] || tmpdir();
const PORT = 3431, CRM = `http://127.0.0.1:${PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = await mkdtemp(join(tmpdir(), "sd-ext-e2e-"));
const log = (...a) => console.log("•", ...a);
const results = [];
const check = (name, ok, extra = "") => { results.push({ name, ok }); console.log(ok ? "PASS" : "FAIL", name, extra); };

// ---- local CRM ----
const server = spawn(process.execPath, ["server.mjs"], { cwd: repo, env: { ...process.env, CRM_DB: join(dir, "crm.sqlite"), PORT: String(PORT), MOBILE_PORT: String(PORT + 1) }, stdio: ["ignore", "pipe", "pipe"] });
await new Promise((res, rej) => { let s = ""; const t = setTimeout(() => rej(Error("server timeout")), 20000); server.stdout.on("data", (d) => { s += d; if (s.includes("Salesdesk CRM:")) { clearTimeout(t); res(); } }); server.on("exit", (c) => rej(Error("server exit " + c))); });
const api = async (path, method = "GET", body, cookie) => {
  const r = await fetch(CRM + "/api/" + path, { method, headers: { Origin: CRM, ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => null), cookie: r.headers.get("set-cookie") };
};
const st = await api("auth/status");
const userId = st.data.users[0].id;
const username = "e2e-admin", password = randomBytes(18).toString("base64url");
const boot = await api("auth/bootstrap", "POST", { userId, username, password, company: "E2E Co" });
const cookie = /salesdesk_session=[^;]+/.exec(boot.cookie)[0];
const lead = await api("leads", "POST", { name: "Ravi Test", phone: "+919812345678", company: "Ravi Plastics", city: "Coimbatore", source: "IndiaMART" }, cookie);
await api("activities", "POST", { leadId: lead.data.id, type: "Note", text: "Wants 2 machines, asked price" }, cookie);
await api("tasks", "POST", { leadId: lead.data.id, title: "Send quotation", due: new Date(Date.now() + 86400000).toISOString(), status: "Open" }, cookie);
log("CRM ready, seed lead", lead.status);

// ---- Chrome over a CDP pipe ----
const chrome = spawn(CHROME, ["--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${join(dir, "profile")}`, "--no-first-run", "--no-default-browser-check", "--headless=new", "--window-size=1400,900", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
const toChrome = chrome.stdio[3], fromChrome = chrome.stdio[4];
let seq = 0, buf = "";
const pending = new Map(), listeners = [];
fromChrome.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\0")) >= 0) {
    const msg = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (msg.id && pending.has(msg.id)) { const { res, rej } = pending.get(msg.id); pending.delete(msg.id); msg.error ? rej(Error(msg.error.message)) : res(msg.result); }
    else for (const l of listeners) l(msg);
  }
});
const cdp = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); toChrome.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0"); });

try {
  const { id: extId } = await cdp("Extensions.loadUnpacked", { path: join(repo, "chrome-extension") });
  check("extension loads with the pinned ID", extId === "klebcpikncpilfnpjehjcloeadfdnhon", extId);
  await sleep(1500);
  const sw = (await cdp("Target.getTargets")).targetInfos.find((t) => t.type === "service_worker" && t.url.includes(extId));
  const swS = (await cdp("Target.attachToTarget", { targetId: sw.targetId, flatten: true })).sessionId;
  const swEval = async (expr) => (await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }, swS)).result.value;
  await swEval(`chrome.storage.local.set({ crmUrl: ${JSON.stringify(CRM)} })`);

  const { targetId } = await cdp("Target.createTarget", { url: "about:blank" });
  const s = (await cdp("Target.attachToTarget", { targetId, flatten: true })).sessionId;
  await cdp("Page.enable", {}, s);
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, s);
  const evaluate = async (expr) => (await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }, s)).result.value;

  // not signed in yet: the extension should say so
  check("extension sees signed-out state", (await swEval(`fetch(${JSON.stringify(CRM)}+"/api/auth/status",{credentials:"include"}).then(r=>r.json()).then(j=>!j.user)`)) === true);

  // sign in on the CRM page in this browser (cookie is HttpOnly; SameSite=Strict)
  await cdp("Page.navigate", { url: CRM + "/" }, s);
  await sleep(1500);
  const login = await evaluate(`fetch("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:${JSON.stringify(username)},password:${JSON.stringify(password)}})}).then(r=>r.status)`);
  check("browser login", login === 200, login);
  check("extension service worker gets the SameSite=Strict session cookie", (await swEval(`fetch(${JSON.stringify(CRM)}+"/api/auth/status",{credentials:"include"}).then(r=>r.json()).then(j=>j.user?.name||"")`)) !== "");

  // mock WhatsApp Web
  const mock = (title, jid) => `<!doctype html><html><body style="margin:0;font-family:sans-serif"><div id="app" style="height:100vh;background:#efeae2"><div style="display:flex;height:100%"><div id="side" style="width:30%;background:#fff;border-right:1px solid #ddd;padding:10px">Chats<br>Ravi Test<br>+91 90000 11111</div><div id="main" style="flex:1;display:flex;flex-direction:column"><header style="background:#f0f2f5;padding:12px"><span dir="auto" title="${title}">${title}</span></header><div style="padding:20px"><div data-id="false_${jid}@c.us_3EB0AAA" style="background:#fff;padding:8px;border-radius:6px;display:inline-block">Hello, machine price enna?</div></div></div></div></div></body></html>`;
  await cdp("Fetch.enable", { patterns: [{ urlPattern: "https://web.whatsapp.com/*" }] }, s);
  listeners.push((m) => {
    if (m.method === "Fetch.requestPaused" && m.sessionId === s)
      cdp("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "text/html" }], body: Buffer.from(mock("Ravi Test", "919812345678")).toString("base64") }, s);
  });
  await cdp("Page.navigate", { url: "https://web.whatsapp.com/" }, s);
  await sleep(4000);

  // read the closed shadow root through CDP
  const flat = async () => {
    const { root } = await cdp("DOM.getDocument", { depth: -1, pierce: true }, s);
    const nodes = [];
    const walk = (n, inPanel) => {
      const here = inPanel || (n.attributes && n.attributes.includes("salesdesk-ext-root"));
      nodes.push({ ...n, inPanel: here });
      for (const c of [...(n.children || []), ...(n.shadowRoots || [])]) walk(c, here);
    };
    walk(root, false);
    return nodes;
  };
  const panelText = async () => (await flat()).filter((n) => n.inPanel && n.nodeType === 3).map((n) => n.nodeValue).join(" | ");
  const find = async (tag, text) => {
    const nodes = await flat();
    return nodes.find((n) => n.inPanel && n.nodeName === tag && (!text || (n.children || []).some((c) => c.nodeType === 3 && c.nodeValue.includes(text))));
  };
  const click = async (node) => {
    const { model } = await cdp("DOM.getBoxModel", { nodeId: node.nodeId }, s);
    const q = model.content, x = (q[0] + q[4]) / 2, y = (q[1] + q[5]) / 2;
    for (const type of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }, s);
  };
  const type = async (node, text) => { await cdp("DOM.focus", { nodeId: node.nodeId }, s); await cdp("Input.insertText", { text }, s); };
  const shot = async (name) => { const { data } = await cdp("Page.captureScreenshot", { format: "png" }, s); await writeFile(join(out, name), Buffer.from(data, "base64")); };

  const hover = async (node) => {
    const { model } = await cdp("DOM.getBoxModel", { nodeId: node.nodeId }, s);
    const q = model.content;
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: (q[0] + q[4]) / 2, y: (q[1] + q[5]) / 2 }, s);
  };

  // the ribbon: name, stage, owner, company, place and Open lead
  let text = await panelText();
  check("ribbon shows the open chat's lead", text.includes("Ravi Test") && text.includes("Owner:") && text.includes("Ravi Plastics") && text.includes("Coimbatore") && text.includes("Open lead"), text.slice(0, 300));
  check("ribbon does not show the long panel", !text.includes("Save note") && !text.includes("History"));
  await shot("ext-1-ribbon.png");

  // hover shows the details card
  await hover(await find("SPAN", "Ravi Test"));
  await sleep(600);
  text = await panelText();
  check("hover shows lead details", text.includes("IndiaMART") && text.includes("Send quotation") && text.includes("Wants 2 machines"), text.slice(0, 400));
  await shot("ext-2-hover.png");

  // Open lead opens that lead in the CRM
  await click(await find("BUTTON", "Open lead"));
  await sleep(2000);
  const tabs = (await cdp("Target.getTargets")).targetInfos.filter((t) => t.type === "page").map((t) => t.url);
  check("Open lead opens the lead page in the CRM", tabs.some((u) => u === `${CRM}/next/#/leads?lead=${lead.data.id}`), tabs.join(" "));
  await cdp("Target.activateTarget", { targetId });
  await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 600 }, s);

  // switch to an unknown number's chat
  await evaluate(`(() => { const m = document.querySelector("#main"); m.querySelector("header span").textContent = "+91 90000 11111"; m.querySelector("header span").title = "+91 90000 11111"; m.querySelector("[data-id]").setAttribute("data-id", "false_919000011111@c.us_3EB0BBB"); })()`);
  await sleep(3000);
  text = await panelText();
  check("unknown number says not a lead and offers Add lead", text.includes("lead illa") && text.includes("Add lead"), text.slice(0, 200));
  await shot("ext-3-not-lead.png");
  await click(await find("BUTTON", "Add lead"));
  await sleep(3000);
  const made = await api("extension/lookup?phone=9000011111", "GET", null, cookie);
  check("lead created from the ribbon (a write from the extension origin)", made.data.found && made.data.lead.source === "WhatsApp", JSON.stringify(made.data.lead || {}));
  text = await panelText();
  check("ribbon then shows the new lead", text.includes("Open lead"), text.slice(0, 200));

  // a group chat hides the ribbon
  await evaluate(`document.querySelector("#main [data-id]").setAttribute("data-id", "false_120363000000@g.us_X"); document.querySelector("#main header span").textContent = "Dealers group"; document.querySelector("#main header span").title = "Dealers group";`);
  await sleep(2500);
  text = await panelText();
  check("group chat shows no ribbon", !text.includes("Open lead") && !text.includes("lead illa"), text.slice(0, 200));

  // popup page
  const pop = await cdp("Target.createTarget", { url: `chrome-extension://${extId}/popup.html` });
  const ps = (await cdp("Target.attachToTarget", { targetId: pop.targetId, flatten: true })).sessionId;
  await sleep(2000);
  const popText = (await cdp("Runtime.evaluate", { expression: "document.body.innerText", returnByValue: true }, ps)).result.value;
  check("popup shows the connection", popText.includes("Connected"), popText.slice(0, 120));
} catch (e) {
  console.error("ERROR", e);
  results.push({ name: "harness", ok: false });
} finally {
  chrome.kill();
  server.kill();
  await sleep(1500);
  await rm(dir, { recursive: true, force: true }).catch(() => {});
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
}
