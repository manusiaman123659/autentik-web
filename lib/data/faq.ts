export interface FaqItem {
  id: string;
  question: string;
  keywords: string[];
  answer: string;
}

// Widget FAQ chatbot (rule-based). Item #8 (track-order) sengaja tidak
// menjanjikan akses ulang ke /store/orders/<kode>: halaman itu hanya membaca
// sessionStorage, jadi detail hanya tampil sekali setelah checkout (anti tebak
// kode ORD-YYYYMMDD-#### 4 digit agar data customer lain tidak bocor).
export const faqItems: FaqItem[] = [
  {
    id: "hours-contact",
    question: "Jam operasional & cara menghubungi tim kami",
    keywords: ["jam", "operasional", "buka", "kontak", "hubungi", "sales", "telepon", "jam kerja"],
    answer:
      "Kami beroperasi Senin–Jumat pukul 08.00–17.00 WIB. Buka halaman /contact untuk memilih kanal Komponen & Pesanan, Marketing, atau Kebutuhan Teknis sesuai keperluan Anda.",
  },
  {
    id: "order-b2b",
    question: "Cara memesan produk perangkat B2B (sistem kustom)",
    keywords: ["b2b", "pesan", "custom", "kustom", "sistem", "instalasi", "katalog", "beli", "produk"],
    answer:
      "Buka /products untuk melihat katalog produk manufaktur PT Autentik Karya Analitika. Gunakan 'Minta RFQ' untuk mengirim permintaan penawaran resmi, atau hubungi jaringan distributor resmi melalui /distributors atau /contact.",
  },
  {
    id: "order-store",
    question: "Cara membeli komponen di Marketplace Komponen",
    keywords: ["marketplace", "store", "komponen", "sparepart", "keranjang", "cart", "checkout", "beli", "pesan"],
    answer:
      "Buka /store, pilih komponen, klik 'Tambah ke Keranjang', lalu periksa keranjang di /store/cart. Lanjutkan ke Checkout, isi data pengiriman, dan selesaikan pembayaran. Setelah itu halaman konfirmasi akan menampilkan kode pesanan Anda.",
  },
  {
    id: "what-custom",
    question: "Apa itu 'Pesanan Kustom' dan cara mengajukannya?",
    keywords: ["custom", "kustom", "pesanan khusus", "ajukan", "spesifikasi", "made to order", "rakitan"],
    answer:
      "Pesanan Kustom adalah perangkat yang dibuat sesuai spesifikasi Anda (dimensi, material, kapasitas, hingga integrasi khusus). Klik tombol 'Ajukan Kebutuhan Kustom' di halaman produk atau langsung ke /custom-request, isi spesifikasinya — tim teknis kami membalas dalam 1–2 hari kerja.",
  },
  {
    id: "what-thirdparty",
    question: "Apa itu produk 'Pihak Ketiga' dan dukungan pengadaan?",
    keywords: ["pihak ketiga", "third party", "technical support", "vendor", "pengadaan", "procurement"],
    answer:
      "Produk Pihak Ketiga adalah perangkat dari vendor atau prinsipal yang pengadaannya dibantu melalui jaringan distributor resmi kami. Gunakan tombol 'Sales & Custom' atau halaman /contact untuk konsultasi dan pengadaan.",
  },
  {
    id: "payment",
    question: "Metode pembayaran yang tersedia",
    keywords: ["bayar", "pembayaran", "transfer", "bank", "metode", "invoice", "midtrans"],
    answer:
      "Pembayaran pesanan diproses melalui kanal pembayaran resmi Midtrans yang tersedia saat checkout. Setelah pembayaran terkonfirmasi, pesanan akan langsung diproses oleh tim kami.",
  },
  {
    id: "shipping",
    question: "Estimasi pengiriman & biaya ongkir",
    keywords: ["kirim", "pengiriman", "ongkir", "estimasi", "lama", "packing", "logistik"],
    answer:
      "Estimasi pengiriman 2–7 hari kerja tergantung wilayah tujuan. Untuk bantuan pengiriman pesanan komponen, hubungi tim Komponen & Pesanan melalui WhatsApp di /contact dan sertakan kode pesanan.",
  },
  {
    id: "track-order",
    question: "Cara cek status pesanan",
    keywords: ["track", "cek", "status", "pesanan", "kode", "resi", "order", "kemana"],
    answer:
      "Kode pesanan dan ringkasan ditampilkan setelah checkout dan tersedia pada riwayat pesanan akun Anda. Untuk bantuan status pesanan komponen, hubungi tim Komponen & Pesanan melalui WhatsApp di /contact dan sebutkan kode pesanan.",
  },
  {
    id: "complaint",
    question: "Kontak untuk komplain / keluhan",
    keywords: ["komplain", "keluhan", "masalah", "garansi", "retur", "pengaduan"],
    answer:
      "Sampaikan keluhan melalui formulir /contact atau hubungi tim PT Autentik Karya Analitika melalui WhatsApp pada halaman /contact dengan menyertakan kode pesanan atau rincian kebutuhan Anda.",
  },
];
