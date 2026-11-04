# AKA-CONTACT-GITHUB-PRIVATE-RELEASE-002

> **Retirement strategy superseded:** follow
> [MANUAL-RELEASE-FINALIZATION-003](CONTACT-MANUAL-RELEASE-FINALIZATION-003.md).
> Disable named production workflows individually; repository Actions may stay
> enabled. Do not execute the historical global-disable procedure below. The
> runtime now rejects it and requires policy-bound attestation v2.

**LOCAL BUILD READY FOR REVIEW — PRODUCTION NO-GO.** Tidak ada SQL Cloud, VPS
deploy, perubahan data bisnis/credential produksi, commit/push atau merge pada
task ini. Baseline source `63cbf887b72e9307cab290a5bb9da7a6540482e0` dan empat
commit lokal sebelumnya dipertahankan. GitHub Team tidak diperlukan model ini.

## Fakta aktual dan batas bukti

GET GitHub terautentikasi mengonfirmasi:

- Repository Actions masih `enabled: true`, allowed actions `all`.
- Satu workflow remote `Deploy production`, ID `397203042`, masih **active**.
- Remote main masih `0518f8073e2703042b3e30f7fb107b54b9231728` dan YAML-nya masih
  mempunyai push-main serta workflow_dispatch → semua pending SQL → VPS deploy.
- Production mempunyai custom branch policy, tanpa Required reviewers,
  `can_admins_bypass: true`. UI user mengonfirmasi main-only dan keterbatasan plan.

Menghapus trigger di working tree tidak mematikan workflow remote/historical ref.
**Belum ada bukti semua jalur aktual tertutup**, dan tidak boleh ada release manual
sebelum retirement terbukti. Evidence GET:
`D:\DevTemp\OpenCode\aka-contact-private-release-002\github-audit.json`.
Tidak ada request GitHub write pada task ini.

## Model keamanan manual

1. **Authority di luar repository.** Security owner memasang tiga file runtime yang
   sudah diaudit ke directory operator privat di luar repo, misalnya
   `D:\Ops\AKA`. `trust.json` tetap adjacent dan tidak dapat dipilih dari CLI.
   Trust policy mendaftarkan public key Ed25519 approver, operator/machine/project,
   credential epoch, hashes runtime dan absolute tool paths/hashes. Private key
   approver tetap pada mesin/kustodian independen, bukan di repo atau host operator.
2. **Jangan menjalankan release code dari checkout dengan credential produksi.**
   Invocation wajib menunjuk launcher eksternal yang fixed dan ACL-protected.
   Launcher memverifikasi runtime/tool/public-key hashes sebelum load controller.
   Self-hash saja bukan trust root: installer/hash rujukan out-of-band dan OS ACL
   harus dikuasai security owner, bukan pihak yang hanya dapat menulis repo.
3. **Branch, main, GitHub job atau flag bukan approval.** Setiap action memerlukan
   canonical payload dan detached signature, signer principal berbeda dari operator,
   exact source SHA/manifest/project/operator/machine/credential epoch, expiry
   maksimal satu jam secara default (hard cap dua jam), serta UUID sekali pakai.
4. **Tidak mengeksekusi working-tree code.** Git dipanggil melalui executable pinned,
   dari trusted directory, hanya untuk membaca object commit yang disetujui.
   Source bukan checkout HEAD/main sebagai authority. Semua SQL/data/script diambil
   dari raw Git blobs commit itu, diperiksa SHA-256 dan diekspor ke private package.
   Ini juga menjaga LF byte hashes pada operator Windows tanpa mengubah source.
   `.git` directory biasa diperlukan; worktree `.git` pointer belum didukung.
5. **Backup nyata wajib.** Authorization mengikat file backup eksternal, SHA-256,
   project, waktu dan restore-test reference. Runtime memeriksa lokasi private
   backup root, byte hash dan umur; pemeriksaan diulang sebelum mutation. Byte
   hash bukan bukti backup dapat direstore: approver wajib memeriksa evidence
   completeness/restore test, bukan menandatangani dummy file agar gate hijau.
6. **Replay dan concurrency.** Satu authoritative journal/machine, exclusive lock
   dan reservation `wx` sebelum side effect. Journal JSONL di-fsync, append-only;
   error setelah RESERVED tetap menghabiskan authorization. Stale lock/crash = HOLD,
   bukan auto unlock/retry. Jangan clone/rollback journal untuk memakai ulang token.
