import { HttpError } from "../utils/functions.js";
import { usersCol } from "../utils/db.js";
import { validateFiles } from "../utils/imageHelpers.js";
import { feedbackSchema } from "../utils/schemas.js";
import { sendFeedbackMail } from "../utils/mailer.js";

/**
 * Geri bildirimi yöneticiye e-postayla iletir (multipart: alanlar + en çok 3 `files`).
 * Kullanıcı kimliği ve adı token'dan/profilden sunucuda alınır; cihaz bilgisi istemciden gelir ve yalnızca bilgi amaçlıdır.
 * Sunucusuz ortamda yanıt dönünce işlem durabildiği için gönderim beklenir; başarısızsa kullanıcıya bildirilir.
 */
export const sendFeedback = async (req, res, next) => {
  try {
    const input = feedbackSchema.parse(req.body ?? {});
    const files = req.files ?? [];
    if (files.length > 0) {
      const fileError = validateFiles(files, "feedback");
      if (fileError) throw new HttpError(400, fileError);
    }

    const snap = await usersCol().doc(req.uid).get();
    const profile = snap.exists ? snap.data() : {};
    const user = { name: profile.name, surname: profile.surname, email: profile.email ?? req.token?.email };

    const sent = await sendFeedbackMail({ uid: req.uid, user, input, files });
    if (!sent) throw new HttpError(503, "Geri bildiriminiz şu an iletilemedi. Lütfen daha sonra tekrar deneyin.");
    res.status(201).json({ success: true });
  } catch (err) {
    next(err);
  }
};
