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
