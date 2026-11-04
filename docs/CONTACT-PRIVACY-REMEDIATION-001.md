# AKA-CONTACT-PRIVACY-REMEDIATION-001

> Historical privacy acceptance. Final staged artifacts, separately approved
> operator workflow and Contact B receipt-only ledger validation follow
> [CONTACT-PRODUCTION-RELEASE-EXECUTION-001.md](CONTACT-PRODUCTION-RELEASE-EXECUTION-001.md).
> SQL candidates tested here remain unchanged; the old active additive is archived.

Status: **LOCAL PRIVACY READY**. Bukti lokal sintetis, bukan izin SQL Cloud,
migration production, merge atau deploy. Base aplikasi `9fa9f61`.

## Keputusan dan batas akses

- `ppicAka` dan `mikaSales` tetap dua identitas routing resmi existing.
- `contact.waNumber` diklasifikasikan sebagai kontak pribadi lama Manager AKA.
  Nilai aslinya tidak dimasukkan ke Git, master `whatsapp_archive`, DTO admin
  biasa, endpoint baru, atau PPIC ketiga.
- Key terpisah `company_contact_legacy_archive` berisi UUID stabil dari approval
  operator, status `archived`, seluruh row sumber Contact/socials/WhatsApp dan
  Contact page bila ada (termasuk JSON unknown, format nomor asli, timestamp,
  `updated_by`), approval lengkap, operator dan waktu snapshot. Tidak ada konversi
  lossy atas dokumen JSONB sumber. Ini bukan salinan backup seluruh database.
- Read memakai jalur Data API existing `site_settings` dengan JWT user dan RLS,
  tanpa endpoint baru. Capability `sensitive` diperiksa **di server database** oleh
  `has_cms_capability`: profil harus aktif dan role harus `super_admin`. `admin`
  biasa maupun `editor` hanya ber-capability content tidak mendapat akses ini.
  Predikat helper dan kedua policy baseline diverifikasi sebelum tahap aditif.
- Restrictive SELECT menutup kemungkinan permissive content policy mengizinkan
  legacy archive. Restrictive INSERT/UPDATE/DELETE menolak application roles,
  termasuk super admin yang sedang memakai JWT authenticated. Trigger immutable
  juga menolak mutasi arsip oleh service role dan SQL owner setelah cutover.
- Service role/owner tetap trust boundary server-side yang dapat membaca data
  dengan bypass RLS. Tidak ada klaim bahwa RLS membatasi superuser atau mencegah
  operator berbahaya menonaktifkan trigger. Jangan serialisasikan hasil privileged
  query ke publik; loader aplikasi existing hanya memilih key yang eksplisit.

## Supersession — JANGAN jalankan kandidat lama

Paket berikut **SUPERSEDED untuk cutover privacy ini**:

1. `supabase/migrations/20261028110000_company_contact_v2_additive.sql`
2. `docs/sql/company_contact_v2_backfill.sql`
3. `docs/sql/staged-migrations/20261028110100_company_contact_v2_enforce.sql`

File historis dipertahankan, tidak diedit atau dihapus. Kandidat additive lama
membuka seluruh JSON contact/socials sebelum sanitasi dan **tidak aman untuk
shape Cloud legacy yang diketahui**. Keberadaannya di pending migrations tetap
merupakan **release blocker**. Jangan jalankan `db push` semua pending.
Konfirmasi ledger seluruh environment sebelum membuat paket pengganti; bila
kandidat lama sudah applied, SQL baru sengaja STOP dan perlu remediasi berbeda.

Pengganti hanya staged, tanpa file baru di `supabase/migrations/`:

| Tahap | File | Sifat |
| --- | --- | --- |
| Safe-additive | `docs/sql/staged-migrations/company_contact_privacy_safe_additive.sql` | SQL transaksional baseline-only; tidak menambah public-key SELECT atau CHECK yang memutus legacy writer |
| Operator | `docs/sql/company_contact_privacy_operator_cutover.sql` | psql, approval eksplisit; snapshot, sanitasi, master/proyeksi, audit, enforce dalam **satu transaksi** |
| Enforce | `docs/sql/staged-migrations/company_contact_privacy_enforce.sql` | Fragment yang di-include operator **di dalam transaksi**, bukan migration/SQL standalone |

Timestamp/ledger release belum dipaketkan. Jangan sekadar menyalin fragment
enforce menjadi migration standalone. Definisi fungsi, policies dan GRANT lengkap
ada pada SQL tersebut; definisi yang benar-benar terpasang pada PG17 lokal juga
direkam dalam evidence `applied-function-definitions.sql`.

## Kontrak cutover operator

1. Pastikan executor `current_user=session_user=postgres`, PG17, baseline owner/
   RLS/capability/policies sesuai; writer freeze dan backup disetujui. Kandidat
   hardening TRUNCATE terpisah tetap memiliki checksum asal, tidak diubah.
