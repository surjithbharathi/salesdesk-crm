// Lead source attribution: where each lead really came from, and what it brought in.
// - original_source: the lead's source when it first arrived. Set once; imports, calls, re-enquiries and edits never change it.
// - ad_source: one of AD_SOURCES, from the source, the first WhatsApp message (and Meta's ad referral), or for leads uploaded
//   from Excel, the notes and activities written on them.
// - ad_detail: what else is known (ad id, headline, campaign tag, language, the note that named the source) and `basis`,
//   how ad_source was decided. A lead given only a default (basis "default") is upgraded when better evidence arrives.
// Revenue: ERPNext (FY 2026-27 on, read live) and Zoho Books (FY 2025-26, imported once) customers are matched to leads by
// the last 10 digits of any of their phones; the first-created lead of a customer gets the credit. Dealers count as Dealer.

export const AD_SOURCES = ["Meta Ads", "Google Ads", "WhatsApp Organic", "IndiaMART", "TradeIndia", "Website", "Inbound Call", "Outgoing Call", "Referral", "Dealer", "Unknown"];
export const DEALERS = ["Sree Lakshmi Industries", "Sri Balaji Industries", "Satyam Sales & Manufacturer"];
const WEAK = new Set(["default", "unmapped"]);
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const tail10 = (phone) => { const d = String(phone ?? "").replace(/\D/g, ""); return d.length >= 10 ? d.slice(-10) : ""; };
const ms = (v) => { const t = typeof v === "number" ? v : Date.parse(v || ""); return Number.isFinite(t) ? t : NaN; };
const dealerName = (name) => { const n = norm(name); return DEALERS.some((d) => n === norm(d) || n.startsWith(norm(d))); };

// ---------------------------------------------------------------- section 2: a source value -> ad source
// returns an ad source, "WHATSAPP" (decided by the first message), "EXCEL" (decided by the notes) or null (unmapped)
export function mapSource(raw) {
  const n = norm(raw), flat = n.replace(/ /g, "");
  if (!n) return null;
  if (["salesmax api", "webhook", "website", "wordpress"].includes(n)) return "Website";
  if (flat === "indiamart") return "IndiaMART";
  if (flat === "tradeindia") return "TradeIndia";
  if (flat === "googleads") return "Google Ads";
  // Google Ads leads never come by phone: a call is an inbound call, whatever ad the caller saw
  if (["incoming call", "phone call", "call logs", "superfone"].includes(n)) return "Inbound Call";
  if (n === "outgoing call") return "Outgoing Call";
  if (/^whats ?app\b/.test(n) || flat.startsWith("whatsapp")) return "WHATSAPP";
  if (flat === "excel") return "EXCEL";
  if (["referral", "reference"].includes(n)) return "Referral";
  if (n === "dealer") return "Dealer";
  return null;
}

// The Google Ads landing pages use the website's own form and write their name on a line of the message:
// "[Google Ads landing page: Tamil]" (or "Tamil, read in English"). Returns what stands after the colon, or "".
export const googleLandingOf = (message) => (/^\[Google Ads landing page: *([^\]\n]{1,60})\]\s*$/m.exec(String(message ?? ""))?.[1] || "").trim();
export function googleLandingSource(message) {
  const page = googleLandingOf(message);
  return page ? { ad_source: "Google Ads", ad_detail: { basis: "landing_page", landingPage: page, language: page.split(",")[0].trim() } } : null;
}

