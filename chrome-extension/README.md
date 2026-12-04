# Salesdesk for WhatsApp Web (Chrome extension)

WhatsApp Web-la oru chat open pannina, andha number Salesdesk-la lead-a irundha, right side panel-la lead details varum.

## Enna pannum

- **Lead details**: name, company, owner, place, source, stage, value, last updated.
- **📞 Call**: Salesdesk phone app vazhiya ungal phone-la call start aagum (CRM-oda "Call from web CRM" maadhiri).
- **Pipeline step** maathalaam. "Lost" choose panna reason kekkum.
- **Note add** pannalaam.
- **Follow-up** set pannalaam, open follow-up-a **✓ Done** pannalaam.
- **History**: notes, calls, messages, system changes (pudhusu mela).
- **Lead illana**: "+ Add as new lead" (source = WhatsApp). Requirement type panna adhu note-a save aagum.
- **Vera staff-oda lead-a irundha**: yaar kitta irukku, stage mattum kaattum (details illa).
- **Group chat** na lead check pannadhu.
- Toolbar icon (popup): connection status, number search, WhatsApp Web / CRM open.

Password, API key edhuvum extension kekkadhu, save pannadhu. Chrome-la already login aana Salesdesk session-a dhaan use pannum.

## Install (oru thadava)

1. Indha `chrome-extension` folder-a computer-la vechirunga (eg. `E:\CRM - CLAUDE\wt-chrome-ext\chrome-extension`). Folder-a delete/move pannadheenga.
2. Chrome-la address bar-la `chrome://extensions` type panni Enter.
3. Right top-la **Developer mode** on pannunga.
4. **Load unpacked** click panni, indha `chrome-extension` folder-a select pannunga.
5. "Salesdesk for WhatsApp Web" varum. Puzzle icon (🧩) → Salesdesk-a **pin** pannunga.
6. Adhe Chrome-la `https://crm.deviindustries.com` open panni login pannunga. (Vera address use panna: toolbar icon → Settings.)
7. `https://web.whatsapp.com` open pannunga. Right side-la **Salesdesk** panel varum. Mooda **×**, thirumba open panna right side-la irukkura **SALESDESK** tab.

Code update aana: `chrome://extensions` → Salesdesk card-la **↻ (reload)** → WhatsApp Web tab-a refresh (F5).

## Number eppadi kandupidikkum

1. Chat messages-la irukkura WhatsApp ID-la irundhu (save pannadha number-ku).
2. Chat title number-a irundha.
3. Saved contact-ku number theriyalana: header-la name click panni **Contact info** open pannunga — number auto-va eduthu, andha chat-ku nyabagam vechukkum.
4. Illana panel-la number type panni **Check**.

## Call work aaga

Phone-la Salesdesk app open panni, Settings → **Call from web CRM** on pannunga. Company SIM choose panni irukkanum.

## Technical notes

- Manifest V3. `background.js` (service worker) mattum dhaan CRM-ku pesum; WhatsApp page-la irukkura `whatsapp.js` message vazhiya kekkum. Panel closed shadow DOM-la irukku.
- Extension ID fixed: `klebcpikncpilfnpjehjcloeadfdnhon` (manifest `key`). Server `allowedOrigins`-la idhu irukku (`extension-lookup.mjs`), adhanaala extension-la irundhu write (note, lead, call) work aagum. Vera ID-ku server env `EXTENSION_ORIGINS=chrome-extension://<id>`.
- Server endpoint: `GET /api/extension/lookup?phone=...` — oru number-oda lead, last 20 history, open follow-ups. Staff-ku same rules (own + open leads; colleague lead name/owner mattum).
- Writes use the existing routes: `POST /api/leads`, `PATCH /api/leads/:id`, `POST /api/activities`, `POST/PATCH /api/tasks`, `POST /api/click-to-call/request`.
- CRM address maatha: toolbar popup → Settings.
- WhatsApp Web page design maathina number detect panradhu break aagalaam (`currentChat()` in `whatsapp.js`); appo number type panni use pannalaam.
