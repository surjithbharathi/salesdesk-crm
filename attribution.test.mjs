import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mapSource, classifyWhatsApp, parseNotes, guardLead, createAttribution, fyOf, statedSource } from "./attribution.mjs";

test("section 2: source values map to ad sources; WhatsApp and Excel are decided later", () => {
  for (const s of ["Salesmax API", "Webhook", "Website", "WordPress"]) assert.equal(mapSource(s), "Website", s);
  assert.equal(mapSource("IndiaMart"), "IndiaMART"); assert.equal(mapSource("TradeIndia"), "TradeIndia");
  for (const s of ["Incoming call", "Phone call", "Call Logs", "Superfone"]) assert.equal(mapSource(s), "Inbound Call", s);
  assert.equal(mapSource("Outgoing call"), "Outgoing Call");
  for (const s of ["WhatsApp", "Whatsapp", "WhatsApp Business", "Whatsapp Cloud API"]) assert.equal(mapSource(s), "WHATSAPP", s);
  assert.equal(mapSource("Excel"), "EXCEL");
  assert.equal(mapSource("Manual"), null);
});

test("section 3: first WhatsApp message", () => {
  const ref = classifyWhatsApp("hi", { ctwa_clid: "abc", source_id: "120200", headline: "Oil machine", source_url: "https://fb.me/x" });
  assert.equal(ref.ad_source, "Meta Ads"); assert.equal(ref.ad_detail.adId, "120200"); assert.equal(ref.ad_detail.basis, "whatsapp_referral");
  assert.equal(classifyWhatsApp("Hello! Can I get more info on this?").ad_source, "Meta Ads");
  const g = classifyWhatsApp("Hi, can I get more info on this in Tamil [G1]");
  assert.equal(g.ad_source, "Google Ads"); assert.equal(g.ad_detail.language, "Tamil"); assert.equal(g.ad_detail.campaign, "G1");
  assert.equal(classifyWhatsApp("hi can i get more info on this in english").ad_detail.language, "English");
  assert.equal(classifyWhatsApp("Price of 2 HP chekku?").ad_source, "WhatsApp Organic");
  assert.equal(classifyWhatsApp("Hello! Can I get more info on this? price").ad_source, "WhatsApp Organic", "exact text only");
});

test("section 4: notes of Excel leads", () => {
  assert.equal(statedSource("Details updated: phone: 9198, name: X, lead_source: IndiaMART, query: hi"), "IndiaMART");
  assert.equal(parseNotes(["Details updated: phone: 9198, lead_source: TradeIndia"]).ad_source, "TradeIndia");
  assert.equal(parseNotes(["customer saw our video on youtube"]).ad_detail.assumed, "youtube");
  assert.equal(parseNotes(["enquiry from facebook ad, wants 5hp"]).ad_source, "Meta Ads");
  assert.equal(parseNotes(["Reference from Ravi sir"]).ad_source, "Referral");
  assert.equal(parseNotes(["lead came through our dealer in Salem"]).ad_source, "Dealer");
  assert.equal(parseNotes(["came via whatsapp"]).ad_source, "WhatsApp Organic");
  assert.equal(parseNotes(["sent quotation on whatsapp, call back tomorrow"]), null, "ordinary sales words are not a source");
  assert.equal(parseNotes(["not interested"]), null);
});

test("a new lead gets original and ad source once; later saves keep them", () => {
  const v = guardLead({ id: "1", source: "WhatsApp", _firstMessage: { text: "Hi, can I get more info on this in Telugu", referral: null } }, null);
  assert.equal(v.original_source, "WhatsApp"); assert.equal(v.ad_source, "Google Ads"); assert.equal(v._firstMessage, undefined);
  const later = guardLead({ ...v, source: "IndiaMART", original_source: "X", ad_source: "Unknown" }, v);
  assert.equal(later.original_source, "WhatsApp"); assert.equal(later.ad_source, "Google Ads");
  const old = guardLead({ id: "2", source: "Excel", ad_source: "Meta Ads" }, { id: "2", source: "Excel" });
  assert.equal(old.ad_source, undefined, "a lead from before attribution waits for the backfill");
  assert.equal(guardLead({ id: "3", source: "Incoming call" }, null).ad_source, "Inbound Call");
  assert.equal(fyOf("2026-03-31"), "2025-26"); assert.equal(fyOf("2026-04-01"), "2026-27");
});

