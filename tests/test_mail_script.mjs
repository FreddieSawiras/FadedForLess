import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHmac} from "node:crypto";
import vm from "node:vm";

const key = "test-only-secret-not-a-real-credential";
const sent = [];
const seen = new Set();
const sign = payload => createHmac("sha256", key).update(payload).digest("hex");
const sandbox = {
  ContentService: {createTextOutput: value => value},
  PropertiesService: {getScriptProperties: () => ({getProperty: () => key})},
  Utilities: {Charset: {UTF_8: "UTF-8"},
    computeHmacSha256Signature: payload => Array.from(Buffer.from(sign(payload), "hex"))},
  LockService: {getScriptLock: () => ({waitLock(){}, releaseLock(){}})},
  CacheService: {getScriptCache: () => ({get: value => seen.has(value), put: value => seen.add(value)})},
  MailApp: {sendEmail: msg => sent.push(msg)}
};
vm.createContext(sandbox);
vm.runInContext(readFileSync(new URL("../Mail.gs", import.meta.url), "utf8"), sandbox);
const html = '<p>Cut confirmed: <strong>Fade or Trim</strong><br>Monday 3:30 PM &amp; $10</p>' +
  '<p><a href="https://fadedforless.onrender.com/">View booking</a></p>';
function event(nonce, text, valid=true) {
  const payload = JSON.stringify({to:"customer@example.invalid",subject:"Appointment Confirmed",
    html,text,nonce:nonce.repeat(32),ts:Math.floor(Date.now()/1000)});
  return {postData: {contents: JSON.stringify({payload, mac: valid ? sign(payload) : "0".repeat(64)})}};
}
assert.equal(sandbox.doPost(event("a","Complete plain-text booking")), "sent");
assert.equal(sent[0].body, "Complete plain-text booking");
assert.equal(sent[0].htmlBody, html);
assert.equal(sandbox.doPost(event("b")), "sent");
assert.match(sent[1].body, /Fade or Trim\nMonday 3:30 PM & \$10/);
assert.match(sent[1].body, /View booking \(https:\/\/fadedforless\.onrender\.com\/\)/);
assert.equal(sandbox.doPost(event("b")), "duplicate");
assert.equal(sandbox.doPost(event("c","bad",false)), "invalid");
assert.equal(sent.length, 2);
console.log("Mail script multipart and authentication checks passed.");
