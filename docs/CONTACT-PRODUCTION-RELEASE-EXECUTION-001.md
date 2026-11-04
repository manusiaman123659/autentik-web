# AKA-CONTACT-PRODUCTION-RELEASE-EXECUTION-001

> Historical GitHub-protected release design. The private-repository alternative
> in [CONTACT-GITHUB-PRIVATE-RELEASE-002.md](CONTACT-GITHUB-PRIVATE-RELEASE-002.md)
> supersedes execution instructions here. Production Actions entrypoints are
> retired in source; no environment/main/workflow metadata substitutes for the
> independent external authorization now required. SQL/privacy contracts stay unchanged.

**SOURCE BUILD READY FOR REVIEW/PUSH — PRODUCTION NO-GO until actual protection
and target runtime gates pass.** Workspace/feature baseline `9fa9f61`; source
aplikasi CMS/Auth/Commerce/print/prefill tidak diubah. Tidak ada SQL Cloud,
perubahan setting GitHub, merge main, push atau VPS deploy pada task ini.

## Source preparation dan artifact final

Migration lama dipindahkan dengan `git mv` ke
`docs/sql/superseded/contact-v2/20261028110000_company_contact_v2_additive.sql`.
Raw working-tree SHA tetap
`7af9f0366ad87b070e88173974a37237959a250343b9efaf6fa60e8b369ddc56`;
canonical Git/LF SHA tetap
`478a6f32c2cedd4a0e77cef2db09ae00acc6684d85462aafe2bd098e5508d038`.
Exact-path references pada `product-translation-scope.cjs` dan
`verify-company-contact.ts` diperbarui; assertion historis tidak dihapus.
Tidak ada bukti applied pada environment organisasi lain yang tersedia. Ini
bukan bukti seluruh environment identik; remote ledger versi lama akan ditolak,
memerlukan treatment forward-only terpisah tanpa repair otomatis.

Active directory sekarang **hanya baseline/bootstrap**. Guard membangun bundle
di `$RUNNER_TEMP/aka-contact-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT`, dengan sejarah
kumulatif yang cocok remote ledger dan **satu pending migration per mode**.
Tidak ada db push dari directory checkout utama atau glob staged SQL.

| Mode | Source | Final path relatif bundle | Ledger baru | Deploy |
| --- | --- | --- | --- | --- |
| security | `docs/sql/staged-migrations/20261029013309_revoke_application_truncate.sql` | `supabase/migrations/20261029013309_revoke_application_truncate.sql` | `20261029013309` | Tidak |
| contact-a | `docs/sql/staged-migrations/company_contact_privacy_safe_additive.sql` | `supabase/migrations/20261029090000_company_contact_privacy_safe_additive.sql` | `20261029090000` | Tidak |
| operator manual | `docs/sql/company_contact_privacy_operator_cutover.sql` + relative include `staged-migrations/company_contact_privacy_enforce.sql` | Tetap tree `docs/sql` dengan relative include utuh | Tidak menulis ledger | Tidak |
| contact-b | `docs/sql/staged-migrations/20261029090100_company_contact_privacy_receipt.sql` | `supabase/migrations/20261029090100_company_contact_privacy_receipt.sql` | `20261029090100` | Image approved saja |

[Manifest final](releases/aka-contact-v2/manifest.json) memuat exact raw-LF SHA-256,
expected ledger before/after, dependencies, postconditions dan stop conditions.
Candidate SECURITY/safe-additive/operator/enforce yang sudah diuji tetap ber-byte
sama. Hanya receipt-only SQL dan read-only catalog query yang baru.

### Ledger dan receipt-only

```text
baseline/bootstrap ledger: 20261027151100, 20261027152000
security workflow:         +20261029013309
contact-a workflow:        +20261029090000
MANUAL operator:           same ledger; snapshot + sanitation + master/projection
                          + audit + ENFORCE + assert, one transaction
contact-b workflow:        +20261029090100 (VALIDATION ONLY), then approved image
```

Receipt tidak mengulang enforce, tidak membuat function/policy/constraint, tidak
menulis data kontak dan tidak memiliki COMMIT sendiri. CLI menambahkan version
setelah validation berhasil. Catalog SHA kontrak PG17:
`308299ac63f6589639cd26f2534b777500c67fdca0ffc666be668cd7849d7d11`.
Ini meliputi function bodies/owner/flags/EXECUTE ACL, semua settings policies,
trigger definition/enabled/deferrability, constraints/validation, table/column ACL,
effective role/column grants, RLS dan private schema grants. Role names dipakai,
bukan OID environment. Drift apa pun ditolak, bukan dinormalisasi agar lolos.

