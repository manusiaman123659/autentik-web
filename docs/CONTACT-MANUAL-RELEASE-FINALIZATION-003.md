# AKA-CONTACT-MANUAL-RELEASE-FINALIZATION-003

**Source ready for review/push after local verification; production NO-GO.**
Retirement sekarang **per workflow**, bukan disable seluruh Actions repository.
Task ini hanya memakai GitHub API GET. Tidak ada perubahan server GitHub, SQL
Cloud, VPS deploy, perubahan bisnis, atau merge main.

## Audit aktual

Evidence read-only di `D:\DevTemp\OpenCode\aka-contact-manual-finalization-003\github-access-audit.json`.
API permission/workflow/run/secrets/variables/hooks/keys/runners yang diperiksa
seluruhnya dapat dibaca; nilai secret/variable tidak disimpan/dicetak.

| Akses | Hasil |
| --- | --- |
| Repository | Private, default branch main |
| Actions repository | Enabled; tidak perlu dimatikan |
| Workflow terdaftar | **1**, `Deploy production`, ID **397203042**, `.github/workflows/deploy.yml`, **active** |
| Source workflow main | Push main + workflow_dispatch, migrate semua pending lalu VPS deploy |
| Active runs: queued/in_progress/waiting/requested/pending | **0** pada waktu audit |
| Repository hooks / deploy keys / visible self-hosted runners | **0 / 0 / 0** |
| Accessible organization secrets | **0** |
| Repository/environment/accessible organization variables | **0** |
| Repository secrets | 4 public build configuration names |
| Production environment secrets | 8 names, termasuk 3 privileged credentials |

Tidak ada job-level reusable workflow pada source legacy yang diaudit; step
external actions tetap referensi SHA pinned. Audit repository tidak membuktikan
tidak ada cloud OIDC trust, organization runner-group access, GitHub App deployment
integration, VPS cron/systemd/webhook atau copy credential di job lama. Closure
akses tersebut tetap membutuhkan evidence infra owner dan signed attestation.

## Workflow yang dinonaktifkan, secara individual

Target yang diketahui adalah **397203042** saja. External trust policy berisi:

```json
{
  "schemaVersion": 1,
  "strategy": "individual-workflows",
  "defaultBranch": "main",
  "retiredWorkflows": [
    { "id": 397203042, "path": ".github/workflows/deploy.yml" }
  ],
  "approvedNonProductionWorkflows": []
}
```

`retire-ci` tetap explicit operator action dengan independent signature. Ia
membuat plan dari exact inventory, disable hanya named production IDs dan cancel
hanya run milik IDs tersebut. Benign CI tidak di-disable/cancel; jika masih
berjalan, manual release menunggu quiet window dan tetap BLOCKED sampai drain
terbukti. Tidak ada PUT repository Actions permissions atau global fallback.

Unknown workflow, ID/path drift, deleted/missing target, unreviewed active run,
unavailable API atau jalur yang tidak dapat ditutup → **BLOCKED**. Tidak boleh
menonaktifkan seluruh repository untuk membuat pemeriksaan lolos. Jika source
stub `contact-operator.yml` nanti diregistrasikan GitHub sebagai ID baru, baca ID
dan source aktual, klasifikasikan secara independen, update policy dan terbitkan
approval/attestation baru; jangan mengabaikan ID yang belum dikenal.

Actions **boleh tetap enabled**, tetapi bukan bukti retirement. Runtime selalu
memerlukan workflow target `disabled_manually`, exact classified inventory,
active-run drain serta withdrawal/revocation semua capability production.

## Workflow non-production dan reusable paths

Default allowlist non-production kosong, sesuai hasil audit aktual. Jika CI
non-production dibutuhkan, security owner harus mendaftarkan `id`, exact `path`,
raw workflow `sha256` dan `reviewRef` dependency audit pada external policy.
Runtime mengambil source dari branch audit yang ditetapkan dan memeriksa hash.
Default-branch drift atau source berubah membuat release BLOCKED.

