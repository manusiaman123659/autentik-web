import { getCanonicalOrigin } from "@/lib/public-url";

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string | null | undefined): string {
  if (!value) return "";
  return value.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(safe);
}

function renderEmailShell(params: {
  title: string;
  subtitle?: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
}): string {
  const origin = getCanonicalOrigin();
  const safeTitle = escapeHtml(params.title);
  const safeSubtitle = params.subtitle ? escapeHtml(params.subtitle) : "";
  const ctaBlock =
    params.ctaLabel && params.ctaUrl
      ? `<div style="margin:24px 0 8px;">
          <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;background-color:#0EA5A0;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:8px;">
            ${escapeHtml(params.ctaLabel)}
          </a>
        </div>`
      : "";

  return `<!DOCTYPE html>
<html lang="id">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="background:linear-gradient(135deg,#050d1a 0%,#0B1F3A 100%);padding:24px 28px;">
              <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#14B8A6;font-weight:700;margin-bottom:6px;">
                PT Autentik Karya Analitika
              </div>
              <h1 style="margin:0;font-size:20px;line-height:1.3;color:#ffffff;font-weight:700;">
                ${safeTitle}
              </h1>
              ${safeSubtitle ? `<p style="margin:6px 0 0;font-size:13px;color:#cbd5e1;">${safeSubtitle}</p>` : ""}
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;font-size:14px;line-height:1.6;color:#334155;">
              ${params.bodyHtml}
              ${ctaBlock}
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;padding:16px 28px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
              Email ini dikirim otomatis oleh sistem <a href="${escapeHtml(origin)}" style="color:#0EA5A0;text-decoration:none;">autentik.co.id</a>.<br />
              PT Autentik Karya Analitika — Smart Technology is Yours.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderKeyValueRows(rows: Array<[string, string | null | undefined]>): string {
  const valid = rows.filter(([, val]) => val && val.trim().length > 0);
  if (valid.length === 0) return "";
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:16px 0;background-color:#f8fafc;border-radius:8px;border:1px solid #e2e8f0;">
    ${valid
      .map(
        ([label, val]) => `<tr>
          <td style="padding:8px 12px;font-size:13px;color:#64748b;width:36%;vertical-align:top;border-bottom:1px solid #e2e8f0;">${escapeHtml(label)}</td>
          <td style="padding:8px 12px;font-size:13px;color:#0f172a;font-weight:600;vertical-align:top;border-bottom:1px solid #e2e8f0;white-space:pre-line;">${escapeHtml(val)}</td>
        </tr>`,
      )
      .join("")}
  </table>`;
}

export interface ContactEmailInput {
  fullName: string;
  email: string;
  company?: string | null;
  industry?: string | null;
  category: string;
  productName?: string | null;
  message: string;
}

export function buildContactAdminEmail(data: ContactEmailInput): EmailContent {
  const isCustom = data.category === "custom_request";
  const label = isCustom ? "Custom Request" : "Pesan Kontak";
  const origin = getCanonicalOrigin();

  const bodyHtml = `
    <p style="margin:0 0 12px;">Ada pengajuan <strong>${escapeHtml(label)}</strong> baru dari website. Anda dapat langsung klik <strong>Reply</strong> untuk membalas pengirim.</p>
    ${renderKeyValueRows([
      ["Kategori", label],
      ["Nama Lengkap", data.fullName],
      ["Email", data.email],
      ["Perusahaan", data.company],
      ["Industri", data.industry],
      ["Produk Terkait", data.productName],
      ["Pesan / Spesifikasi", data.message],
    ])}
  `;

  const text = [
    `[${label} Baru] PT Autentik Karya Analitika`,
    `Nama: ${data.fullName}`,
    `Email: ${data.email}`,
    data.company ? `Perusahaan: ${data.company}` : "",
    data.industry ? `Industri: ${data.industry}` : "",
    data.productName ? `Produk: ${data.productName}` : "",
    `Pesan:\n${data.message}`,
    `\nDashboard Admin: ${origin}/admin/inquiry`,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    subject: `[${label}] ${data.fullName}${data.company ? ` — ${data.company}` : ""}`,
    html: renderEmailShell({
      title: `${label} Baru Masuk`,
      subtitle: "Notifikasi Admin — Inquiry Website",
      bodyHtml,
      ctaLabel: "Buka di Dashboard Admin",
      ctaUrl: `${origin}/admin/inquiry`,
    }),
    text,
  };
}

