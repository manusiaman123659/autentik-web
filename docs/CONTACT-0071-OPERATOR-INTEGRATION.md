# Release1 — integrasi trusted operator untuk footprint0071

Status: **source untuk review commit tambahan PR#2; bukan authorization production**.
Source reviewed/provenance tetap `4ac958b70dcd2e4865f154c99c0bd5d35eab017d`.
Final authorized `sourceSha` adalah commit baru yang benar-benar berisi integrasi ini
setelah commit/push/integrasi disetujui; jangan memakai provenance sebagai final SHA.
Image ID/OCI revision final juga harus diikat authorization, bukan ditanam ke manifest
commit itu sendiri. Dengan demikian tidak ada circular commit-hash dependency.

## Urutan dan batas action

| Urutan | Action signed | Hasil / ledger |
|---|---|---|
| 1 | `security` | Apply reviewed20261029013309; ledger baseline2 + security. |
| 2 | `bridge-prepare` | ACL hold + archive fungsi0071; receipt private prepare. Tidak mengubah ledger. |
| 3 | `contact-a` | Memerlukan genuine prepare receipt; apply reviewed20261029090000. |
| 4 | `operator` | Cutover/enforce unchanged; receipt cutover-only. Tidak melakukan finalize/deploy. |
| 5 | `bridge-finalize` | Memerlukan genuine cutover receipt; finalize terotorisasi sendiri + final receipt. Ledger tetap post-A. |
| 6 | `contact-b` | Memerlukan final receipt; apply **NEW20261104133255**; tidak deploy. |
| 7 | `deploy` | Approval/image tersendiri pada exact post-B ledger. |

`deploy-retry` hanya untuk retry terotorisasi setelah post-B state terbukti; tidak
menjalankan SQL. Timestamp lama20261029090100 tidak ikut bundle atau ledger route0071.
Versi baru dipilih dari timestamp lokal saat integration (`20261104133255`), dicek
tidak bertabrakan pada source. Ini source version, bukan klaim telah applied/reservasi
environment. Exact remote ledger tetap diverifikasi runtime sebelum tindakan.

## Signature dan proof chain

Jalankan **installed trusted copy di luar repo**, fixed adjacent trust.json, pinned
tools/runtime/public keys dan OS ACL privat. Repo bootstrap sebagai executable langsung
menolak production authority. SOURCE harus normal Git object store berisi approved
committed source dan reviewed ancestor4ac, bukan pointer .git worktree.

```sh
node "$RUNTIME/manual-release-bootstrap.cjs" \
  --source "$SOURCE" \
  --authorization "$APPROVALS/bridge-prepare.json" \
  --signature "$APPROVALS/bridge-prepare.sig" \
  --key-id "$APPROVER_ID"
```

Gunakan interface yang sama untuk setiap action, dengan file/signature/UUID baru.
Nama action berasal dari canonical JSON signed; tidak ada flag bypass/dry-run mutation.

- Bootstrap memverifikasi Ed25519, public-key pin, canonical bytes, target, expiry,
  operator/machine/project/credential epoch, serta principal signer berbeda operator.
- Authorization prepare/finalize masing-masing menyertakan `bridgeSqlSha256` yang
  harus sama dengan exact artifact hash manifest. Finalize juga mengikat image/input.
- `SET aka_contact_0071.approved` hanya execution interlock yang dipasang runtime
  **setelah** signature dan preflight lulus. Memasang SET sendiri tidak membuat
  authorization atau protected phase receipt yang dapat diterima action berikutnya.
  Database owner tetap trust boundary; paket ini tidak mengklaim membatasi root SQL.
- Receipt private menyimpan canonical authorization + detached signature asli,
  authorization SHA/UUID, signer, waktu, final source/manifest, artifact dan state hashes.
  Consumer memverifikasi signature lagi serta seluruh prepare→cutover→finalize chain.
  String signerId/hash tanpa bukti signature tidak diterima, sekalipun action berikut
  validly signed. Historical proof diperiksa pada waktu pelaksanaannya; action baru
  tetap membutuhkan fresh approval. Kebijakan/epoch/key berubah → rekonsiliasi ulang.

## Dependency references pada authorization

- `contact-a` dan `operator`: `bridgePrepareReceipt: {file,sha256}`.
- `bridge-finalize`: `cutoverReceipt: {file,sha256}`.
- `contact-b`, `deploy`, `deploy-retry`: `operatorReceipt: {file,sha256}` menunjuk
  **bridge-finalize receipt**, bukan cutover-only receipt.

Semua path receipt absolut, di dalam protected journalRoot, exact raw hash signed.
Metadata/image/source/input dan DB snapshot harus sesuai. Simpan dependency receipts
beserta proof-nya; jangan upload actual receipt/authorization/input ke Git/CI/chat.

Receipt output: `<UUID>.bridge-prepare.json`, `<UUID>.operator.json`, dan
`<UUID>.bridge-finalize.json` di private journal. Tidak ada production receipt dibuat
oleh pembangunan/pengujian source ini.

## Recovery setelah gagal/lost response