7. **Tidak ada privilege baru pada GitHub.** DB URL, SSH identity, GH administrative
   token, known-hosts, backup, approval documents dan private journal hanya pada
   mesin operator berizin. Tidak ada signing key, token aktual atau privileged
   credential di source. Template policy kosong tidak memberikan authority.

Threat model: repo-write/fork/main push sendiri tidak dapat merilis. Operator host,
OS/tool installation, external trust policy dan key custodian adalah trust boundary.
Source ini tidak mengklaim mampu membatasi OS root atau owner database yang jahat.
Gunakan dedicated clean operator account; jangan menjalankan untrusted builds,
Node preloads, repository hooks atau npm scripts di bawah credential account ini.

## Menutup automation sebelum manual release

Source `.github/workflows/deploy.yml` dan `contact-operator.yml` sekarang hanya
stub fail-closed: no push trigger, no checkout, no secrets/environment, no SQL/SSH,
no privileged job; dispatch hanya exit 1. Shared CI executable juga selalu menolak
mutating commands, meskipun diberi metadata main/workflow yang tampak valid.

Source closure ini **bukan** retirement server. Action terpisah yang ditandatangani
`retire-ci` pada external runtime melakukan:

1. PUT repository Actions permissions `enabled=false` (semua Actions, termasuk
   non-production, dihentikan secara sengaja sebagai interlock private-plan).
2. Disable seluruh workflow ID yang terdaftar, termasuk workflow lama di main.
3. Cancel dan drain queued/in-progress/waiting/requested/pending runs.
4. Read back repository permissions, active runs, repository/environment dan
   organization secrets metadata. Inaccessible/unknown/pagination drift → HOLD.
5. Sukses retirement hanya bila Actions disabled, active runs nol, dan tidak ada
   CI secret kecuali public build configuration yang diizinkan eksplisit.

Runtime tidak otomatis menghapus secret, merotasi DB password/SSH atau menulis data
bisnis. Infrastructure owner harus menarik/revoke/rotate credential CI yang dulu
tersedia, menghapus akses deploy-key/SSH CI dan menutup VPS webhook/cron/runner
lain yang dapat auto-deploy. Menghapus nama secret saja tidak membatalkan key
yang sudah tersalin pada job lama. Jika secret masih ada, retire-ci tetap
mematikan Actions tetapi berakhir HOLD; jangan re-enable untuk melewati error.

Sebelum SQL/deploy, runtime membutuhkan **independent signed retirement attestation**
dan pemeriksaan live bahwa Actions tetap disabled/drained dan CI secret metadata
aman. Credential operator harus tidak tersedia pada Actions. Attestation wajib
menunjuk bukti revocation/rotation serta penutupan alternate deploy paths, bukan
sekadar operator menulis boolean sendiri. Re-enable Actions membutuhkan rencana
security baru; runtime tidak menyediakan tombol enable atau rollback interlock.

## Instalasi operator (setelah source direview, bukan dilakukan task ini)

1. Buat reviewed commit secara manual; task ini tidak commit. Security owner dan
   approver memeriksa code/diff, Git object SHA dan raw hashes out-of-band.
2. Buat private installation/journal/backup directories di luar repository.
   Export **Git blob bytes** ketiga file berikut dari commit yang disetujui:
   `scripts/manual-release-bootstrap.cjs`, `scripts/manual-contact-release.cjs`,
   `scripts/contact-release-guard.cjs`. Pertahankan nama file adjacent.
   Canonicalizer opsional boleh disalin juga setelah review.
3. Copy template `docs/releases/aka-contact-v2/manual-trust.example.json` menjadi
   external `trust.json`; isi actual values. Isi hashes runtime dan tool binaries
   dari sumber rujukan yang direview, bukan otomatis mempercayai checkout terbaru.
   Key registry entry berbentuk
   `key-id: {principalId, publicKeyFile, sha256}`. Public key SPKI Ed25519 saja;
   private PEM ditolak. Registered principal harus berbeda dari operator.
4. Protect root/policy/public keys/tools/journal dengan OS ACL. Pada Windows
   verifikasi ACL memakai security owner dan dedicated operator account; Unix
   private dirs 0700 dan credential/authorization/journal 0600. File mode Node
   saja tidak menegakkan ACL Windows. Bukti instalasi/ACL wajib disimpan di luar Git.
5. External credentials JSON memuat `githubToken`, `databaseUrl`, serta
   `vps: {host,user,port,privateKeyFile,knownHostsFile}`. Policy VPS harus sama target.
   DB user/session harus postgres, project ref tepat, TLS `sslmode=verify-full`
   dan trusted CA. Tools harus absolute di luar source dengan hashes pinned;
   Supabase CLI tetap 2.122.0. Tidak ada fallback TLS lemah atau linked default.
