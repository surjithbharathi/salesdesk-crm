# Salesdesk for WhatsApp Web (Chrome extension)

WhatsApp Web-la oru chat open pannina, chat-oda right top-la oru chinna **Salesdesk card** varum (TeleCRM maadhiri).

## Enna kaattum

- **Card**: ⏰ open follow-up count, customer name, **↗ Open lead**, ⧉ number copy, stage, last update (⟳ refresh), owner avatar.
- **Hover**: phone, stage, owner, company, place, source, value, next follow-up, last note.
- **Card click**: right side panel — Call followups (✓ Done, **+ Add followup**), note, recent history. **▲** mooda.
- **▲ (card-la)**: chinna round **S** button aagum; click panna thirumba varum.
- **↗ Open lead**: CRM-la andha lead page (CRM tab already open-a irundha adhulaye).
- **Lead illana**: "Salesdesk-la lead illa" + **+ Add lead** (source = WhatsApp).
- **Vera staff-oda lead**: name, stage, owner mattum. **Group chat**: card varadhu.
- Toolbar icon (popup): connection status, number search, WhatsApp Web / CRM open.

Password, API key edhuvum extension kekkadhu, save pannadhu. Chrome-la already login aana Salesdesk session-a dhaan use pannum.

## Install (oru thadava)

1. Indha `chrome-extension` folder-a computer-la vechirunga (eg. `E:\CRM - CLAUDE\wt-chrome-ext\chrome-extension`). Folder-a delete/move pannadheenga.
2. Chrome-la address bar-la `chrome://extensions` type panni Enter.
3. Right top-la **Developer mode** on pannunga.
4. **Load unpacked** click panni, indha `chrome-extension` folder-a select pannunga.
5. "Salesdesk for WhatsApp Web" varum. Puzzle icon (🧩) → Salesdesk-a **pin** pannunga.
6. Adhe Chrome-la `https://crm.deviindustries.com` open panni login pannunga. (Vera address use panna: toolbar icon → Settings.)
7. `https://web.whatsapp.com` open pannunga. Chat open pannina header-ku keezha **Salesdesk ribbon** varum.

Code update aana: `chrome://extensions` → Salesdesk card-la **↻ (reload)** → WhatsApp Web tab-a refresh (F5).

## Number eppadi kandupidikkum (automatic)

1. Chat messages-la irukkura WhatsApp ID-la irundhu (save pannadha number).
2. Chat title number-a irundha.
3. **Saved contact**: WhatsApp Web-oda sondha contact list (browser storage, read only) — saved name / privacy id moolama number edukkum.
4. Adhuvum illana: Contact info open pannunga, illa card-la number type panni **Check**.

## Technical notes

- Manifest V3. `background.js` (service worker) mattum dhaan CRM-ku pesum; WhatsApp page-la irukkura `whatsapp.js` message vazhiya kekkum. Card closed shadow DOM-la irukku. Saved contact number WhatsApp-oda IndexedDB `model-storage` (contact/chat) la irundhu read mattum pannum; edhuvum maathadhu, vera engeyum anuppadhu (lookup-ku CRM-ku mattum).
- Extension ID fixed: `klebcpikncpilfnpjehjcloeadfdnhon` (manifest `key`). Server `allowedOrigins`-la idhu irukku (`extension-lookup.mjs`), adhanaala extension-la irundhu write (note, lead, call) work aagum. Vera ID-ku server env `EXTENSION_ORIGINS=chrome-extension://<id>`.
- Server endpoint: `GET /api/extension/lookup?phone=...` — oru number-oda lead, last 20 history, open follow-ups. Staff-ku same rules (own + open leads; colleague lead name/owner mattum).
- Writes use the existing routes: `POST /api/leads`, `PATCH /api/leads/:id`, `POST /api/activities`, `POST/PATCH /api/tasks`, `POST /api/click-to-call/request`.
- CRM address maatha: toolbar popup → Settings.
- WhatsApp Web page design maathina number detect panradhu break aagalaam (`currentChat()` in `whatsapp.js`); appo number type panni use pannalaam.
