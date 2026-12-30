export const phoneDigits = (value) => String(value || "").replace(/\D/g, "");
export function incomingText(message) {
  if (!message?.key?.id) return null;
  if (!["@s.whatsapp.net", "@lid"].some((suffix) => (message.key.remoteJid || "").endsWith(suffix)))
    return null;
  const jid = [message.key.remoteJid, message.key.remoteJidAlt].find((j) =>
    /^\d+@s\.whatsapp\.net$/.test(j || ""),
  );
  if (!jid || (message.key.remoteJid || "").endsWith("@g.us")) return null;
  const content = message.message?.ephemeralMessage?.message || message.message;
  const text = content?.conversation || content?.extendedTextMessage?.text;
  if (typeof text !== "string" || !text.trim()) return null;
  const seconds = Number(message.messageTimestamp?.toNumber?.() ?? message.messageTimestamp);
  return {
    providerId: message.key.id,
    jid,
    phone: jid.split("@")[0],
    text: text.slice(0, 10000),
    direction: message.key.fromMe ? "Outgoing" : "Incoming",
    ...(Number.isFinite(seconds) && seconds > 0 && seconds < 8640000000000
      ? { occurredAt: new Date(seconds * 1000).toISOString() }
      : {}),
  };
}

/** Adds the phone-number address to a message from a chat WhatsApp addresses by its hidden id (…@lid), when the link knows it. */
const needsPhone = (raw) => /@lid$/.test(raw?.key?.remoteJid || "") && !/@s\.whatsapp\.net$/.test(raw?.key?.remoteJidAlt || "");
export async function withPhone(sock, raw) {
  const key = raw?.key;
  if (!needsPhone(raw)) return raw;
  try {
    const pn = await sock?.signalRepository?.lidMapping?.getPNForLID(key.remoteJid);
    const digits = /^(\d+)(?::\d+)?@s\.whatsapp\.net$/.exec(pn || "");
    if (digits) key.remoteJidAlt = `${digits[1]}@s.whatsapp.net`;
  } catch {
    /* not known yet: the message is skipped, as before */
  }
  return raw;
}

export function createWhatsApp({ load, receive }) {
  let socket,
    auth,
    deps,
    generation = 0,
    timer,
    attempts = 0;
  let status = { state: "disconnected", qr: null, error: "", unmatched: 0 };
  const snapshot = () => ({ ...status, syncOnly: true, sendingEnabled: false });
  async function open() {
    const current = ++generation;
    status = { ...status, state: "connecting", qr: null, error: "" };
    try {
      deps ||= await load();
      if (current !== generation) return;
      auth ||= deps.auth();
      // WhatsApp refuses (405) the web version built into an older Baileys, so ask for today's on every connect
      const version = await deps.version?.().catch(() => undefined);
      if (current !== generation) return;
      const sock = deps.makeSocket({
        ...(version ? { version } : {}),
        auth: auth.state,
        logger: deps.logger,
        markOnlineOnConnect: false,
        syncFullHistory: false,
        shouldSyncHistoryMessage: () => false,
        getMessage: async () => undefined,
      });
      socket = sock;
      sock.ev.on("creds.update", () => {
        if (current !== generation) return;
        try {
          auth.saveCreds();
        } catch {
          stop();
          status.error = "Session storage failed; connection stopped.";
        }
      });
      sock.ev.on("connection.update", async (update) => {
        if (current !== generation) return;
        if (update.qr) {
          try {
            const qr = await deps.qr(update.qr);
            if (current === generation && socket === sock && status.state !== "connected")
              status = { ...status, state: "qr", qr };
          } catch {
            status.error = "Unable to render pairing QR.";
          }
        }
        if (update.connection === "open") {
          attempts = 0;
          status = { ...status, state: "connected", qr: null, error: "" };
        }
        if (update.connection === "close") {
          socket = undefined;
          const code = update.lastDisconnect?.error?.output?.statusCode;
          status = { ...status, state: "disconnected", qr: null };
          if (code === deps.loggedOut) {
            status.state = "logged_out";
            status.error = "Session expired or revoked. Connect to pair again.";
            return;
          }
          if (++attempts > 5) {
            status.error = "Reconnect limit reached. Press Connect to retry.";
            return;
          }
          status.state = "reconnecting";
          timer = setTimeout(
            () => {
              void open();
            },
            code === deps.restartRequired ? 500 : Math.min(30000, 1000 * 2 ** attempts),
          );
          timer.unref?.();
        }
      });
      sock.ev.on("messages.upsert", async (event) => {
        if (current !== generation || !["notify", "append"].includes(event.type)) return;
        for (const raw of event.messages || []) {
          // newer chats are addressed by a hidden WhatsApp id (…@lid); a reply typed on the phone often comes without the
          // phone number beside it, so the number is looked up from the ids this link has already learned
          if (needsPhone(raw)) await withPhone(sock, raw); // only these wait: every other message is saved at once, in order
          const message = incomingText(raw);
          if (!message) {
            if (/@lid$/.test(raw?.key?.remoteJid || "") && !raw?.key?.remoteJidAlt) console.log("Linked WhatsApp: a message was skipped; the chat's phone number is not known yet");
            continue;
          }
          try {
            if (!receive(message)) status.unmatched++;
          } catch {
            status.error = "A synced message could not be saved.";
          }
        }
      });
    } catch {
      if (current === generation) {
        stop();
        status.error =
          "WhatsApp could not start. Check dependencies, local key access and network.";
      }
    }
  }
  function stop() {
    generation++;
    clearTimeout(timer);
    const old = socket;
    socket = undefined;
    old?.end?.(Error("Local connection paused"));
    status = { ...status, state: "disconnected", qr: null };
  }
  return {
    snapshot,
    async connect() {
      if (["connecting", "qr", "connected", "reconnecting"].includes(status.state))
        return snapshot();
      clearTimeout(timer);
      attempts = 0;
      if (status.state === "logged_out" && auth) {
        auth.clear();
        auth = undefined;
      }
      await open();
      return snapshot();
    },
    stop,
    async logout() {
      generation++;
      clearTimeout(timer);
      const old = socket;
      socket = undefined;
      let remoteUnlinkRequired = true;
      try {
        if (old?.logout) {
          await Promise.race([old.logout(), new Promise((_, reject) => setTimeout(() => reject(Error("Logout timeout")), 5000))]);
          remoteUnlinkRequired = false;
        }
      } catch { /* Local logout still completes when WhatsApp is offline. */ }
      finally { old?.end?.(Error("Signed out")); }
      deps ||= await load();
      auth ||= deps.auth();
      auth.clear();
      auth = undefined;
      status = { state: "logged_out", qr: null, error: remoteUnlinkRequired ? "Local session cleared. Remove this CRM device from WhatsApp → Linked devices if it is still listed." : "", unmatched: 0 };
      return { ...snapshot(), remoteUnlinkRequired };
    },
  };
}