export function buildContactAutoReplyEmail(data: ContactEmailInput): EmailContent {
  const isCustom = data.category === "custom_request";
  const label = isCustom ? "permintaan solusi custom" : "pesan";
  const origin = getCanonicalOrigin();

  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(data.fullName)}</strong>,</p>
    <p style="margin:0 0 12px;">Terima kasih telah menghubungi <strong>PT Autentik Karya Analitika</strong>. Kami telah menerima ${escapeHtml(label)} Anda dan tim kami akan segera menindaklanjutinya pada jam kerja.</p>
    ${renderKeyValueRows([
      ["Perusahaan", data.company],
      ["Produk Terkait", data.productName],
      ["Ringkasan Pesan", data.message],
    ])}
    <p style="margin:12px 0 0;font-size:13px;color:#64748b;">Jika ada informasi tambahan yang perlu disampaikan, Anda dapat menghubungi kami melalui halaman Kontak di website kami.</p>
  `;

  const text = [
    `Halo ${data.fullName},`,
    `Terima kasih telah menghubungi PT Autentik Karya Analitika. Kami telah menerima ${label} Anda dan tim kami akan segera menindaklanjutinya pada jam kerja.`,
    data.productName ? `Produk Terkait: ${data.productName}` : "",
    `Ringkasan Pesan:\n${data.message}`,
    `\nWebsite: ${origin}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    subject: isCustom
      ? "Permintaan Custom Anda Telah Kami Terima — PT Autentik Karya Analitika"
      : "Pesan Anda Telah Kami Terima — PT Autentik Karya Analitika",
    html: renderEmailShell({
      title: isCustom ? "Permintaan Custom Diterima" : "Pesan Anda Telah Diterima",
      subtitle: "Konfirmasi Otomatis — PT Autentik Karya Analitika",
      bodyHtml,
      ctaLabel: "Kunjungi Website Kami",
      ctaUrl: origin,
    }),
    text,
  };
}

export interface RfqEmailInput {
  rfqCode: string;
  productName?: string | null;
  companyName: string;
  picName: string;
  email: string;
  phoneNumber: string;
  estimatedQuantity: number;
  targetDate?: string | null;
  notes?: string | null;
}

export function buildRfqAdminEmail(data: RfqEmailInput): EmailContent {
  const origin = getCanonicalOrigin();
  const bodyHtml = `
    <p style="margin:0 0 12px;">Ada permintaan penawaran (<strong>RFQ</strong>) baru masuk dengan kode <strong>${escapeHtml(data.rfqCode)}</strong>. Klik <strong>Reply</strong> untuk langsung membalas PIC.</p>
    ${renderKeyValueRows([
      ["Kode RFQ", data.rfqCode],
      ["Produk", data.productName],
      ["Perusahaan", data.companyName],
      ["PIC", data.picName],
      ["Email", data.email],
      ["No. Telepon / WA", data.phoneNumber],
      ["Estimasi Jumlah", `${data.estimatedQuantity} unit`],
      ["Target Tanggal", data.targetDate],
      ["Catatan", data.notes],
    ])}
  `;

  const text = [
    `[RFQ Baru] ${data.rfqCode}`,
    data.productName ? `Produk: ${data.productName}` : "",
    `Perusahaan: ${data.companyName}`,
    `PIC: ${data.picName} (${data.email} / ${data.phoneNumber})`,
    `Estimasi Jumlah: ${data.estimatedQuantity} unit`,
    data.targetDate ? `Target Tanggal: ${data.targetDate}` : "",
    data.notes ? `Catatan: ${data.notes}` : "",
    `\nDashboard Admin: ${origin}/admin/rfq`,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    subject: `[RFQ ${data.rfqCode}] ${data.companyName}${data.productName ? ` — ${data.productName}` : ""}`,
    html: renderEmailShell({
      title: `Permintaan Penawaran Baru (${data.rfqCode})`,
      subtitle: "Notifikasi Admin — B2B RFQ",
      bodyHtml,
      ctaLabel: "Lihat di Dashboard RFQ",
      ctaUrl: `${origin}/admin/rfq`,
    }),
    text,
  };
}

