import nodemailer from "nodemailer";

// Bildirim e-postaları: gönderici hesabı (Gmail + uygulama şifresi) `MAIL` ve `MAIL_PASS` ile verilir.
// Eksikse e-posta sessizce atlanır; bildirim hiçbir zaman asıl işlemi (ilan oluşturma) bozmaz.
//
// Birden çok uygulamanın postaları ayrışsın diye konu satırı "[Peticim]" ile başlar, gönderen adı "Peticim"dir
// ve varsayılan alıcı "+peticim" etiketli adrestir (aynı gelen kutusuna düşer; Gmail'de `deliveredto:` ile
// süzülebilir). Alıcı `NOTIFY_EMAIL` ile değiştirilebilir.
const APP_NAME = "Peticim";
const DEFAULT_RECIPIENT = "bearzapps+peticim@gmail.com";
const SEND_TIMEOUT_MS = 8000;

let transporter;
const getTransporter = () => {
  const { MAIL, MAIL_PASS } = process.env;
  if (!MAIL || !MAIL_PASS) return null;
  transporter ??= nodemailer.createTransport({
    service: "gmail",
    auth: { user: MAIL, pass: MAIL_PASS },
    connectionTimeout: SEND_TIMEOUT_MS,
    greetingTimeout: SEND_TIMEOUT_MS,
    socketTimeout: SEND_TIMEOUT_MS,
  });
  return transporter;
};

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Başlık gibi kullanıcı girdisinin konu satırına satır sonu sokmasını engeller. */
const oneLine = (value) => String(value ?? "").replace(/[\r\n]+/g, " ").trim();

const TYPE_LABELS = { adoption: "Sahiplendirme", lost: "Kayıp ilanı" };

/**
 * Yeni ilan geldiğinde yöneticiye haber verir. Hata fırlatmaz; gönderildiyse true döner.
 * Sunucusuz (Vercel) ortamda yanıt dönünce işlem durdurulabildiği için çağıran bunu `await` etmelidir.
 */
