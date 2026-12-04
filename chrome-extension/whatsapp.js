// The Salesdesk ribbon on WhatsApp Web: a thin bar under the open chat's header with that number's lead (name, owner, stage, place) and "Open lead".
(() => {
  if (window.__salesdeskPanel) return;
  window.__salesdeskPanel = true;
  const { send, h, digits, prettyPhone, ago, when } = SD;

  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; }
  .bar { position: fixed; z-index: 2147483000; height: 30px; display: none; align-items: center; gap: 8px; padding: 0 8px 0 10px;
    background: #f0f7ff; color: #1f2328; border-bottom: 1px solid #c8dcf5; font-size: 12px; line-height: 1; white-space: nowrap; overflow: hidden; }
  .bar.found { background: #effaf3; border-color: #bfe5cc; }
  .bar.none { background: #f6f8fa; border-color: #d0d7de; }
  .logo { width: 16px; height: 16px; border-radius: 4px; background: #1f6feb; color: #fff; font-size: 11px; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; flex: none; }
  .name { font-weight: 700; overflow: hidden; text-overflow: ellipsis; max-width: 30%; }
  .muted { color: #656d76; overflow: hidden; text-overflow: ellipsis; }
  .sep { color: #b0b7bf; }
  .pill { padding: 2px 7px; border-radius: 999px; background: #ddf4ff; color: #0969da; font-size: 11px; font-weight: 600; flex: none; }
  .pill.won { background: #dafbe1; color: #1a7f37; } .pill.lost { background: #ffebe9; color: #cf222e; }
  .grow { flex: 1; min-width: 4px; }
  button { border: 1px solid #1f6feb; background: #1f6feb; color: #fff; border-radius: 5px; padding: 3px 9px; cursor: pointer; font-size: 11px; font-weight: 600; flex: none; }
  button.ghost { background: #fff; color: #1f2328; border-color: #d0d7de; }
  button.x { background: transparent; border: 0; color: #656d76; font-size: 15px; padding: 0 2px; }
  button:disabled { opacity: .5; cursor: default; }
  input { border: 1px solid #d0d7de; border-radius: 5px; padding: 3px 6px; font-size: 11px; width: 130px; }
  .err { color: #a40e26; }
  .card { position: fixed; z-index: 2147483001; width: 320px; display: none; background: #fff; color: #1f2328; border: 1px solid #d0d7de; border-radius: 8px;
    box-shadow: 0 8px 24px rgba(0,0,0,.18); padding: 10px 12px; font-size: 12px; line-height: 1.45; }
  .card .t { font-size: 14px; font-weight: 700; margin-bottom: 4px; word-break: break-word; }
  .kv { display: grid; grid-template-columns: 82px 1fr; gap: 2px 8px; margin-top: 6px; }
  .kv span:nth-child(odd) { color: #656d76; }
  .kv span:nth-child(even) { word-break: break-word; }
  .sec { margin-top: 8px; padding-top: 6px; border-top: 1px solid #eaeef2; }
  .sec b { display: block; font-size: 11px; color: #656d76; text-transform: uppercase; letter-spacing: .3px; margin-bottom: 2px; }
  .late { color: #cf222e; }
  .note { white-space: pre-wrap; word-break: break-word; max-height: 90px; overflow: hidden; }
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

  // ---------- ribbon ----------
  const host = h("div", { id: "salesdesk-ext-root" });
  const shadow = host.attachShadow({ mode: "closed" });
  shadow.append(h("style", {}, CSS));
  const bar = h("div", { class: "bar" });
  const card = h("div", { class: "card" });
  shadow.append(bar, card);
  // hovering the ribbon shows the lead's details under it
  let hideTimer = 0;
  const showCard = () => {
    clearTimeout(hideTimer);
    if (!result?.found || bar.style.display === "none") return;
    card.replaceChildren(...details());
    const r = bar.getBoundingClientRect();
    Object.assign(card.style, { display: "block", top: `${Math.round(r.bottom + 4)}px`, left: `${Math.round(Math.max(8, r.left + 10))}px` });
  };
  const hideCard = () => { clearTimeout(hideTimer); hideTimer = setTimeout(() => { card.style.display = "none"; }, 250); };
  bar.addEventListener("mouseenter", showCard);
  bar.addEventListener("mouseleave", hideCard);
  card.addEventListener("mouseenter", () => clearTimeout(hideTimer));
  card.addEventListener("mouseleave", hideCard);
  // leave room under the chat header so the ribbon covers no message
  const pageStyle = h("style", { id: "salesdesk-ext-page" });
  document.documentElement.append(host, pageStyle);

  let session = null; // { signedIn, user }
  let chat = null; // { title, phone, group }
  let result = null; // lookup answer
  let msg = ""; // last error or "saved" text
  let busy = false;
  let lastKey = "";
  let hiddenFor = ""; // chat key the user closed the ribbon for
  const cache = new Map(); // phone -> { at, data }

  // sit right under the open chat's header, as wide as the chat
  function place() {
    const header = document.querySelector("#main header");
    const show = header && chat && !chat.group && hiddenFor !== lastKey;
    if (!show) { bar.style.display = "none"; card.style.display = "none"; pageStyle.textContent = ""; return; }
    pageStyle.textContent = "#main > header { margin-bottom: 30px !important; }";
    const r = header.getBoundingClientRect();
    Object.assign(bar.style, { display: "flex", top: `${Math.round(r.bottom)}px`, left: `${Math.round(r.left)}px`, width: `${Math.round(r.width)}px` });
  }

  async function checkSession() {
    const r = await send("status");
    session = r.ok ? r.data : { signedIn: false, error: r.error, status: r.status };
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
    if (!force && key === lastKey) { place(); return; }
    lastKey = key;
    chat = c;
    result = null;
    msg = "";
    render();
    if (!session?.signedIn || !c?.phone || c.group) return;
    const r = await lookup(c.phone, force);
    if (lastKey !== key) return; // another chat opened meanwhile
    result = r.ok === false ? { error: r.error } : r.ok ? r.data : r;
    render();
  }
  setInterval(() => refresh(false), 900);
  window.addEventListener("resize", place);
  setInterval(async () => { const was = session?.signedIn; await checkSession(); if (was !== session.signedIn) refresh(true); }, 120000);

  const sep = () => h("span", { class: "sep" }, "·");
  const close = () => h("button", { class: "x", title: "Indha chat-ku maraikka", onclick: () => { hiddenFor = lastKey; place(); } }, "×");
  function stagePill(lead) {
    const s = lead.deal || lead.stage || "New";
    return h("span", { class: `pill ${s === "Won" ? "won" : s === "Lost" ? "lost" : ""}` }, s);
  }

  function details() {
    const { lead: l, activities = [], tasks = [] } = result;
    const kv = [];
    const add = (k, v) => v && kv.push(h("span", {}, k), h("span", {}, String(v)));
    add("Phone", prettyPhone(l.phone));
    add("Stage", l.deal || l.stage);
    add("Owner", l.ownerName || "Unassigned");
    add("Company", l.company);
    add("Place", [l.city, l.state].filter(Boolean).join(", "));
    add("Source", l.source);
    add("Email", l.email);
    add("Value", l.value ? "₹" + Number(l.value).toLocaleString("en-IN") : "");
    add("Added", l.createdAt ? ago(l.createdAt) : "");
    add("Updated", l.updatedAt ? ago(l.updatedAt) : "");
    const out = [h("div", { class: "t" }, l.name || prettyPhone(l.phone)), h("div", { class: "kv" }, kv)];
    if (result.viewOnly) return [...out, h("div", { class: "sec muted" }, `Indha lead ${l.ownerName || "vera oruthar"} kitta irukku.`)];
    const next = [...tasks].sort((a, b) => Date.parse(a.due) - Date.parse(b.due))[0];
    if (next) out.push(h("div", { class: "sec" }, h("b", {}, `Next follow-up${tasks.length > 1 ? ` (${tasks.length} open)` : ""}`),
      h("div", { class: Date.parse(next.due) < Date.now() ? "late" : "" }, `${when(next.due)} — ${next.title}`)));
    const last = activities.find((a) => a.text && a.type !== "System") || activities.find((a) => a.text);
    if (last) out.push(h("div", { class: "sec" }, h("b", {}, `Last ${last.type || "update"} · ${ago(last.at)}`), h("div", { class: "note" }, last.text)));
    return out;
  }

  function render() {
    bar.className = "bar";
    if (card.style.display === "block") { if (result?.found) card.replaceChildren(...details()); else card.style.display = "none"; }
    bar.replaceChildren(...view());
    place();
  }

  function view() {
    const logo = h("span", { class: "logo", title: "Salesdesk" }, "S");
    if (!chat || chat.group) return [];
    if (!session) return [logo, h("span", { class: "muted" }, "Salesdesk…")];
    if (!session.signedIn) {
      return [logo, h("span", { class: "err" }, session.status === 401 || !session.error ? "Salesdesk login aagala" : session.error), h("span", { class: "grow" }),
        h("button", { onclick: () => send("openCrm", {}) }, "Login"), h("button", { class: "ghost", onclick: () => refresh(true) }, "Retry"), close()];
    }
    if (!chat.phone) return [logo, ...noPhone()];
    if (!result) return [logo, h("span", { class: "muted" }, `${prettyPhone(chat.phone)} check pannudhu…`)];
    if (result.error) return [logo, h("span", { class: "err" }, result.error), h("span", { class: "grow" }), h("button", { class: "ghost", onclick: () => refresh(true) }, "Retry"), close()];
    if (!result.found) return [logo, ...notALead()];
    const l = result.lead;
    bar.classList.add("found");
    const place2 = [l.city, l.state].filter(Boolean).join(", ");
    return [logo,
      h("span", { class: "name", title: l.name || "" }, l.name || prettyPhone(l.phone)),
      stagePill(l),
      sep(), h("span", { class: "muted" }, `Owner: ${l.ownerName || "Unassigned"}`),
      l.company && sep(), l.company && h("span", { class: "muted" }, l.company),
      place2 && sep(), place2 && h("span", { class: "muted" }, place2),
      h("span", { class: "grow" }),
      result.viewOnly ? h("span", { class: "muted" }, "Vera oruthar lead") : h("button", { onclick: () => send("openCrm", { leadId: l.id }) }, "Open lead"),
      close()];
  }

  function notALead() {
    bar.classList.add("none");
    const isNumberTitle = PHONE_TEXT.test(chat.title || "");
    const add = async () => {
      if (busy) return;
      busy = true; render();
      const r = await send("createLead", { lead: { name: (!isNumberTitle && chat.title) || prettyPhone(chat.phone), phone: "+" + digits(chat.phone), source: "WhatsApp" } });
      busy = false;
      cache.delete(chat.phone);
      if (!r.ok && r.status !== 409) { msg = r.error || "Error"; render(); return; }
      lastKey = ""; refresh(false);
    };
    return [h("span", { class: "name" }, prettyPhone(chat.phone)), sep(), h("span", { class: "muted" }, "Salesdesk-la lead illa"),
      msg && h("span", { class: "err" }, msg), h("span", { class: "grow" }),
      h("button", { disabled: busy, onclick: add }, busy ? "Adding…" : "+ Add lead"), close()];
  }

  function noPhone() {
    const input = h("input", { placeholder: "Mobile number", inputmode: "tel" });
    const go = () => {
      const d = digits(input.value);
      if (d.length < 10) { msg = "Full number type pannunga"; render(); return; }
      remember(chat.title, d);
      lastKey = ""; refresh(false);
    };
    input.addEventListener("keydown", (e) => e.key === "Enter" && go());
    return [h("span", { class: "muted", title: "Header-la name click panni Contact info open pannunga — number auto-va edukkum" }, "Number theriyala (Contact info open pannunga)"),
      msg && h("span", { class: "err" }, msg), h("span", { class: "grow" }), input, h("button", { class: "ghost", onclick: go }, "Check"), close()];
  }
})();