// ---------------------------------------------------------------- section 3: the first WhatsApp message
const META_DEFAULT = "Hello! Can I get more info on this?";
const GOOGLE_RE = /^hi,?\s*can i get more info on this in (\w+)/i;
// what the WhatsApp button of our Google ads writes: "Hello! I need price and details for a commercial Cold Press Oil
// Extraction Machine. Please assist me in Kannada or English." (customers sometimes add words of their own after it)
const GOOGLE_AD_RE = /^hello\W*i need price and details for a commercial cold press oil extraction machine\b/i;
// and the WhatsApp button of the Google Ads landing pages: "Hello Devi Industries, I saw your Cold Press Oil Machine page for
// Karnataka. Please send machine details and price. Kannada or English please."
const GOOGLE_PAGE_RE = /^hello devi industries\W*i saw your cold press oil machine page for ([^.\n]{2,60})/i;
const ASKED_LANGUAGE_RE = /\bassist me in\s+([a-z]+)|\b([a-z]+) or english please/i;
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s);
export function referralOf(r) {
  if (!r || typeof r !== "object") return null;
  const pick = { ctwaClid: r.ctwa_clid, adId: r.source_id, sourceType: r.source_type, sourceUrl: r.source_url, headline: r.headline, body: r.body };
  const out = Object.fromEntries(Object.entries(pick).filter(([, v]) => typeof v === "string" && v.trim()).map(([k, v]) => [k, v.trim().slice(0, 300)]));
  return out.ctwaClid || out.adId || out.sourceUrl || out.headline ? out : null;
}
export function classifyWhatsApp(text, referral) {
  const ref = referralOf(referral);
  if (ref) return { ad_source: "Meta Ads", ad_detail: { basis: "whatsapp_referral", ...ref } };
  const t = String(text ?? "").trim();
  if (t === META_DEFAULT) return { ad_source: "Meta Ads", ad_detail: { basis: "whatsapp_text", firstMessage: t } };
  const g = GOOGLE_RE.exec(t);
  if (g) {
    const campaign = /\[([A-Za-z]{1,4}\d{1,4})\]/.exec(t)?.[1];
    return { ad_source: "Google Ads", ad_detail: { basis: "whatsapp_text", language: cap(g[1]), ...(campaign ? { campaign } : {}), firstMessage: t.slice(0, 200) } };
  }
  const page = GOOGLE_PAGE_RE.exec(t);
  if (page || GOOGLE_AD_RE.test(t)) {
    const l = ASKED_LANGUAGE_RE.exec(t), language = cap(l?.[1] || l?.[2] || "");
    return { ad_source: "Google Ads", ad_detail: { basis: "whatsapp_text", ...(language ? { language } : {}), ...(page ? { landingPage: page[1].trim() } : {}), firstMessage: t.slice(0, 200) } };
  }
  return { ad_source: "WhatsApp Organic", ad_detail: { basis: t ? "whatsapp_text" : "default", ...(t ? { firstMessage: t.slice(0, 200) } : {}) } };
}

// ---------------------------------------------------------------- section 4: notes of leads uploaded from Excel
// "Details updated: phone: 91.., lead_source: IndiaMART, ..." (TeleCRM) or "Lead Source: X"
export function statedSource(text) {
  const t = String(text ?? "");
  const kv = /(?:^|[,\n]\s*)lead_source:\s*([^,\n]{1,60})/i.exec(t) || /^(?:Lead Source:|Lead (?:captured|received|came) from)\s*([^\n,]{1,60})/im.exec(t);
  return kv ? kv[1].trim() : "";
}
// keyword -> ad source. Names of marketplaces and ad platforms count wherever they appear; words that sales notes use for
// other things ("sent on WhatsApp", "call back", "web") count only next to a word that says where the lead came from.
const CUE = String.raw`(?:source|lead|enquiry|enquired|inquiry|enq|came|come|from|via|through|thru|saw|seen|watched|found|ad|ads|advert\w*)`;
const near = (kw) => new RegExp(String.raw`\b${CUE}\b\W+(?:\w+\W+){0,3}?${kw}|${kw}\W+(?:\w+\W+){0,1}?\b(?:lead|enquiry|inquiry|enq|ad|ads|customer)\b`, "i");
export const NOTE_RULES = [
  ["IndiaMART", /\bindia\s?mart\b/i],
  ["TradeIndia", /\btrade\s?india\b/i],
  ["Meta Ads", /\b(?:face\s?book|fb|meta)\b/i],
  ["Meta Ads", /\binsta(?:gram)?\b/i, "instagram"],
  ["Google Ads", /\byou\s?tube\b|\byt\b/i, "youtube"],
  ["Google Ads", /\bgoogle\b/i],
  ["Website", /\bweb\s?site\b|\bonline form\b/i],
  ["Website", near(String.raw`\bweb\b`)],
  ["Referral", /\b(?:reference|referred|referral|ref by|ref from|recommended by)\b/i],
  ["Dealer", near(String.raw`\bdealers?\b`)],
  ["Dealer", /\b(?:via|through|from|by)\s+(?:our\s+|the\s+)?dealers?\b|\bdealer\s+(?:reference|lead|enquiry)\b/i],
  ["WhatsApp Organic", near(String.raw`\bwhats\s?app\b`)],
  ["Inbound Call", /\b(?:incoming|inbound)\s+call\b|\bcalled us\b|\b(?:phone|call)\s+(?:enquiry|inquiry|enq)\b/i],
];
export function parseNotes(texts) {
  for (const t of texts) {
    const said = statedSource(t);
    if (said) {
      const m = mapSource(said);
      if (m && m !== "EXCEL" && m !== "WHATSAPP") return { ad_source: m, ad_detail: { basis: "notes_stated", stated: said } };
      if (m === "WHATSAPP") return { ad_source: "WhatsApp Organic", ad_detail: { basis: "notes_stated", stated: said } };
    }
    let best = null;
    for (const [src, re, tag] of NOTE_RULES) {
      const hit = re.exec(String(t ?? ""));
      if (hit && (!best || hit.index < best.index)) best = { src, tag, index: hit.index, word: hit[0] };
    }
    if (best) return { ad_source: best.src, ad_detail: { basis: "notes_keyword", keyword: best.word.slice(0, 40), ...(best.tag ? { assumed: best.tag } : {}), note: String(t).slice(0, 160) } };
  }
  return null;
}
// a short shape of a note, so notes that say the same thing count as one pattern
export const patternOf = (t) => String(t ?? "").toLowerCase().replace(/<[^>]+>/g, " ").replace(/\+?\d[\d\s-]{5,}\d/g, "#phone").replace(/\d+/g, "#").replace(/\s+/g, " ").trim().slice(0, 90);