2. Tinjau dokumen asli dan tautan sosial resmi. Input `approved_cutover` adalah
   JSON privat: `id` UUID stabil, `expectedRows` lengkap diurutkan key, pengganti
   publik `contact`, `socials`, `contact_page`, `master` v2 serta
   `socialWhatsAppClassification`. Jangan menyimpan input produksi di Git,
   command line, shell history atau log. Gunakan protected operator input pada
   sesi psql; set session `company_contact.privacy_cutover_approved='on'` hanya
   setelah review. Script bukan generator mapping otomatis.
3. `expectedRows` harus sama persis dengan row sumber saat lock diperoleh.
   Row `contact`, `socials`, `whatsapp` wajib ada; Contact page boleh belum ada.
   UUID atau approval berbeda pada repeat ditolak; approval identik hanya
   memeriksa integritas, tanpa overwrite, UUID baru, snapshot baru atau audit baru.
4. Klasifikasi `socials.whatsapp` wajib eksplisit:
   `personal`, `official`, `distinct_private`, `unparseable_private`, atau `absent`.
   Klasifikasi unknown/mismatch ditolak. Parser otomatis hanya mengenali URL
   `https://wa.me/<nomor>`; format lain harus ditinjau sebagai unparseable atau
   diperluas melalui review terpisah. Hubungan nomor Cloud aktual belum diketahui.
5. Kontak pribadi dan nomor sosial distinct-private tidak boleh ada di master
   biasa maupun row setting lain. Nomor dan field PPIC/prefill existing dipetakan
   eksplisit, tidak menambah/menghapus kontak CMS. Alamat/email untuk kop cetak
   harus persis sumber saat cutover. URL sosial existing yang didukung tidak boleh
   diam-diam dihilangkan/diubah. Instagram/LinkedIn/YouTube dari Footer lama perlu
   persetujuan mapping apabila belum ada di row socials; tidak ada URL ditebak.
6. Sesudah snapshot/sanitasi, enforce membatasi public JSON melalui allowlist,
   memeriksa proyeksi = master dan timestamp/actor, serta memindahkan SELECT dari
   table-wide ke kolom `key,value,updated_at`. `updated_by` tidak bisa dipilih
   anon/authenticated. Effective inherited grants yang masih membukanya membuat
   **seluruh cutover rollback**. UPDATE/INSERT dengan RETURNING `updated_at` tetap
   berfungsi untuk editor melalui PostgREST.
7. Guard final-state deferred mempertahankan urutan RPC existing master →
   projection → audit. Pelanggaran nomor pribadi di string JSON/URL (termasuk
   format telepon dan ASCII percent encoding), field unknown, atau nomor CMS
   nonaktif/arsip yang dipublikasi lintas dokumen menyebabkan rollback. Snapshot
   sendiri tetap immutable. Pemeriksaan ini bukan detektor semua bentuk enkripsi,
   obfuscation teks atau salinan data di tabel/layanan eksternal.
8. Lakukan smoke publik/editor/sensitive sebelum melepas freeze. Jangan membuat
   rollback dengan menerbitkan kembali snapshot privat; kegagalan transaksi
   otomatis mengembalikan state awal. Rollback setelah commit memerlukan rencana
   operator terpisah dengan privasi tetap dijaga.

## Bukti BUILD lokal

Project disposable **`aka-contact-privacy-001`**, PG **17.11**, GoTrue **v2.197.0**,
PostgREST **v16.5**, Kong **2.8.1**. Baseline schema-only, migrations/seed otomatis
mati, bootstrap business data produksi tidak diimpor. Semua nomor adalah fixture
TEST ONLY; tidak ada navigasi/request WhatsApp keluar.

| Verifikasi | Hasil |
| --- | --- |
| Staged-source red → green | Awalnya gagal karena artifact privacy belum ada; sekarang PASS |
| `node --import tsx scripts/verify-contact-privacy.cjs --local` | **128 PASS**, PostgreSQL/Auth/JWT/PostgREST/RLS/RPC nyata |
| Contact browser terarah | **204 PASS**, editor login + Server Action save, public DOM/HTML/Flight/API/widget, id/en/zh-CN |
| `npm run build` | PASS, Next 16.4.1 + TypeScript, satu build QA |
| `npm run lint` | PASS setelah CommonJS runner mengikuti pengecualian require-imports lokal seperti verifier existing |

Database acceptance mencakup anon/customer/editor/admin ditolak; super admin
aktif bisa SELECT, profil dinonaktifkan ditolak meski JWT sama; direct I/U/D
ditolak dan snapshot tetap utuh; service-role I/U/D ditolak; full snapshot exact
equality dan repeat tanpa duplikasi pada empat variasi socials; mismatch CAS,
policy/capability menyimpang dan inherited actor grants ditolak; leakage melalui
contact/socials/contact_page, RPC resmi dan lintas-row kontak nonaktif rollback;
delapan intent dan dua PPIC tetap benar; DTO admin ordinary tidak berisi arsip.
Review akhir menambah dua boundary cases: klasifikasi JSON null harus ditolak
dan nomor privat bertipe numeric JSON juga harus terdeteksi. Keduanya lulus
dalam run database final 128 checks; browser 204 checks sebelumnya memakai
source aplikasi/build yang identik, tanpa rerun browser untuk dua guard ini.

