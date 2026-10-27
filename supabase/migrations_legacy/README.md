# Legacy Supabase migrations

File SQL di folder ini adalah riwayat sebelum baseline production dibuat pada
27 Oktober 2026. Sebagian perubahan dahulu diterapkan manual melalui SQL Editor,
sementara tabel `supabase_migrations.schema_migrations` production tetap kosong.
Akibatnya, urutan lama tidak dapat dijadikan sumber bootstrap yang aman dan
bahkan `0001_schema.sql` tidak dapat direplay pada database kosong.

Folder ini hanya arsip audit. Supabase CLI tidak membaca folder ini saat
`db push`, dan file lama tidak boleh dipindahkan kembali ke `migrations/` atau
ditandai applied satu per satu.

Sumber awal aktif sekarang adalah
`../migrations/20261027151100_production_baseline.sql`, yaitu snapshot schema-only
dari production. Semua perubahan database berikutnya wajib dibuat sebagai file
migration baru di `../migrations/` dengan versi timestamp yang lebih besar.