// ---------------------------------------------------------------- one lead
// ctx: notesOf(lead) -> texts oldest first; firstIncoming(lead) -> {text, referral, at} | null; gateway(phoneKey) -> {ad_source, ad_detail} | null
export function originalOf(lead, ctx) {
  if (lead.original_source) return lead.original_source;
  // TeleCRM wrote the source the lead arrived with in its first "Details updated" line; TeleCRM later rewrites `source`
  for (const t of ctx.notesOf?.(lead) || []) { const s = statedSource(t); if (s) return s; }
  return lead.source || "";
}
export function decide(lead, ctx, original = originalOf(lead, ctx)) {
  const m = mapSource(original) ?? (original === lead.source ? null : mapSource(lead.source));
  const landing = (m === "Website" || m === "Google Ads") && lead.marketplace?.source === "website" ? googleLandingSource(lead.marketplace.message) : null;
  if (landing) return landing;
  if (m === "WHATSAPP") {
    const gw = ctx.gateway?.(lead.phoneKey);
    // the gateway does not know every Google Ads message: its "organic" is checked against the text again
    const again = gw?.ad_source === "WhatsApp Organic" && gw.ad_detail?.firstMessage ? classifyWhatsApp(gw.ad_detail.firstMessage) : null;
    if (again?.ad_source === "Google Ads") return again;
    if (gw && !WEAK.has(gw.ad_detail?.basis)) return gw;
    const first = ctx.firstIncoming?.(lead);
    const hint = first?.text || lead.telecrm?.fields?.query || lead.telecrm?.fields?.message || "";
    if (first?.referral || hint) return classifyWhatsApp(hint, first?.referral);
    return gw || classifyWhatsApp("", null);
  }
  if (m === "EXCEL") {
    for (const s of [lead.salesmax?.source2, lead.salesmax?.source3]) { const x = mapSource(s); if (x && x !== "EXCEL") return x === "WHATSAPP" ? { ad_source: "WhatsApp Organic", ad_detail: { basis: "salesmax_level", stated: s } } : { ad_source: x, ad_detail: { basis: "salesmax_level", stated: s } }; }
    return parseNotes(ctx.notesOf?.(lead) || []) || { ad_source: "Unknown", ad_detail: { basis: "default", why: "Excel upload; no source in the notes" } };
  }
  if (m) return { ad_source: m, ad_detail: { basis: "source" } };
  return { ad_source: "Unknown", ad_detail: { basis: "unmapped", source: String(original || "").slice(0, 80) } };
}

// A Google Ads lead shows "Google Ads" as its source; original_source keeps the channel it came through (WhatsApp, or Website
// for a landing page form). Returns that channel, or "" for every other lead.
export const channelOf = (lead) => (lead?.source === "Google Ads" && ["WhatsApp", "Website"].includes(lead.original_source) ? lead.original_source : "");