function setup(gatewayRows = []) {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE records(kind TEXT, id TEXT, body TEXT, PRIMARY KEY(kind,id)); CREATE TABLE erp_docs(kind TEXT, name TEXT, phone TEXT, modified TEXT, body TEXT)");
  const all = (k) => db.prepare("SELECT body FROM records WHERE kind=?").all(k).map((r) => JSON.parse(r.body));
  const get = (k, id) => { const r = db.prepare("SELECT body FROM records WHERE kind=? AND id=?").get(k, id); return r ? JSON.parse(r.body) : null; };
  const put = (k, v) => db.prepare("INSERT INTO records VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body").run(k, v.id, JSON.stringify(v));
  const tx = (fn) => { db.exec("BEGIN"); try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } };
  const L = (id, phone, source, createdAt, extra = {}) => put("leads", { id, phone, phoneKey: phone.replace(/\D/g, ""), source, createdAt, stage: "New", ...extra });
  L("wa1", "+919800000001", "WhatsApp", "2026-11-05T05:00:00Z");
  L("wa2", "+919800000002", "Whatsapp Cloud API", "2026-11-06T05:00:00Z");
  L("ex1", "+919800000003", "Excel", "2026-06-01T05:00:00Z");
  L("ex2", "+919800000004", "Excel", "2026-06-02T05:00:00Z");
  L("im1", "+919800000005", "IndiaMART", "2026-01-10T05:00:00Z", { disposition: "Won", value: 100000 });
  L("im2", "+919800000005".replace("5", "5"), "Manual", "2026-02-10T05:00:00Z");
  db.prepare("UPDATE records SET id='im2' WHERE id='im2'").run();
  L("dl1", "+919800000009", "Manual", "2026-02-11T05:00:00Z");
  put("messages", { id: "m1", leadId: "wa2", direction: "Incoming", text: "Hello! Can I get more info on this?", occurredAt: "2026-11-06T05:00:00Z" });
  put("activities", { id: "a1", leadId: "ex1", type: "Note", text: "Enquiry from IndiaMART for 2 HP", occurredAt: "2026-06-01T06:00:00Z" });
  put("activities", { id: "a2", leadId: "ex2", type: "Note", text: "Asked for price list", occurredAt: "2026-06-02T06:00:00Z" });
  const gatewayApi = async () => ({ rows: gatewayRows, next: "" });
  const a = createAttribution({ db, all, get, tx, gatewayApi });
  return { db, a, get, all };
}

test("backfill: the dry run writes nothing and explains; the real run writes; gateway referral wins", async () => {
  const { a, get } = setup([{ wa_id: "919800000001", ad_source: "Meta Ads", ad_detail: { basis: "whatsapp_referral", adId: "777" }, first_at: 1 }]);
  const dry = await a.backfill({ dryRun: true });
  assert.equal(dry.dryRun, true); assert.equal(get("leads", "wa1").ad_source, undefined);
  assert.equal(dry.byAdSource["Meta Ads"], 2); assert.equal(dry.byAdSource.IndiaMART, 2); assert.equal(dry.byAdSource.Unknown, 3);
  assert.deepEqual(dry.unmappedSources.map((x) => x.source), ["Manual"]);
  assert.equal(dry.excel.leads, 2); assert.equal(dry.excel.sourceFound, 1);
  assert.equal(dry.excel.unparsedNotePatterns[0].pattern, "asked for price list");
  const done = await a.backfill({ dryRun: false });
  assert.equal(done.written, 7);
  assert.equal(get("leads", "wa1").ad_detail.adId, "777"); assert.equal(get("leads", "wa2").ad_source, "Meta Ads"); assert.equal(get("leads", "ex1").ad_source, "IndiaMART");
  assert.equal(get("leads", "ex1").original_source, "Excel");
  const again = await a.backfill({ dryRun: true });
  assert.equal(again.willChange, 0, "a second run changes nothing");
  // a later Click-to-WhatsApp ad click upgrades a WhatsApp lead; a message without a referral changes nothing
  assert.equal(a.onWhatsApp("wa2", { text: "hi" }), null);
  const up = a.onWhatsApp("wa2", { text: "hi", referral: { source_id: "555", headline: "2HP" } });
  assert.equal(up.ad_source, "Meta Ads"); assert.equal(get("leads", "wa2").ad_detail.adId, "555"); assert.equal(get("leads", "wa2").ad_detail.later, true);
  assert.equal(a.onWhatsApp("ex1", { referral: { source_id: "1" } }), null, "only WhatsApp leads");
});

test("revenue: Zoho import, credit to the first lead of the customer, dealers, report by financial year", async () => {
  const { a } = setup();
  await a.backfill({ dryRun: false });
  const preview = a.importRevenue({ src: "zoho", fy: "2025-26", rows: [{ customer: "Murugan Oil", phones: ["98000 00005"], amount: 250000 }, { customer: "Sree Lakshmi Industries", phones: ["9800000009"], amount: 900000 }, { customer: "Walk-in", phones: [], amount: 5000 }] });
  assert.equal(preview.dryRun, true); assert.equal(preview.withPhone, 2);
  a.importRevenue({ src: "zoho", fy: "2025-26", dryRun: false, rows: [{ customer: "Murugan Oil", phones: ["98000 00005"], amount: 250000 }, { customer: "Sree Lakshmi Industries", phones: ["9800000009"], amount: 900000 }, { customer: "Walk-in", phones: [], amount: 5000 }] });
  const c = a.credits();
  assert.equal(c.find((x) => x.customer === "Murugan Oil").ad_source, "IndiaMART");
  assert.equal(c.find((x) => x.customer === "Sree Lakshmi Industries").ad_source, "Dealer");
  assert.equal(c.find((x) => x.customer === "Walk-in").ad_source, "No lead found");
  const r = a.sourceReport({ group_by: "ad_source" });
  const im = r.rows.find((x) => x.group === "IndiaMART");
  assert.equal(im.leads, 2); assert.equal(im.won, 1); assert.equal(im.conversionPct, 50); assert.equal(im.revenue["2025-26"], 250000);
  assert.deepEqual(r.financialYears, ["2025-26"]);
  assert.throws(() => a.sourceReport({ group_by: "city" }), /group_by/);
  const f = a.funnel({ from: "2026-11-01", to: "2026-11-30" });
  assert.equal(f.rows.find((x) => x.adSource === "Meta Ads").leads, 1);
});

