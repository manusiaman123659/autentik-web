-- SQL fragment, included INSIDE the operator cutover transaction, never standalone.
-- No public access is added until the snapshot and ALL sanitized rows are ready.
CREATE FUNCTION company_contact_private.assert_state() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE archive jsonb; phones text[]; hidden text[]; c jsonb; s jsonb; page jsonb; m record; p record; v jsonb; k text; g text; f text;
BEGIN
 SELECT value INTO archive FROM public.site_settings WHERE key='company_contact_legacy_archive';
 IF NOT FOUND OR archive->>'state' IS DISTINCT FROM 'archived' OR jsonb_typeof(archive->'snapshot') IS DISTINCT FROM 'array'
   OR jsonb_array_length(archive->'snapshot')<3 THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Snapshot privat belum lengkap.'; END IF;
 SELECT array_agg(value#>>'{}') INTO phones FROM jsonb_array_elements(archive->'privateNumbers');
 IF cardinality(phones)<1 OR phones IS NULL OR EXISTS(SELECT FROM unnest(phones) n WHERE n IS NULL OR n !~ '^[1-9][0-9]{9,14}$') THEN
   RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Klasifikasi nomor privat belum lengkap.'; END IF;
 IF EXISTS(SELECT FROM public.site_settings WHERE key<>'company_contact_legacy_archive' AND company_contact_private.contains_phone(value,phones)) THEN
   RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Pelanggaran privasi kontak; transaksi dibatalkan.'; END IF;
 SELECT value INTO c FROM public.site_settings WHERE key='contact';
 IF NOT FOUND OR jsonb_typeof(c) IS DISTINCT FROM 'object' OR EXISTS(SELECT FROM jsonb_each(c) x
   WHERE x.key NOT IN ('address','email','secondaryEmail','phone','operatingHours','mapsQuery','mapsUrl','mapEmbed') OR jsonb_typeof(x.value)<>'string')
   OR coalesce(c->>'address','')='' OR coalesce(c->>'email','')='' THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Dokumen contact bukan allowlist publik.'; END IF;
 SELECT value INTO s FROM public.site_settings WHERE key='socials';
 IF NOT FOUND OR jsonb_typeof(s) IS DISTINCT FROM 'array' OR jsonb_array_length(s)>4 THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Dokumen socials bukan allowlist publik.'; END IF;
 FOR v IN SELECT value FROM jsonb_array_elements(s) LOOP
   IF jsonb_typeof(v) IS DISTINCT FROM 'object' OR EXISTS(SELECT FROM jsonb_object_keys(v) x WHERE x NOT IN ('platform','label','href','active'))
     OR v->>'platform' NOT IN ('instagram','linkedin','facebook','youtube') OR v->>'platform' IS NULL
     OR jsonb_typeof(v->'label') IS DISTINCT FROM 'string' OR jsonb_typeof(v->'href') IS DISTINCT FROM 'string'
     OR jsonb_typeof(v->'active') IS DISTINCT FROM 'boolean'
     OR v->>'href' !~ ('^https://(www\.)?'||CASE v->>'platform' WHEN 'youtube' THEN '(youtube\.com|youtu\.be)' ELSE (v->>'platform')||'\.com' END||'(/|$)')
     THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Entri sosial bukan link publik yang disetujui.'; END IF;
 END LOOP;
 IF (SELECT count(DISTINCT value->>'platform') FROM jsonb_array_elements(s))<>jsonb_array_length(s) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Platform sosial duplikat.'; END IF;
 SELECT value INTO page FROM public.site_settings WHERE key='contact_page';
 IF NOT FOUND OR jsonb_typeof(page) IS DISTINCT FROM 'object' OR EXISTS(SELECT FROM jsonb_object_keys(page) x WHERE x NOT IN ('id','en','zh-CN')) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Locale contact_page tidak valid.'; END IF;
 FOR k,v IN SELECT * FROM jsonb_each(page) LOOP
   IF jsonb_typeof(v)<>'object' THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Konten locale tidak valid.'; END IF;
   FOR g,c IN SELECT * FROM jsonb_each(v) LOOP
     IF g NOT IN ('hero','form','office','support','map','cta') OR jsonb_typeof(c)<>'object' THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Grup konten tidak valid.'; END IF;
     FOR f,s IN SELECT * FROM jsonb_each(c) LOOP
       IF g||'.'||f NOT IN ('hero.title','hero.description','form.title','office.title','office.mapHeading','support.title','support.description','map.title','map.description','cta.title','cta.description','cta.schedule','cta.catalogue')
         OR jsonb_typeof(s)<>'string' THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Field konten di luar allowlist.'; END IF;
     END LOOP;
   END LOOP;
 END LOOP;
 SELECT value,updated_at INTO m FROM public.site_settings WHERE key='whatsapp_archive';
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Master CMS tidak tersedia.'; END IF;
 SELECT value,updated_at,updated_by INTO p FROM public.site_settings WHERE key='whatsapp';
 IF NOT FOUND OR p.value IS DISTINCT FROM public.project_company_whatsapp_v2(m.value)
   OR p.updated_at IS DISTINCT FROM m.updated_at OR p.updated_by IS NOT NULL THEN
   RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Proyeksi publik tidak konsisten dengan master CMS.'; END IF;
 SELECT array_agg(value->>'number') FILTER(WHERE value->>'number'<>'') INTO hidden
   FROM jsonb_array_elements(m.value->'contacts') WHERE value->>'state'<>'active';
 IF EXISTS(SELECT FROM public.site_settings WHERE key NOT IN ('company_contact_legacy_archive','whatsapp_archive')
   AND company_contact_private.contains_phone(value,coalesce(hidden,ARRAY[]::text[]))) THEN
   RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Nomor nonaktif/arsip masih dipublikasikan lintas dokumen.'; END IF;
END $$;
REVOKE ALL ON FUNCTION company_contact_private.assert_state() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION company_contact_private.check_state() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM company_contact_private.assert_state();
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION company_contact_private.check_state() FROM PUBLIC,anon,authenticated,service_role;
-- Deferred: the existing RPC writes master first, then projection, then audit.
CREATE CONSTRAINT TRIGGER company_contact_privacy_final_state
 AFTER INSERT OR UPDATE OR DELETE ON public.site_settings DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION company_contact_private.check_state();

CREATE FUNCTION company_contact_private.immutable_snapshot() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF (TG_OP<>'INSERT' AND OLD.key='company_contact_legacy_archive') OR (TG_OP<>'DELETE' AND NEW.key='company_contact_legacy_archive') THEN
   RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Snapshot legacy immutable; mutasi langsung ditolak.';
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION company_contact_private.immutable_snapshot() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER company_contact_legacy_immutable BEFORE INSERT OR UPDATE OR DELETE ON public.site_settings
 FOR EACH ROW EXECUTE FUNCTION company_contact_private.immutable_snapshot();

CREATE POLICY company_contact_public_select ON public.site_settings FOR SELECT TO anon,authenticated
 USING(key IN ('contact','socials','contact_page'));
CREATE POLICY company_contact_private_select ON public.site_settings AS RESTRICTIVE FOR SELECT TO anon,authenticated
 USING((key<>'whatsapp_archive' OR public.has_cms_capability('content'))
   AND (key<>'whatsapp' OR (public.is_public_company_whatsapp_v2(value) AND updated_by IS NULL)));
CREATE POLICY company_contact_no_direct_insert ON public.site_settings AS RESTRICTIVE FOR INSERT TO anon,authenticated
 WITH CHECK(key NOT IN ('whatsapp','whatsapp_archive'));
CREATE POLICY company_contact_no_direct_update ON public.site_settings AS RESTRICTIVE FOR UPDATE TO anon,authenticated
 USING(key NOT IN ('whatsapp','whatsapp_archive')) WITH CHECK(key NOT IN ('whatsapp','whatsapp_archive'));
CREATE POLICY company_contact_no_direct_delete ON public.site_settings AS RESTRICTIVE FOR DELETE TO anon,authenticated
 USING(key NOT IN ('whatsapp','whatsapp_archive'));
-- Table SELECT overrides column revokes, so remove BOTH table and column grants.
REVOKE SELECT ON public.site_settings FROM PUBLIC,anon,authenticated;
REVOKE SELECT(updated_by) ON public.site_settings FROM PUBLIC,anon,authenticated;
GRANT SELECT(key,value,updated_at) ON public.site_settings TO anon,authenticated;
DO $$ BEGIN
 IF has_column_privilege('anon','public.site_settings','updated_by','SELECT')
   OR has_column_privilege('authenticated','public.site_settings','updated_by','SELECT') THEN
   RAISE EXCEPTION 'STOP: inherited metadata grant masih efektif.'; END IF;
END $$;
ALTER TABLE public.site_settings ADD CONSTRAINT company_whatsapp_public_v2
 CHECK(key<>'whatsapp' OR (public.is_public_company_whatsapp_v2(value) AND updated_by IS NULL)) NOT VALID;
ALTER TABLE public.site_settings VALIDATE CONSTRAINT company_whatsapp_public_v2;
SELECT company_contact_private.assert_state();