Snapshot UUID/schema/source, snapshot = approved expectedRows, required unique
source rows, private-number classification dan audit operator diperiksa. Public
contact/socials/page dan master harus masih sama approved cutover saat freeze;
projection/stamp/privacy diperiksa oleh original `assert_state()` setelah catalog
terbukti tepat. Dengan demikian fungsi assert yang dipalsukan tidak dipercaya.
Receipt ini untuk release awal dalam freeze, bukan utility redeploy sembarang
sesudah editor mulai mengubah kontak.

Pengujian CLI nyata membuktikan invalid catalog tidak mencatat version, sedangkan
valid receipt mencatat version sekali tanpa mengubah kontak/archive/audit.
Atomicity ledger untuk SECURITY/CONTACT A dengan explicit source COMMIT tetap
perlu rehearsal target/staging; jangan auto retry/repair bila acknowledgement ambigu.

## GitHub protection: hasil aktual, bukan asumsi YAML

Read-only `gh api` terautentikasi berhasil memakai credential GitHub existing
secara noninteractive. Credential hanya berada di memory proses, tidak dicetak,
disimpan dalam Git atau evidence. Hasil actual environment `production`:

```json
{
  "can_admins_bypass": true,
  "protection_rules": [],
  "deployment_branch_policy": null
}
```

Branch-policy endpoint mengembalikan 404 dan daftar environment hanya production.
**Konfigurasi sekarang tidak aman dan ditolak guard sebelum SQL.** Setting tersebut
tidak diubah pada task ini. Administrator harus mengonfigurasi dan membuktikan:

- Required reviewer yang sah, `prevent_self_review: true`.
- `can_admins_bypass: false`.
- Custom deployment branch policy tepat satu branch `main` (bukan wildcard/tag).
- Read token environment `RELEASE_GUARD_GITHUB_TOKEN` yang dapat membaca protection,
  branch policies dan current main ref. Unreadable/missing API fields → failure.

Jangan menganggap 404 berarti environment tidak ada atau reviewer sudah aktif.
Hasil GET ada di evidence `github-protection.json`; tidak ada request write API.

## Workflow implemented

- Hanya `workflow_dispatch`, explicit `release_mode` string required dengan default
  kosong. Mode selain `security/contact-a/contact-b` gagal; tidak ada main-push deploy.
- Context + job-level ref gates menolak feature/tag/non-main. Approved full SHA
  harus sama `github.sha`, checkout HEAD dan current remote main sebelum DB access.
- `production` protected environment dan concurrency group `production` dipakai
  migration maupun deploy. Required protection dibaca dari API pada tiap gate,
  bukan checkbox operator di workflow input.
- Protected environment var `RELEASE_MANIFEST_SHA256` mengikat raw manifest bytes;
  semua source SQL/operator/catalog/workflow dan semua file bundle diverifikasi.
  Extra active migration, extra bundle file, hash berubah, ledger berbeda → STOP.
- `psql` read-only memakai secret `SUPABASE_DB_URL`; endpoint harus cocok
  `SUPABASE_PROJECT_ID` (direct `db.<ref>.supabase.co`/session pooler port 5432),
  user postgres dan TLS `sslmode=verify-full`. Trusted CA harus tersedia untuk
  psql/CLI; jangan mengganti ke TLS lemah agar lolos. Credentials tidak dicetak.
- CLI tepat **2.122.0**, dry-run stdout/stderr diparse secara exact terhadap format
  yang diperoleh dari CLI nyata. Unknown output, banner, warning atau daftar
  migration tambahan → FAIL. Raw CLI errors tidak diteruskan ke log.
- Recheck source/remote main/protection/ledger/bundle dan sealed row fingerprint
  dilakukan sebelum apply. Hanya guard yang dapat memanggil db push pada bundle.
  Tidak ada link otomatis, repair, reset, include-all atau fallback apply.
- SECURITY/CONTACT A berhenti setelah postcheck; tidak ada SSH/deploy. Postchecks
  memeriksa ledger, unchanged contact rows, effective/default TRUNCATE atau additive
  infrastructure tanpa public Contact SELECT.
  Sebelum Contact A/operator/Contact B/deploy, dependency SECURITY juga dicek
  ulang memakai dua read-only DO guards dari source hardening yang hash-nya
  terverifikasi: exact 32-table manifest/owner/type serta effective/default grants.
- Operator mempunyai **workflow_dispatch terpisah** `contact-operator.yml`, tidak
  dipanggil otomatis oleh Contact A. Ia memakai main/SHA/protection/concurrency
  gates yang sama, approved private input hash dan atomic operator SQL existing.
  Tidak ada deploy atau ledger mutation dalam workflow operator. Contact B memerlukan
  protected operator receipt, matching live archive/catalog dan receipt SQL
  read-only sebelum migration; checks diulang setelah migration dan sebelum SSH.
