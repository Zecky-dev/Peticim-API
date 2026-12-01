import { test } from "node:test";
import assert from "node:assert/strict";
import { api, db, makeListing, cloudinaryCalls, deletedAuthUsers, claims, closeServer } from "./helpers.js";

const seedUser = (uid, extra = {}) => db.doc(`Users/${uid}`).set({ name: "A", role: "user", isBanned: false, ...extra });

test("hesap silme: ilanlar, alt koleksiyonlar, raporlar, profil ve Auth hesabı gider; başkasına dokunulmaz", async () => {
  await seedUser("alice");
  await seedUser("bob");
  await makeListing("A1", "alice");
  await makeListing("A2", "alice");
  await makeListing("B1", "bob");
  await db.doc("Listings/A1/viewers/bob").set({ at: new Date() });
  await db.doc("ListingReports/A1").set({ createdAt: new Date() });
  await db.doc("ListingReports/A1/reports/bob_A1").set({ userId: "bob" });
  // alice'in bob'un ilanına yazdığı rapor
  await db.doc("ListingReports/B1").set({ createdAt: new Date() });
  await db.doc("ListingReports/B1/reports/alice_B1").set({ userId: "alice" });
  await db.doc("ListingReports/B1/reports/carol_B1").set({ userId: "carol" });

  const res = await api("/api/users/me", { uid: "alice", method: "DELETE" });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).success, true);

  assert.equal((await db.doc("Users/alice").get()).exists, false);
  assert.equal((await db.doc("Listings/A1").get()).exists, false);
  assert.equal((await db.doc("Listings/A2").get()).exists, false);
  assert.equal((await db.collection("Listings/A1/viewers").get()).size, 0);
  assert.equal((await db.doc("ListingReports/A1/reports/bob_A1").get()).exists, false);
  assert.equal((await db.doc("ListingReports/B1/reports/alice_B1").get()).exists, false, "alice'in raporu silinmeli");
  assert.equal((await db.doc("ListingReports/B1/reports/carol_B1").get()).exists, true, "başkasının raporu kalmalı");
  assert.equal((await db.doc("Users/bob").get()).exists, true);
  assert.equal((await db.doc("Listings/B1").get()).exists, true);
  assert.ok(deletedAuthUsers.includes("alice"));
  for (const prefix of ["Listings/alice/A1", "Listings/alice/A2", "Listings/alice", "profile_images/alice", "report_images/alice"]) {
    assert.ok(cloudinaryCalls.deletedPrefixes.includes(prefix), `${prefix} silinmeli`);
  }
});

test("hesap silme: yakın zamanda doğrulanmamış oturum 401 recent_login_required ile reddedilir ve hiçbir şey silinmez", async () => {
  await seedUser("dave");
  claims.dave = { auth_time: Math.floor(Date.now() / 1000) - 3600 };
  const res = await api("/api/users/me", { uid: "dave", method: "DELETE" });
  assert.equal(res.status, 401);
  assert.equal((await res.json()).code, "recent_login_required");
  assert.equal((await db.doc("Users/dave").get()).exists, true);
  assert.ok(!deletedAuthUsers.includes("dave"));
});

test("hesap silme: yönetici hesabı silinemez (403)", async () => {
  await seedUser("root", { role: "admin" });
  const res = await api("/api/users/me", { uid: "root", method: "DELETE" });
  assert.equal(res.status, 403);
  assert.equal((await db.doc("Users/root").get()).exists, true);
});

test("hesap silme: profili olmayan (yarım kalmış) hesap da silinir; token yoksa 401", async () => {
  const res = await api("/api/users/me", { uid: "ghost", method: "DELETE" });
  assert.equal(res.status, 200);
  assert.ok(deletedAuthUsers.includes("ghost"));
  assert.equal((await api("/api/users/me", { method: "DELETE" })).status, 401);
});

test.after(closeServer);