export function buildRfqCustomerEmail(data: RfqEmailInput): EmailContent {
  const origin = getCanonicalOrigin();
  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(data.picName)}</strong>,</p>
    <p style="margin:0 0 12px;">Permintaan penawaran (RFQ) Anda untuk <strong>${escapeHtml(data.companyName)}</strong> telah kami catat dengan nomor referensi berikut:</p>
    ${renderKeyValueRows([
      ["Kode RFQ", data.rfqCode],
      ["Produk", data.productName],
      ["Estimasi Jumlah", `${data.estimatedQuantity} unit`],
      ["Target Tanggal", data.targetDate],
    ])}
    <p style="margin:12px 0 0;">Tim sales kami akan segera menghubungi Anda melalui email atau WhatsApp untuk membahas detail penawaran.</p>
  `;

  const text = [
    `Halo ${data.picName},`,
    `Permintaan penawaran (RFQ) Anda untuk ${data.companyName} telah kami catat.`,
    `Kode RFQ: ${data.rfqCode}`,
    data.productName ? `Produk: ${data.productName}` : "",
    `Estimasi Jumlah: ${data.estimatedQuantity} unit`,
    `Tim sales PT Autentik Karya Analitika akan segera menghubungi Anda.`,
    `\nWebsite: ${origin}`,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    subject: `Konfirmasi RFQ ${data.rfqCode} — PT Autentik Karya Analitika`,
    html: renderEmailShell({
      title: "Permintaan Penawaran Diterima",
      subtitle: `Referensi: ${data.rfqCode}`,
      bodyHtml,
      ctaLabel: "Lihat Katalog Produk",
      ctaUrl: `${origin}/products`,
    }),
    text,
  };
}

export interface DocLeadEmailInput {
  documentTitle: string;
  productName?: string | null;
  fullName: string;
  workEmail: string;
  companyName: string;
  phoneNumber: string;
}

export function buildDocLeadAdminEmail(data: DocLeadEmailInput): EmailContent {
  const origin = getCanonicalOrigin();
  const bodyHtml = `
    <p style="margin:0 0 12px;">Ada prospek baru yang mengunduh dokumen teknis dari katalog produk B2B.</p>
    ${renderKeyValueRows([
      ["Dokumen", data.documentTitle],
      ["Produk", data.productName],
      ["Nama Lengkap", data.fullName],
      ["Email Kerja", data.workEmail],
      ["Perusahaan", data.companyName],
      ["No. Telepon / WA", data.phoneNumber],
    ])}
  `;

  const text = [
    `[Lead Dokumen Baru] ${data.documentTitle}`,
    data.productName ? `Produk: ${data.productName}` : "",
    `Nama: ${data.fullName}`,
    `Email Kerja: ${data.workEmail}`,
    `Perusahaan: ${data.companyName}`,
    `HP: ${data.phoneNumber}`,
    `\nDashboard Lead: ${origin}/admin/lead`,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    subject: `[Lead Dokumen] ${data.companyName} — ${data.documentTitle}`,
    html: renderEmailShell({
      title: "Lead Unduh Dokumen Baru",
      subtitle: "Notifikasi Admin — Technical Document Lead",
      bodyHtml,
      ctaLabel: "Buka Data Lead",
      ctaUrl: `${origin}/admin/lead`,
    }),
    text,
  };
}

export interface OrderEmailInput {
  orderCode: string;
  customerName: string;
  customerEmail?: string | null;
  customerPhone?: string | null;
  total: number;
  subtotal?: number;
  shippingCost?: number;
  paymentUrl?: string | null;
  paymentType?: string | null;
  trackingCourier?: string | null;
  trackingNumber?: string | null;
  cancelReason?: string | null;
}

export function buildNewOrderAdminEmail(data: OrderEmailInput): EmailContent {
  const origin = getCanonicalOrigin();
  const bodyHtml = `
    <p style="margin:0 0 12px;">Pesanan baru telah dibuat di <strong>Autentik Store</strong> dan sedang menunggu pembayaran Midtrans.</p>
    ${renderKeyValueRows([
      ["Kode Pesanan", data.orderCode],
      ["Nama Pembeli", data.customerName],
      ["Email", data.customerEmail],
      ["No. HP", data.customerPhone],
      ["Subtotal", data.subtotal !== undefined ? formatRupiah(data.subtotal) : null],
      ["Ongkir", data.shippingCost !== undefined ? formatRupiah(data.shippingCost) : null],
      ["Total Tagihan", formatRupiah(data.total)],
    ])}
  `;

  const text = [
    `[Pesanan Baru] ${data.orderCode}`,
    `Pembeli: ${data.customerName}`,
    data.customerEmail ? `Email: ${data.customerEmail}` : "",
    data.customerPhone ? `HP: ${data.customerPhone}` : "",
    `Total: ${formatRupiah(data.total)}`,
    `\nDashboard Pesanan: ${origin}/admin/orders`,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    subject: `[Pesanan Baru] ${data.orderCode} — ${formatRupiah(data.total)}`,
    html: renderEmailShell({
      title: `Pesanan Baru (${data.orderCode})`,
      subtitle: "Notifikasi Admin — Autentik Store",
      bodyHtml,
      ctaLabel: "Kelola Pesanan",
      ctaUrl: `${origin}/admin/orders`,
    }),
    text,
  };
}

export function buildOrderCreatedCustomerEmail(data: OrderEmailInput): EmailContent {
  const origin = getCanonicalOrigin();
  const orderUrl = `${origin}/store/orders/${encodeURIComponent(data.orderCode)}`;
  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(data.customerName)}</strong>,</p>
    <p style="margin:0 0 12px;">Pesanan Anda di <strong>Autentik Store</strong> telah berhasil dibuat. Silakan selesaikan pembayaran sebelum batas waktu berakhir agar pesanan segera kami proses.</p>
    ${renderKeyValueRows([
      ["Kode Pesanan", data.orderCode],
      ["Subtotal", data.subtotal !== undefined ? formatRupiah(data.subtotal) : null],
      ["Ongkir", data.shippingCost !== undefined ? formatRupiah(data.shippingCost) : null],
      ["Total Pembayaran", formatRupiah(data.total)],
    ])}
  `;

  const text = [
    `Halo ${data.customerName},`,
    `Pesanan Anda (${data.orderCode}) berhasil dibuat dengan total ${formatRupiah(data.total)}.`,
    data.paymentUrl ? `Link Pembayaran: ${data.paymentUrl}` : "",
    `Detail Pesanan: ${orderUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    subject: `Pesanan ${data.orderCode} Menunggu Pembayaran — Autentik Store`,
    html: renderEmailShell({
      title: `Konfirmasi Pesanan ${data.orderCode}`,
      subtitle: "Menunggu Pembayaran",
      bodyHtml,
      ctaLabel: data.paymentUrl ? "Lanjutkan Pembayaran" : "Lihat Detail Pesanan",
      ctaUrl: data.paymentUrl || orderUrl,
    }),
    text,
  };
}

export function buildOrderPaidAdminEmail(data: OrderEmailInput): EmailContent {
  const origin = getCanonicalOrigin();
  const bodyHtml = `
    <p style="margin:0 0 12px;">Pembayaran untuk pesanan <strong>${escapeHtml(data.orderCode)}</strong> telah <strong>LUNAS</strong> dan siap diproses pengiriman.</p>
    ${renderKeyValueRows([
      ["Kode Pesanan", data.orderCode],
      ["Nama Pembeli", data.customerName],
      ["Metode Bayar", data.paymentType || "Midtrans"],
      ["Total Dibayar", formatRupiah(data.total)],
    ])}
  `;

  const text = [
    `[Pembayaran Lunas] ${data.orderCode}`,
    `Pembeli: ${data.customerName}`,
    `Metode: ${data.paymentType || "Midtrans"}`,
    `Total: ${formatRupiah(data.total)}`,
    `\nProses Pesanan: ${origin}/admin/orders`,
  ].join("\n");

  return {
    subject: `[LUNAS - Siap Proses] ${data.orderCode} — ${formatRupiah(data.total)}`,
    html: renderEmailShell({
      title: `Pembayaran Diterima (${data.orderCode})`,
      subtitle: "Notifikasi Admin — Siap Dikemas & Dikirim",
      bodyHtml,
      ctaLabel: "Proses Pesanan",
      ctaUrl: `${origin}/admin/orders`,
    }),
    text,
  };
}

export function buildOrderPaidCustomerEmail(data: OrderEmailInput): EmailContent {
  const origin = getCanonicalOrigin();
  const orderUrl = `${origin}/store/orders/${encodeURIComponent(data.orderCode)}`;
  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(data.customerName)}</strong>,</p>
    <p style="margin:0 0 12px;">Pembayaran Anda untuk pesanan <strong>${escapeHtml(data.orderCode)}</strong> telah kami terima. Tim gudang kami sedang memproses dan menyiapkan pengiriman pesanan Anda.</p>
    ${renderKeyValueRows([
      ["Kode Pesanan", data.orderCode],
      ["Status Pembayaran", "Lunas (Paid)"],
      ["Metode Pembayaran", data.paymentType || "Midtrans"],
      ["Total Dibayar", formatRupiah(data.total)],
    ])}
  `;

  const text = [
    `Halo ${data.customerName},`,
    `Pembayaran untuk pesanan ${data.orderCode} sebesar ${formatRupiah(data.total)} telah kami terima.`,
    `Pesanan Anda sedang diproses. Cek status di: ${orderUrl}`,
  ].join("\n");

  return {
    subject: `Pembayaran Diterima — Pesanan ${data.orderCode}`,
    html: renderEmailShell({
      title: "Pembayaran Berhasil Diterima",
      subtitle: `Pesanan ${data.orderCode} sedang diproses`,
      bodyHtml,
      ctaLabel: "Pantau Status Pesanan",
      ctaUrl: orderUrl,
    }),
    text,
  };
}