6. Simpan key, token, retirement attestation/signature dan actual approval payload
   di luar repo. Jangan menyimpan format nyata itu di template/example source.
   Operator tidak boleh mempunyai private signing key approver. Jika independent
   custodian/trust installation belum tersedia, hasilnya NO-GO.

## Authorization contract dan penandatanganan

Payload release canonical JSON memuat:

```text
schemaVersion=1, kind=aka-manual-release, id=<fresh UUID>, action,
repository, projectId, operatorId, machineId, credentialEpoch,
sourceSha=<full reviewed commit>, manifestSha256,
issuedAt, notBefore, expiresAt, approvalRef, deploymentScriptSha256
```

Untuk SQL/deploy tambahkan:
`backup: {file,sha256,projectId,takenAt,restoreTestRef}`.
Untuk operator/B/retry tambahkan `imageId`, `operatorInputSha256`.
Operator juga memerlukan protected `operatorInputFile`; B/retry memerlukan
`catalogSha256`, `archiveSha256`, `knownHostsSha256`,
`operatorReceipt: {file,sha256}`. Image ID/source SHA/script hash/SSH host key
ditandatangani, tidak diambil dari untrusted branch/workflow input.

Attestation retirement canonical JSON memuat:

```text
schemaVersion=1, kind=aka-ci-retirement, repository, projectId, credentialEpoch,
ciPrivilegedCredentialsRevoked=true, operatorCredentialsUnavailableToActions=true,
otherDeployPathsRetired=true, retiredAt, expiresAt, evidenceRef
```

Daftarkan `retirementSignerId` dalam external trust policy. Untuk kedua jenis
payload, approver memeriksa final values, expiry, backup dan evidence. Dari trusted
copy canonicalizer: `node canonicalize-manual-authorization.cjs <unsigned-file>
<new-canonical-file>`. Setelah **review final canonical bytes**, sign di mesin
approver dengan approved OpenSSL 3:

```text
openssl pkeyutl -sign -rawin -inkey <external-approver-private.pem> -in <canonical.json> -out <detached.sig>
```

Tidak ada signing command pada runtime operator. Signature dicek atas exact bytes,
kemudian canonical form diwajibkan: duplicate keys/pretty-print/trailing whitespace
atau byte berubah ditolak. Payload/signature/key paths di CLI bukan approval dari
repo; key ID harus terdaftar pada external fixed policy.

Invocation operator yang sama untuk semua phase (action berasal dari signed file):

```text
node D:\Ops\AKA\manual-release-bootstrap.cjs --source <existing-repo-path> --authorization <external-canonical.json> --signature <external-detached.sig> --key-id <registered-approver-id>
```

Tidak ada `--force`, `--allow-dirty`, `--skip-ci`, GitHub approval substitute,
auto signer, policy selector atau automatic journal reset.

## Runbook staged release

1. Review source baru dan siapkan external runtime/policy/key custody. Dapatkan
   independent authorization `retire-ci` untuk approved local commit **sebelum**
   push/merge yang mungkin men-trigger workflow lama. Branch tidak memberi authority.
2. Execute retire-ci, pastikan server Actions disabled/drained. Infrastructure
   owner menarik dan revoke/rotate credential CI serta alternate hooks. Jika
   diperlukan, gunakan fresh authorization retire-ci untuk verifikasi sesudah
   withdrawal. Jangan reuse nonce yang sudah RESERVED meskipun operation gagal.
3. Independent authority menandatangani actual retirement attestation. Verifikasi
   tidak ada queued/running jobs atau production access dari historical refs.
   Source stubs boleh dipublikasikan melalui proses organisasi setelah interlock
   server aktif. Commit/merge tersebut **tidak** merupakan release approval.
4. Freeze approved source commit, backup/project evidence, runtime/tool versions
   dan journal machine. Gunakan source SHA yang sama untuk seluruh tahap berikut;
   VPS script masih mensyaratkan operational main sesuai SHA itu, bukan sebagai
   authority. Ledger target fresh harus tepat dua baseline/bootstrap, tanpa old
   `20261028110000` atau unreviewed versions/footprint. Tidak ada repair otomatis.
5. Fresh signed `security`: exact pending `20261029013309`, data kontak tidak
   berubah, no deploy. Verified raw hashes/CLI output/ledger dan readonly Security
   postguards wajib lulus. CLI lost acknowledgement = HOLD/audit, bukan retry.