export const notifyNewListing = async ({ id, listing }) => {
  const transport = getTransporter();
  if (!transport) return false;

  try {
    const type = TYPE_LABELS[listing.listingType] ?? listing.listingType;
    const rows = [
      ["Başlık", listing.title],
      ["Tür", type],
      ["Hayvan", [listing.animalType, listing.animalBreed].filter(Boolean).join(" / ")],
      ["Konum", listing.address?.formattedAddress],
      ["Açıklama", String(listing.description ?? "").slice(0, 300)],
      ["İlan no", id],
    ];
    const adminUrl = process.env.ADMIN_PANEL_URL;
    const image = listing.images?.[0]?.url;

    const text = [
      `${APP_NAME}: yeni ilan onay bekliyor.`,
      "",
      ...rows.map(([k, v]) => `${k}: ${v || "-"}`),
      ...(image ? ["", `Görsel: ${image}`] : []),
      ...(adminUrl ? ["", `Yönetim paneli: ${adminUrl}`] : []),
    ].join("\n");

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:560px">
        <h2 style="margin:0 0 12px">${APP_NAME}: yeni ilan onay bekliyor</h2>
        <table style="border-collapse:collapse;width:100%">
          ${rows
            .map(
              ([k, v]) =>
                `<tr><td style="padding:6px 12px 6px 0;color:#6b7280;vertical-align:top">${escapeHtml(k)}</td><td style="padding:6px 0">${escapeHtml(v || "-")}</td></tr>`,
            )
            .join("")}
        </table>
        ${image ? `<p><img src="${escapeHtml(image)}" alt="" style="max-width:100%;border-radius:12px"></p>` : ""}
        ${adminUrl ? `<p><a href="${escapeHtml(adminUrl)}">Yönetim panelini aç</a></p>` : ""}
      </div>`;

    await transport.sendMail({
      from: `"${APP_NAME}" <${process.env.MAIL}>`,
      to: process.env.NOTIFY_EMAIL || DEFAULT_RECIPIENT,
      subject: `[${APP_NAME}] Yeni ilan onay bekliyor: ${oneLine(listing.title)}`,
      text,
      html,
    });
    return true;
  } catch (err) {
    console.error("Yeni ilan e-postası gönderilemedi:", err?.message);
    return false;
  }
};

const CATEGORY_LABELS = { bug: "Hata bildirimi", suggestion: "Öneri", other: "Diğer" };
const PLATFORM_LABELS = { ios: "iOS", android: "Android" };
// Rozet renkleri (uygulamadaki tür butonlarıyla aynı): hata kırmızı, öneri amber, diğer mavi.
const CATEGORY_TONES = {
  bug: { solid: "#dc2626", soft: "#fdecea" },
  suggestion: { solid: "#b45309", soft: "#fff3e6" },
  other: { solid: "#0984e3", soft: "#e6f2fd" },
};

/** Tarihi Türkiye saatiyle okunur biçimde yazar. */
const formatTurkeyTime = (date) =>
  new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "medium", timeZone: "Europe/Istanbul" }).format(date);

/**
 * Kullanıcının geri bildirimini yöneticiye e-postayla iletir: mesaj, fotoğraflar (ek), işletim sistemi ve sürümü,
 * uygulama sürümü, cihaz modeli, gönderim zamanı ve kullanıcı bilgisi. "Yanıtla" doğrudan kullanıcıya gider (Reply-To).
 * Gönderildiyse true, yapılandırma yoksa ya da gönderim başarısızsa false döner (çağıran kullanıcıya bildirir).
 */
export const sendFeedbackMail = async ({ uid, user, input, files = [], now = new Date() }) => {
  const transport = getTransporter();
  if (!transport) return false;

  try {
    const platform = PLATFORM_LABELS[input.platform] ?? input.platform ?? "-";
    const rows = [
      ["Tür", CATEGORY_LABELS[input.category] ?? input.category],
      ["Gönderim zamanı", `${formatTurkeyTime(now)} (${now.toISOString()})`],
      ["İşletim sistemi", `${platform} ${input.osVersion ?? ""}`.trim()],
      ["Uygulama sürümü", [input.appVersion, input.buildNumber ? `(${input.buildNumber})` : ""].filter(Boolean).join(" ") || "-"],
      ["Cihaz", input.deviceModel],
      ["Dil", input.locale],
      ["Kullanıcı", [user?.name, user?.surname].filter(Boolean).join(" ")],
      ["E-posta", user?.email],
      ["Kullanıcı no", uid],
      ["Fotoğraf sayısı", String(files.length)],
    ];

    const text = [
      `${APP_NAME}: yeni geri bildirim`,
      "",
      ...rows.map(([k, v]) => `${k}: ${v || "-"}`),
      "",
      "Mesaj:",
      input.message,
    ].join("\n");

    const tone = CATEGORY_TONES[input.category] ?? CATEGORY_TONES.other;
    const categoryLabel = CATEGORY_LABELS[input.category] ?? input.category;
    const sentAt = formatTurkeyTime(now);

    // E-posta istemcileri (Gmail, Outlook, Apple Mail) <style> ve modern CSS'i güvenilir desteklemediği için
    // tablo tabanlı düzen ve satır içi (inline) stiller kullanılır.
    const infoRows = rows
      .filter(([k]) => !["Tür", "Gönderim zamanı", "Fotoğraf sayısı"].includes(k))
      .map(
        ([k, v], i) => `
              <tr>
                <td width="150" style="width:150px;padding:10px 16px;font-size:12px;letter-spacing:.3px;color:#6b7280;white-space:nowrap;vertical-align:top;${i ? "border-top:1px solid #eee9f7;" : ""}">${escapeHtml(k)}</td>
                <td style="padding:10px 16px;font-size:14px;color:#1e0f3c;font-weight:600;vertical-align:top;${i ? "border-top:1px solid #eee9f7;" : ""}">${escapeHtml(v || "-")}</td>
              </tr>`,
      )
      .join("");

    // Fotoğraflar en altta küçük önizleme olarak gösterilir (tam boyutları ekte).
    const photoBlock = files.length
      ? `
        <tr><td style="padding:0 28px 8px;font-size:12px;letter-spacing:.6px;text-transform:uppercase;color:#6b7280;font-weight:700">Fotoğraflar (${files.length})</td></tr>
        <tr><td style="padding:0 28px 26px">
          ${files
            .map(
              (_, i) =>
                `<img src="cid:feedback-photo-${i + 1}" alt="Fotoğraf ${i + 1}" width="110" height="110" style="display:inline-block;width:110px;height:110px;object-fit:cover;border-radius:12px;margin:0 8px 8px 0;border:1px solid #eee9f7">`,
            )
            .join("")}
        </td></tr>`
      : "";

    const html = `<!doctype html>
<html lang="tr">
<body style="margin:0;padding:0;background:#f4f1fb">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(oneLine(input.message).slice(0, 110))}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1fb;padding:24px 12px">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;box-shadow:0 6px 24px rgba(30,15,60,.08)">
        <tr>
          <td style="background:#7916da;background-image:linear-gradient(135deg,#7916da,#5b0fb0);padding:26px 28px">
            <div style="font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#e9d8ff;font-weight:700">${APP_NAME}</div>
            <div style="font-size:24px;line-height:30px;color:#ffffff;font-weight:800;margin-top:4px">Yeni geri bildirim</div>
            <div style="font-size:13px;color:#e9d8ff;margin-top:6px">${escapeHtml(sentAt)}</div>
          </td>
        </tr>
        <tr>
          <td style="padding:22px 28px 6px">
            <span style="display:inline-block;padding:6px 14px;border-radius:999px;background:${tone.soft};color:${tone.solid};font-size:13px;font-weight:700">${escapeHtml(categoryLabel)}</span>
            <span style="display:inline-block;padding:6px 14px;border-radius:999px;background:#f3f4f6;color:#374151;font-size:13px;font-weight:600;margin-left:6px">${escapeHtml(`${platform} ${input.osVersion ?? ""}`.trim() || "-")}</span>
          </td>
        </tr>
        <tr><td style="padding:14px 28px 8px;font-size:12px;letter-spacing:.6px;text-transform:uppercase;color:#6b7280;font-weight:700">Mesaj</td></tr>
        <tr>
          <td style="padding:0 28px 22px">
            <div style="white-space:pre-wrap;word-break:break-word;font-size:15px;line-height:23px;color:#1e0f3c;background:#faf7ff;border-left:4px solid ${tone.solid};border-radius:0 14px 14px 0;padding:16px 18px">${escapeHtml(input.message)}</div>
          </td>
        </tr>
        <tr><td style="padding:0 28px 8px;font-size:12px;letter-spacing:.6px;text-transform:uppercase;color:#6b7280;font-weight:700">Gönderen ve cihaz</td></tr>
        <tr>
          <td style="padding:0 28px 26px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf7ff;border-radius:14px">${infoRows}
            </table>
          </td>
        </tr>
        ${photoBlock}
        <tr>
          <td style="padding:16px 28px;background:#faf7ff;border-top:1px solid #eee9f7;font-size:12px;line-height:18px;color:#6b7280">
            Bu e-postayı <strong>Yanıtla</strong> diyerek yanıtlarsanız cevabınız doğrudan kullanıcıya gider.
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

    const label = [platform, input.osVersion, input.appVersion ? `v${input.appVersion}` : ""].filter(Boolean).join(" ");
    await transport.sendMail({
      from: `"${APP_NAME}" <${process.env.MAIL}>`,
      to: process.env.FEEDBACK_EMAIL || process.env.NOTIFY_EMAIL || DEFAULT_RECIPIENT,
      ...(user?.email ? { replyTo: oneLine(user.email) } : {}),
      subject: `[${APP_NAME}] Geri bildirim (${label}): ${oneLine(input.message).slice(0, 60)}`,
      text,
      html,
      attachments: files.map((f, i) => ({
        filename: `foto-${i + 1}.${(f.mimetype || "image/jpeg").split("/")[1] || "jpg"}`,
        content: f.buffer,
        contentType: f.mimetype,
        // Gövdede önizleme için cid; yine de ek olarak indirilebilir.
        cid: `feedback-photo-${i + 1}`,
      })),
    });
    return true;
  } catch (err) {
    console.error("Geri bildirim e-postası gönderilemedi:", err?.message);
    return false;
  }
};
