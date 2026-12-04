// The Salesdesk panel on WhatsApp Web: it follows the open chat, finds its phone number and shows that number's lead.
(() => {
  if (window.__salesdeskPanel) return;
  window.__salesdeskPanel = true;
  const { PIPELINE, send, h, digits, prettyPhone, ago, when, tomorrowAt10 } = SD;
  const WIDTH = 340;

  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; }
  .tab { position: fixed; right: 0; top: 42%; z-index: 2147483000; background: #1f6feb; color: #fff; border: 0; border-radius: 8px 0 0 8px;
    padding: 10px 7px; cursor: pointer; font-size: 12px; font-weight: 700; writing-mode: vertical-rl; letter-spacing: .5px; box-shadow: 0 2px 8px rgba(0,0,0,.25); }
  .tab.found { background: #16a34a; }
  .panel { position: fixed; top: 0; right: 0; bottom: 0; width: ${WIDTH}px; z-index: 2147483000; background: #fff; color: #1f2328;
    border-left: 1px solid #d0d7de; display: flex; flex-direction: column; font-size: 13px; line-height: 1.4; }
  .head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: #0d1117; color: #fff; }
  .head b { font-size: 14px; flex: 1; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: #9ca3af; }
  .dot.on { background: #22c55e; } .dot.off { background: #ef4444; }
  .who { font-size: 11px; opacity: .8; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .x { background: transparent; color: #fff; border: 0; font-size: 18px; cursor: pointer; padding: 0 4px; }
  .body { flex: 1; overflow-y: auto; padding: 12px; }
  .muted { color: #656d76; } .small { font-size: 11px; }
  .card { border: 1px solid #d0d7de; border-radius: 8px; padding: 10px; margin-bottom: 10px; }
  .name { font-size: 16px; font-weight: 700; margin: 0 0 2px; word-break: break-word; }
  .row { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .kv { display: grid; grid-template-columns: 78px 1fr; gap: 2px 8px; margin-top: 8px; font-size: 12px; }
  .kv span:nth-child(odd) { color: #656d76; }
  .pill { display: inline-block; padding: 1px 8px; border-radius: 999px; background: #ddf4ff; color: #0969da; font-size: 11px; font-weight: 600; }
  .pill.won { background: #dafbe1; color: #1a7f37; } .pill.lost { background: #ffebe9; color: #cf222e; }
  button.b { border: 1px solid #d0d7de; background: #f6f8fa; color: #1f2328; border-radius: 6px; padding: 6px 10px; cursor: pointer; font-size: 12px; font-weight: 600; }
  button.b:hover { background: #eef1f4; }
  button.b.primary { background: #1f6feb; border-color: #1f6feb; color: #fff; }
  button.b.call { background: #16a34a; border-color: #16a34a; color: #fff; }
  button.b:disabled { opacity: .5; cursor: default; }
  .grow { flex: 1; }
  h4 { margin: 14px 0 6px; font-size: 12px; text-transform: uppercase; letter-spacing: .4px; color: #656d76; }
  input, textarea, select { width: 100%; border: 1px solid #d0d7de; border-radius: 6px; padding: 6px 8px; font-size: 12px; color: #1f2328; background: #fff; }
  textarea { resize: vertical; min-height: 54px; }
  label { display: block; font-size: 11px; color: #656d76; margin: 6px 0 2px; }
  .item { border-bottom: 1px solid #eaeef2; padding: 6px 0; font-size: 12px; }
  .item:last-child { border-bottom: 0; }
  .item .t { white-space: pre-wrap; word-break: break-word; }
  .msg { padding: 7px 10px; border-radius: 6px; margin-bottom: 8px; font-size: 12px; }
  .msg.err { background: #ffebe9; color: #a40e26; } .msg.ok { background: #dafbe1; color: #116329; } .msg.info { background: #ddf4ff; color: #0550ae; }
  .center { text-align: center; padding: 24px 8px; }
  `;

  // ---------- the open chat ----------
  const PHONE_TEXT = /^\+?\d[\d\s()-]{7,20}$/;
  let remembered = {}; // chat title -> phone, learned from the contact-info drawer or typed in
  chrome.storage.local.get("chatPhones").then((r) => { remembered = r.chatPhones || {}; });
  const remember = (title, phone) => {
    if (!title || !phone) return;
    remembered[title] = phone;
    const keys = Object.keys(remembered);
    if (keys.length > 500) delete remembered[keys[0]];
    chrome.storage.local.set({ chatPhones: remembered });
  };

  function currentChat() {
    const main = document.querySelector("#main");
    if (!main) return null;
    const header = main.querySelector("header");
    const titleEl = header && (header.querySelector("span[dir='auto'][title]") || header.querySelector("span[dir='auto']") || header.querySelector("[title]"));
    const title = (titleEl?.getAttribute("title") || titleEl?.textContent || "").trim();
    let phone = "", group = false, n = 0;
    // messages carry the chat's id: "false_919812345678@c.us_3EB0..." (a group is "...@g.us")
    for (const el of main.querySelectorAll("[data-id]")) {
      const id = el.getAttribute("data-id") || "";
      if (/@g\.us/.test(id)) { group = true; break; }
      const m = /^(?:true|false)_(\d{8,15})@c\.us/.exec(id);
      if (m) { phone = m[1]; break; }
      if (++n > 80) break;
    }
    if (!phone && PHONE_TEXT.test(title)) phone = digits(title);
    // the contact-info drawer shows the number of a saved contact
    if (!phone && !group) {
      for (const el of document.querySelectorAll("span[dir='auto'], span.selectable-text, span[title]")) {
        if (el.closest("#main, #side, #salesdesk-ext-root")) continue;
        const t = (el.textContent || "").trim();
        if (t.startsWith("+") && PHONE_TEXT.test(t)) { phone = digits(t); remember(title, phone); break; }
      }
    }
    if (!phone && !group && remembered[title]) phone = remembered[title];
    return { title, phone, group };
  }

  // ---------- panel ----------
  const host = h("div", { id: "salesdesk-ext-root" });
  const shadow = host.attachShadow({ mode: "closed" });
  shadow.append(h("style", {}, CSS));
  const tab = h("button", { class: "tab", title: "Salesdesk", onclick: () => setOpen(true) }, "SALESDESK");
  const dot = h("span", { class: "dot" });
  const who = h("span", { class: "who" });
  const body = h("div", { class: "body" });
  const panel = h("div", { class: "panel" },
    h("div", { class: "head" }, dot, h("b", {}, "Salesdesk"), who, h("button", { class: "x", title: "Close", onclick: () => setOpen(false) }, "×")),
    body);
  shadow.append(tab, panel);
  const pageStyle = h("style", { id: "salesdesk-ext-page" });
  document.documentElement.append(host, pageStyle);

  let open = false;
  function setOpen(v) {
    open = v;
    panel.style.display = v ? "flex" : "none";
    tab.style.display = v ? "none" : "block";
    // make room for the panel instead of covering the chat
    pageStyle.textContent = v ? `#app { width: calc(100vw - ${WIDTH}px) !important; } #app > div { min-width: 0 !important; }` : "";
    chrome.storage.local.set({ panelOpen: v });
    if (v) refresh(true);
  }
  chrome.storage.local.get("panelOpen").then((r) => setOpen(r.panelOpen !== false));

  // ---------- state ----------
  let session = null; // { signedIn, user }
  let chat = null; // { title, phone, group }
  let result = null; // lookup answer
  let note = null; // { kind: "ok"|"err"|"info", text }
  let busy = false;
  let lastKey = "";
  const cache = new Map(); // phone -> { at, data }
  let drafts = {}; // what was typed, kept across re-renders until it is saved or another chat opens
  const bind = (el, key) => { if (drafts[key] !== undefined) el.value = drafts[key]; el.addEventListener("input", () => { drafts[key] = el.value; }); return el; };

  const say = (kind, text) => { note = { kind, text }; render(); if (kind !== "err") setTimeout(() => { if (note?.text === text) { note = null; render(); } }, 6000); };

  async function checkSession() {
    const r = await send("status");
    session = r.ok ? r.data : { signedIn: false, error: r.error, status: r.status };
    dot.className = "dot " + (session.signedIn ? "on" : "off");
    who.textContent = session.signedIn ? session.user?.name || "Connected" : "Not connected";
    return session;
  }

  async function lookup(phone, force) {
    const hit = cache.get(phone);
    if (!force && hit && Date.now() - hit.at < 30000) return hit.data;
    const r = await send("lookup", { phone });
    if (r.ok) cache.set(phone, { at: Date.now(), data: r.data });
    return r;
  }

  async function refresh(force) {
    if (!session || force) await checkSession();
    const c = currentChat();
    const key = c ? `${c.title}|${c.phone}|${c.group}` : "";
    if (!force && key === lastKey) return;
    lastKey = key;
    chat = c;
    result = null;
    note = null;
    drafts = {};
    tab.classList.remove("found");
    render();
    if (!session?.signedIn || !c?.phone) return;
    const r = await lookup(c.phone, force);
    if (lastKey !== key) return; // another chat opened meanwhile
    result = r.ok === false ? { error: r.error } : r.ok ? r.data : r;
    if (result.found) tab.classList.add("found");
    render();
  }
  setInterval(() => refresh(false), 900);
  setInterval(async () => { const was = session?.signedIn; await checkSession(); if (was !== session.signedIn) refresh(true); }, 120000);

  async function act(op, args, okText) {
    if (busy) return null;
    busy = true;
    render();
    const r = await send(op, args);
    busy = false;
    if (r.ok) drafts = {};
    if (!r.ok) say("err", r.error || "Error");
    else if (okText) say("ok", typeof okText === "function" ? okText(r.data) : okText);
    if (r.ok && chat?.phone && op !== "call") {
      cache.delete(chat.phone);
      const again = await lookup(chat.phone, true);
      if (again.ok !== false) result = again.ok ? again.data : again;
    }
    render();
    return r;
  }

  // ---------- views ----------
  function render() {
    if (!open) return;
    body.replaceChildren(...view());
  }

  function view() {
    const out = [];
    if (note) out.push(h("div", { class: `msg ${note.kind}` }, note.text));
    if (!session) return [...out, h("div", { class: "center muted" }, "Salesdesk-oda connect aagudhu…")];
    if (!session.signedIn) {
      return [...out, h("div", { class: "center" },
        h("p", {}, session.status === 0 || session.error && session.status !== 401 ? session.error : "Salesdesk-la login aagala."),
        h("p", { class: "muted small" }, "Indha Chrome-la Salesdesk CRM open panni login pannunga. Password extension-la kekkadhu."),
        h("div", { class: "row", style: "justify-content:center" },
          h("button", { class: "b primary", onclick: () => send("openCrm", {}) }, "Salesdesk open pannu"),
          h("button", { class: "b", onclick: () => refresh(true) }, "Retry")))];
    }
    if (!chat) return [...out, h("div", { class: "center muted" }, "WhatsApp-la oru chat open pannunga. Andha number lead-a irundha details inga varum.")];
    if (chat.group) return [...out, h("div", { class: "center muted" }, `“${chat.title}” oru group chat. Group-ku lead illa.`)];
    if (!chat.phone) return [...out, ...noPhone()];
    if (!result) return [...out, h("div", { class: "center muted" }, `${prettyPhone(chat.phone)} check pannudhu…`)];
    if (result.error) return [...out, h("div", { class: "msg err" }, result.error), h("button", { class: "b", onclick: () => refresh(true) }, "Retry")];
    if (!result.found) return [...out, ...newLead()];
    if (result.viewOnly) return [...out, ...colleagueLead()];
    return [...out, ...leadView()];
  }

  function noPhone() {
    const input = bind(h("input", { placeholder: "Mobile number (eg. 98123 45678)", inputmode: "tel" }), "typedPhone");
    const go = () => {
      const d = digits(input.value);
      if (d.length < 10) return say("err", "Full mobile number type pannunga.");
      remember(chat.title, d);
      lastKey = "";
      refresh(false);
    };
    input.addEventListener("keydown", (e) => e.key === "Enter" && go());
    return [h("div", { class: "card" },
      h("p", { class: "name" }, chat.title || "Chat"),
      h("p", { class: "muted small" }, "Indha saved contact-oda number WhatsApp page-la theriyala. Header-la name click panni “Contact info” open pannunga — number auto-va edukkum. Illana inga type pannunga:"),
      input,
      h("div", { class: "row", style: "margin-top:8px" }, h("button", { class: "b primary", onclick: go }, "Check")))];
  }

  function stagePill(lead) {
    const s = lead.deal || lead.stage || "New";
    return h("span", { class: `pill ${s === "Won" ? "won" : s === "Lost" ? "lost" : ""}` }, s);
  }

  function colleagueLead() {
    const l = result.lead;
    return [h("div", { class: "card" },
      h("p", { class: "name" }, l.name || prettyPhone(l.phone)),
      h("div", { class: "row" }, stagePill(l), l.archived && h("span", { class: "pill" }, "Archived")),
      h("p", { class: "muted", style: "margin-top:8px" }, `Indha lead ${l.ownerName || "vera oruthar"} kitta irukku. Details avangalukku mattum dhaan.`))];
  }

  function newLead() {
    const isNumberTitle = PHONE_TEXT.test(chat.title || "");
    const name = bind(h("input", { value: isNumberTitle ? "" : chat.title || "", placeholder: "Customer name" }), "name");
    const company = bind(h("input", { placeholder: "Company (optional)" }), "company");
    const city = bind(h("input", { placeholder: "City (optional)" }), "city");
    const req = bind(h("textarea", { placeholder: "Requirement / note (optional) — eg. 2 machines, price kettaanga" }), "req");
    const save = async () => {
      const lead = { name: name.value.trim() || prettyPhone(chat.phone), phone: "+" + digits(chat.phone), source: "WhatsApp" };
      if (company.value.trim()) lead.company = company.value.trim();
      if (city.value.trim()) lead.city = city.value.trim();
      const text = req.value.trim();
      const r = await act("createLead", { lead }, "Lead create aachu ✓");
      if (r?.ok && text) await act("addNote", { leadId: r.data.id, text });
      if (r && !r.ok && r.status === 409) { cache.delete(chat.phone); lastKey = ""; refresh(false); }
    };
    return [h("div", { class: "card" },
      h("p", { class: "name" }, prettyPhone(chat.phone)),
      h("p", { class: "muted small" }, "Indha number Salesdesk-la lead illa."),
      h("label", {}, "Name"), name, h("label", {}, "Company"), company, h("label", {}, "City"), city, h("label", {}, "Requirement"), req,
      h("div", { class: "row", style: "margin-top:10px" }, h("button", { class: "b primary grow", disabled: busy, onclick: save }, busy ? "Saving…" : "+ Add as new lead")))];
  }

  function leadView() {
    const { lead, activities = [], tasks = [], canCall } = result;
    const kv = [];
    const addKv = (k, v) => v && kv.push(h("span", {}, k), h("span", {}, String(v)));
    addKv("Phone", prettyPhone(lead.phone));
    addKv("Company", lead.company);
    addKv("Owner", lead.ownerName || "Unassigned");
    addKv("Place", [lead.city, lead.state].filter(Boolean).join(", "));
    addKv("Source", lead.source);
    addKv("Value", lead.value ? "₹" + Number(lead.value).toLocaleString("en-IN") : "");
    addKv("Added", lead.createdAt ? ago(lead.createdAt) : "");
    addKv("Updated", lead.updatedAt ? ago(lead.updatedAt) : "");

    const card = h("div", { class: "card" },
      h("p", { class: "name" }, lead.name || prettyPhone(lead.phone)),
      h("div", { class: "row" }, stagePill(lead), lead.archived && h("span", { class: "pill" }, "Archived"), lead.repeat && h("span", { class: "pill" }, "Repeat")),
      h("div", { class: "kv" }, kv),
      h("div", { class: "row", style: "margin-top:10px" },
        h("button", { class: "b call grow", disabled: busy || !canCall, title: canCall ? "Salesdesk phone app vazhiya call" : "Indha lead-ku neenga call panna mudiyadhu", onclick: () => act("call", { leadId: lead.id }, (d) => `${d.phone}-la call start aagudhu 📞`) }, "📞 Call"),
        h("button", { class: "b", onclick: () => send("openCrm", { leadId: lead.id }) }, "Open in CRM")));

    // pipeline step
    const step = h("select", {}, h("option", { value: "" }, lead.deal ? "— step —" : "Pipeline step choose pannunga"), PIPELINE.map((p) => h("option", { value: p }, p)));
    step.value = lead.deal || "";
    step.addEventListener("change", async () => {
      const deal = step.value;
      if (!deal) return;
      const patch = { deal };
      if (deal === "Lost") {
        const why = prompt("Lead Lost — reason enna? (eg. price high, bought elsewhere)");
        if (!why || !why.trim()) { step.value = lead.deal || ""; return; }
        patch.lostReason = why.trim().slice(0, 200);
      }
      await act("updateLead", { id: lead.id, patch }, `Step: ${deal} ✓`);
    });

    // note
    const noteBox = bind(h("textarea", { placeholder: "Note add pannunga (eg. customer quotation kettaanga)" }), "note");
    const addNote = () => noteBox.value.trim() && act("addNote", { leadId: lead.id, text: noteBox.value.trim() }, "Note save aachu ✓");

    // follow-up
    const fuTitle = bind(h("input", { value: `Follow up ${lead.name || ""}`.trim() }), "fuTitle");
    const fuDue = bind(h("input", { type: "datetime-local", value: tomorrowAt10() }), "fuDue");
    const addTask = () => {
      const t = Date.parse(fuDue.value);
      if (!fuTitle.value.trim() || !Number.isFinite(t)) return say("err", "Follow-up title, date venum.");
      act("addTask", { leadId: lead.id, title: fuTitle.value.trim(), due: new Date(t).toISOString() }, "Follow-up set aachu ✓");
    };

    return [
      card,
      h("h4", {}, "Pipeline"), step,
      h("h4", {}, `Open follow-ups (${tasks.length})`),
      tasks.length ? h("div", {}, tasks.map((t) => h("div", { class: "item row" },
        h("div", { class: "grow" }, h("div", {}, t.title), h("div", { class: "small " + (Date.parse(t.due) < Date.now() ? "" : "muted"), style: Date.parse(t.due) < Date.now() ? "color:#cf222e" : "" }, when(t.due))),
        h("button", { class: "b", disabled: busy, onclick: () => act("completeTask", { id: t.id }, "Follow-up done ✓") }, "✓ Done")))) : h("p", { class: "muted small" }, "Open follow-up illa."),
      h("details", {}, h("summary", { class: "small", style: "cursor:pointer;margin-top:6px" }, "+ New follow-up"),
        h("label", {}, "Title"), fuTitle, h("label", {}, "When"), fuDue,
        h("div", { class: "row", style: "margin-top:8px" }, h("button", { class: "b primary", disabled: busy, onclick: addTask }, "Save follow-up"))),
      h("h4", {}, "Add note"), noteBox,
      h("div", { class: "row", style: "margin-top:6px" }, h("button", { class: "b primary", disabled: busy, onclick: addNote }, "Save note")),
      h("h4", {}, "History"),
      activities.length ? h("div", {}, activities.map((a) => h("div", { class: "item" },
        h("div", { class: "row small muted" }, h("b", {}, a.type), a.direction, a.outcome, h("span", { class: "grow" }), ago(a.at)),
        h("div", { class: "t" }, a.text)))) : h("p", { class: "muted small" }, "History illa."),
    ];
  }

  // the popup can ask the panel to open
  chrome.runtime.onMessage.addListener((msg) => { if (msg?.op === "showPanel") setOpen(true); });
})();
