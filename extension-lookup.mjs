// The Salesdesk Chrome extension (chrome-extension/) asks "is this phone number a lead?" while a WhatsApp Web chat is open.
// The whole CRM state is far too big for that, so it reads one lead here: the lead, its recent history and open follow-ups,
// with the same rules as the screens (a staff member sees their own and open leads; a colleague's lead only by name and owner).
import { phoneParts } from "./lead-phone.mjs";
import { openUnassigned } from "./user-scope.mjs";

// The extension's fixed ID (the "key" in chrome-extension/manifest.json). Its writes carry this Origin.
export const EXTENSION_ORIGIN = "chrome-extension://klebcpikncpilfnpjehjcloeadfdnhon";

// More extension IDs (a rebuilt or store copy) from EXTENSION_ORIGINS, comma separated
export function extensionOrigins(env = "") {
  const extra = String(env || "").split(",").map((o) => o.trim()).filter(Boolean);
  for (const o of extra) if (!/^chrome-extension:\/\/[a-p]{32}$/.test(o)) throw Error("EXTENSION_ORIGINS must be chrome-extension://<32-letter id> origins");
  return [EXTENSION_ORIGIN, ...extra];
}

const LEAD_FIELDS = ["id", "name", "company", "phone", "email", "city", "state", "language", "source", "stage", "deal", "disposition", "owner", "value", "archived", "repeat", "createdAt", "updatedAt", "firstTouchAt", "list"];
const pick = (v, keys) => Object.fromEntries(keys.filter((k) => v[k] !== undefined).map((k) => [k, v[k]]));
const when = (x) => { const v = x.occurredAt || x.startedAt || x.createdAt || ""; return typeof v === "number" ? new Date(v).toISOString() : String(v); };

// viewer: { id, member, calls, messages, canCall(lead) }
// read: { leadByKey(key), lead(id), activities(leadId), tasks(leadId), nameOf(userId) }
// (synced phone calls are activities too, so they come with the history)
export function lookupPhone(raw, viewer, read) {
  let key;
  try { key = phoneParts(raw).phoneKey; } catch { key = ""; }
  if (!key) return { found: false, phone: String(raw || ""), valid: false };
  let lead = read.leadByKey(key);
  for (let hops = 0; lead?.mergedInto && hops < 5; hops++) lead = read.lead(lead.mergedInto) || null;
  if (!lead) return { found: false, phone: "+" + key, valid: true };
  const ownerName = lead.owner ? read.nameOf(lead.owner) || "Someone else" : "";
  if (viewer.member && lead.owner !== viewer.id && !openUnassigned(lead))
    return { found: true, viewOnly: true, lead: { id: lead.id, name: lead.name || "", phone: lead.phone || "", stage: lead.deal || lead.stage || "", archived: Boolean(lead.archived), ownerName } };
  const activities = read.activities(lead.id)
    .filter((a) => (viewer.calls || a.type !== "Call") && (viewer.messages || a.type !== "Message"))
    .sort((a, b) => when(b).localeCompare(when(a)))
    .slice(0, 20)
    .map((a) => ({ id: a.id, type: a.type, text: String(a.text || "").slice(0, 600), outcome: a.outcome || "", direction: a.direction || "", at: when(a) }));
  const tasks = read.tasks(lead.id)
    .filter((t) => t.status !== "Done" && (!viewer.member || t.owner === viewer.id))
    .sort((a, b) => String(a.due).localeCompare(String(b.due)))
    .slice(0, 10)
    .map((t) => ({ id: t.id, title: t.title || "", due: t.due || "", status: t.status || "Open", owner: t.owner || "" }));
  return { found: true, lead: { ...pick(lead, LEAD_FIELDS), ownerName }, activities, tasks, canCall: viewer.canCall(lead) };
}