6. Fresh signed `contact-a`: ledger setelah security, exact pending
   `20261029090000`. Legacy public reader tetap kompatibel; Contact JSON belum
   dibuka, archive/master belum dibuat. No deploy.
7. Siapkan approved prebuilt production image dengan exact code SHA/OCI revision.
   Backup, writer freeze, approved PPIC/socials mapping dan private source snapshot
   harus siap. Fresh signed `operator` mengikat raw private input hash/file dan
   image. Existing operator script memasang snapshot + sanitasi + master/proyeksi
   + audit + enforce dalam **satu transaksi**; ledger tetap empat versions.
8. Simpan protected operator receipt/journal; independent approver memeriksa live
   snapshot/catalog/receipt SQL dan menandatangani B dengan exact archive/catalog
   dan operator receipt file hash. Fresh signed `contact-b`: receipt-only
   `20261029090100`, no replay enforce/no contact mutation, kemudian exact image
   deploy lewat pinned SSH dan strict known-host verification. Check DB lagi.
9. Lakukan actual production acceptance anon/customer/editor/sensitive, dua PPIC,
   delapan intent/prefill/socials/HTML/RSC/API/widget; release freeze baru dilepas
   setelah evidence. Surat jalan Pak Aang, Auth dan Commerce tidak diubah.
10. B migration committed tetapi VPS gagal: HOLD dan inspect append-only journal
    serta ledger dari koneksi baru. Fresh independent `deploy-retry` hanya dengan
    ledger lima versions, same source/image/receipt/frozen data. Tidak apply SQL.
    Retrying failure memakai authorization baru setelah review; jangan replay nonce,
    restore personal number ke publik, menonaktifkan fences atau reset ledger.

Source/manifest/SQL/package/backup/CI retirement diperiksa sebelum side effects.
CI re-enabled, pending version tambahan, stdout/stderr CLI tak dikenal, missing
operator receipt, wrong host/image/source/authority/backup → STOP. Lock/journal
crash atau outcome ambigu tetap HOLD; recovery bukan menghapus bukti sampai hijau.

## Verifikasi dan GO/NO-GO

Targeted tests menggunakan ephemeral Ed25519 fixture keys dalam memory/private D:
scratch, bukan actual approver key. Fixture keys, signatures, payload dan copied
test runtime dihapus dalam finally. Tidak ada Docker/Cloud SQL/browser/full build,
npm ci, clone, credential provisioning, commit/push atau merge pada task ini.
Old SQL artifact hashes dan aplikasi/CMS/Auth/Commerce/print tetap dipertahankan.

Static proof: semua workflow lokal hanya blocked jobs tanpa privileged secret atau
command, old CI executable selalu menolak. Negative tests mencakup signature/key,
expiry/target/source/hash, runtime tamper/self-approval, missing backup/revocation,
active CI/secrets/runs, nonce replay dan phase separation. Shared parser/manifest
tests tetap dijalankan. Ini bukan bukti live production sudah retired.

Hasil targeted saat build ini:

| Pemeriksaan | Hasil |
| --- | --- |
| `verify-manual-contact-release.cjs` | **65 PASS**, detached signatures, canonical/duplicate-key rejection, expiry/target, pinned runtime/self-approval, backup, retirement, replay dan approved Git blob/hash checks |
| `verify-contact-release-guard.cjs` | **74 PASS**, shared exact CLI/ledger/receipt/bundle checks + seluruh Actions entrypoint retired |
| `verify-contact-release-package.cjs --self-test` | **16 PASS**, exact migration inventory/ordering/hash dan no standalone enforce |
| Targeted ESLint | Exit 0, tanpa diagnostic |
| YAML structural validation | PASS melalui kedua workflow parsers/audit |
| `git diff --check` | PASS |

Evidence ringkas dan proof preservasi disimpan di
`D:\DevTemp\OpenCode\aka-contact-private-release-002`. Actual production Root,
key custody/ACL, retirement writes, credential rotation, backup/restore dan live
execution tidak dilakukan/divalidasi pada build ini; itu prerequisite production,
bukan hasil yang boleh diasumsikan dari unit tests.

**Production NO-GO sekarang:** actual legacy main workflow masih aktif, Actions
enabled, trust root/key custody/real backup/credential revocation evidence belum
dipasang. Manual runner menolak keadaan tersebut. Source siap direview; source
yang belum di-commit dalam task ini belum menjadi approved release commit.
