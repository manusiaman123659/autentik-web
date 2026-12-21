# Docker dan VPS

Aplikasi berjalan sebagai satu container Next.js. Database, autentikasi, dan storage tetap menggunakan Supabase Cloud; tidak ada container PostgreSQL, Supabase, atau Redis.

## Konfigurasi environment

Buat file lokal yang tidak di-commit:

```bash
cp .env.docker.example .env.docker
```

Empat variabel publik berikut wajib tersedia saat image dibangun karena nilai `NEXT_PUBLIC_*` ditanam ke bundle Next.js:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `NEXT_PUBLIC_SITE_URL`
- `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY`

Variabel server-only berikut hanya diberikan saat container berjalan dan tidak boleh dijadikan build argument:

- `SUPABASE_SERVICE_ROLE_KEY`
- `MIDTRANS_SERVER_KEY`
- `MIDTRANS_IS_PRODUCTION`
- `MIKA_API_BASE_URL`
- `MIKA_INTEGRATION_SECRET`
- `GEMINI_API_KEY`
- `GEMINI_CHAT_MODEL`

Untuk production, `NEXT_PUBLIC_SITE_URL` wajib berupa origin HTTPS publik. Setelah domain final VPS diketahui, image harus dibangun ulang dengan:

```text
NEXT_PUBLIC_SITE_URL=https://<final-vps-domain>
```

Mengubah `NEXT_PUBLIC_SITE_URL` hanya pada `docker run` tidak memperbarui nilai yang sudah tertanam di bundle.

## Docker Compose

Build dan jalankan aplikasi pada port `3000`:

```bash
docker compose --env-file .env.docker build
docker compose --env-file .env.docker up -d
```

Lihat log, restart, dan hentikan container:

```bash
docker compose --env-file .env.docker logs -f app
docker compose --env-file .env.docker restart app
docker compose --env-file .env.docker down
```

Setelah perubahan kode atau environment publik, rebuild image dan buat ulang container:

```bash
docker compose --env-file .env.docker build app
docker compose --env-file .env.docker up -d --force-recreate app
```

## Docker langsung

Build image dengan nilai publik dari environment shell:

```bash
docker build \
  --build-arg NEXT_PUBLIC_SUPABASE_URL="$NEXT_PUBLIC_SUPABASE_URL" \
  --build-arg NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" \
  --build-arg NEXT_PUBLIC_SITE_URL="$NEXT_PUBLIC_SITE_URL" \
  --build-arg NEXT_PUBLIC_MIDTRANS_CLIENT_KEY="$NEXT_PUBLIC_MIDTRANS_CLIENT_KEY" \
  -t autentik-web:local .
```

Jalankan image dengan seluruh konfigurasi runtime dari file lokal:

```bash
docker run --rm --name autentik-web --env-file .env.docker -p 3000:3000 autentik-web:local
```

Server standalone mendengarkan `0.0.0.0:3000`. TLS/HTTPS dan reverse proxy dikonfigurasi di lapisan VPS, bukan di container Next.js.

## CI/CD GitHub Actions

Workflow `.github/workflows/deploy.yml` berjalan otomatis pada setiap push ke
`main` dan dapat dijalankan ulang melalui `workflow_dispatch`. Urutannya sengaja
fail-fast:

1. install dependency, lint, dan build;
2. tampilkan status, dry-run, lalu apply migration Supabase yang belum tercatat;
3. SSH ke VPS, fast-forward checkout yang sama persis dengan SHA workflow;
4. build image, buat ulang container, dan tunggu health check lulus.

Deploy VPS tidak berjalan jika validasi atau migration gagal. Seed production
tidak pernah dijalankan oleh workflow.

### GitHub environment dan secrets

Buat Environment bernama `production` di GitHub. Empat secret `NEXT_PUBLIC_*`
harus disimpan sebagai repository secrets karena dipakai job validasi sebelum
job production dimulai. Simpan secret Supabase dan VPS sebagai environment
secrets pada Environment `production`:

| Secret | Lokasi | Isi |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Repository | URL project Supabase production |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Repository | Publishable key production |
| `NEXT_PUBLIC_SITE_URL` | Repository | Origin HTTPS production tanpa trailing slash |
| `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` | Repository | Client key Midtrans production/sandbox yang digunakan |
| `SUPABASE_ACCESS_TOKEN` | Environment `production` | Supabase personal access token; gunakan scoped token bila tersedia |
| `SUPABASE_PROJECT_ID` | Environment `production` | Project ref Supabase production |
| `SUPABASE_DB_PASSWORD` | Environment `production` | Password database project Supabase |
| `VPS_HOST` | Environment `production` | Hostname atau IP VPS |
| `VPS_PORT` | Environment `production` | Port SSH, biasanya `22` |
| `VPS_USER` | Environment `production` | User SSH yang memiliki project dan akses Docker, saat ini `root` |
| `VPS_SSH_PRIVATE_KEY` | Environment `production` | Private key khusus deployment, bukan password SSH |
| `VPS_KNOWN_HOSTS` | Environment `production` | Baris known-host VPS yang fingerprint-nya sudah diverifikasi |

#### Mendapatkan `VPS_KNOWN_HOSTS` 

`VPS_KNOWN_HOSTS` berisi public host key milik server SSH, bukan public key dari
deployment key. Buat nilainya dari komputer lokal yang tepercaya, lalu cocokkan
fingerprint-nya dengan host key yang dibaca langsung dari console VPS. Jangan
memercayai hasil `ssh-keyscan` sebelum fingerprint tersebut cocok.

1. Di komputer lokal, isi hostname/IP dan port yang sama dengan secret
   `VPS_HOST` dan `VPS_PORT`, lalu ambil host key ED25519:

   ```bash
   VPS_HOST="203.0.113.10"
   VPS_PORT="22"

   ssh-keyscan -H -t ed25519 -p "$VPS_PORT" "$VPS_HOST" > vps_known_hosts
   test -s vps_known_hosts
   ssh-keygen -lf vps_known_hosts
   ```

   Ganti contoh IP tersebut dengan hostname atau IP VPS production. Opsi `-p`
   tetap dipakai untuk port `22` maupun port non-standar agar perintahnya
   konsisten.

2. Masuk ke console VPS melalui panel provider atau kanal tepercaya lain, lalu
   tampilkan fingerprint host key yang sama:

   ```bash
   ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
   ```

3. Bandingkan nilai `SHA256:...`, ukuran key, dan algoritma `ED25519` dari kedua
   perintah. Lanjutkan hanya jika semuanya cocok. Bagian komentar di akhir output
   boleh berbeda. Jika file ED25519 tidak ada, gunakan algoritma host key yang
   memang dikonfigurasi oleh SSH server dan pakai algoritma yang sama pada
   `ssh-keyscan`.

4. Lihat nilai yang akan disimpan:

   ```bash
   cat vps_known_hosts
   ```

   Salin seluruh output apa adanya, termasuk awalan `|1|...` dari hostname yang
   di-hash. Jika perintah menghasilkan lebih dari satu baris yang sudah
   diverifikasi, simpan seluruh baris tersebut dalam satu secret.

5. Simpan sebagai environment secret `VPS_KNOWN_HOSTS` pada Environment
   `production`. Bisa melalui pengaturan repository GitHub, atau dari root
   repository dengan GitHub CLI yang sudah login:

   ```bash
   gh secret set VPS_KNOWN_HOSTS --env production < vps_known_hosts
   gh secret list --env production
   ```

   Perintah `list` hanya memastikan nama secret tersedia; GitHub tidak akan
   menampilkan kembali nilainya.

Jika VPS di-reinstall atau host key SSH sengaja dirotasi, workflow akan gagal
dengan pesan verifikasi host. Ulangi proses di atas dan perbarui secret setelah
fingerprint baru diverifikasi. Jangan mengatasi kegagalan tersebut dengan
menonaktifkan `StrictHostKeyChecking`.

### Persiapan satu kali di VPS

Pastikan checkout production ada pada branch `main`, remote `origin` dapat
di-fetch tanpa prompt interaktif, Docker Engine + Compose v2 tersedia, dan file
`/root/project/company-profile/.env.docker` sudah lengkap:

```bash
cd /root/project/company-profile
git branch --show-current
git fetch origin main
docker compose version
docker compose --env-file .env.docker config --quiet
```

Workflow sengaja menolak deploy bila ada perubahan tracked yang belum di-commit
di checkout VPS. File `.env.docker` tetap lokal karena di-ignore oleh Git.

### Bootstrap riwayat migration Supabase

