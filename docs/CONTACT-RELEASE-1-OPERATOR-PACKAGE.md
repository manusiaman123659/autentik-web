# Release 1 — paket operator final

> **Integrasi0071 terbaru:** ikuti `CONTACT-0071-OPERATOR-INTEGRATION.md` dan manifest.
> Prepare/finalize sekarang action signed terpisah, CONTACT B memakai versi baru
> `20261104133255`, dan deploy memerlukan action terpisah. Bagian tahapan/katalog
> lama di bawah adalah provenance paket sebelum integrasi0071, bukan instruksi execution.

Status: source paket dapat diverifikasi offline; **bukan authorization production**.
Kandidat memakai base `28413fa257401a16f177585120dd6582de26c538` dan enam SQL
Contact/security reviewed dari `c260548d54e6ff5f7aa781932a0be090a92c3214` tanpa perubahan.
Keberhasilan cutover TESTING adalah bukti operator, bukan receipt PRODUCTION.

## Perubahan terbatas

- Helper `.github/scripts/deploy-contact.sh` identik dengan Git object reviewed,
  SHA-256 `6dbb4adb82ccde2ead57f00222300ab6c69e1fbab9fd65aa98a7880789182d61`.
  Ia dikirim ke `bash` melalui SSH stdin, sehingga tidak bergantung executable bit.
- Historical SQL tetap raw Git bytes. Loader memverifikasi `rawGitSha256`, hanya
  melakukan `CRLF_TO_LF` yang dinyatakan eksplisit, lalu memverifikasi canonical
  `sha256`. Enam SQL reviewed dan semua artifact lain tetap exact-byte, tanpa
  normalisasi generik. Bundle eksternal berisi history canonical + pending per mode.
- Workflow production menjadi stub fail-closed tanpa credential, migration, deploy,
  atau trigger push. `ci.yml` mempertahankan lint/build untuk PR/push main, dengan
  empat konfigurasi publik, pinned actions dan read-only contents permission.
- Manifest memisahkan provenance historis/TESTING, metadata production dari operator,
  dan authorization eksternal yang belum diterbitkan. Helper/workflow hashes dipatok.
  Final committed source SHA, manifest hash, CI policy hash, helper hash, serta image
  ID/input hash pada image-actions wajib diikat oleh authorization independen.
  Source SHA tidak ditanam ke manifest milik commit itu sendiri.
- JSON `approved_cutover` hanya lewat pipe stdin psql. Tidak melalui payload argv,
  environment, atau temporary transport file. Kontrak JSON dan SQL tidak berubah.

## Privasi dan kegagalan

External host, input asli, credentials, trust root dan journal wajib memakai ACL
privat yang diverifikasi operator; jangan gunakan webroot/shared/public directory.
Launcher menyelesaikan path input di luar repository dan memverifikasi signed raw
input hash. Input asli tetap dipertahankan sebagai evidence privat, bukan dihapus.

Wrapper stdin menonaktifkan client echo/context serta session statement/error-SQL
logging dan pgaudit bila tersedia sebelum ekspansi JSON. Kegagalan konfigurasi
logging menghentikan psql sebelum SQL cutover; operator harus memverifikasi hak
konfigurasi dan kebijakan logging/telemetry provider pada host/target aktual.
Tidak ada klaim bahwa runtime mengendalikan logging infra di luar sesi tersebut.

Buffer transport/input dibersihkan pada finally; ini bukan jaminan penghapusan
seluruh salinan string di managed memory. Tidak ada file transport privat untuk
dibersihkan. Work directory dibuat privat, hanya directory milik invocation yang
dihapus, lock FD ditutup dan lock dilepas. Collision tidak menghapus evidence lama.
Kegagalan dicatat sebagai HOLD tanpa automatic retry; jangan menghapus journal.

## Sebelum merge: approval dan retirement live

Mengubah source workflow di kandidat **tidak** men-disable workflow live.

1. Dengan approval maintenance terpisah, admin memverifikasi ID/path workflow legacy
   aktual (historis `397203042`), men-disable workflow itu secara individual, dan
   cancel/drain run production. Jangan men-disable repository Actions global.
2. Infra owner menutup capability production lama, termasuk credential retirement,
   rerun/ref lama, OIDC/runner/hook dan deployment alternatif, sesuai kontrak reviewed.
   Siapkan attestation independen berbasis evidence, bukan hanya perubahan YAML.
3. CI validation baru boleh tetap aktif. Setelah terdaftar, audit ID aktual `ci.yml`,
   pin exact hash manifest dan reviewRef pada external `approvedNonProductionWorkflows`.
   Daftarkan empat nama konfigurasi publik pada `permittedNonPrivilegedCiSecrets`
   hanya bila disetujui. Tidak boleh mengarang ID, mengabaikan workflow unknown,
   atau menambahkan privileged/environment secrets. Tunggu quiet window saat release.
4. Pasang runtime terbaru di luar repo, perbarui runtime/tool/public-key pins dan
   CI policy; gunakan normal Git object store, bukan `.git` pointer worktree kandidat.
   Final source/image dan setiap tahap membutuhkan fresh independent authorization.

## Urutan production setelah approval

Backup PRODUCTION + restore evidence + approved input PRODUCTION + maintenance/
writer freeze dan approved image siap terlebih dahulu. Jangan copy database TESTING.
Preflight hanya memeriksa drift/guard yang diwajibkan pada waktu tindakan, bukan
mengulang regression yang sudah PASS.

1. **SECURITY** — `20261029013309_revoke_application_truncate.sql`.
2. **CONTACT A** — materialisasi reviewed `company_contact_privacy_safe_additive.sql`
   sebagai ledger `20261029090000`.
3. **OPERATOR** — `company_contact_privacy_operator_cutover.sql` melalui psql;
   menyertakan `staged-migrations/company_contact_privacy_enforce.sql` dalam satu
   transaksi. Jangan menjalankan enforce standalone atau menulis ledger operator.
4. **CONTACT B** — receipt-only `20261029090100_company_contact_privacy_receipt.sql`
   setelah receipt eksternal sah; tooling mencatat ledger setelah validasi berhasil.
5. **DEPLOY** — exact approved source/image; health/revision/privacy acceptance dan
   pembersihan cache publik yang relevan sebelum maintenance dibuka.

Setiap tahap mutasi memerlukan approval tersendiri. Final catalog SHA tetap
`308299ac63f6589639cd26f2534b777500c67fdca0ffc666be668cd7849d7d11`.
Jangan replay migration yang sudah tercatat/cocok. Outcome ambigu memerlukan
rekonsiliasi read-only. Setelah cutover commit jangan rollback privacy fences atau
memulihkan kontak privat ke publik; recovery aplikasi harus schema-compatible.

## Pemeriksaan offline terarah

```sh
node --test scripts/check-contact-operator-package.cjs
```

Gunakan dependency tooling yang sudah tersedia; `js-yaml` tersedia melalui tooling
ESLint. Di Windows, `AKA_CHECK_BASH` dapat menunjuk Git Bash yang sudah terpasang.
Pemeriksaan tidak memakai credential, koneksi database, SSH atau Docker aktual.
Boundary subprocess psql/GitHub dimodelkan offline; ini bukan bukti eksekusi psql
production. Lakukan satu final clean build Next16.4.1 terpisah setelah paket final
disetujui. Jangan mengulang suite UI/UX/Draft Recovery atau clean install pada task ini.