Supported subset konservatif: explicit read-only/empty permissions, externally
pinned action SHA. Secrets/inheritance, environment binding, write/id-token access,
self-hosted runner, dynamic caller input dan local/reusable workflow references
tidak diterima. `workflow_call`, `workflow_run` dan `repository_dispatch` juga
ditolak untuk allowlist subset ini. Jangan menambahkan pengecualian wildcard;
retire path berisiko secara individual atau lakukan review/desain terpisah.

Hash/source audit bukan pengganti credential retirement. Historical rerun atau
dispatch memakai ref lama dapat menjalankan source lama; prod credentials lama
harus benar-benar invalid, production OIDC trust/runner access serta external
deploy integrations ditutup. Semua active runs diperiksa sebelum fase release
dan tepat sebelum side effects. Read-only deploy key hanya diizinkan dengan ID
yang didaftarkan eksplisit; write key, unreviewed secret/variable, active hook atau
self-hosted runner membuat release BLOCKED.

## Credential — nama saja

**Revoke/rotate nilai credential yang pernah tersedia pada CI:**

- `SUPABASE_ACCESS_TOKEN` — revoke token lama pada provider; withdraw dari Actions.
- `SUPABASE_DB_PASSWORD` — rotate melalui prosedur infra terotorisasi; update
  operator connection dan dependent consumers setelah impact review.
- `VPS_SSH_PRIVATE_KEY` — revoke public-key authorization lama pada VPS; operator
  memakai identity berizin yang tidak tersedia pada Actions.

**Withdraw binding/config production yang tidak diperlukan CI**, bukan rotate host:
`SUPABASE_PROJECT_ID`, `VPS_HOST`, `VPS_PORT`, `VPS_USER`, `VPS_KNOWN_HOSTS`.
Public build configuration dapat dipertahankan hanya jika disetujui eksplisit:
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
`NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY`.

Penghapusan nama secret saja tidak menonaktifkan credential yang sudah tersalin.
Audit repository/environment/organization-accessible secret **dan variable**,
historical artifacts/job access, reusable secret inheritance, runner credentials,
cloud identity federation dan hook/App deployment. Runtime tidak men-delete atau
rotate credential secara otomatis dan tidak memodifikasi Commerce/Auth/print.

## External trust dan attestation

Model runtime, pin tool/runtime hashes, detached Ed25519 signature, separate
approver/operator, backup, replay journal dan stage separation tetap dari
[PRIVATE-RELEASE-002](CONTACT-GITHUB-PRIVATE-RELEASE-002.md).
**Strategi global retirement dalam dokumen historis itu superseded.**

Setiap authorization sekarang wajib menyertakan `ciPolicySha256`: SHA-256 atas
canonical JSON `trust.ciPolicy`. Signed retirement attestation harus schema **2**
dan mengikat policy hash yang sama. Attestation v1/global tidak diterima.
Selain credential/alternate-path flags sebelumnya, evidence harus mengonfirmasi:

```text
historicalRunsDrained=true
reusableWorkflowProductionAccessRevoked=true
oidcProductionTrustRevoked=true
productionRunnerAccessRevoked=true
```

`evidenceRef` harus menunjuk audit/revocation nyata. Jangan menandatangani flags
tanpa bukti untuk melewati gate. Perubahan workflow classification/policy,
credential epoch, runtime hash atau source/manifest membutuhkan review dan
fresh independent authorization. Private key, trust.json actual, credential,
payload/signature actual dan journal tetap di luar repository.

## Langkah operasional GitHub

1. Siapkan reviewed source commit dan external trusted runtime/approver. Task ini
   tidak mengubah setting server. Jangan menjalankan legacy workflow lagi.
2. Admin memeriksa inventory aktual ID/path/source, active runs dan accessible
   secrets/variables. Rekonsiliasi perbedaan terhadap evidence ini, bukan menebak.
