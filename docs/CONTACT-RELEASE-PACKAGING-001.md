# AKA-CONTACT-RELEASE-PACKAGING-001

> Historical packaging proposal. Source preparation, superseded move, implemented
> workflow gates and receipt-only Contact B now follow
> [CONTACT-PRODUCTION-RELEASE-EXECUTION-001.md](CONTACT-PRODUCTION-RELEASE-EXECUTION-001.md).
> The old outside-ledger-only Contact B model below is superseded; production
> remains NO-GO until actual runtime/environment gates pass.

**LOCAL REVIEW PACKAGE READY — PRODUCTION NO-GO.** Persiapan lokal saja.
Manifest machine-readable: [releases/aka-contact-v2/manifest.json](releases/aka-contact-v2/manifest.json).
Tidak ada SQL yang diterapkan, migration dipindahkan, ledger diubah, workflow
diubah, source aplikasi dibangun ulang, atau deployment pada task ini.

## 1. Baseline, bukti dan batas otorisasi

- Repository `Magang-Tekan/Autentik-Company-Profile-V2`, branch
  `feature/aka-contact-cms-v2`, HEAD/last pushed `9fa9f61b4ccbb996cf8ef3820501c6f1e9bd8ed1`.
- Dua commit Contact setelah base `0518f8073e2703042b3e30f7fb107b54b9231728`:
  `395da45` memperkenalkan CMS dan additive lama; `9fa9f61` follow-up acceptance.
  Local remote-tracking feature ref tersedia; Git history/ref bukan bukti deploy.
- Ledger production yang **dilaporkan pada audit sebelumnya** hanya
  `20261027151100`, `20261027152000`. Tidak diperbarui pada task ini. Ledger dev,
  staging, preview, production lain dan hasil workflow deployment belum tersedia.
  Penggunaan kandidat lama pada database disposable acceptance bukan bukti bahwa
  kandidat itu telah diterapkan ke environment organisasi.
- Bukti lokal existing dipertahankan: Company 1.428, Contact 220, Contact DB 190,
  security 18 groups, privacy DB 128, privacy browser 204, build/TS/lint PASS.
  Angka tersebut hasil task sebelumnya, bukan rerun release-packaging ini.
- Original working tree dan backup tidak diakses atau diubah pada task ini.

## 2. Exact manifest dan release separation

Semua hash di manifest adalah **SHA-256 UTF-8 tanpa BOM dengan LF**. Source
historis Windows mempunyai CRLF; verifier source menormalisasi CRLF→LF secara
eksplisit. Artifact release kelak wajib sudah ber-byte LF dan cocok **raw SHA-256**;
CI tidak boleh menormalisasi/mengubah artifact sesudah approval. Tidak ada hash
yang dihitung dari nama file saja. Manifest final juga harus di-hash dan diikat
ke approved release commit, bukan menjadi self-signed authorization.

| Tahap | Exact pending migration | Source SQL yang diizinkan | Aplikasi |
| --- | --- | --- | --- |
| SECURITY | `[20261029013309]` | `docs/sql/staged-migrations/20261029013309_revoke_application_truncate.sql` | Tidak deploy; pertahankan image/revision existing |
| CONTACT A | `[20261029090000]` **usulan versi** | `docs/sql/staged-migrations/company_contact_privacy_safe_additive.sql` | Tidak deploy CMS v2; pertahankan aplikasi deployed |
| OPERATOR CHECKPOINT | Tidak melalui db push | `docs/sql/company_contact_privacy_operator_cutover.sql` beserta satu include enforce | Freeze/maintenance terkoordinasi; compatible image sudah disiapkan |
| CONTACT B | `[]` | Tidak ada migration kedua; validasi enforce yang sudah dipasang operator | Deploy image CMS v2 yang telah disetujui, lalu acceptance |

Hash exact:

| Artifact | SHA-256 |
| --- | --- |
| SECURITY SQL | `dfc29a33c03c6f3124f99c73ac24ad8789ffe59e6087c1a8407ebaa99d933194` |
| CONTACT A SQL | `94c4d426bc0ddf145d44ab79a8cb0d063355515b6c78abe774d892df90d62b15` |
| OPERATOR SQL | `19f488d51b40f23aa47bd24a4aa09a5af5b4a4a09020587de35fce0f97e00f15` |
| Included ENFORCE SQL | `90d7e8c248922f5d4ed99ca3a14c36f9fd5d39b42ede1a0d736ef2837dad6ed6` |

