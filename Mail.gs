// Fallback for a Render build that has not yet been upgraded.
function legacyPlainText(html) {
  const entities = {amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" "};
  function decode(text) {
    return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (whole, key) => {
      if (key[0] !== "#") return entities[key.toLowerCase()] || whole;
      const hex = key[1].toLowerCase() === "x";
      const code = parseInt(key.slice(hex ? 2 : 1), hex ? 16 : 10);
      return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    });
  }
  return decode(html
    .replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<a\b[^>]*\bhref\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi,
      (_, quote, href, label) => label + (/^(https?:\/\/|mailto:)/i.test(href) ? " (" + href + ")" : ""))
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(p|div|h[1-6]|tr|ul|ol|li|section|blockquote)\b[^>]*>/gi, "\n\n")
    .replace(/<[^>]*>/g, ""))
    .split(/\r?\n/).map(line => line.replace(/[ \t]+/g, " ").trim()).join("\n")
    .replace(/\n{3,}/g, "\n\n").trim();
}

function doPost(e) {
  const reply = s => ContentService.createTextOutput(s);
  try {
    const key = PropertiesService.getScriptProperties().getProperty("MAIL_SECRET");
    if (!key || key.length < 32) return reply("disabled");
    const {payload, mac} = JSON.parse(e.postData.contents);
    const signature = Utilities.computeHmacSha256Signature(payload,key,Utilities.Charset.UTF_8)
      .map(b => (b & 255).toString(16).padStart(2,"0")).join("");
    if (typeof mac !== "string" || mac.length !== signature.length) return reply("invalid");
    let diff = 0;
    for (let i = 0; i < mac.length; i++) diff |= mac.charCodeAt(i) ^ signature.charCodeAt(i);
    if (diff) return reply("invalid");
    const msg = JSON.parse(payload);
    if (!Number.isInteger(msg.ts) || Math.abs(Date.now()/1000-msg.ts)>300 ||
        !/^[a-f0-9]{32}$/.test(msg.nonce) || !/^[^\s,;@]+@[^\s,;@]+$/.test(msg.to) ||
        typeof msg.subject !== "string" || typeof msg.html !== "string" ||
        /[\r\n]/.test(msg.subject)) return reply("invalid");
    const lock = LockService.getScriptLock();
    lock.waitLock(5000);
    try {
      const cache = CacheService.getScriptCache();
      if (cache.get(msg.nonce)) return reply("duplicate");
      cache.put(msg.nonce,"1",660);
    } finally { lock.releaseLock(); }
    const text = typeof msg.text === "string" && msg.text.trim() ? msg.text : legacyPlainText(msg.html);
    MailApp.sendEmail({to:msg.to,subject:msg.subject,body:text || msg.subject,
                       htmlBody:msg.html,name:"FADEDFORLESS"});
    return reply("sent");
  } catch (_) {return reply("failed");}
}
