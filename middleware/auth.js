import { usersCol } from "../utils/db.js";
import { verifyToken, HttpError } from "../utils/functions.js";

/**
 * Geçerli Firebase ID token zorunlu kılar. Doğrulanan uid `req.uid` olarak eklenir;
 * kullanıcı kimliği asla istek gövdesinden alınmaz.
 * Yasaklı (isBanned) kullanıcılar işlem yapamaz.
 */
// Her istekte Users dokümanını okumak okuma kotasını şişirir; yasak durumu kısa süre bellekte tutulur.
// Yasaklı kullanıcı en geç BAN_CACHE_MS sonra engellenir (mobil istemci ayrıca canlı dinleyiciyle çıkış yapar).
const BAN_CACHE_MS = 60_000;
const BAN_CACHE_MAX = 5000;
const banCache = new Map();

const isBanned = async (uid) => {
  const hit = banCache.get(uid);
  if (hit && hit.exp > Date.now()) return hit.banned;
  const snap = await usersCol().doc(uid).get();
  const banned = snap.exists && snap.data()?.isBanned === true;
  if (banCache.size >= BAN_CACHE_MAX) banCache.clear();
  banCache.set(uid, { banned, exp: Date.now() + BAN_CACHE_MS });
  return banned;
};

export const requireAuth = async (req, res, next) => {
  try {
    const decoded = await verifyToken(req.headers.authorization);
    if (await isBanned(decoded.uid)) {
      throw new HttpError(403, "Hesabınız askıya alınmıştır");
    }
    req.uid = decoded.uid;
    req.token = decoded;
    next();
  } catch (err) {
    next(err);
  }
};