// what a lead save keeps: original_source never changes once set; ad_source changes only from a default to evidence
export function guardLead(v, old, ctx = {}) {
  const hint = v._firstMessage; delete v._firstMessage;
  const upgrade = v._attrUpgrade === true; delete v._attrUpgrade;
  if (old?.original_source) {
    v.original_source = old.original_source;
    if (!upgrade) { v.ad_source = old.ad_source; v.ad_detail = old.ad_detail; }
    return v;
  }
  if (old) { // a lead from before attribution: the backfill decides, a save leaves it alone
    if (!upgrade) { if ("ad_source" in old) v.ad_source = old.ad_source; else delete v.ad_source; if ("ad_detail" in old) v.ad_detail = old.ad_detail; else delete v.ad_detail; delete v.original_source; }
    return v;
  }
  const landed = v.source === "Google Ads" && v.marketplace?.source === "website" && googleLandingOf(v.marketplace.message);
  v.original_source = landed ? "Website" : String(v.source || "").slice(0, 120);
  if (!v.ad_source) {
    const d = decide(v, { ...ctx, firstIncoming: () => (hint ? { text: hint.text, referral: hint.referral } : null) }, v.original_source);
    v.ad_source = d.ad_source; v.ad_detail = d.ad_detail;
  }
  if (v.source === "WhatsApp" && v.ad_source === "Google Ads") v.source = "Google Ads";
  return v;
}

// ---------------------------------------------------------------- financial years (India: April to March)
export const fyOf = (date) => { const d = new Date(ms(date)); if (!Number.isFinite(d.getTime())) return ""; const y = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; return `${y}-${String(y + 1).slice(2)}`; };

