// The Salesdesk ribbon on WhatsApp Web: a thin bar under the open chat's header with that number's lead (name, owner, stage, place) and "Open lead".
(() => {
  if (window.__salesdeskPanel) return;
  window.__salesdeskPanel = true;
  const { send, h, digits, prettyPhone, ago, when, tomorrowAt10 } = SD;
  const SIDE = 380;

  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; }
  .bar { position: fixed; z-index: 2147483000; display: none; align-items: center; gap: 12px; padding: 16px 18px; min-width: 380px; max-width: 460px;
    background: #fff; color: #1f2328; border-radius: 12px; box-shadow: 0 4px 16px rgba(0,0,0,.25); font-size: 13px; line-height: 1.3; }
  .bar.mini { min-width: 0; padding: 0; border-radius: 50%; background: transparent; box-shadow: none; }
  .ico { position: relative; width: 42px; height: 42px; border-radius: 50%; background: #efe9ff; color: #6d4bd8; display: inline-flex; align-items: center; justify-content: center; font-size: 20px; flex: none; }
  .ico.s { background: linear-gradient(135deg, #1f6feb, #7c3aed); color: #fff; font-weight: 800; font-size: 19px; }
  .badge { position: absolute; top: -4px; right: -4px; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 9px; background: #fff; color: #1f2328; border: 1px solid #d0d7de; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }
  .badge.due { background: #cf222e; color: #fff; border-color: #cf222e; }
  .col { display: flex; flex-direction: column; gap: 6px; min-width: 0; flex: 1; }
  .line { display: flex; align-items: center; gap: 8px; min-width: 0; white-space: nowrap; }
  .name { font-size: 17px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
  .muted { color: #656d76; overflow: hidden; text-overflow: ellipsis; }
  .chip { padding: 3px 10px; border-radius: 5px; background: #d0d7de; color: #24292f; font-size: 12px; font-weight: 600; flex: none; }
  .chip.won { background: #dafbe1; color: #1a7f37; } .chip.lost { background: #ffebe9; color: #cf222e; }
  .chip.ghost { background: #fff; border: 1px solid #d0d7de; border-radius: 999px; font-weight: 500; display: inline-flex; align-items: center; gap: 4px; }
  .link { background: transparent; border: 0; padding: 0; color: #1f6feb; cursor: pointer; font-size: 16px; line-height: 1; flex: none; }
  .link.dim { color: #8c959f; }
  .av { width: 38px; height: 38px; border-radius: 50%; background: #8b5cf6; color: #fff; display: inline-flex; align-items: center; justify-content: center; font-size: 16px; font-weight: 600; flex: none; }
  .av.none { background: #d0d7de; color: #57606a; }
  .fold { width: 26px; height: 26px; border-radius: 50%; border: 0; background: #f0f2f5; color: #57606a; cursor: pointer; font-size: 12px; align-self: flex-start; flex: none; }
  button.b { border: 0; background: linear-gradient(90deg, #1f6feb, #7c3aed); color: #fff; border-radius: 8px; padding: 7px 14px; cursor: pointer; font-size: 12px; font-weight: 600; flex: none; }
  button.b.ghost { background: #fff; color: #334155; border: 1px solid #e2e8f0; }
  button:disabled { opacity: .5; cursor: default; }
  .mini-btn { position: relative; width: 50px; height: 50px; border-radius: 50%; border: 0; background: linear-gradient(135deg, #1f6feb, #7c3aed); color: #fff; font-weight: 800; font-size: 18px; cursor: pointer; box-shadow: 0 2px 8px rgba(0,0,0,.3); }
  input { border: 1px solid #d0d7de; border-radius: 5px; padding: 5px 8px; font-size: 12px; width: 140px; }
  .err { color: #a40e26; white-space: normal; }
  .bar.found { cursor: pointer; padding: 0; width: 410px; max-width: 410px; flex-direction: column; align-items: stretch; gap: 0; overflow: hidden;
    border: 1px solid #e2e8f0; border-radius: 16px; box-shadow: 0 12px 32px rgba(15,23,42,.28); transition: box-shadow .15s, transform .15s; }
  .bar.found:hover { box-shadow: 0 16px 40px rgba(15,23,42,.36); transform: translateY(-1px); }
  .lead { display: flex; flex-direction: column; }
  .strip { height: 5px; background: linear-gradient(90deg, #1f6feb, #7c3aed, #db2777); }
  .lead .main { padding: 14px 16px 14px; }
  .hrow { display: flex; align-items: center; gap: 13px; }
  .cav { width: 54px; height: 54px; border-radius: 50%; flex: none; background: linear-gradient(135deg, #1f6feb, #7c3aed); color: #fff;
    display: inline-flex; align-items: center; justify-content: center; font-size: 20px; font-weight: 700; letter-spacing: .5px; box-shadow: 0 3px 10px rgba(79,70,229,.35); }
  .who { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1; }
  .nm { font-size: 19px; font-weight: 700; color: #0f172a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ph { font-size: 13.5px; color: #64748b; display: flex; align-items: center; gap: 6px; white-space: nowrap; }
  .brand { display: flex; align-items: center; gap: 6px; align-self: flex-start; font-size: 11px; font-weight: 700; color: #94a3b8; letter-spacing: .3px; }
  .brand i { font-style: normal; width: 18px; height: 18px; border-radius: 5px; background: linear-gradient(135deg, #1f6feb, #7c3aed); color: #fff; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; }
  .chips { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 13px; }
  .tag { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 999px; font-size: 12.5px; font-weight: 600; background: #f1f5f9; color: #334155; white-space: nowrap; }
  .tag .dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
  .tag.st { background: var(--bg); color: var(--fg); }
  .tag.late { background: #fee2e2; color: #b91c1c; }
  .tag.soon { background: #fef3c7; color: #92400e; }
  .acts { display: flex; gap: 8px; margin-top: 14px; }
  .acts button { flex: none; border-radius: 9px; padding: 9px 14px; font-size: 13px; font-weight: 600; cursor: pointer; border: 1px solid #e2e8f0; background: #fff; color: #334155; }
  .acts button:hover { background: #f8fafc; }
  .acts button.go { flex: 1; border: 0; color: #fff; background: linear-gradient(90deg, #1f6feb, #7c3aed); box-shadow: 0 3px 10px rgba(79,70,229,.3); }
  .acts button.go:hover { filter: brightness(1.07); }
  .side { position: fixed; z-index: 2147483000; top: 0; right: 0; bottom: 0; width: ${SIDE}px; display: none; flex-direction: column; background: #fff; color: #1f2328;
    border-left: 1px solid #d0d7de; font-size: 13px; line-height: 1.4; }
  .side .top { border-bottom: 1px solid #eaeef2; }
  .side .body { flex: 1; overflow-y: auto; padding: 10px 12px; }
  .side h5 { display: flex; align-items: center; margin: 4px 0 8px; font-size: 13px; font-weight: 600; color: #24292f; }
  .side h5 .grow { flex: 1; }
  .plus { width: 22px; height: 22px; border-radius: 50%; border: 0; background: #f0f2f5; color: #24292f; cursor: pointer; font-size: 14px; }
  .task { display: flex; gap: 8px; align-items: flex-start; padding: 7px 0; border-bottom: 1px solid #f0f2f5; }
  .task .col { gap: 1px; }
  .late { color: #cf222e; }
  .empty { text-align: center; color: #656d76; padding: 10px 0 6px; }
  .pill-btn { display: block; margin: 6px auto 0; border: 1px solid #6d4bd8; color: #6d4bd8; background: #fff; border-radius: 999px; padding: 4px 12px; font-size: 12px; cursor: pointer; }
  .form { border: 1px solid #d0d7de; border-radius: 8px; padding: 8px; margin: 8px 0; display: flex; flex-direction: column; gap: 6px; }
  .form input, .form textarea { width: 100%; font-size: 12px; padding: 5px 7px; border: 1px solid #d0d7de; border-radius: 5px; font-family: inherit; }
  .form textarea { min-height: 50px; resize: vertical; }
  .hist { padding: 6px 0; border-bottom: 1px solid #f0f2f5; }
  .hist .note { white-space: pre-wrap; word-break: break-word; }
  .card { position: fixed; z-index: 2147483001; width: 360px; display: none; background: #fff; color: #1f2328; border: 1px solid #d0d7de; border-radius: 8px;
    box-shadow: 0 8px 24px rgba(0,0,0,.18); padding: 12px 14px; font-size: 13px; line-height: 1.45; }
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

  // WhatsApp Web keeps its contacts in this page's IndexedDB ("model-storage"): saved names, and for chats that
  // only carry a privacy id ("...@lid") the real number. Read them (never written) to find a saved contact's number.
  const book = { byName: new Map(), byLid: new Map(), at: 0, loading: null };
  const jidPhone = (v) => { const m = /^(\d{8,15})@(?:c\.us|s\.whatsapp\.net)$/.exec(String(v || "")); return m ? m[1] : ""; };
  const lidOf = (v) => { const m = /^(\d{6,20})@lid$/.exec(String(v || "")); return m ? m[1] : ""; };
  const serial = (v) => (v && typeof v === "object" ? v._serialized || (v.user && v.server ? `${v.user}@${v.server}` : "") : v || "");
  async function loadBook() {
    if (book.loading) return book.loading;
    book.loading = (async () => {
      try {
        const dbs = (await indexedDB.databases?.()) || [];
        if (!dbs.some((d) => d.name === "model-storage")) return;
        const db = await new Promise((res, rej) => { const r = indexedDB.open("model-storage"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onupgradeneeded = () => r.transaction.abort(); });
        try {
          const stores = ["contact", "chat"].filter((n) => db.objectStoreNames.contains(n));
          const byName = new Map(), byLid = new Map();
          for (const name of stores) {
            const rows = await new Promise((res, rej) => { const q = db.transaction(name, "readonly").objectStore(name).getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => rej(q.error); });
            for (const r of rows) {
              if (!r || typeof r !== "object") continue;
              const id = serial(r.id);
              const phone = jidPhone(id) || jidPhone(serial(r.phoneNumber)) || jidPhone(serial(r.pn));
              if (!phone) continue;
              const lid = lidOf(id) || lidOf(serial(r.lid)) || lidOf(serial(r.lidJid));
              if (lid) byLid.set(lid, phone);
              for (const n of [r.name, r.shortName, r.formattedName, r.verifiedName, r.pushname]) {
                const k = typeof n === "string" ? n.trim() : "";
                if (!k) continue;
                const had = byName.get(k);
                byName.set(k, had && had !== phone ? "?" : phone); // "?" = two contacts share the name
              }
            }
          }
          book.byName = byName; book.byLid = byLid;
        } finally { db.close(); }
      } catch { /* storage not readable: fall back to the page */ }
      finally { book.at = Date.now(); book.loading = null; setTimeout(() => refresh(false), 0); }
    })();
    return book.loading;
  }
  loadBook();
  const fromBook = (title, lid) => {
    const p = (lid && book.byLid.get(lid)) || book.byName.get(title) || "";
    if (!p && Date.now() - book.at > 15000) loadBook(); // a new contact: read again (the 900 ms tick picks it up)
    return p === "?" ? "" : p;
  };

  function currentChat() {
    const main = document.querySelector("#main");
    if (!main) return null;
    const header = main.querySelector("header");
    const titleEl = header && (header.querySelector("span[dir='auto'][title]") || header.querySelector("span[dir='auto']") || header.querySelector("[title]"));
    const title = (titleEl?.getAttribute("title") || titleEl?.textContent || "").trim();
    let phone = "", group = false, lid = "", n = 0;
    // messages carry the chat's id: "false_919812345678@c.us_3EB0..." (a group is "...@g.us")
    for (const el of main.querySelectorAll("[data-id]")) {
      const id = el.getAttribute("data-id") || "";
      if (/@g\.us/.test(id)) { group = true; break; }
      const m = /^(?:true|false)_(\d{8,15})@c\.us/.exec(id);
      if (m) { phone = m[1]; break; }
      const l = /^(?:true|false)_(\d{6,20})@lid/.exec(id);
      if (l && !lid) lid = l[1];
      if (++n > 80) break;
    }
    if (!phone && PHONE_TEXT.test(title)) phone = digits(title);
    if (!phone && !group) phone = fromBook(title, lid);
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
  const side = h("div", { class: "side" });
  shadow.append(bar, card, side);
  const pageStyle = h("style", { id: "salesdesk-ext-page" });
  document.documentElement.append(pageStyle);
  let expanded = false; // the side panel with follow-ups is open
  chrome.storage.local.get("ribbonExpanded").then((r) => { expanded = !!r.ribbonExpanded; render(); });
  const setExpanded = (v) => { expanded = v; chrome.storage.local.set({ ribbonExpanded: v }); card.style.display = "none"; render(); };
  // a click on the card (not on one of its buttons) opens the side panel
  bar.addEventListener("click", (e) => { if (result?.found && !result.viewOnly && !mini && !e.composedPath().some((n) => n.tagName === "BUTTON")) setExpanded(true); });
  let form = null; // { title, due } while "+ Add followup" is open
  let noteText = "";
  // hovering the ribbon shows the lead's details under it
  let hideTimer = 0;
  const showCard = () => {
    clearTimeout(hideTimer);
    if (!result?.found || mini || sideOpen() || bar.style.display === "none") return;
    card.replaceChildren(...details());
    const r = bar.getBoundingClientRect();
    Object.assign(card.style, { display: "block", top: `${Math.round(r.bottom + 6)}px`, left: `${Math.round(Math.max(8, r.right - 360))}px` });
  };
  const hideCard = () => { clearTimeout(hideTimer); hideTimer = setTimeout(() => { card.style.display = "none"; card.replaceChildren(); }, 250); };
  bar.addEventListener("mouseenter", showCard);
  bar.addEventListener("mouseleave", hideCard);
  card.addEventListener("mouseenter", () => clearTimeout(hideTimer));
  card.addEventListener("mouseleave", hideCard);
  document.documentElement.append(host);
  let mini = false; // folded to a small round button
  chrome.storage.local.get("ribbonMini").then((r) => { mini = !!r.ribbonMini; render(); });
  const setMini = (v) => { mini = v; chrome.storage.local.set({ ribbonMini: v }); card.style.display = "none"; render(); };

  let session = null; // { signedIn, user }
  let chat = null; // { title, phone, group }
  let result = null; // lookup answer
  let msg = ""; // last error or "saved" text
  let busy = false;
  let lastKey = "";
  const cache = new Map(); // phone -> { at, data }

  // sit right under the open chat's header, as wide as the chat
  function place() {
    const header = document.querySelector("#main header");
    const show = header && chat && !chat.group;
    if (!show || !bar.childNodes.length) { bar.style.display = "none"; card.style.display = "none"; return; }
    // a floating card at the top right of the chat, under its header
    const r = header.getBoundingClientRect();
    Object.assign(bar.style, { display: "flex", top: `${Math.round(r.bottom + 8)}px`, right: `${Math.round(window.innerWidth - r.right + 16)}px` });
  }

  async function checkSession() {
    const r = await send("status");
    session = r.ok ? r.data : { signedIn: false, error: r.error, status: r.status };
    return session;
  }

  async function lookup(phone, force) {
    const hit = cache.get(phone);
    if (!force && hit && Date.now() - hit.at < 30000) return hit.data;
    // seen before: show it at once and bring it up to date behind the scenes
    if (!force && hit && Date.now() - hit.at < 600000) {
      send("lookup", { phone }).then((r) => {
        if (!r.ok) return;
        cache.set(phone, { at: Date.now(), data: r.data });
        if (chat?.phone === phone && JSON.stringify(r.data) !== JSON.stringify(result)) { result = r.data; render(); }
      });
      return hit.data;
    }
    const r = await send("lookup", { phone });
    if (r.ok) cache.set(phone, { at: Date.now(), data: r.data });
    return r;
  }

  let sessionP = null;
  async function refresh(force) {
    if (force) await checkSession();
    else if (!session && !sessionP) sessionP = checkSession().finally(() => { sessionP = null; render(); }); // in parallel with the lookup
    const c = currentChat();
    const key = c ? `${c.title}|${c.phone}|${c.group}` : "";
    if (!force && key === lastKey) { place(); return; }
    lastKey = key;
    chat = c;
    result = null;
    msg = "";
    form = null;
    noteText = "";
    render();
    if ((session && !session.signedIn) || !c?.phone || c.group) return;
    const r = await lookup(c.phone, force);
    if (lastKey !== key) return; // another chat opened meanwhile
    if (r.ok === false && r.status === 401) { session = { signedIn: false, status: 401 }; lastKey = ""; render(); return; }
    result = r.ok === false ? { error: r.error } : r.ok ? r.data : r;
    render();
  }
  // react as soon as WhatsApp opens another chat; the timer is only a fallback
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; refresh(false); }); })
    .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["title", "data-id"] });
  setInterval(() => refresh(false), 1500);
  window.addEventListener("resize", place);
  setInterval(async () => { const was = session?.signedIn; await checkSession(); if (was !== session.signedIn) refresh(true); }, 120000);

  const fold = () => h("button", { class: "fold", title: "Chinnadha aakku", onclick: () => setMini(true) }, "▲");
  const logo = () => h("span", { class: "ico s" }, "S");
  const short = (iso) => {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return "";
    const sec = Math.max(0, Math.round((Date.now() - t) / 1000));
    return sec < 60 ? `${sec}s` : sec < 3600 ? `${Math.round(sec / 60)}m` : sec < 86400 ? `${Math.round(sec / 3600)}h` : `${Math.round(sec / 86400)}d`;
  };
  const dueCount = () => (result?.tasks || []).filter((t) => Date.parse(t.due) < Date.now()).length;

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

  const sideOpen = () => expanded && !mini && chat && !chat.group && result?.found && !result.viewOnly;

  function render() {
    if (sideOpen()) {
      bar.replaceChildren();
      card.style.display = "none";
      side.replaceChildren(...sideView());
      side.style.display = "flex";
      pageStyle.textContent = `#app { width: calc(100vw - ${SIDE}px) !important; } #app > div { min-width: 0 !important; }`;
      place();
      return;
    }
    side.style.display = "none";
    side.replaceChildren();
    pageStyle.textContent = "";
    bar.className = "bar" + (mini ? " mini" : result?.found && !result.viewOnly ? " found" : "");
    if (card.style.display === "block") { if (result?.found && !mini) card.replaceChildren(...details()); else card.style.display = "none"; }
    bar.replaceChildren(...(chat && !chat.group ? (mini ? miniView() : view()) : []));
    place();
  }

  function miniView() {
    const n = result?.found ? (result.tasks || []).length : 0;
    return [h("button", { class: "mini-btn", title: result?.found ? `${result.lead.name || ""} — Salesdesk` : "Salesdesk", onclick: () => setMini(false) }, "S",
      n ? h("span", { class: `badge ${dueCount() ? "due" : ""}` }, String(n)) : null)];
  }

  function view() {
    if (!session && !result) return [logo(), h("span", { class: "muted" }, "Salesdesk…")];
    if (session && !session.signedIn) {
      return [logo(), h("div", { class: "col" }, h("span", { class: "err" }, session.status === 401 || !session.error ? "Salesdesk login aagala" : session.error),
        h("div", { class: "line" }, h("button", { class: "b", onclick: () => send("openCrm", {}) }, "Login"), h("button", { class: "b ghost", onclick: () => refresh(true) }, "Retry"))), fold()];
    }
    if (!chat.phone) return [logo(), ...noPhone()];
    if (!result) return [logo(), h("span", { class: "muted" }, `${prettyPhone(chat.phone)} check pannudhu…`)];
    if (result.error) return [logo(), h("div", { class: "col" }, h("span", { class: "err" }, result.error), h("div", { class: "line" }, h("button", { class: "b ghost", onclick: () => refresh(true) }, "Retry"))), fold()];
    if (!result.found) return [logo(), ...notALead()];
    return leadHead(fold());
  }

  const STAGE_COLORS = { New: ["#dbeafe", "#1d4ed8"], Won: ["#dcfce7", "#15803d"], Lost: ["#fee2e2", "#b91c1c"], "Later Purchase": ["#f1f5f9", "#475569"] };
  function stageTag(l) {
    const s = l.deal || l.stage || "New";
    const [bg, fg] = STAGE_COLORS[s] || ["#ede9fe", "#6d28d9"];
    return h("span", { class: "tag st", style: `--bg:${bg};--fg:${fg}` }, h("span", { class: "dot" }), s === "New" ? "New Lead" : s);
  }
  const initials = (name) => (String(name || "").trim().split(/\s+/).filter((w) => /\p{L}/u.test(w[0] || "")).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "#");

  function leadHead(end) {
    const l = result.lead;
    const tasks = [...(result.tasks || [])].sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
    const owner = l.ownerName || "";
    const late = dueCount();
    const copy = h("button", { title: "Number copy pannu", onclick: async () => { await navigator.clipboard.writeText(prettyPhone(l.phone)).catch(() => {}); copy.textContent = "✓ Copied"; setTimeout(() => { copy.textContent = "⧉ Copy"; }, 1200); } }, "⧉ Copy");
    const next = tasks[0];
    return [h("div", { class: "lead" },
      h("div", { class: "strip" }),
      h("div", { class: "main" },
        h("div", { class: "hrow" },
          h("span", { class: "cav" }, initials(l.name)),
          h("div", { class: "who" },
            h("span", { class: "nm", title: l.name || "" }, l.name || prettyPhone(l.phone)),
            h("span", { class: "ph" }, prettyPhone(l.phone), l.city && h("span", {}, "· " + l.city))),
          h("div", { class: "brand" }, h("i", {}, "S"), "SALESDESK", end)),
        h("div", { class: "chips" },
          stageTag(l),
          h("span", { class: "tag", title: owner ? `Owner: ${owner}` : "Owner illa" }, "👤 ", owner || "Unassigned"),
          h("span", { class: `tag ${late ? "late" : tasks.length ? "soon" : ""}`, title: next ? `${next.title} — ${when(next.due)}` : "" },
            "⏰ ", tasks.length ? `${tasks.length} follow-up${tasks.length > 1 ? "s" : ""}${late ? ` · ${late} late` : ` · ${when(next.due)}`}` : "No follow-up"),
          l.updatedAt && h("span", { class: "tag", title: "Last update" }, "🕘 ", short(l.updatedAt))),
        h("div", { class: "acts" },
          result.viewOnly ? h("span", { class: "muted", style: "align-self:center" }, "Vera oruthar-oda lead (view only)")
            : h("button", { class: "go", title: "CRM-la lead page open pannu", onclick: () => send("openCrm", { leadId: l.id }) }, "↗ Open lead"),
          copy,
          h("button", { title: "Refresh", onclick: () => { cache.delete(chat.phone); refresh(true); } }, "⟳"))))];
  }

  async function act(op, args) {
    if (busy) return null;
    busy = true; render();
    const r = await send(op, args);
    busy = false;
    msg = r.ok ? "" : r.error || "Error";
    if (r.ok && chat?.phone) {
      cache.delete(chat.phone);
      const again = await lookup(chat.phone, true);
      if (again.ok !== false) result = again.ok ? again.data : again;
    }
    render();
    return r;
  }

  function sideView() {
    const l = result.lead;
    const tasks = [...(result.tasks || [])].sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
    const close = h("button", { class: "fold", title: "Panel mooda", onclick: () => setExpanded(false) }, "▲");
    const list = tasks.length ? tasks.map((t) => h("div", { class: "task" },
      h("div", { class: "col" }, h("span", {}, t.title), h("span", { class: Date.parse(t.due) < Date.now() ? "late" : "muted" }, when(t.due))),
      h("button", { class: "b ghost", disabled: busy, onclick: () => act("completeTask", { id: t.id }) }, "✓ Done")))
      : [h("div", { class: "empty" }, "No call followup found")];
    let addForm = null;
    if (form) {
      const title = h("input", { value: form.title, placeholder: "Follow-up title" });
      title.addEventListener("input", () => { form.title = title.value; });
      const due = h("input", { type: "datetime-local", value: form.due });
      due.addEventListener("input", () => { form.due = due.value; });
      const save = async () => {
        const t = Date.parse(form.due);
        if (!form.title.trim() || !Number.isFinite(t)) { msg = "Title, date venum"; render(); return; }
        const r = await act("addTask", { leadId: l.id, title: form.title.trim(), due: new Date(t).toISOString() });
        if (r?.ok) { form = null; render(); }
      };
      addForm = h("div", { class: "form" }, title, due, h("div", { class: "line" }, h("button", { class: "b", disabled: busy, onclick: save }, busy ? "Saving…" : "Save"), h("button", { class: "b ghost", onclick: () => { form = null; render(); } }, "Cancel")));
    }
    const openForm = () => { form = { title: `Call ${l.name || ""}`.trim(), due: tomorrowAt10() }; render(); };
    const note = h("textarea", { placeholder: "Note (eg. quotation kettaanga)" });
    note.value = noteText;
    note.addEventListener("input", () => { noteText = note.value; });
    const saveNote = async () => { if (!noteText.trim()) return; const r = await act("addNote", { leadId: l.id, text: noteText.trim() }); if (r?.ok) { noteText = ""; render(); } };
    const hist = (result.activities || []).filter((a) => a.text).slice(0, 5);
    return [
      h("div", { class: "top" }, ...leadHead(close)),
      h("div", { class: "body" },
        msg && h("div", { class: "err" }, msg),
        h("h5", {}, h("span", { class: "grow" }, "Call followups"), h("button", { class: "plus", title: "Add followup", onclick: openForm }, "+")),
        addForm, ...list,
        !form && !tasks.length && h("button", { class: "pill-btn", onclick: openForm }, "+ Add followup"),
        h("h5", { style: "margin-top:16px" }, "Note"),
        h("div", { class: "form" }, note, h("div", { class: "line" }, h("button", { class: "b", disabled: busy, onclick: saveNote }, "Save note"))),
        hist.length && h("h5", { style: "margin-top:16px" }, "Recent"),
        ...hist.map((a) => h("div", { class: "hist" }, h("div", { class: "muted" }, `${a.type || ""} · ${ago(a.at)}`), h("div", { class: "note" }, a.text))))];
  }

  function notALead() {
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
    return [h("div", { class: "col" }, h("span", { class: "name" }, prettyPhone(chat.phone)), h("span", { class: "muted" }, "Salesdesk-la lead illa"), msg && h("span", { class: "err" }, msg)),
      h("button", { class: "b", disabled: busy, onclick: add }, busy ? "Adding…" : "+ Add lead"), fold()];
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
    return [h("div", { class: "col" }, h("span", { class: "name" }, chat.title || "Chat"),
      h("span", { class: "muted", title: "Header-la name click panni Contact info open pannunga — number auto-va edukkum" }, "Number theriyala — Contact info open pannunga"),
      msg && h("span", { class: "err" }, msg), h("div", { class: "line" }, input, h("button", { class: "b ghost", onclick: go }, "Check"))), fold()];
  }
})();
