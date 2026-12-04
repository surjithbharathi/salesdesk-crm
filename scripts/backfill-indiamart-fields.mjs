// One-time backfill: copies the enquiry's own words (product, category, message, city, state, IndiaMART code, when it
// came in) from the marketplace_enquiries table onto each lead as lead.marketplace.*, and sets lead.productInterest
// where it is still empty. New enquiries get these fields when they arrive (marketplace-leads.mjs).
//
//   node scripts/backfill-indiamart-fields.mjs                 shows what would change (nothing is saved)
//   node scripts/backfill-indiamart-fields.mjs --apply         saves it
//
// The database is CRM_DB (default data/crm.sqlite). Run it inside the CRM container, where CRM_DB points at the live
// database; take a backup first. Only empty fields are filled: nothing a person typed is replaced, updatedAt is left
// alone (this is not a customer change), and nothing is sent to TeleCRM. Safe to run more than once.
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { enquiryFields } from "../marketplace-leads.mjs";
import { productCategory } from "../mcp-analytics.mjs";

const apply = process.argv.includes("--apply");
const path = process.env.CRM_DB || fileURLToPath(new URL("../data/crm.sqlite", import.meta.url));
const db = new DatabaseSync(path);
const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='marketplace_enquiries'").get();
if (!has) { console.log("No marketplace_enquiries table in " + path + ": nothing to do"); process.exit(0); }

const getLead = db.prepare("SELECT body FROM records WHERE kind='leads' AND id=?");
const getAlias = db.prepare("SELECT body FROM records WHERE kind='leadAliases' AND id=?");
const save = db.prepare("UPDATE records SET body=? WHERE kind='leads' AND id=?");
function lead(id, depth = 0) {
  const r = getLead.get(id);
  if (r) return JSON.parse(r.body);
  const a = depth < 5 && getAlias.get(id);
  return a ? lead(JSON.parse(a.body).targetId, depth + 1) : null;
}

// the first enquiry of each lead is the one that made it; later ones are repeats
const rows = db.prepare("SELECT source, id, at, lead_id, body FROM marketplace_enquiries WHERE lead_id IS NOT NULL AND lead_id<>'' ORDER BY at").all();
const first = new Map();
for (const r of rows) if (!first.has(r.lead_id)) first.set(r.lead_id, r);

let seen = 0, changed = 0, interest = 0, missing = 0, broken = 0;
const examples = [];
const run = () => {
  for (const [leadId, r] of first) {
    seen++;
    let q;
    try { q = JSON.parse(r.body); } catch { broken++; continue; }
    const l = lead(leadId);
    if (!l) { missing++; continue; }
    const m = l.marketplace || { source: r.source, id: q.id || r.id, ...(q.type ? { type: q.type } : {}) };
    if (m.id && q.id && m.id !== q.id && m.source === r.source) {
      // the lead was made by another enquiry (merged leads): fill only from that one if it is in the table
      const own = rows.find((x) => x.source === m.source && x.id === m.id);
      if (own) try { q = JSON.parse(own.body); } catch {}
    }
    const add = {};
    for (const [k, v] of Object.entries(enquiryFields({ ...q, at: q.at || r.at }))) if (!m[k]) add[k] = v;
    const pi = !l.productInterest && (q.product || q.message || l.product) ? productCategory(l.product || q.product, q.category, q.message) : "";
    if (!Object.keys(add).length && !pi) continue;
    changed++; if (pi) interest++;
    if (examples.length < 5) examples.push({ lead: l.id, adds: Object.keys(add), productInterest: pi || undefined });
    if (apply) save.run(JSON.stringify({ ...l, ...(pi ? { productInterest: pi } : {}), marketplace: { ...m, ...add } }), l.id);
  }
};
if (apply) { db.exec("BEGIN IMMEDIATE"); try { run(); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; } }
else run();
db.close();

console.log(JSON.stringify({ database: path, mode: apply ? "applied" : "dry run (add --apply to save)", enquiriesWithLead: rows.length,
  leadsChecked: seen, leadsChanged: changed, productInterestSet: interest, leadsNotFound: missing, unreadableEnquiries: broken, examples }, null, 2));