Nonce yang sudah reserved tidak boleh dipakai ulang. HOLD/journal dan evidence lama
tidak dihapus. Bila SQL sudah commit tetapi receipt belum tertulis, approver dapat
menerbitkan authorization baru dengan **kedua** `resumeCheckpointSha256` dan
`resumeRowsSha256`, persis hasil read-only preflight operator.

- Prepare yang sudah committed: validasi exact prepared fingerprint, private archive,
  grants held dan data hash; tidak mengulangi DDL.
- Cutover yang sudah committed: explicit resume fingerprint + input identik; script
  reviewed sendiri melakukan integrity-only repeat, bukan snapshot/audit baru.
- Finalize yang sudah committed: validasi full final catalog917c9e84…, privacy/input/
  archive/rows dan checkpoint; tidak menjalankan finalize SQL lagi.
- Metadata/row/ledger drift atau proof mismatch → STOP; tidak ada automatic retry,
  recreation master, falsified ledger, atau pemulihan table-wide SELECT.

Approval baru adalah adoption state aktual yang eksplisit; bukan membuat receipt
seolah signature lama ada. Prepare/finalize tidak menulis migration ledger. Versioned
SECURITY/A/B dijalankan CLI di isolated cumulative bundle lalu ledger diverifikasi.
Jangan memakai migration repair sebagai bypass script/guard. Jika SQL Editor dipakai
manual, state hanya boleh diadopsi dengan approval/recovery proof dan ledger procedure
yang memang sesuai actual applied file; tidak ada automatic repair dalam runtime.

## SQL dan ACL

Enam SQL lama masih byte-identical dengan ancestor4ac dan hash reviewed manifest.
Source loader memeriksa keduanya; frozen receipt20261029090100 hanya provenance.
Prepare/finalize/preflight di `docs/sql/release/0071/` identik dengan addendum reviewed.
Receipt compatibility di `docs/sql/staged-migrations/20261104133255_contact_0071_compatibility_receipt.sql`.

Prepare menutup baca/tulis anon/authenticated pada seluruh site_settings selama
maintenance, tanpa mengubah nilainya. Fungsi legacy dipindahkan ke private schema,
bukan DROP. RLS baseline tetap aktif; old policies baru dilepas setelah deny grant
replacement terbukti efektif dalam transaksi yang sama. Finalize hanya memulihkan
DML setelah reviewed replacement fences/privacy/catalog lolos; SELECT metadata
updated_by/table-wide dan PUBLIC EXECUTE helper tidak diperluas.

## CI retirement dan prasyarat live

CI validation tetap terpisah dari production Actions fail-closed. Source perubahan
tidak mengubah live settings. Actual inventory, drain, credential/alternate-path closure
dan independent retirement attestation harus terbukti sebelum SQL/deploy.

Allowlisted CI selalu diaudit dari **live default-branch definition**. Optional
`sourceRef` harus immutable40-hex dan hanya additional provenance comparison; tidak
menggantikan live check. Jika CI hanya ada di PR/ref lain tetapi default definition
belum tersedia, gate tetap STOP. Owner harus menyelesaikan classified inventory/live
review atau temporary individual retirement yang disetujui; tidak ada global Actions
shutdown atau bypass sourceRef. Jangan ubah policy di tengah chain tanpa rekonsiliasi
proof dan fresh authorizations yang sesuai.

Readonly recovery fingerprint (hanya setelah HOLD, jangan mengubah checkpoint):

```sql
SELECT encode(extensions.digest(to_jsonb(c)::text,'sha256'),'hex') AS checkpoint_sha256,
  (SELECT encode(extensions.digest(jsonb_agg(to_jsonb(s) ORDER BY key)::text,'sha256'),'hex')
   FROM public.site_settings s WHERE key IN
     ('contact','socials','contact_page','whatsapp','whatsapp_archive','company_contact_legacy_archive')) AS rows_sha256
FROM contact_0071_archive.checkpoint c WHERE singleton;
```

Output hanya checksum, bukan payload. Approver meninjau state/ledger yang sesuai lalu
mengikat kedua checksum pada nonce baru; jangan sekadar menyalin flag SET atau memakai
nonce/authorization lama. Jangan meminta password atau memasukkan secret ke chat.

Backup ZIP yang sudah disediakan tetap dipakai; operator mengonfirmasi project/restore
evidence dan metadata hash/usia saat execution. Tidak ada permintaan backup baru atau
password pooler. Final host/runtime pins, actual source/image, private production input,
maintenance window dan approval tiap action tetap diperlukan.

## Verifikasi terarah

```sh
node --test scripts/check-contact-bridge-operator.cjs \
  scripts/check-contact-bridge-integration.cjs scripts/check-contact-operator-package.cjs
```

Integration memakai real Ed25519/bootstrap + PostgreSQL17 disposable network-none,
fake Git/GitHub/CLI/SSH boundaries. CLI shim benar-benar menjalankan SQL sebelum fixture
ledger insert; bukan verifikasi binary CLI/live GitHub/VPS. Invalid/self/mutated signature,
fabricated prior receipt, drift live workflow, lost commit responses, nonce replay,
source/provenance substitution dan separate-deploy gating tercakup. Tidak mengulang UI,
Draft Recovery, browser, build, dependency install atau mengakses production.