Riwayat lama `0001`–`0068` dahulu diterapkan sebagian melalui SQL Editor, tetapi
tabel `supabase_migrations.schema_migrations` production kosong. Karena schema
live juga tidak identik dengan hasil replay file lama, menandai semua versi lama
sebagai applied atau menjalankannya ulang sama-sama tidak aman.

Project ini sudah di-baseline ulang:

- `supabase/migrations/20261027151100_production_baseline.sql` adalah snapshot
  schema-only production pada 27 Oktober 2026;
- `supabase/migrations/20261027152000_production_bootstrap_forward.sql` adalah
  perubahan forward yang benar-benar harus dijalankan. Migration ini memulihkan
  trigger signup dan policy Storage, memastikan konfigurasi bucket, serta
  membuat profile `customer` hanya untuk auth user yang belum punya profile;
- file `0001`–`0068` disimpan di `supabase/migrations_legacy/` hanya untuk audit
  dan tidak dibaca oleh Supabase CLI.

Lakukan bootstrap berikut tepat satu kali. Jangan rerun workflow sebelum langkah
ini selesai.

1. Pastikan backup production terbaru tersedia di Supabase Dashboard pada
   **Database > Backups**. Catat waktu backup yang akan digunakan. Jika plan tidak
   menyediakan backup terkelola, buat logical backup sebelum melanjutkan.

2. Dari checkout yang berisi baseline, gunakan CLI yang sama dengan workflow dan
   link ke project production:

   ```bash
   npx supabase@2.122.0 --version
   npx supabase@2.122.0 login
   npx supabase@2.122.0 link --project-ref <project-ref>
   npx supabase@2.122.0 migration list --linked
   ```

   `project-ref` terlihat pada URL Dashboard
   `https://supabase.com/dashboard/project/<project-ref>`. Jangan menaruh access
   token atau password database di `.env.docker`.

3. Pastikan kolom remote masih kosong. Kemudian tandai **hanya baseline** sebagai
   applied. Perintah ini hanya menulis metadata migration; baseline tidak boleh
   dieksekusi pada production karena objeknya sudah ada:

   ```bash
   npx supabase@2.122.0 migration repair \
     --linked \
     --status applied \
     20261027151100
   ```

   Jangan menandai `20261027152000` sebagai applied. Jangan menandai versi dari
   `migrations_legacy/` satu per satu.

4. Periksa rencana sebelum apply:

   ```bash
   npx supabase@2.122.0 migration list --linked
   npx supabase@2.122.0 db push --linked --dry-run --skip-vault
   ```

   Dry-run harus menampilkan tepat satu migration pending:
   `20261027152000_production_bootstrap_forward.sql`. Jika baseline ikut pending,
   berhenti—jangan menjalankan `db push`.

5. Apply migration forward, lalu verifikasi history dan dry-run ulang:

   ```bash
   npx supabase@2.122.0 db push --linked --yes --skip-vault
   npx supabase@2.122.0 migration list --linked
   npx supabase@2.122.0 db push --linked --dry-run --skip-vault
   ```

   Hasil akhir harus memperlihatkan versi `20261027151100` dan
   `20261027152000` pada local serta remote, lalu dry-run menyatakan database
   up-to-date.

6. Rerun workflow GitHub Actions yang gagal. Job migration akan memeriksa status
   dan dry-run sebelum apply, lalu deploy VPS hanya berjalan setelah migration
   sukses.

Jangan memakai `db reset --linked` pada production. Jangan menjalankan `db pull`
untuk bootstrap history: pada Supabase CLI 2.122.0 perintah tersebut dapat
langsung merekam baseline sebagai applied. Setelah bootstrap, seluruh perubahan
schema wajib berupa migration timestamp baru di `supabase/migrations/` dan tidak
boleh dilakukan manual melalui Dashboard/SQL Editor.

### Kompatibilitas migration saat deploy

Migration dijalankan sebelum container baru menggantikan container lama. Karena
itu migration production harus backward-compatible dengan versi aplikasi yang
sedang hidup (pola expand lalu contract pada deployment terpisah). Bila migration
gagal, image/container VPS tidak disentuh. Bila build atau health check gagal
setelah migration berhasil, periksa log job dan pertahankan schema maju; perbaiki
dengan migration/app forward-fix, bukan mengedit migration yang sudah diterapkan.