Browser membuktikan nomor personal tidak ada di editor ordinary termasuk tab
arsip dan payload HTML/Flight admin; tidak ada pada public HTML, DOM, RSC, API;
nomor PPIC terbaru muncul tanpa rebuild; prefill locale/widget byte-exact; kontak
tambahan aktif/nonaktif/arsip tetap bekerja; tiga approved synthetic social URLs
bertahan di Footer. Build ID `u3k-MmSAnDs9izrTxFfLu`; PID final **19520**, digest
static `c680c685cc229a08f1fa8d1a8001f9e088d1584237c0705fce82779aab361958`
identik sepanjang run final. Dua start aplikasi historis: yang pertama memakai
sertifikat QA lama yang kedaluwarsa; sertifikat baru task-owned memperbaiki jalur
TLS tanpa mengubah aplikasi atau menonaktifkan validasi server. Satu percobaan
browser berikutnya terhenti pada polling documentElement sebelum target siap;
harness lokal menunggu root tersedia dengan optional chaining, assertion tetap.
Percobaan gagal dan successful run terdahulu dipertahankan sebagai history.

Evidence lokal: **`D:\DevTemp\OpenCode\aka-contact-privacy-001`**:

- `acceptance.json` — 128 checks database/API final.
- `browser-acceptance.json` — 204 checks browser final, artifact/PID before/after.
- `browser.cjs`, `server.cjs`, `build.cjs` — adaptasi harness Contact sebelumnya;
  tidak mengubah source aplikasi atau harness Company.
- `build.log`, `build-ready.json`, `final-catalog.json`,
  `applied-function-definitions.sql`, `cleanup-proof.json`.

Re-run verifier memerlukan **project disposable yang persis sama dan sudah
di-start**, `CONTACT_PRIVACY_QA_DIR` menunjuk direktori evidence di atas serta
`CONTACT_PRIVACY_SUPABASE_CLI` menunjuk binary CLI lokal. Runner memverifikasi
project label/mount/loopback API sebelum membuat ulang schema public **QA** untuk
empat kasus. Jangan gunakan terhadap database berisi data yang harus dipertahankan.
Project QA sudah dihapus setelah acceptance; menjalankan runner sekarang tanpa
setup baru memang harus gagal. Tidak ada dependency baru atau `npm ci`.

## Cleanup dan preservasi

- Empat container dan satu volume milik task dihapus, users QA nol sebelum
  teardown, profil browser, TLS key task dan CLI start secrets dibersihkan.
- Tiga volume `autentik-web` existing identik metadata/inventory; nol container
  tersisa. Image cache bersama dipertahankan, tanpa global prune.
- Seluruh **150 entry** manifest source asli cocok byte/hash dan HEAD asli tetap.
  Ada satu status tambahan `supabase/.temp/cli-latest` (metadata CLI yang memang
  dikecualikan dari manifest backup); asal perubahan tidak dipastikan dan file
  tidak dipulihkan/ditimpa. Jangan klaim inventory original seluruhnya identik.
- Source aplikasi/Company/Auth/Commerce/surat jalan/prefill dan migration aktif
  identik HEAD. Company full verifier tidak dijalankan ulang.
- Kandidat hardening TRUNCATE tetap SHA256
  `dfc29a33c03c6f3124f99c73ac24ad8789ffe59e6087c1a8407ebaa99d933194`.
- Build artifact saat ini QA-only dengan environment lokal, bukan production.
  Tidak ada commit/push, Cloud SQL mutation, merge atau deploy.

## Remaining production blockers

1. Verifikasi ledger semua environment dan paket pending yang mengeluarkan
   additive Contact lama; belum ada izin mengubah migration history/applied file.
2. Review actual private source rows, hubungan socials WhatsApp, UUID/input approval,
   snapshot/backup/writer freeze serta mapping approved social URLs.
3. Verifikasi executor CI aktual, reviewer environment dan checkpoint operator;
   workflow sekarang belum menyediakan cutover manual atomik di antara db push/deploy.
4. Kandidat hardening terpisah masih lokal; default privileges `supabase_admin`
   tetap trust boundary/gate terpisah. Jangan menganggap candidate privacy menggantikan
   hardening 32-table yang telah diuji.
5. Validasi direct REST/RLS dan public/editor/sensitive smoke setelah cutover
   produksi terotorisasi. Tidak ada pengujian Cloud pada BUILD ini.
6. Kebijakan kop cetak/reprint historis dan release gate Auth/Commerce sebelumnya
   tetap terpisah; surat jalan versi Pak Aang tidak diubah.
