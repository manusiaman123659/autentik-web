-- OPERATOR ONLY, psql. Never CI or Cloud without a separate release approval.
-- Supply approved_cutover JSON via a protected local psql variable/file, NOT argv/logs.
-- Required: id (stable UUID), expectedRows (full original rows, sorted by key),
-- contact/socials/contact_page (reviewed public replacements), master (CMS v2),
-- socialWhatsAppClassification: absent|personal|official|distinct_private|unparseable_private.
\set ON_ERROR_STOP on
\if :{?approved_cutover}
\else
\echo 'STOP: approved_cutover wajib tersedia.'
\quit 1
\endif
BEGIN;
LOCK TABLE public.site_settings IN SHARE ROW EXCLUSIVE MODE;
CREATE TEMP TABLE approved_privacy_cutover(value jsonb) ON COMMIT DROP;
INSERT INTO approved_privacy_cutover VALUES(:'approved_cutover'::jsonb);
DO $$
DECLARE a jsonb; existing jsonb; rows jsonb; personal text; social text; classification text; phones text[];
 raw jsonb; target jsonb; records jsonb; oldwa jsonb; n text; field text; stamp timestamptz;
BEGIN
 IF current_user<>'postgres' OR session_user<>'postgres' OR coalesce(current_setting('company_contact.privacy_cutover_approved',true),'')<>'on' THEN
   RAISE EXCEPTION 'STOP: owner dan approval operator eksplisit diperlukan.'; END IF;
 SELECT value INTO a FROM approved_privacy_cutover;
 IF jsonb_typeof(a) IS DISTINCT FROM 'object' OR a->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' OR a->>'id' IS NULL
   OR EXISTS(SELECT FROM jsonb_object_keys(a) k WHERE k NOT IN ('id','expectedRows','contact','socials','contact_page','master','socialWhatsAppClassification'))
   OR NOT a ?& ARRAY['id','expectedRows','contact','socials','contact_page','master','socialWhatsAppClassification']
   OR jsonb_typeof(a->'socialWhatsAppClassification') IS DISTINCT FROM 'string'
   OR a->>'socialWhatsAppClassification' NOT IN ('absent','personal','official','distinct_private','unparseable_private') THEN RAISE EXCEPTION 'Input cutover tidak lengkap atau klasifikasi belum disetujui.'; END IF;
 SELECT value INTO existing FROM public.site_settings WHERE key='company_contact_legacy_archive';
 IF FOUND THEN
   IF existing->'approval' IS DISTINCT FROM a THEN RAISE EXCEPTION 'Snapshot sudah ada dengan approval berbeda; tidak ditimpa.'; END IF;
   PERFORM company_contact_private.assert_state();
   RETURN; -- Repeat is integrity-only: no new UUID, snapshot, audit or overwrite.
 END IF;
 IF EXISTS(SELECT FROM public.site_settings WHERE key='whatsapp_archive') THEN RAISE EXCEPTION 'Master sudah ada; butuh review ledger/cutover terpisah.'; END IF;
 SELECT jsonb_agg(to_jsonb(s) ORDER BY key COLLATE "C") INTO rows FROM public.site_settings s WHERE key IN ('contact','socials','contact_page','whatsapp');
 IF rows IS DISTINCT FROM a->'expectedRows' OR (SELECT count(*) FROM public.site_settings WHERE key IN ('contact','socials','whatsapp'))<>3 THEN
   RAISE EXCEPTION 'Versi atau snapshot sumber berubah; cutover dibatalkan.'; END IF;
 SELECT value INTO raw FROM public.site_settings WHERE key='contact';
 personal:=company_contact_private.normalize_phone(raw->>'waNumber');
 IF personal IS NULL OR raw->>'waNumber' !~ '^\+?[0-9 ()-]+$' THEN RAISE EXCEPTION 'Nomor pribadi sumber perlu klasifikasi operator.'; END IF;
 phones:=ARRAY[personal];
 SELECT value INTO oldwa FROM public.site_settings WHERE key='whatsapp';
 IF personal IN (company_contact_private.normalize_phone(oldwa->'ppicAka'->>'number'),company_contact_private.normalize_phone(oldwa->'mikaSales'->>'number')) THEN
   RAISE EXCEPTION 'Nomor personal bentrok dengan PPIC resmi; STOP.'; END IF;
 SELECT value INTO raw FROM public.site_settings WHERE key='socials';
 IF jsonb_typeof(raw) IS DISTINCT FROM 'array' OR (SELECT count(*) FROM jsonb_array_elements(raw) x WHERE x->>'platform'='whatsapp')>1 THEN RAISE EXCEPTION 'Bentuk socials perlu review.'; END IF;
 SELECT value INTO target FROM jsonb_array_elements(raw) WHERE value->>'platform'='whatsapp';
 classification:=a->>'socialWhatsAppClassification';
 IF target IS NULL THEN
   IF classification<>'absent' THEN RAISE EXCEPTION 'Klasifikasi socials tidak cocok.'; END IF;
 ELSE
   social:=target->>'href';
   n:=company_contact_private.normalize_phone(substring(social FROM '^https://wa[.]me/([+0-9 ()-]+)(?:\?.*)?$'));
   IF n=personal THEN
     IF classification<>'personal' THEN RAISE EXCEPTION 'Socials berisi nomor personal.'; END IF;
   ELSIF n IN (company_contact_private.normalize_phone(oldwa->'ppicAka'->>'number'),company_contact_private.normalize_phone(oldwa->'mikaSales'->>'number')) THEN
     IF classification<>'official' THEN RAISE EXCEPTION 'Socials berisi nomor resmi.'; END IF;
   ELSIF n IS NOT NULL THEN
     IF classification<>'distinct_private' THEN RAISE EXCEPTION 'Nomor sosial berbeda belum diklasifikasi.'; END IF;
     phones:=array_append(phones,n);
   ELSIF classification<>'unparseable_private' THEN RAISE EXCEPTION 'Socials tidak dapat diparse; butuh klasifikasi eksplisit.';
   END IF;
 END IF;
 -- Preserve address/email and every existing approved social URL; no guessed links.
 SELECT value INTO raw FROM public.site_settings WHERE key='contact';
 IF a->'contact'->'address' IS DISTINCT FROM raw->'address' OR a->'contact'->'email' IS DISTINCT FROM raw->'email' THEN
   RAISE EXCEPTION 'Alamat/email kop cetak tidak boleh berubah pada cutover privasi.'; END IF;
 SELECT value INTO raw FROM public.site_settings WHERE key='socials';
 IF EXISTS(SELECT FROM jsonb_array_elements(raw) x WHERE x->>'platform' IN ('instagram','linkedin','facebook','youtube')
   AND NOT EXISTS(SELECT FROM jsonb_array_elements(a->'socials') y WHERE y->>'platform'=x->>'platform' AND y->'href'=x->'href')) THEN
   RAISE EXCEPTION 'Link sosial existing tidak boleh hilang/berubah diam-diam.'; END IF;
 PERFORM public.project_company_whatsapp_v2(a->'master');
 IF (oldwa->'ppicAka' ? 'id' AND oldwa->'ppicAka'->>'id' IS DISTINCT FROM 'ppicAka')
   OR (oldwa->'mikaSales' ? 'id' AND oldwa->'mikaSales'->>'id' IS DISTINCT FROM 'mikaSales') THEN RAISE EXCEPTION 'Identitas sistem legacy perlu review.'; END IF;
 IF oldwa ? 'schemaVersion' OR EXISTS(SELECT FROM jsonb_object_keys(oldwa) x WHERE x NOT IN ('ppicAka','mikaSales','additionalContacts','number'))
   OR oldwa->'number' IS DISTINCT FROM a->'master'->'legacy'->'number' THEN RAISE EXCEPTION 'Legacy master perlu review.'; END IF;
 records:=jsonb_build_array(oldwa->'ppicAka'||'{"id":"ppicAka"}'::jsonb,oldwa->'mikaSales'||'{"id":"mikaSales"}'::jsonb)||coalesce(oldwa->'additionalContacts','[]'::jsonb);
 IF jsonb_array_length(records)<>jsonb_array_length(a->'master'->'contacts')
   OR (SELECT count(DISTINCT lower(value->>'id')) FROM jsonb_array_elements(records))<>jsonb_array_length(records) THEN RAISE EXCEPTION 'Kontak CMS tidak boleh ditambah/dihapus oleh backfill.'; END IF;
 FOR raw IN SELECT value FROM jsonb_array_elements(records) LOOP
   SELECT value INTO target FROM jsonb_array_elements(a->'master'->'contacts') WHERE value->>'id'=raw->>'id';
   IF target IS NULL OR company_contact_private.normalize_phone(raw->>'number') IS DISTINCT FROM nullif(target->>'number','') THEN RAISE EXCEPTION 'Identitas/nomor PPIC berubah.'; END IF;
   FOREACH field IN ARRAY ARRAY['label','division','sort_order'] LOOP
     IF raw ? field AND raw->field IS DISTINCT FROM target->field THEN RAISE EXCEPTION 'Metadata PPIC berubah.'; END IF;
   END LOOP;
   FOREACH field IN ARRAY ARRAY['buttonLabel','message'] LOOP
     IF raw->field IS DISTINCT FROM target->'legacy'->field THEN RAISE EXCEPTION 'Metadata prefill tidak dipertahankan.'; END IF;
   END LOOP;
   IF raw->>'deleted_at' IS NOT NULL THEN
     IF target->>'state'<>'archived' OR (raw->>'deleted_at')::timestamptz IS DISTINCT FROM (target->>'archived_at')::timestamptz THEN RAISE EXCEPTION 'Status arsip berubah.'; END IF;
   ELSIF target->>'state' IS DISTINCT FROM (CASE WHEN raw->'active'='false'::jsonb OR coalesce(raw->>'number','')='' THEN 'inactive' ELSE 'active' END) THEN RAISE EXCEPTION 'Status PPIC berubah.'; END IF;
 END LOOP;
 stamp:=clock_timestamp();
 INSERT INTO public.site_settings(key,value,updated_at,updated_by) VALUES('company_contact_legacy_archive',jsonb_build_object(
   'schemaVersion',1,'id',a->>'id','state','archived','capturedAt',stamp,'operator',session_user,
   'source','contact.waNumber','designation','Manager AKA — kontak pribadi lama',
   'snapshot',rows,'privateNumbers',to_jsonb(phones),'approval',a),stamp,NULL);
 UPDATE public.site_settings SET value=a->key,updated_at=stamp,updated_by=NULL WHERE key IN ('contact','socials');
 INSERT INTO public.site_settings(key,value,updated_at,updated_by) VALUES('contact_page',a->'contact_page',stamp,NULL)
   ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at,updated_by=NULL;
 INSERT INTO public.site_settings(key,value,updated_at,updated_by) VALUES('whatsapp_archive',a->'master',stamp,NULL);
 UPDATE public.site_settings SET value=public.project_company_whatsapp_v2(a->'master'),updated_at=stamp,updated_by=NULL WHERE key='whatsapp';
 INSERT INTO public.audit_log(user_id,user_email,action,entity_type,entity_id,details)
   VALUES(NULL,'','company_contacts.privacy_cutover','site_settings','company_contact_legacy_archive',jsonb_build_object('archiveId',a->>'id','version',stamp));
END $$;
-- Install fences in the SAME transaction as the snapshot and sanitization.
SELECT to_regprocedure('company_contact_private.assert_state()') IS NULL AS install_enforce \gset
\if :install_enforce
\ir staged-migrations/company_contact_privacy_enforce.sql
\endif
SELECT company_contact_private.assert_state();
COMMIT;
NOTIFY pgrst,'reload schema';