Destinasi **usulan, belum dibuat** setelah approval:

- SECURITY: `supabase/migrations/20261029013309_revoke_application_truncate.sql`.
- CONTACT A: `supabase/migrations/20261029090000_company_contact_privacy_safe_additive.sql`.
- Enforce tetap di `docs/sql/staged-migrations/company_contact_privacy_enforce.sql`.
  Entrypoint operator tetap di parent `docs/sql/`, agar relative `\ir` tidak rusak.

Versi baru adalah slot proposal lokal, **bukan reservasi di environment lain**.
Apabila collision atau urutan remote berbeda, STOP, revisi manifest/proposal
melalui review, bukan `--include-all` atau repair. Source SQL tetap persis yang
diuji; rename untuk promotion tidak mengubah isi/hash.

**Security-only harus berasal dari release commit terpisah** dengan diff terhadap
base organisasi yang disetujui: hanya hardening plus gate/dokumentasi yang telah
diotorisasi. Jangan merge/cherry-pick wholesale commit `395da45`/`9fa9f61`, jangan
deploy image dari feature Contact pada release SECURITY. Task ini tidak membuat
branch/clone/release commit baru.

## 3. Dependency dan state database

| State | Dependency wajib | Hasil dan batas jaminan |
| --- | --- | --- |
| S0 | Ledger baseline/bootstrap persis, actual schema/RBAC/executor diaudit | Legacy contact/socials mungkin privat; jangan buka public SELECT |
| S1 SECURITY | S0; 32 ordinary public tables owner postgres; executor current/session postgres; effective/default grants direview | Revoke TRUNCATE anon/authenticated + postgres global/public defaults. DML, data kontak, service_role, RLS dan defaults supabase_admin tidak diubah |
| S2 CONTACT A | S1; Contact candidate lama tidak applied; helper/policy baseline cocok; PG17 | Fungsi v2, policies content/private archive, private schema tersedia. Tidak ada legacy snapshot/master baru, sanitasi, public Contact SELECT atau public-v2 CHECK. Pembacaan legacy WhatsApp tidak berubah |
| S3 OPERATOR/ENFORCE | S2; approved private mapping/input, freeze, backup, maintenance, compatible image siap | Snapshot lossless dan sanitasi + master/proyeksi + audit + enforce selesai atomik; schema tidak lagi baseline; writer lama tidak boleh dilepas |
| S4 CONTACT B | S3 + signed receipt + exact image/revision + post-checks | CMS v2 deployed dan production acceptance; baru kemudian traffic/writer dilepas |

CONTACT A tetap memiliki narrow revoke TRUNCATE site_settings/audit_log dari
kontrak sebelumnya; ini redundan terhadap SECURITY, bukan pengganti hardening
32 tabel. Ia tidak memerlukan tabel public baru sehingga manifest 32 tabel tidak
berubah. Guard SQL CONTACT A tidak memeriksa ledger SECURITY sendiri: dependency
itu harus dipaksakan release gate, jangan mengklaim source sudah melakukannya.

Kompatibilitas CONTACT A telah diuji lokal terhadap legacy WhatsApp. Actual
deployed SHA/image masih wajib diaudit: compatible source lokal tidak membuktikan
artifact yang sedang berjalan. Enforce mencabut table-wide SELECT `site_settings`
untuk seluruh authenticated/anon, bukan hanya halaman Contact. Verifikasi semua
caller deployed memakai kolom eksplisit dan jalur auth yang benar. Jangan
mengoperasikan aplikasi/writer lama setelah S3 tanpa bukti kompatibilitas.

## 4. Superseded additive — proposal, belum dieksekusi

`20261028110000_company_contact_v2_additive.sql` membuka FULL JSON contact/socials/
contact_page sebelum sanitasi. Dengan klasifikasi legacy yang diketahui,
**versi ini wajib tidak ada pada pending batch production**. Saat ini file masih
berada di active path; local readiness verifier sengaja gagal.

Proposal setelah audit/approval seluruh environment:

1. Catat project/environment, UTC audit, release SHA, exact ledger dan catalog
   footprint fungsi/policy kandidat lama. Tidak ada bukti environment lain belum
   applied; status ini **approval blocker**.
2. Jika benar belum pernah applied pada environment release yang disepakati,
   pindahkan source secara byte-preserving ke
   `docs/sql/superseded/contact-v2/20261028110000_company_contact_v2_additive.sql`.
   Pertahankan Git history commit `395da455b66312c7165a2f68428b88909855000b`, canonical
   SHA `478a6f32c2cedd4a0e77cef2db09ae00acc6684d85462aafe2bd098e5508d038`, README
   supersession dan penjelasan state. Jangan menghapus source historis.
3. Jika ada environment yang telah applied, **jangan** menghilangkan ledger,
   mengganti isi dengan SQL baru, membuat no-op bernomor sama, atau repair otomatis.
   Butuh rencana forward-only per environment dan keputusan organisasi tentang
   baseline/history packaging. CONTACT A baru sengaja menolak footprint lama.
4. Perbarui referensi pada saat move disetujui: `scripts/product-translation-scope.cjs:9`
   memiliki exact-path exception; jangan melonggarkan menjadi wildcard. Dokumen
   rollout lama, old backfill, old staged enforce dan runner evidence historis
   mereferensikan path lama; pertahankan sebagai histori/SUPERSEDED, bukan instruksi
   operasional baru. Verifier privacy baru memakai ketiga source baru.
5. Baseline `20261027151100` dan bootstrap `20261027152000` dipertahankan, tidak
   diubah, replay ke existing production, atau di-repair. Remote migration yang
   tidak sesuai local approved inventory menyebabkan STOP, bukan disembunyikan.

## 5. Operator checkpoint, enforce dan pencatatan ledger

**Bukan empat eksekusi SQL terpisah berdasarkan nama file.** Boundary aktual:

```text
SECURITY SQL: BEGIN → guard/revoke/postcheck → COMMIT
CONTACT A SQL: BEGIN → guard/helper/policy/private infrastructure → COMMIT
MANUAL OPERATOR:
  BEGIN → LOCK site_settings → source CAS + klasifikasi bisnis
    → private legacy snapshot → sanitasi contact/socials/contact_page
    → master CMS + public projection → audit
    → \ir staged-migrations/company_contact_privacy_enforce.sql
    → final assert_state() → COMMIT → NOTIFY schema reload
CONTACT B: verify committed S3/receipt/catalog → deploy approved image → acceptance
```

SQL operator/enforce **tidak menulis** `supabase_migrations.schema_migrations`.
Enforce berisi CREATE FUNCTION/POLICY/TRIGGER/CONSTRAINT tanpa BEGIN/COMMIT sendiri;
tidak idempotent standalone. Promosi enforce sebagai migration Contact B akan
mengulang DDL yang sudah terpasang dan salah secara ordering.

**Model pencatatan yang diusulkan (butuh approval governance):**

- SECURITY dan CONTACT A menjadi satu migration masing-masing melalui tooling
  yang disetujui; ledger sebelum/sesudah harus persis manifest. Sumber SQL memiliki
  COMMIT eksplisit; task ini **tidak membuktikan** update ledger CLI dan source
  COMMIT merupakan satu transaksi. Verifikasi perilaku CLI 2.122.0 pada staging
  terotorisasi sebelum produksi; jangan automatic retry setelah lost acknowledgement.
- S3 dicatat sebagai operator schema/data change di **protected signed release
  journal**, diikat ke release SHA, manifest digest, kedua SQL digests, project,
  actor/approver, private input digest/UUID (akses terbatas), ledger before/after,
  hasil postcheck dan catalog fingerprint. Audit `company_contacts.privacy_cutover`
  dan archive immutable adalah bukti DB tambahan, bukan pengganti journal/version.
- Ledger sesudah S3 dan S4 tetap `[20261027151100,20261027152000,20261029013309,20261029090000]`.
  Tidak ada versi enforce fiktif, INSERT ledger manual, atau repair. CONTACT B
  exact pending `[]`, tetapi tetap memerlukan receipt serta catalog validation.