3. Setelah independent authorization `retire-ci`, operator dapat menjalankan tool
   yang men-disable ID 397203042 dan cancel/drain run production yang ada. Alternatif
   administrasi UI: Actions → Deploy production → Disable workflow, lalu cancel
   run production aktif. **Repository Actions tetap enabled.** Perubahan admin
   adalah maintenance terotorisasi, bukan approval untuk SQL/deployment release.
4. Revoke/rotate tiga credential di atas; withdraw production CI bindings/config;
   tutup OIDC/runner/hook/App/reusable production access berdasarkan audit infra.
5. Ambil bukti fresh workflow `disabled_manually`, zero active runs, no privileged
   CI secrets/variables dan exact classified inventory. Admin tidak membuka
   workflow lain sebagai jalan pintas. Jika tidak dapat dibuktikan, tetap BLOCKED.
6. Independent authority menandatangani retirement attestation v2 dengan policy
   hash, epoch dan evidence aktual. Tidak perlu upgrade GitHub Team.

## Langkah operator host dan production stages

1. Security owner memasang audited runtime di luar repo, fixed adjacent trust
   policy, pinned absolute tools/public-key hashes dan OS ACL. Update external
   policy menggunakan contoh terbaru yang menyertakan individual workflow policy.
2. Source SHA/manifest/artifact hashes, operator/machine/project/epoch, nonce,
   expiry, backup bytes dan restore evidence harus sama signed authorization.
   Tidak ada authority dari branch main/dispatch. Bootstrap repository bukan
   launcher berizin; invoke external installed copy saja.
3. Ambil `ciPolicySha256` dari `SHA256(canonical(trust.ciPolicy))`. Review final
   canonical payload sebelum signature dibuat di custodian machine independen.
4. Runtime memverifikasi retirement attestation, live individual closure dan
   credential access sebelum koneksi SQL. Unknown metadata, missing backup atau
   missing independent approval menghasilkan STOP tanpa mutation.
5. Fase tetap **SECURITY → CONTACT A → OPERATOR atomik → CONTACT B receipt-only +
   approved image**. SQL/receipt hashes tidak berubah; tidak replay enforce atau
   migration superseded. Retry deployment memerlukan fresh signed action dan
   exact post-B ledger; SQL tidak diulang.
6. Semua postconditions, privacy checks dan actual acceptance sebelum melepas
   freeze tetap wajib. Stale lock/ambiguous outcome/reused nonce → HOLD dan audit,
   bukan reset journal atau automatic retry.

## Build verification dan verdict

Targeted negative tests meliputi Actions enabled dengan target disabled (PASS),
legacy aktif, unknown workflow/rerun, reusable/local/inherited path, unreviewed
variable/hook/runner/deploy key, policy drift, old attestation, self-approval,
backup/hash/source/signature/replay dan larangan global shutdown.

Hasil build lokal: **88 manual security checks PASS**, **74 shared release/
workflow checks PASS**, **16 manifest checks PASS**. Targeted ESLint exit 0 tanpa
diagnostic; YAML syntax/structural validation dan `git diff --check` PASS. SQL/
CMS artifact raw hashes cocok dan source bisnis tidak berubah. Tidak ada Docker,
browser suite atau Next.js rebuild karena tidak ada perubahan terkait.

Source CI stubs tetap fail-closed. SQL, manifest artifact definitions, receipt,
CMS/Auth/Commerce/print dan privacy Pak Aang dipertahankan. GitHub hanya diaudit
read-only pada task ini; tidak ada credential rotation, Cloud SQL atau VPS deploy.

**Source dapat dipush untuk review setelah checks PASS. Production NO-GO:** workflow
legacy masih active dan tiga credential masih available pada environment production;
trust root/approver/backup/attestation aktual serta fresh Cloud checks belum ada.
Tidak ada klaim seluruh alternate path sudah tertutup hanya karena source lulus.
