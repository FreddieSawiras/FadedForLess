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
        /[\r\n]/.test(msg.subject)) return reply("invalid");
    const lock = LockService.getScriptLock();
    lock.waitLock(5000);
    try {
      const cache = CacheService.getScriptCache();
      if (cache.get(msg.nonce)) return reply("duplicate");
      cache.put(msg.nonce,"1",660);
    } finally { lock.releaseLock(); }
    MailApp.sendEmail({to:msg.to,subject:msg.subject,body:"Please view this message in HTML.",
                       htmlBody:msg.html,name:"FADEDFORLESS"});
    return reply("sent");
  } catch (_) {return reply("failed");}
}