- Guard operator memeriksa archive/approval identik lalu hanya assert integritas
  pada repeat. Install include hanya bila `assert_state()` belum ada. Ini
  menghindari double install pada retry sukses, **bukan bukti semua DDL persis**:
  release gate harus memeriksa fungsi/ACL/policies/triggers/constraints dan digest
  catalog, bukan hanya keberadaan fungsi atau satu audit row.
- Konsekuensi eksplisit: replay `supabase/migrations` saja berhenti pada S2.
  Fresh environment harus menjalani operator checkpoint yang terotorisasi untuk
  mencapai S3/S4. Model outside-ledger ini belum disetujui organisasi. Jika semua
  DDL wajib ada di Supabase ledger, STOP: butuh desain receipt/verification-only
  migration atau refactor transaction wrapper melalui scope baru dan acceptance
  terarah. Jangan menjalankan enforce lagi atau menandainya applied lewat repair.

Freeze tidak berakhir hanya karena COMMIT. Mapping harus mempertahankan dua PPIC,
delapan intent, prefill, approved business socials, alamat/email kop cetak; nomor
personal hanya di legacy archive `sensitive`, tidak di master ordinary. Hubungan
`socials.whatsapp` tetap unknown sampai audit yang sesuai. Private input tidak
boleh masuk Git, public CI logs/artifacts atau endpoint DTO ordinary.

## 6. Review CI/CD aktual dan desain gate yang memerlukan scope terpisah

`.github/workflows/deploy.yml` tidak diubah. Temuan aktual:

- Main push dan workflow_dispatch: `validate → migrate → deploy` tanpa mode release.
- Dispatch belum mempunyai ref/main guard sebelum migrate. Memilih feature ref
  berpotensi menjalankan migration-nya **sebelum** pengecekan main/SHA pada VPS;
  pengecekan di deploy tidak melindungi database dari langkah migrate sebelumnya.
- `migrate` mencetak migration list/dry-run, lalu **semua** pending di-apply melalui
  `supabase db push --linked --yes --skip-vault`; tidak ada parsed allowlist/hash gate.
- Environment bernama `production` ada, tetapi required reviewers, prevent
  self-approval/bypass serta branch restrictions belum dibuktikan dari setting GitHub.
- SQL username tidak dipin; identitas actual migration connection belum dibuktikan.
- Deploy melakukan ff-only ke `$GITHUB_SHA` dan memeriksa origin/main sama; ini
  berguna tetapi bukan image digest verification atau operator checkpoint.
- `APP_REVISION` diteruskan melalui compose dan Dockerfile memberi label OCI
  `org.opencontainers.image.revision`. Image `autentik-web:local` mutable. Tidak ada
  pembandingan label/digest container running terhadap approved artifact. Docker
  healthcheck hanya `/robots.txt`, bukan acceptance Contact/privacy.
- Akhir deploy melakukan image prune; retention known-good image untuk recovery
  belum dijamin. Task ini tidak menjalankan atau mengubah langkah tersebut.

Desain future workflow (belum diimplementasi/diotorisasi):

1. Pilih satu release ID dan approved immutable commit; build signed package dari
   approved inventory setelah supersession disetujui. Verifikasi hash manifest
   out-of-band, raw SQL SHA-256 dan full active migration inventory. Unknown file,
   missing file, duplicate version, wrong order atau changed hash → FAIL.
2. Ambil exact target project/ledger via migration connection yang sama. Parse
   output pinned CLI secara ketat; output berubah, truncated, gagal atau unknown →
   FAIL. `actualLedger === expectedLedgerBefore` dan `actualPending === exactPending`
   (set **dan** urutan), bukan subset. Baseline/bootstrap bukan pending. Dry-run
   saja bukan approval. Unknown remote history jangan diselesaikan dengan include-all.
3. Protected production approval harus mengikat project/release SHA/manifest hash/
   pending versions/image plan; initiator tidak approve sendiri, bypass dibatasi,
   credential hanya tersedia setelah gate. Concurrency eksklusif mencakup manual
   operator juga; token concurrency GitHub saja tidak mengunci operator di luar CI.
4. Recheck checkout/SQL bytes/ledger/pending/executor tepat sebelum mutation untuk
   mencegah drift setelah approval. Apply hanya dalam paket yang sudah lolos exact
   inventory gate. Tidak ada raw db push fallback/retry, repair, atau apply pada
   job yang berjalan hanya karena merge/main push tanpa release approval.