export function createAttribution({ db, all, get, tx, erpApi = null, gatewayApi = null, now = () => Date.now(), log = () => {} }) {
  db.exec(`CREATE TABLE IF NOT EXISTS attr_revenue(src TEXT NOT NULL, fy TEXT NOT NULL, customer TEXT NOT NULL, name TEXT, amount REAL NOT NULL, invoices INTEGER, phones TEXT NOT NULL, first_at TEXT, updated_at TEXT, PRIMARY KEY(src, fy, customer));
    CREATE TABLE IF NOT EXISTS attr_runs(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, kind TEXT NOT NULL, dry INTEGER NOT NULL, summary TEXT NOT NULL);`);

  // ---- evidence for many leads at once
  function context(gateway = new Map()) {
    const notes = new Map(), first = new Map();
    for (const a of all("activities")) {
      if (!a.leadId || !a.text || !["Note", "System", "Integration"].includes(a.type)) continue;
      let l = notes.get(a.leadId); if (!l) notes.set(a.leadId, (l = []));
      l.push([ms(a.occurredAt || a.createdAt) || 0, String(a.text)]);
    }
    for (const l of notes.values()) l.sort((x, y) => x[0] - y[0]);
    for (const m of all("messages")) {
      if (m.direction !== "Incoming" || !m.leadId) continue;
      const at = ms(m.occurredAt || m.createdAt) || 0, cur = first.get(m.leadId);
      if (!cur || at < cur.at) first.set(m.leadId, { at, text: m.text || "", referral: m.referral || null });
    }
    return {
      notesOf: (lead) => (notes.get(lead.id) || []).map((x) => x[1]),
      firstIncoming: (lead) => first.get(lead.id) || null,
      gateway: (key) => gateway.get(String(key || "")) || null,
    };
  }
  // the gateway's own first-message verdicts (Meta referral included), all chats since `since`
  async function gatewayMap(since) {
    const out = new Map();
    if (!gatewayApi) return { map: out, error: "The WhatsApp gateway is not connected" };
    try {
      let cursor = "";
      for (let i = 0; i < 200; i++) {
        const page = await gatewayApi(`/api/attribution?since=${encodeURIComponent(since)}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
        for (const r of page?.rows || []) if (r.wa_id && r.ad_source) out.set(String(r.wa_id), { ad_source: r.ad_source, ad_detail: { ...(r.ad_detail || {}), basis: r.ad_detail?.basis || "gateway", firstAt: r.first_at } });
        cursor = page?.next || "";
        if (!cursor) break;
      }
      return { map: out };
    } catch (e) { return { map: out, error: "Gateway attribution could not be read: " + e.message }; }
  }

  // ---- sections 2-4: dry run (default) or write
  async function backfill({ dryRun = true, since = "2026-11-01", limitPatterns = 80 } = {}) {
    const gw = await gatewayMap(since);
    const ctx = context(gw.map);
    const leads = all("leads").filter((l) => !l.mergedInto);
    const by = {}, basis = {}, unmapped = {}, assumed = {}, unparsed = new Map(), changes = [];
    let excel = 0, excelFound = 0, already = 0;
    for (const l of leads) {
      const original = originalOf(l, ctx);
      let d = decide(l, ctx, original);
      if (l.original_source && l.ad_source && !WEAK.has(l.ad_detail?.basis) && (WEAK.has(d.ad_detail?.basis) || d.ad_source === l.ad_source)) { d = { ad_source: l.ad_source, ad_detail: l.ad_detail }; already++; }
      by[d.ad_source] = (by[d.ad_source] || 0) + 1;
      basis[d.ad_detail.basis] = (basis[d.ad_detail.basis] || 0) + 1;
      if (d.ad_detail.basis === "unmapped") unmapped[original || "(empty)"] = (unmapped[original || "(empty)"] || 0) + 1;
      if (d.ad_detail.assumed) assumed[d.ad_detail.assumed] = (assumed[d.ad_detail.assumed] || 0) + 1;
      if (mapSource(original) === "EXCEL") {
        excel++;
        if (d.ad_source !== "Unknown") excelFound++;
        else for (const t of ctx.notesOf(l)) { const p = patternOf(t); if (p) unparsed.set(p, (unparsed.get(p) || 0) + 1); }
      }
      const next = { original_source: l.original_source || String(original || "").slice(0, 120), ad_source: d.ad_source, ad_detail: d.ad_detail };
      if (l.original_source !== next.original_source || l.ad_source !== next.ad_source || JSON.stringify(l.ad_detail || null) !== JSON.stringify(next.ad_detail)) changes.push([l.id, next]);
    }
    const summary = {
      dryRun, leads: leads.length, willChange: changes.length, keptAsIs: already, byAdSource: Object.fromEntries(AD_SOURCES.map((s) => [s, by[s] || 0])), byBasis: basis,
      gateway: gw.error ? { error: gw.error } : { chatsClassified: gw.map.size, since },
      unmappedSources: Object.entries(unmapped).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([source, leads]) => ({ source, leads })),
      excel: { leads: excel, sourceFound: excelFound, unknown: excel - excelFound, assumedKeywords: assumed,
        unparsedNotePatterns: [...unparsed.entries()].sort((a, b) => b[1] - a[1]).slice(0, limitPatterns).map(([pattern, notes]) => ({ pattern, notes })) },
    };
    if (!dryRun) {
      const write = db.prepare("UPDATE records SET body=json_set(body,'$.original_source',?,'$.ad_source',?,'$.ad_detail',json(?)) WHERE kind='leads' AND id=?");
      for (let i = 0; i < changes.length; i += 2000) tx(() => { for (const [id, n] of changes.slice(i, i + 2000)) write.run(n.original_source, n.ad_source, JSON.stringify(n.ad_detail), id); });
      summary.written = changes.length;
    }
    db.prepare("INSERT INTO attr_runs(at,kind,dry,summary) VALUES(?,?,?,?)").run(new Date(now()).toISOString(), "backfill", dryRun ? 1 : 0, JSON.stringify({ ...summary, excel: { ...summary.excel, unparsedNotePatterns: undefined } }));
    log(`attribution backfill ${dryRun ? "dry run" : "written"}: ${changes.length} of ${leads.length} leads`);
    return summary;
  }

  // a later message that carries Meta's ad referral (a click on a Click-to-WhatsApp ad) upgrades a WhatsApp lead to Meta Ads
  function onWhatsApp(leadId, { text, referral } = {}) {
    const l = get("leads", leadId), ref = referralOf(referral);
    if (!ref || !l?.original_source || mapSource(l.original_source) !== "WHATSAPP" || l.ad_detail?.basis === "whatsapp_referral" || l.ad_source === "Google Ads") return null;
    const d = classifyWhatsApp(text, referral); d.ad_detail.later = true; // the chat began before this ad click
    db.prepare("UPDATE records SET body=json_set(body,'$.ad_source',?,'$.ad_detail',json(?)) WHERE kind='leads' AND id=?").run(d.ad_source, JSON.stringify(d.ad_detail), leadId);
    return d;
  }

  // Leads saved as WhatsApp whose first message is one of the Google Ads messages above become Google Ads. Runs at start and
  // finds nothing once corrected. Written directly: no workflow, no TeleCRM, and the lead's own times stay.
  function markGoogleWhatsApp() {
    // two reads of the messages in all: who wrote such a message, then the first message of each of them
    const rows = db.prepare(`WITH hits AS (SELECT DISTINCT json_extract(body,'$.leadId') id FROM records WHERE kind='messages' AND json_extract(body,'$.direction')='Incoming'
        AND (json_extract(body,'$.text') LIKE 'hello%i need price and details for a commercial%' OR json_extract(body,'$.text') LIKE 'hello%i saw your cold press oil machine page%' OR json_extract(body,'$.text') LIKE 'hi%can i get more info on this in %'))
      SELECT body FROM records WHERE kind='messages' AND json_extract(body,'$.direction')='Incoming' AND json_extract(body,'$.leadId') IN (SELECT id FROM hits)`).all().map((r) => JSON.parse(r.body));
    const first = new Map();
    for (const m of rows) { const at = ms(m.occurredAt || m.createdAt) || 0, cur = first.get(m.leadId); if (!cur || at < cur.at) first.set(m.leadId, { at, text: m.text || "", referral: m.referral }); }
    const write = db.prepare("UPDATE records SET body=json_set(body,'$.source','Google Ads','$.original_source',?,'$.ad_source',?,'$.ad_detail',json(?)) WHERE kind='leads' AND id=?");
    return tx(() => {
      let n = 0;
      for (const [id, m] of first) {
        const l = id && get("leads", id);
        if (!l || l.mergedInto || l.source !== "WhatsApp" || (l.original_source || "WhatsApp") !== "WhatsApp" || !["", "Unknown", "WhatsApp Organic", "Google Ads"].includes(l.ad_source || "")) continue;
        const d = classifyWhatsApp(m.text, m.referral);
        if (d.ad_source !== "Google Ads") continue;
        write.run("WhatsApp", d.ad_source, JSON.stringify(d.ad_detail), id); n++;
      }
      return n;
    });
  }
  try { const n = markGoogleWhatsApp(); if (n) log(`Google Ads: ${n} WhatsApp leads marked Google Ads`); } catch (e) { log("Google Ads WhatsApp leads: " + e.message); }

  // ---------------------------------------------------------------- section 6: revenue
  async function erpRows(path, errors) {
    const out = [];
    try {
    for (let start = 0; start < 100000; start += 500) {
      const rows = (await erpApi(`${path}&limit_start=${start}&limit_page_length=500`))?.data || [];
      out.push(...rows);
      if (rows.length < 500) break;
    }
    } catch (e) { if (!errors) throw e; errors.push(path.split("?")[0].replace("/api/resource/", "") + ": " + e.message); }
    return out;
  }
  const q = (o) => encodeURIComponent(JSON.stringify(o));
  // ERPNext from FY 2026-27: submitted sales invoices (credit notes subtract), net of GST, per customer and financial year
  async function refreshErpnext({ from = "2026-04-01" } = {}) {
    if (!erpApi) fail("ERPNext is not connected", 409);
    const errors = [];
    const inv = await erpRows(`/api/resource/Sales%20Invoice?fields=${q(["name", "customer", "customer_name", "posting_date", "net_total", "is_return", "contact_mobile"])}&filters=${q([["docstatus", "=", 1], ["posting_date", ">=", from]])}&order_by=${encodeURIComponent("posting_date asc")}`);
    const customers = await erpRows(`/api/resource/Customer?fields=${q(["name", "customer_name", "mobile_no", "alternate_mobile_no"])}&filters=${q([])}`, errors);
    const contacts = await erpRows(`/api/resource/Contact?fields=${q(["name", "phone", "mobile_no", "`tabDynamic Link`.link_doctype", "`tabDynamic Link`.link_name"])}&filters=${q([["Dynamic Link", "link_doctype", "=", "Customer"]])}`, errors);
    const contactPhones = await erpRows(`/api/resource/Contact?fields=${q(["name", "`tabContact Phone`.phone"])}&filters=${q([])}`, errors);
    const addresses = await erpRows(`/api/resource/Address?fields=${q(["name", "phone", "`tabDynamic Link`.link_doctype", "`tabDynamic Link`.link_name"])}&filters=${q([["Dynamic Link", "link_doctype", "=", "Customer"]])}`, errors);
    const phones = new Map(), names = new Map();
    const add = (cust, p) => { const t = tail10(p); if (!cust || !t) return; let s = phones.get(cust); if (!s) phones.set(cust, (s = new Set())); s.add(t); };
    for (const c of customers) { names.set(c.name, c.customer_name || c.name); add(c.name, c.mobile_no); add(c.name, c.alternate_mobile_no); }
    const contactCustomers = new Map();
    for (const c of contacts) { if (c.link_doctype && c.link_doctype !== "Customer") continue; add(c.link_name, c.phone); add(c.link_name, c.mobile_no); let s = contactCustomers.get(c.name); if (!s) contactCustomers.set(c.name, (s = new Set())); s.add(c.link_name); }
    for (const c of contactPhones) for (const cust of contactCustomers.get(c.name) || []) add(cust, c.phone);
    for (const a of addresses) if (!a.link_doctype || a.link_doctype === "Customer") add(a.link_name, a.phone);
    const sums = new Map();
    for (const i of inv) {
      add(i.customer, i.contact_mobile);
      const fy = fyOf(i.posting_date), k = i.customer + "\u0000" + fy;
      const s = sums.get(k) || { customer: i.customer, name: i.customer_name || names.get(i.customer) || i.customer, fy, amount: 0, invoices: 0, first: i.posting_date };
      s.amount += Number(i.net_total) || 0; s.invoices += Number(i.is_return) ? 0 : 1; if (i.posting_date < s.first) s.first = i.posting_date;
      sums.set(k, s);
    }
    const at = new Date(now()).toISOString();
    tx(() => {
      db.prepare("DELETE FROM attr_revenue WHERE src='erpnext'").run();
      const ins = db.prepare("INSERT INTO attr_revenue VALUES('erpnext',?,?,?,?,?,?,?,?)");
      for (const s of sums.values()) ins.run(s.fy, s.customer, s.name, Math.round(s.amount * 100) / 100, s.invoices, JSON.stringify([...(phones.get(s.customer) || [])]), s.first, at);
    });
    return { invoices: inv.length, customers: sums.size, ...(errors.length ? { phoneSourcesNotRead: errors } : {}), withPhone: [...sums.values()].filter((s) => phones.get(s.customer)?.size).length, total: Math.round([...sums.values()].reduce((a, s) => a + s.amount, 0)) };
  }
  // Zoho Books FY 2025-26, imported once: one row per customer with every phone and the FY sales without GST
  function importRevenue({ src = "zoho", fy = "2025-26", rows = [], replace = true, dryRun = true }) {
    if (!/^[a-z]{2,20}$/.test(src) || src === "erpnext") fail("src must be a short name other than erpnext");
    if (!/^\d{4}-\d{2}$/.test(fy)) fail("fy looks like 2025-26");
    const clean = [];
    for (const r of rows) {
      const customer = String(r.customer || r.name || "").trim().slice(0, 200), amount = Number(r.amount);
      if (!customer || !Number.isFinite(amount)) continue;
      const ph = [...new Set((Array.isArray(r.phones) ? r.phones : [r.phones]).map(tail10).filter(Boolean))];
      clean.push({ customer, name: String(r.name || customer).slice(0, 200), amount: Math.round(amount * 100) / 100, invoices: Number(r.invoices) || null, phones: ph });
    }
    const out = { src, fy, rows: clean.length, skipped: rows.length - clean.length, withPhone: clean.filter((r) => r.phones.length).length, total: Math.round(clean.reduce((a, r) => a + r.amount, 0)) };
    if (dryRun) return { dryRun: true, ...out };
    const at = new Date(now()).toISOString();
    tx(() => {
      if (replace) db.prepare("DELETE FROM attr_revenue WHERE src=? AND fy=?").run(src, fy);
      const ins = db.prepare("INSERT INTO attr_revenue VALUES(?,?,?,?,?,?,?,NULL,?) ON CONFLICT(src,fy,customer) DO UPDATE SET amount=amount+excluded.amount, phones=excluded.phones, updated_at=excluded.updated_at");
      for (const r of clean) ins.run(src, fy, r.customer, r.name, r.amount, r.invoices, JSON.stringify(r.phones), at);
    });
    return { saved: true, ...out };
  }

  // every customer's revenue, credited to the first-created lead with any of its phones (dealers: Dealer)
  function credits() {
    const leadsByPhone = new Map();
    for (const l of all("leads")) {
      if (l.mergedInto) continue;
      for (const p of [l.phone, ...String(l.salesmax?.otherPhones || "").split(",")]) {
        const t = tail10(p); if (!t) continue;
        const cur = leadsByPhone.get(t);
        if (!cur || ms(l.createdAt) < ms(cur.createdAt)) leadsByPhone.set(t, l);
      }
    }
    return db.prepare("SELECT * FROM attr_revenue").all().map((r) => {
      const phones = JSON.parse(r.phones || "[]");
      let lead = null;
      for (const p of phones) { const l = leadsByPhone.get(p); if (l && (!lead || ms(l.createdAt) < ms(lead.createdAt))) lead = l; }
      const dealer = dealerName(r.name) || dealerName(r.customer);
      return { src: r.src, fy: r.fy, customer: r.customer, name: r.name, amount: r.amount, invoices: r.invoices, lead, ad_source: dealer ? "Dealer" : lead ? lead.ad_source || "Unknown" : "No lead found" };
    });
  }

  // ---------------------------------------------------------------- section 5/7: reports
  const QUOTED = /^(Quotation given|Closed)$/;
  const isWon = (l) => l.disposition === "Won" || l.deal === "Won" || ["Advance Received", "Machine Dispatched", "Machine Delivered - Need to Start"].includes(l.deal);
  const isQuoted = (l, quoted) => isWon(l) || QUOTED.test(l.stage || "") || ["Quotation Shared", "Loan Document Collected", "Loan in Process"].includes(l.deal) || quoted.has(tail10(l.phone));
  const monthOf = (d) => String(d || "").slice(0, 7) || "unknown";
  function sourceReport({ from, to, group_by = "ad_source", users = new Map() } = {}) {
    const f = from ? ms(from) : -Infinity, t = to ? ms(to.length === 10 ? to + "T23:59:59.999+05:30" : to) : Infinity;
    const keyOf = { ad_source: (l) => l.ad_source || "Not attributed yet", source: (l) => l.source || "(none)", owner: (l) => users.get(l.owner)?.name || l.owner || "Unassigned", month: (l) => monthOf(l.createdAt) }[group_by];
    if (!keyOf) fail("group_by must be ad_source, source, owner or month");
    const quoted = new Set(db.prepare("SELECT DISTINCT phone FROM erp_docs WHERE kind='Quotation'").all().map((r) => r.phone).filter(Boolean));
    const groups = new Map(), g = (k) => { let x = groups.get(k); if (!x) groups.set(k, (x = { group: k, leads: 0, quotations: 0, won: 0, dealValue: 0, revenue: {}, revenueCustomers: 0 })); return x; };
    for (const l of all("leads")) {
      if (l.mergedInto || l.archived) continue;
      const c = ms(l.createdAt); if (!(c >= f && c <= t)) continue;
      const x = g(keyOf(l)); x.leads++; if (isQuoted(l, quoted)) x.quotations++; if (isWon(l)) { x.won++; x.dealValue += Number(l.value) || 0; }
    }
    // revenue is by financial year and is not limited to leads created in the range: a sale is credited to the source of
    // the customer's first lead, whenever that lead came
    for (const r of credits()) {
      const k = group_by === "ad_source" ? r.ad_source : r.lead ? keyOf(r.lead) : "No lead found";
      const x = g(k); x.revenue[r.fy] = Math.round((x.revenue[r.fy] || 0) + r.amount); x.revenueCustomers++;
    }
    const rows = [...groups.values()].map((x) => ({ ...x, conversionPct: x.leads ? Math.round((x.won / x.leads) * 1000) / 10 : null, quotePct: x.leads ? Math.round((x.quotations / x.leads) * 1000) / 10 : null, dealValue: Math.round(x.dealValue), revenueTotal: Object.values(x.revenue).reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.leads - a.leads || b.revenueTotal - a.revenueTotal);
    const fys = [...new Set(rows.flatMap((r) => Object.keys(r.revenue)))].sort();
    const sources = db.prepare("SELECT src, fy, COUNT(*) n, ROUND(SUM(amount)) total, MAX(updated_at) updated FROM attr_revenue GROUP BY src, fy").all();
    return { from: from || null, to: to || null, group_by, rows, financialYears: fys, revenueData: sources,
      notes: ["Won = disposition Won or a won pipeline step; quotations also count ERPNext quotations on the number.", "Revenue is net of GST: ERPNext net_total of submitted invoices (credit notes subtract) and the Zoho Books import. It is credited per financial year to the first lead of each customer (matched on the last 10 digits of any phone), dealers to Dealer."] };
  }
  // dashboard funnel per ad source for leads created in a range
  function funnel({ from, to } = {}) {
    const r = sourceReport({ from, to, group_by: "ad_source" });
    return { rows: r.rows.filter((x) => x.leads || x.revenueTotal).map(({ group, leads, quotations, won, revenue, revenueTotal }) => ({ adSource: group, leads, quotations, won, revenue, revenueTotal })), financialYears: r.financialYears };
  }
  function status() {
    const runs = db.prepare("SELECT at, kind, dry, summary FROM attr_runs ORDER BY id DESC LIMIT 5").all().map((r) => ({ at: r.at, kind: r.kind, dryRun: Boolean(r.dry), summary: JSON.parse(r.summary) }));
    const revenue = db.prepare("SELECT src, fy, COUNT(*) customers, ROUND(SUM(amount)) total, MAX(updated_at) updated FROM attr_revenue GROUP BY src, fy").all();
    const leads = all("leads").filter((l) => !l.mergedInto), attributed = leads.filter((l) => l.ad_source).length;
    return { leads: leads.length, attributed, notYet: leads.length - attributed, revenue, runs };
  }
  return { backfill, onWhatsApp, refreshErpnext, importRevenue, credits, sourceReport, funnel, status, context, gatewayMap };
}