- VPS memakai exact prebuilt local Docker image ID `sha256:...`, OCI revision SHA
  dan running container image/health verification. Tidak membangun image, migrate,
  menarik tag baru atau prune image pada deploy. Compose/VPS path existing tetap.
  Old image diberi recovery tag; tidak ada rollback privacy otomatis.

Raw CLI output warning yang tidak dikenal setelah COMMIT tetap membuat workflow
HOLD dan tidak deploy. Artinya failure CLI/client tidak membuktikan DB rollback;
audit ledger/catalog lewat koneksi baru sebelum recovery. Tidak ada retry otomatis.
Jika receipt Contact B sudah tercatat tetapi deployment gagal, explicit input
`deployment_retry=true` hanya diizinkan untuk Contact B dengan exact ledger lima
versi. Semua receipt/catalog/data/SHA/approval gates tetap berjalan; tidak ada db
push atau migration replay. Default false tetap mensyaratkan ledger sebelum B.
Retry hanya selama initial-release freeze masih berlaku; sesudah data kontak
berubah melalui CMS perlu rencana release/forward-fix baru, bukan melemahkan receipt.

## Protected operator receipt contract

Simpan actual JSON berikut dalam **production environment secret**
`CONTACT_OPERATOR_RECEIPT`, bukan workflow input, Git atau public artifact. Nama
field ini kontrak, bukan dummy receipt yang boleh dipakai production:

```text
schemaVersion=1, committed=true,
targetProject, releaseSha, manifestSha256,
operatorSha256, enforceSha256,
archiveId, archiveSha256, catalogSha256,
approvalRef, operatorRunId, approvedBy, imageId
```

Hash archive berasal dari `SHA256(site_settings.value::text)` untuk key legacy
archive, memakai representasi JSONB database, bukan JSON serialization client.
Catalog hash memakai `docs/sql/release/contact_privacy_catalog.sql` dengan
`search_path=''`; jangan hash file pretty-printed. Query harus read-only dan
output archive digest/UUID tetap protected. Journal operator lengkap/backup,
private input digest dan ledger/catalog results disimpan terpisah dalam storage
operator yang dibatasi akses. Secret receipt mengikat approval ke source SHA,
manifest bytes, actual project, SQL digests dan image immutable.

## Exact production runbook (belum dijalankan)

1. Review/push feature commits, PR dan approve source lewat proses organisasi.
   Tidak ada merge otomatis. Sebelum production: audit fresh remote ledger harus
   tepat baseline dua versi dan tanpa superseded footprint. Environment lain yang
   memiliki versi lama mendapat forward-only plan terpisah.
2. Administrator memperbaiki actual production protection di atas; konfirmasi API
   mencerminkan reviewers/self-review/bypass/main-only restrictions. Siapkan
   environment secrets read-token, project ID, verified-TLS DB URL serta existing
   VPS secrets. Set protected `RELEASE_MANIFEST_SHA256` dari checkout LF commit
   final. Scope token minimal read settings/ref yang diperlukan, tanpa log secret.
3. Setelah approved source ada di main, catat full SHA. Dispatch pada **main** dengan
   `release_mode=security`, `source_sha=<exact main SHA>`. Approve environment;
   gate harus lolos exact baseline ledger/pending `[20261029013309]`. Setelah
   sukses, ledger bertambah hanya SECURITY; existing app tetap berjalan.
4. Dispatch terpisah main/SHA yang sama, `release_mode=contact-a`. Pending tepat
   `[20261029090000]`; contact data hash harus identik dan public Contact JSON
   belum dibuka. Tidak ada deployment. Jangan menjalankan workflow lama.
5. Siapkan approved compatible production image lewat build-only process yang
   disetujui, memakai exact source SHA dan production build env. Catat local image
   ID dan OCI label. Menyiapkan image bukan deploy; workflow ini tidak membuat
  image secara diam-diam setelah receipt disetujui.
6. Operator window: approved backup/private UUID/snapshot, actual socials mapping,
   business social URLs, freeze semua writer dan maintenance sesuai kebutuhan.
   Siapkan environment secret `CONTACT_APPROVED_CUTOVER` (actual JSON privat),
   var `CONTACT_APPROVED_CUTOVER_SHA256` (hash raw secret bytes),
   `CONTACT_OPERATOR_APPROVAL_REF`, `CONTACT_OPERATOR_APPROVED_BY`,
   `CONTACT_APPROVED_IMAGE_ID`, serta secret `CONTACT_RECEIPT_ENCRYPTION_KEY`
   (32 random bytes base64, simpan key juga di private operator vault untuk decrypt).
   Dispatch **Manual Contact operator checkpoint** pada
   main/exact source SHA dan approve environment. Guard menjalankan entrypoint
   existing dalam satu COMMIT mencakup sanitation + enforcement, tanpa db push
   atau deploy. Tidak ada SQL production langsung dari workstation/task ini.
