# Autentik Company Profile

Website company profile dan marketplace PT Autentik Karya Analitika. Aplikasi ini
menggunakan Next.js 16, React 19, TypeScript, Supabase, dan Docker.

## Menjalankan aplikasi secara lokal

Prasyarat:

- Node.js 24 dan npm
- Docker Desktop/Docker Engine untuk Supabase lokal
- file `.env.local` berdasarkan `.env.example`

```bash
npm ci
npm run dev
```  

Buka <http://localhost:3000>. Sebelum membuat pull request, jalankan:

```bash
npm run lint
npm run build
```

## Deployment production

Setiap commit yang masuk ke branch `main` menjalankan GitHub Actions dengan urutan:

1. lint dan build aplikasi;
2. cek lalu terapkan migration Supabase yang masih pending;
3. update source, build image, dan restart container aplikasi di VPS.

Jika validasi atau migration gagal, deployment VPS tidak dijalankan. Setup secret
GitHub, SSH, Docker, dan VPS dijelaskan di [Panduan Docker VPS](docs/docker-vps.md).

## Membuat migration Supabase berikutnya

Project ini memakai migration **imperatif dan forward-only**. Source of truth schema
production adalah file SQL berurutan di `supabase/migrations/`, bukan perubahan manual
di Dashboard/SQL Editor Supabase.

Migration aktif dimulai dari baseline production berikut:

- `20261027151100_production_baseline.sql`
- `20261027152000_production_bootstrap_forward.sql`

File lama `0001`–`0068` berada di `supabase/migrations_legacy/` hanya sebagai arsip.
Jangan memindahkannya kembali dan jangan mengubah migration yang sudah pernah diterapkan.

### 1. Hubungkan komputer ke project Supabase — sekali saja

Gunakan versi CLI yang sama dengan CI. Login membuka browser untuk autentikasi akun
Supabase. `PROJECT_REF` dapat dilihat pada Supabase Dashboard → **Project Settings** →
**General** → **Reference ID**.

```bash
npx supabase@2.122.0 login
npx supabase@2.122.0 link --project-ref <PROJECT_REF>
npx supabase@2.122.0 migration list --linked
```

Perintah `link` hanya menyimpan target project untuk CLI. Perintah ini tidak menjalankan
migration dan tidak mengubah database production. Jangan commit kredensial, password,
access token, atau perubahan file sementara dari `supabase/.temp/`.

Pada hasil `migration list --linked`, kolom local dan remote untuk kedua migration
baseline di atas harus sama. Jika berbeda, hentikan proses dan periksa riwayat migration;
jangan langsung memakai `migration repair`, `db pull`, atau `db push --include-all`.

### 2. Sinkronkan branch dan siapkan database lokal

Mulai dari branch baru yang sudah mengikuti `main`:

```bash
git switch main
git pull --ff-only origin main
git switch -c feature/nama-perubahan
npx supabase@2.122.0 start
npx supabase@2.122.0 db reset --local
```

`db reset --local` menghapus lalu membangun ulang **database lokal** dari seluruh
migration aktif dan menjalankan seed lokal. Data production tidak disentuh.

### 3. Buat file migration baru

Selalu gunakan CLI agar nama file mendapat timestamp yang benar:

```bash
npx supabase@2.122.0 migration new add_warehouse_location
```

CLI akan membuat file seperti:

```text
supabase/migrations/20261027170000_add_warehouse_location.sql
```

Edit file yang baru dibuat. Contoh perubahan additive yang aman untuk deployment
bertahap:

```sql
alter table public.products
  add column warehouse_location text;
```

Aturan penulisan migration:

- Satu migration harus memiliki satu tujuan yang jelas dan dapat dijalankan pada schema
  production saat ini.
- Utamakan perubahan backward-compatible: tambah objek/kolom nullable terlebih dahulu,
  deploy aplikasi yang memakainya, lalu hapus objek lama pada deployment terpisah.
- Jangan mengedit, mengganti nama, atau menghapus migration yang sudah pernah masuk ke
  `main` dan diterapkan ke production. Buat migration baru untuk memperbaikinya.
- Untuk tabel yang diakses aplikasi, tulis RLS, policy, dan `GRANT` secara eksplisit.
  Tabel baru tidak boleh diasumsikan otomatis dapat diakses role `anon` atau
  `authenticated`.
- Fungsi `SECURITY DEFINER` wajib memakai `SET search_path`, schema-qualified object,
  validasi authorization di dalam fungsi, dan `REVOKE EXECUTE FROM PUBLIC` sebelum
  memberikan grant minimum yang diperlukan.
- Jangan menyimpan data rahasia atau data production di file migration/seed.

### 4. Uji migration dari database kosong

```bash
npx supabase@2.122.0 db reset --local
npx supabase@2.122.0 migration list --local
npm run lint
npm run build
```

`db reset --local` harus selesai tanpa error. Uji juga flow aplikasi yang memakai tabel,
policy, trigger, atau RPC yang berubah. Untuk perubahan destructive atau backfill besar,
buat backup production dan rencana rollback/forward-fix sebelum merge.

### 5. Preview migration terhadap production tanpa menerapkannya

Setelah komputer ter-link, cek status remote secara read-only:

```bash
npx supabase@2.122.0 migration list --linked
npx supabase@2.122.0 db push --linked --dry-run --skip-vault
```

Output dry-run harus hanya menampilkan migration baru yang memang akan dirilis. Jangan
menjalankan `db push --linked` tanpa `--dry-run` dalam alur normal; GitHub Actions yang
akan menerapkannya setelah perubahan masuk ke `main`.

### 6. Commit, review, lalu merge ke `main`

```bash
git add supabase/migrations/<timestamp>_<nama>.sql
git add <file-aplikasi-yang-berubah>
git commit -m "feat: add warehouse location"
git push origin feature/nama-perubahan
```

Buat pull request dan merge setelah review. Push ke feature branch tidak melakukan
deployment production. Saat pull request digabung ke `main`, workflow
`.github/workflows/deploy.yml` akan otomatis:

1. menjalankan lint dan build;
2. melakukan `supabase link` memakai GitHub Secrets;
3. menampilkan `migration list` dan menjalankan dry-run;
4. menjalankan `supabase db push --linked --yes --skip-vault` untuk migration pending;
5. melanjutkan deployment Docker ke VPS hanya jika migration berhasil.

CI tidak menjalankan `seed.sql`, sehingga deployment schema tidak menimpa data
production.

## Jika migration production gagal

Jangan memperbaiki production dengan mengedit file migration lama atau menjalankan ulang
seluruh baseline. Lakukan langkah berikut:

1. baca statement dan SQLSTATE yang gagal dari log GitHub Actions;
2. cek `migration list --linked` dan kondisi schema production secara read-only;
3. jika migration belum tercatat applied, perbaiki file yang sama hanya sebelum migration
   tersebut berhasil di environment mana pun;
4. jika migration sudah applied, buat migration timestamp baru sebagai forward-fix;
5. uji ulang dengan `db reset --local`, lalu merge perbaikannya ke `main`.

Jangan pernah menjalankan `supabase db reset --linked` pada production. Jangan memakai
`migration repair`, `db pull`, `--include-all`, atau SQL Editor sebagai solusi rutin;
operasi tersebut membutuhkan investigasi drift dan review khusus.

## Referensi

- [Supabase: Database migrations](https://supabase.com/docs/guides/local-development/database-migrations)
- [Supabase: Local development workflow](https://supabase.com/docs/guides/local-development/cli-workflows)
- [Panduan deployment Docker dan VPS](docs/docker-vps.md)
