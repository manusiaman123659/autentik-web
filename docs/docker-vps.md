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

`supabase db push` membandingkan nama file di `supabase/migrations` dengan tabel
`supabase_migrations.schema_migrations`. Karena sebagian migration project ini
sebelumnya mungkin dijalankan lewat SQL Editor, deployment pertama dapat berhenti
di langkah `Show migration status` atau dry-run apabila riwayat remote belum
selaras.

Jangan otomatis menandai semua migration sebagai applied. Periksa dulu bahwa
setiap perubahan SQL lama memang sudah ada di database production. Hanya untuk
versi yang sudah diverifikasi, selaraskan history dari workstation tepercaya:

```bash
supabase login
supabase link --project-ref <project-ref>
supabase migration list --linked
supabase migration repair --linked --status applied <versi-yang-sudah-diverifikasi>
supabase migration list --linked
supabase db push --linked --dry-run
```

`migration repair` hanya mengubah tabel history dan tidak menjalankan SQL. Setelah
bootstrap ini selesai, jangan lagi mengubah schema production melalui Dashboard
atau SQL Editor. Semua perubahan berikutnya harus berupa file migration baru dan
akan diterapkan otomatis ketika masuk ke `main`.

### Kompatibilitas migration saat deploy

Migration dijalankan sebelum container baru menggantikan container lama. Karena
itu migration production harus backward-compatible dengan versi aplikasi yang
sedang hidup (pola expand lalu contract pada deployment terpisah). Bila migration
gagal, image/container VPS tidak disentuh. Bila build atau health check gagal
setelah migration berhasil, periksa log job dan pertahankan schema maju; perbaiki
dengan migration/app forward-fix, bukan mengedit migration yang sudah diterapkan.