export function buildOrderShippedCustomerEmail(data: OrderEmailInput): EmailContent {
  const origin = getCanonicalOrigin();
  const orderUrl = `${origin}/store/orders/${encodeURIComponent(data.orderCode)}`;
  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(data.customerName)}</strong>,</p>
    <p style="margin:0 0 12px;">Kabar baik! Pesanan Anda <strong>${escapeHtml(data.orderCode)}</strong> telah diserahkan ke kurir pengiriman.</p>
    ${renderKeyValueRows([
      ["Kode Pesanan", data.orderCode],
      ["Kurir", data.trackingCourier || "-"],
      ["Nomor Resi", data.trackingNumber || "-"],
    ])}
  `;

  const text = [
    `Halo ${data.customerName},`,
    `Pesanan Anda (${data.orderCode}) telah dikirim!`,
    `Kurir: ${data.trackingCourier || "-"}`,
    `Nomor Resi: ${data.trackingNumber || "-"}`,
    `Lihat detail pesanan: ${orderUrl}`,
  ].join("\n");

  return {
    subject: `Pesanan ${data.orderCode} Telah Dikirim${data.trackingNumber ? ` — Resi ${data.trackingNumber}` : ""}`,
    html: renderEmailShell({
      title: "Pesanan Anda Sedang Dikirim",
      subtitle: `Kode Pesanan: ${data.orderCode}`,
      bodyHtml,
      ctaLabel: "Lihat Detail Pesanan",
      ctaUrl: orderUrl,
    }),
    text,
  };
}

export function buildOrderCancelledCustomerEmail(data: OrderEmailInput): EmailContent {
  const origin = getCanonicalOrigin();
  const orderUrl = `${origin}/store/orders/${encodeURIComponent(data.orderCode)}`;
  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(data.customerName)}</strong>,</p>
    <p style="margin:0 0 12px;">Pesanan Anda <strong>${escapeHtml(data.orderCode)}</strong> telah dibatalkan.</p>
    ${renderKeyValueRows([
      ["Kode Pesanan", data.orderCode],
      ["Alasan Pembatalan", data.cancelReason || "Dibatalkan oleh admin"],
    ])}
    <p style="margin:12px 0 0;font-size:13px;color:#64748b;">Jika Anda memiliki pertanyaan terkait pesanan ini, silakan hubungi tim kami melalui halaman Kontak.</p>
  `;

  const text = [
    `Halo ${data.customerName},`,
    `Pesanan Anda (${data.orderCode}) telah dibatalkan.`,
    `Alasan: ${data.cancelReason || "Dibatalkan oleh admin"}`,
    `Detail pesanan: ${orderUrl}`,
  ].join("\n");

  return {
    subject: `Pesanan ${data.orderCode} Dibatalkan — Autentik Store`,
    html: renderEmailShell({
      title: "Pesanan Dibatalkan",
      subtitle: `Kode Pesanan: ${data.orderCode}`,
      bodyHtml,
      ctaLabel: "Lihat Detail Pesanan",
      ctaUrl: orderUrl,
    }),
    text,
  };
}