5. SECURITY dan CONTACT A berhenti setelah read-only postcheck dan ledger check;
   **tidak memanggil deploy**. CONTACT A menghasilkan checkpoint-awaiting state,
   bukan langsung meneruskan job CONTACT B. Approval/checkpoint berbeda untuk B.
6. Operator window memakai protected input dan **kedua** SQL ber-hash dengan
   relative include utuh. Simpan signed receipt yang dibatasi akses. Setelah
   commit, baca dari koneksi baru dan cocokkan catalog/checks/ledger. Jika receipt
   hilang/ambigu, HOLD dan audit, jangan menebak rollback atau replay.
7. CONTACT B hanya menerima receipt untuk project/commit/manifest yang sama,
   exact pending `[]`, matching enforcement catalog dan image CMS kompatibel.
   Source commit, `APP_REVISION`, OCI revision label, built image ID/digest serta
   container `.Image` harus cocok. Gunakan immutable registry digest; bila build
   di VPS tetap dipilih, ikat local image ID ke signed build receipt, bukan tag saja.
   Catat running revision/digest sebelum dan sesudah; verifikasi origin/env build
   production yang benar. QA build lokal bukan artifact production.
8. Post-migration/post-deploy gates berikut wajib sebelum traffic/freeze dilepas.
   Fail → HOLD + controlled recovery, tidak melanjutkan deployment otomatis.

Offline verifier task ini menguji exact pending/ledger/hash dan negative cases,
**tidak membaca Cloud inventory atau mengamankan workflow existing**. Wiring CI,
approval settings dan credential changes memerlukan persetujuan scope terpisah.

## 7. Postchecks yang harus menjadi bukti release

Semua query berikut adalah rencana **read-only**, belum dijalankan pada Cloud:

- Identitas `SELECT current_user, session_user`, exact ledger before/after dari
  `supabase_migrations.schema_migrations`, schema/owner/table manifest 32 tabel.
- SECURITY: effective `has_table_privilege(...,'TRUNCATE')` false untuk kedua
  application roles pada seluruh 32 tabel; expand global/public postgres default
  ACL termasuk PUBLIC/inherited roles seperti guard kandidat; DML/non-target
  catalog fingerprints sama. Default `supabase_admin` tetap gate terpisah, bukan
  alasan mengubah internal role atau menganggap semua future tables aman.
- CONTACT A: helper definitions/owner/search_path/EXECUTE ACL cocok; baseline
  public SELECT tetap hanya recruitment/compro/whatsapp/home_hero; tidak ada
  contact/socials/contact_page permissive public policy atau perubahan row kontak.
  Effective legacy archive SELECT private dan I/U/D fenced; legacy readers actual
  deployed tetap lolos. Archive/master belum dibuat.
- S3/B: trusted owner menjalankan `company_contact_private.assert_state()` dalam
  transaksi READ ONLY, lalu verifikasi full functions/policies/ACL/triggers/
  validated CHECK melalui katalog. Trigger final-state harus enabled, deferrable
  dan initially deferred; immutable trigger enabled; archive UUID/snapshot/approval
  tepat tanpa mencetak nilai personal. Direct JSON contact/socials/page/projection
  sanitized; `updated_by` SELECT tidak efektif untuk anon/authenticated termasuk
  grant turunan. Jalur RPC/DTO ordinary tidak memuat legacy archive.
- Production acceptance terotorisasi: anon/customer/editor/admin tidak membaca
  arsip; sensitive aktif dapat membaca melalui jalur sah; unauthorized mutation
  ditolak; dua PPIC/delapan intent/prefill/socials tetap tepat; nomor personal
  absen dari raw public REST, HTML, RSC, DTO, widget dan editor ordinary. Smoke
  save yang benar-benar menulis produksi perlu izin acceptance tersendiri; jangan
  menyisipkan dummy contact atau mutation ke preflight read-only.

## 8. Recovery dan forward-fix