test("a new lead from a Google Ads landing page gets the ad source from the page's line", () => {
  const v = guardLead({ source: "Google Ads", marketplace: { source: "website", message: "Hi\n\n[Google Ads landing page: Tamil]\nForm: x" } }, null);
  assert.deepEqual([v.original_source, v.ad_source, v.ad_detail], ["Website", "Google Ads", { basis: "landing_page", landingPage: "Tamil", language: "Tamil" }]);
  assert.equal(mapSource("Google Ads"), "Google Ads");
});

test("the WhatsApp buttons of the Google ads and their landing pages are Google Ads", () => {
  const ad = classifyWhatsApp("Hello! I need price and details for a commercial Cold Press Oil Extraction Machine. Please assist me in Kannada or English.");
  assert.deepEqual([ad.ad_source, ad.ad_detail.language], ["Google Ads", "Kannada"]);
  assert.equal(classifyWhatsApp("Hello! I need price and details for a commercial Cold Press Oil Extraction Machine. Please assist me in  English only We want 20 kg").ad_source, "Google Ads");
  const page = classifyWhatsApp("Hello Devi Industries, I saw your Cold Press Oil Machine page for Andhra Pradesh & Telangana. Please send machine details and price. Telugu or English please.");
  assert.deepEqual([page.ad_source, page.ad_detail.language, page.ad_detail.landingPage], ["Google Ads", "Telugu", "Andhra Pradesh & Telangana"]);
  assert.equal(classifyWhatsApp("Hello, I need machine details. Tamil or English please.").ad_source, "WhatsApp Organic", "the website's own button");
  assert.equal(classifyWhatsApp("Hello! I need price and details for a commercial Cold Press Oil Extraction Machine.", { ctwa_clid: "x" }).ad_source, "Meta Ads");
  const v = guardLead({ id: "1", source: "WhatsApp", _firstMessage: { text: ad.ad_detail.firstMessage } }, null);
  assert.deepEqual([v.source, v.original_source, v.ad_source], ["Google Ads", "WhatsApp", "Google Ads"]);
  assert.equal(guardLead({ id: "2", source: "WhatsApp", _firstMessage: { text: "Hi" } }, null).source, "WhatsApp");
});

test("WhatsApp leads that began with a Google Ads message are corrected at start, others are left alone", () => {
  const { db, get, all } = setup();
  const put = (k, v) => db.prepare("INSERT INTO records VALUES(?,?,?)").run(k, v.id, JSON.stringify(v));
  const hello = "Hello! I need price and details for a commercial Cold Press Oil Extraction Machine. Please assist me in Telugu or English.";
  const lead = (id, extra = {}) => put("leads", { id, source: "WhatsApp", original_source: "WhatsApp", ad_source: "WhatsApp Organic", owner: "u1", updatedAt: "2026-12-20", ...extra });
  const said = (id, leadId, text, day) => put("messages", { id, leadId, direction: "Incoming", text, occurredAt: `2026-12-${day}T05:00:00Z` });
  lead("g1"); said("g1m", "g1", hello, 20); said("g1n", "g1", "price?", 21);
  lead("late"); said("l1", "late", "Hi", 18); said("l2", "late", hello, 20);
  lead("meta", { ad_source: "Meta Ads" }); said("mm", "meta", hello, 20);
  lead("im", { source: "IndiaMART", original_source: "IndiaMART" }); said("im1", "im", hello, 20);
  lead("old", { original_source: undefined, ad_source: undefined }); said("o1", "old", hello, 20);
  const tx = (fn) => fn(), logs = [];
  createAttribution({ db, all, get, tx, log: (m) => logs.push(m) });
  assert.deepEqual(logs, ["Google Ads: 2 WhatsApp leads marked Google Ads"]);
  const g = get("leads", "g1");
  assert.deepEqual([g.source, g.original_source, g.ad_source, g.ad_detail.language, g.owner, g.updatedAt], ["Google Ads", "WhatsApp", "Google Ads", "Telugu", "u1", "2026-12-20"]);
  assert.equal(get("leads", "old").source, "Google Ads");
  assert.deepEqual(["late", "meta", "im"].map((id) => get("leads", id).source), ["WhatsApp", "WhatsApp", "IndiaMART"]);
  createAttribution({ db, all, get, tx, log: (m) => logs.push(m) });
  assert.equal(logs.length, 1, "once only");
});
