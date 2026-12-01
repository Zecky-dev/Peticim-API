import { test } from "node:test";
import assert from "node:assert/strict";
import { api, db, imageForm, jpegBytes, sentMails, mailBehavior, closeServer } from "./helpers.js";

const fields = (extra = {}) => ({
  message: "Uygulamada ilan eklerken harita açılmıyor, lütfen bakar mısınız?",
  category: "bug",
  platform: "android",
  osVersion: "15",
  appVersion: "2.0.0",
  buildNumber: "11",
  deviceModel: "Xiaomi 2211133G",
  locale: "tr-TR",
  ...extra,
});

test("geri bildirim: e-postaya mesaj, işletim sistemi, sürüm, zaman, kullanıcı bilgisi ve fotoğraflar eklenir", async () => {
  await db.doc("Users/fb1").set({ name: "Ayşe", surname: "Yılmaz", email: "ayse@example.com", role: "user" });
  sentMails.length = 0;

  const res = await api("/api/feedback", {
    uid: "fb1",
    method: "POST",
    form: imageForm(fields(), [jpegBytes(), jpegBytes()]),
  });
  assert.equal(res.status, 201);
  assert.equal(sentMails.length, 1);

  const mail = sentMails[0];
  assert.match(mail.subject, /^\[Peticim\] Geri bildirim \(Android 15 v2\.0\.0\)/);
  assert.equal(mail.replyTo, "ayse@example.com");
  for (const expected of ["Hata bildirimi", "Android 15", "2.0.0 (11)", "Xiaomi 2211133G", "Ayşe Yılmaz", "ayse@example.com", "fb1", "harita açılmıyor"]) {
    assert.ok(mail.text.includes(expected), `e-postada "${expected}" olmalı`);
  }
  assert.match(mail.text, /Gönderim zamanı: .+\d{4}-\d{2}-\d{2}T/);
  assert.equal(mail.attachments.length, 2);
  assert.ok(Buffer.isBuffer(mail.attachments[0].content));
});

test("geri bildirim: fotoğrafsız da gönderilir; çok kısa mesaj 400, kimlik yoksa 401", async () => {
  await db.doc("Users/fb2").set({ name: "Can", surname: "Demir", role: "user" });
  sentMails.length = 0;

  assert.equal((await api("/api/feedback", { uid: "fb2", method: "POST", form: imageForm(fields(), []) })).status, 201);
  assert.equal(sentMails[0].attachments.length, 0);

  assert.equal((await api("/api/feedback", { uid: "fb2", method: "POST", form: imageForm(fields({ message: "kısa" }), []) })).status, 400);
  assert.equal((await api("/api/feedback", { method: "POST", form: imageForm(fields(), []) })).status, 401);
});

test("geri bildirim: görsel olmayan dosya ve 3'ten fazla fotoğraf reddedilir", async () => {
  await db.doc("Users/fb3").set({ name: "Ece", role: "user" });
  sentMails.length = 0;

  const notImage = Buffer.from("bu bir görsel değil, düz metin içeriği");
  assert.equal((await api("/api/feedback", { uid: "fb3", method: "POST", form: imageForm(fields(), [notImage]) })).status, 400);

  const four = [jpegBytes(), jpegBytes(), jpegBytes(), jpegBytes()];
  assert.equal((await api("/api/feedback", { uid: "fb3", method: "POST", form: imageForm(fields(), four) })).status, 400);
  assert.equal(sentMails.length, 0, "reddedilenler için e-posta gitmemeli");
});

test("geri bildirim: e-posta gönderilemezse kullanıcıya 503 döner (sessizce kaybolmaz)", async () => {
  await db.doc("Users/fb4").set({ name: "Mert", role: "user" });
  mailBehavior.fail = true;
  try {
    const res = await api("/api/feedback", { uid: "fb4", method: "POST", form: imageForm(fields(), []) });
    assert.equal(res.status, 503);
    assert.equal((await res.json()).success, false);
  } finally {
    mailBehavior.fail = false;
  }
});

test("geri bildirim: kullanıcı başına saatlik sınır (5) 429 döner", async () => {
  await db.doc("Users/fb5").set({ name: "Su", role: "user" });
  let last = 0;
  for (let i = 0; i < 6; i++) {
    last = (await api("/api/feedback", { uid: "fb5", method: "POST", form: imageForm(fields(), []) })).status;
  }
  assert.equal(last, 429);
});

test.after(closeServer);