| Keadaan | Tindakan terkontrol |
| --- | --- |
| Sebelum apply/approval mismatch | STOP tanpa mutation; koreksi package/evidence lewat review |
| SQL gagal sebelum COMMIT | Source transaction rollback; konfirmasi melalui koneksi baru dan ledger/catalog, jangan asumsi hasil client sama dengan hasil server |
| SQL COMMIT sukses tetapi ledger/CLI acknowledgement ambigu | Freeze proses; audit exact state dan tooling transaction behavior. Tidak auto retry atau repair; CONTACT A non-idempotent, SECURITY hanya idempotent pada manifest sama |
| Cutover operator gagal | Rollback mencakup snapshot/sanitasi/master/audit/enforce. Verifikasi source state terjaga sebelum mengizinkan retry approval yang benar |
| Operator COMMIT sukses, deploy B gagal | Pertahankan privacy fences/snapshot immutable; maintenance tetap. Pulihkan hanya known-good image yang terbukti kompatibel dengan S3 atau lakukan forward-fix terotorisasi |
| Acceptance privacy gagal | Hentikan traffic/ordinary contact editing; simpan private evidence, perbaiki forward. Jangan publish snapshot lagi, menambah PPIC ketiga, menonaktifkan RLS/trigger atau restore ledger untuk membuat pipeline hijau |

Backup restore bukan tombol rollback pipeline; bila dipilih organisasi, perlu
approval/analisis konsistensi Auth/orders/ledger terpisah. Jangan menyentuh data
Commerce, kop print, prefill atau defaults internal untuk melewati gate ini.

## 9. Approval/evidence yang masih hilang dan verdict

**Cloud/infra:** fresh target ledger dan semua environment lain; footprint additive
lama; actual SQL executor, owner/RLS/memberships/default grants; actual running
app SHA/image/digest/env; protected reviewers dan bypass settings; approved
pipeline gate; CLI/ledger transaction proof; signed operator journal model;
exact release commits/digests, staging rehearsal dan production acceptance.

**Bisnis:** siapa approver PPIC AKA/MIKA; classification actual `socials.whatsapp`;
UUID/private snapshot/input approval dan retention/access; approved social URLs;
window freeze/maintenance/backup/recovery; konfirmasi alamat/email kop tetap dan
kebijakan reprint historis. Surat jalan versi Pak Aang, Auth, Commerce serta prefill
tidak berubah pada paket ini.

**Review commit/push:** tiga file baru task ini siap ditinjau sebagai preparatory
package; perubahan lokal task sebelumnya dipertahankan dan belum di-stage.
Manifest merujuk SQL hardening/privacy yang masih untracked. **Jangan push hanya
tiga file packaging lalu menganggap checkout reviewer lengkap**: prerequisite
source harus disetujui dan tersedia dalam commit review terpisah terlebih dahulu
(bundle hardening: SQL/verifier/docs; bundle privacy: tiga SQL/verifier/docs dan
supersession notice), kemudian packaging. Periksa staged diff tiap commit, bukan
`git add .`. Security-only production commit tetap memerlukan lineage/diff terpisah
dari Contact. Tidak ada commit/push otomatis; package ini belum deployable production.

**PRODUCTION NO-GO** untuk workflow saat ini. Superseded additive masih aktif,
deployment status environment lain unknown, model ledger/journal dan CI gate belum
disetujui. Approval field/image SHA null di manifest sengaja tidak diisi tebakan.

## 10. Verifikasi task packaging dan cleanup

```text
node scripts/verify-contact-release-package.cjs --self-test
node scripts/verify-contact-release-package.cjs --readiness
```

Self-test offline: **16 PASS** (3 exact ledger/pending positive + 13 boundary/
negative/encoding checks). Readiness exit 1 yang **diharapkan**:
`BLOCKED: superseded Contact additive masih di active path`.
Syntax/targeted ESLint serta whitespace checks dilakukan hanya untuk paket baru.
SQL kandidat, source aplikasi, active migration dan workflow tidak diubah. Tidak
ada alasan rerun Company/browser/DB/build; tidak ada Docker, npm ci, clone atau
akses original/backup pada task ini.

Evidence packaging kecil disimpan di
`D:\DevTemp\OpenCode\aka-contact-release-packaging-001`; hanya inventory/hash/log
dan proof preservasi, tanpa kredensial/private input/data bisnis atau runtime
resource baru. Tidak ada container/volume/profile/task secret untuk dibersihkan;
source helper temporary task boleh dihapus sesudah evidence tersimpan. Volume
Supabase lama tidak diakses atau diubah.