7. Workflow membaca ulang committed state dan exact catalog dari koneksi baru,
   lalu mengunggah journal receipt **AES-256-GCM encrypted**, retention 3 hari,
   tanpa raw private input/receipt dalam log/artifact. Download ciphertext melalui
   akses operator sah; dengan encryption key pada environment lokal yang aman,
   jalankan `node scripts/decrypt-contact-release-receipt.cjs <encrypted-file>
   <new-protected-output-file>`. Utility tidak overwrite file existing atau
   mencetak isi. Administrator menyimpan plaintext receipt sebagai environment
   secret `CONTACT_OPERATOR_RECEIPT`, menghapus copy disposable, dan menyimpan
   journal/backup di private storage organisasi. Workflow tidak memiliki akses
   write environment secrets. Jika upload gagal setelah COMMIT, HOLD; audit lalu
   rerun input identik hanya setelah review (operator existing idempotent), bukan
   replay enforce sendiri. Actual PPIC/socials mapping tetap disetujui bisnis.
8. Dispatch main/SHA yang sama dengan `release_mode=contact-b`. Pending tepat
   `[20261029090100]`. Receipt-only memvalidasi state lalu CLI mencatat version.
   Setelah postcheck, job deploy terpisah melalui production approval memvalidasi
   receipt/DB lagi, lalu SSH menjalankan exact image. Jika main berubah, STOP dan
   re-review, bukan mengganti input untuk mengejar SHA terbaru secara otomatis.
9. Selesai workflow bukan full business acceptance. Lakukan smoke terotorisasi
   anon/customer/editor/sensitive, dua PPIC/delapan intent/prefill, public REST/
   HTML/RSC/widget, approved socials, freshness dan legacy archive privacy. Smoke
   save production membutuhkan izin acceptance tersendiri. Lepas freeze hanya
   setelah acceptance; jangan mengubah data selama final receipt checks masih berjalan.
10. Kegagalan sebelum COMMIT rollback; lost acknowledgement atau postcommit failure
    = HOLD dan audit. Setelah operator sukses, pertahankan snapshot/fences dan
    maintenance; forward-fix atau known-good S3-compatible image saja. Tidak
    menghapus data bisnis, restore personal number ke publik, menonaktifkan RLS,
    memperbaiki ledger otomatis atau mengembalikan image lama yang incompatible.
    Untuk retry deployment setelah receipt tercatat, dispatch Contact B dengan
    `deployment_retry=true`, same SHA/manifest serta approved receipt/image dan
    environment approval baru. Gate mensyaratkan ledger after-B dan tidak apply SQL.

## Verifikasi dan resource scope

- Manifest/pending/hash verifier: **16 PASS**.
- Offline CI/context/protection/receipt/encrypted journal/retry/bundle negative tests: **73 PASS**.
- Receipt SQL + real PostgreSQL **17.11** + Supabase CLI **2.122.0**: **20 PASS**.
  Menggunakan baseline-derived helper dan actual additive/operator/enforce pada
  fixture schema minimal dengan 32 security-manifest names (tiga tabel data,
  sisanya stand-in). Termasuk dependency guard read-only dan negative table/grant
  drift; bukan full Supabase/Auth acceptance ulang.
- `actionlint 1.7.7`: kedua workflow PASS; zip hash diverifikasi terhadap release checksums resmi.
- YAML syntax/structural gates, deploy Bash syntax, targeted ESLint, whitespace:
  PASS. Contact model/scope verifier **220 PASS** setelah exact-path rename.
- Company/browser/full Supabase/Next.js build tidak diulang: source aplikasi tidak
  berubah. Evidence privacy/hardening sebelumnya tetap berlaku pada source-nya.
- Satu PostgreSQL disposable tmpfs pada satu waktu; source verifier menghapus
  container/fixture dalam finally dan membuktikan metadata volume lama identik.
  Tidak ada persistent volume/image baru untuk receipt. Tool portable hanya di D:.
- Evidence: `D:\DevTemp\OpenCode\aka-contact-release-execution-001`:
  `github-protection.json`, `actionlint.txt`, `offline-guard-tests.json`,
  `receipt-source-tests.json`, `receipt-source-cleanup.json`, CLI format evidence
  serta final preservation/commit proof. Tidak ada token atau private input actual.

## Remaining runtime blockers

Actual production environment saat ini **unprotected** dan pasti ditolak guard.
Administrator configuration, runtime read-token/DB TLS/receipt secrets, fresh
Cloud ledger/executor/catalog, actual source/image build, approved business
mapping/backup/freeze, staging rehearsal dan production acceptance belum dilakukan.
Catalog target yang berbeda dari fixture contract harus ditinjau; jangan mengubah
expected fingerprint berdasarkan sembarang current production output untuk lolos.
Tidak ada production GO hanya karena unit tests/source build lulus.
