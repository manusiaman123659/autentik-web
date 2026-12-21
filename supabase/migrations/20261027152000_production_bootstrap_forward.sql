-- One-time forward migration after the production schema baseline.
--
-- The baseline is a schema-only snapshot, so reference rows that are required
-- by a fresh environment are added here with conflict-safe inserts. Existing
-- production settings are deliberately never overwritten.
--
-- The production audit also found that the auth.users profile trigger and the
-- project-owned Storage policies were absent. Recreate those guards from the
-- current authorization model. This migration is safe to retry transactionally.

begin;

insert into storage.buckets (id, name, public)
values ('media', 'media', true)
on conflict (id) do update
set name = excluded.name,
    public = excluded.public;

insert into storage.buckets (id, name, public, file_size_limit)
values ('technical-documents', 'technical-documents', false, 52428800)
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit;

insert into public.site_settings (key, value) values
  (
    'stats',
    '[{"value":10,"suffix":"+","label":"Tahun Pengalaman"},{"value":1000,"suffix":"+","label":"Proyek Laboratorium"},{"value":500,"suffix":"+","label":"Klien Institusi"},{"value":0,"suffix":"Nasional","label":"Cakupan Layanan"}]'::jsonb
  ),
  (
    'contact',
    '{"address":"Jl. Klipang Ruko Amsterdam No.9E, Sendangmulyo, Tembalang, Kota Semarang, Jawa Tengah 50272","email":"autentik.info@gmail.com","phone":"+62 821 3738 4029","waNumber":"6282137384029","mapsQuery":"Ruko Amsterdam No.9E, Jln. Klipang Raya, Sendangmulya, Tembalang, Semarang","mapEmbed":"https://maps.google.com/maps?q=Ruko+Amsterdam+No.9E,+Jln.+Klipang+Raya,+Sendangmulya,+Tembalang,+Semarang&t=&z=16&ie=UTF8&iwloc=&output=embed"}'::jsonb
  ),
  (
    'socials',
    '[{"platform":"email","label":"Email","href":"mailto:autentik.info@gmail.com"},{"platform":"whatsapp","label":"WhatsApp","href":"https://wa.me/6282137384029"}]'::jsonb
  ),
  (
    'recruitment',
    '{"url":"","applyMode":"external","text":"Lamar via Website Recruitment"}'::jsonb
  ),
  (
    'seo',
    '{"defaultTitle":"PT Autentik Karya Analitika | Smart Technology is Yours","defaultDescription":"Solusi penyedia produk industri dengan teknologi IoT. PT Autentik Karya Analitika memproduksi dan memasarkan IoT Quality Monitoring Devices berbasis kebutuhan industri dan teknologi IoT."}'::jsonb
  ),
  ('whatsapp', '{"number":"6282137384029"}'::jsonb),
  (
    'bank_account',
    '{"bankName":"","accountNumber":"","accountHolder":""}'::jsonb
  ),
  (
    'store',
    '{"currency":"IDR","enableShipping":false,"couriers":[],"midtrans":{"enabled":false,"sandbox":true,"clientKey":""}}'::jsonb
  )
on conflict (key) do nothing;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill users created while the trigger was absent. Existing profiles and
-- their roles are preserved; an orphaned auth user receives least privilege.
insert into public.profiles (id, email, full_name, role)
select
  users.id,
  users.email,
  coalesce(users.raw_user_meta_data ->> 'full_name', ''),
  'customer'
from auth.users as users
where not exists (
  select 1
  from public.profiles as profiles
  where profiles.id = users.id
)
on conflict (id) do nothing;

drop policy if exists media_objects_staff_insert on storage.objects;
drop policy if exists media_objects_staff_select on storage.objects;
drop policy if exists media_objects_staff_update on storage.objects;
drop policy if exists media_objects_staff_delete on storage.objects;

create policy media_objects_staff_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'media'
    and public.can_manage_cms_media(name)
  );

create policy media_objects_staff_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'media'
    and public.can_manage_cms_media(name)
  );

create policy media_objects_staff_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'media'
    and public.can_manage_cms_media(name)
  )
  with check (
    bucket_id = 'media'
    and public.can_manage_cms_media(name)
  );

create policy media_objects_staff_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'media'
    and public.can_manage_cms_media(name)
  );

drop policy if exists technical_documents_objects_staff_all on storage.objects;
drop policy if exists technical_documents_objects_private_guard on storage.objects;

create policy technical_documents_objects_staff_all on storage.objects
  for all to authenticated
  using (
    bucket_id = 'technical-documents'
    and public.has_cms_capability('operations')
  )
  with check (
    bucket_id = 'technical-documents'
    and public.has_cms_capability('operations')
  );

create policy technical_documents_objects_private_guard on storage.objects
  as restrictive for all to anon, authenticated
  using (
    bucket_id <> 'technical-documents'
    or public.has_cms_capability('operations')
  )
  with check (
    bucket_id <> 'technical-documents'
    or public.has_cms_capability('operations')
  );

do $$
begin
  if not exists (
    select 1
    from storage.buckets
    where id = 'media' and public = true
  ) then
    raise exception 'Bucket media harus publik.';
  end if;

  if not exists (
    select 1
    from storage.buckets
    where id = 'technical-documents'
      and public = false
      and file_size_limit = 52428800
  ) then
    raise exception 'Bucket technical-documents harus privat dengan batas 50 MB.';
  end if;
end;
$$;

commit;

notify pgrst, 'reload schema';
