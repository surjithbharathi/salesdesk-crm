# Salesdesk for WhatsApp Web (Chrome extension)

WhatsApp Web-la oru chat open pannina, chat header-ku keezha oru chinna **Salesdesk ribbon** varum.

## Enna kaattum

- **Lead-a irundha**: customer name, stage, owner (yaaroda lead), company, ooru, **Open lead** button.
- **Ribbon mela mouse vecha (hover)**: phone, stage, owner, company, place, source, value, added/updated, next follow-up, last note.
- **Open lead**: CRM-la andha lead page open aagum (CRM tab already open-a irundha adhulaye).
- **Lead illana**: "Salesdesk-la lead illa" + **+ Add lead** (source = WhatsApp, name = chat name).
- **Vera staff-oda lead**: name, stage, owner mattum (Open lead illa).
- **Group chat**: ribbon varadhu. **×** click panna andha chat-ku ribbon maraiyum.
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

## Number eppadi kandupidikkum

1. Chat messages-la irukkura WhatsApp ID-la irundhu (save pannadha number-ku).
2. Chat title number-a irundha.
3. Saved contact-ku number theriyalana: header-la name click panni **Contact info** open pannunga — number auto-va eduthu, andha chat-ku nyabagam vechukkum.
4. Illana ribbon-la number type panni **Check**.

## Technical notes

- Manifest V3. `background.js` (service worker) mattum dhaan CRM-ku pesum; WhatsApp page-la irukkura `whatsapp.js` message vazhiya kekkum. Ribbon closed shadow DOM-la irukku.
- Extension ID fixed: `klebcpikncpilfnpjehjcloeadfdnhon` (manifest `key`). Server `allowedOrigins`-la idhu irukku (`extension-lookup.mjs`), adhanaala extension-la irundhu write (note, lead, call) work aagum. Vera ID-ku server env `EXTENSION_ORIGINS=chrome-extension://<id>`.
- Server endpoint: `GET /api/extension/lookup?phone=...` — oru number-oda lead, last 20 history, open follow-ups. Staff-ku same rules (own + open leads; colleague lead name/owner mattum).
- Writes use the existing routes: `POST /api/leads`, `PATCH /api/leads/:id`, `POST /api/activities`, `POST/PATCH /api/tasks`, `POST /api/click-to-call/request`.
- CRM address maatha: toolbar popup → Settings.
- WhatsApp Web page design maathina number detect panradhu break aagalaam (`currentChat()` in `whatsapp.js`); appo number type panni use pannalaam.
