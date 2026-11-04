-- Read-only deterministic PG17 catalog, no row/contact data and no OIDs in output.
SELECT jsonb_build_object(
 'functions',(SELECT jsonb_agg(jsonb_build_object(
   'name',n.nspname||'.'||p.proname,'args',pg_get_function_identity_arguments(p.oid),
   'returns',pg_get_function_result(p.oid),'body',encode(extensions.digest(p.prosrc,'sha256'),'hex'),
   'owner',pg_get_userbyid(p.proowner),'language',l.lanname,'definer',p.prosecdef,
   'volatility',p.provolatile,'config',p.proconfig,'strict',p.proisstrict,'parallel',p.proparallel,'leakproof',p.proleakproof,
   'acl',(SELECT jsonb_agg(jsonb_build_array(CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable)
      ORDER BY a.grantee=0,pg_get_userbyid(a.grantee),a.privilege_type) FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a))
   ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid))
   FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang
   WHERE n.nspname='company_contact_private' OR (n.nspname='public' AND p.proname IN
     ('has_cms_capability','company_contact_utf16_length','is_public_company_whatsapp_v2','project_company_whatsapp_v2','save_company_whatsapp_contacts_v2'))),
 'policies',(SELECT jsonb_agg(jsonb_build_object('name',polname,'cmd',polcmd,'permissive',polpermissive,
   'roles',(SELECT jsonb_agg(CASE WHEN x=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x) END ORDER BY CASE WHEN x=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x) END) FROM unnest(polroles) x),
   'using',pg_get_expr(polqual,polrelid),'check',pg_get_expr(polwithcheck,polrelid)) ORDER BY polname)
   FROM pg_policy WHERE polrelid='public.site_settings'::regclass),
 'triggers',(SELECT jsonb_agg(jsonb_build_object('name',tgname,'definition',pg_get_triggerdef(oid),'enabled',tgenabled,
   'deferrable',tgdeferrable,'deferred',tginitdeferred) ORDER BY tgname)
   FROM pg_trigger WHERE tgrelid='public.site_settings'::regclass AND NOT tgisinternal),
 'constraints',(SELECT jsonb_agg(jsonb_build_object('name',conname,'type',contype,'definition',pg_get_constraintdef(oid),
   'validated',convalidated,'deferrable',condeferrable,'deferred',condeferred) ORDER BY conname)
   FROM pg_constraint WHERE conrelid='public.site_settings'::regclass),
 'table',(SELECT jsonb_build_array(pg_get_userbyid(relowner),relrowsecurity,relforcerowsecurity,relkind,
   (SELECT jsonb_agg(jsonb_build_array(CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable)
    ORDER BY a.grantee=0,pg_get_userbyid(a.grantee),a.privilege_type) FROM aclexplode(coalesce(relacl,acldefault('r',relowner))) a))
   FROM pg_class WHERE oid='public.site_settings'::regclass),
 'columns',(SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid),
   (SELECT jsonb_agg(jsonb_build_array(CASE WHEN g.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(g.grantee) END,g.privilege_type,g.is_grantable)
    ORDER BY g.grantee=0,pg_get_userbyid(g.grantee),g.privilege_type) FROM aclexplode(a.attacl) g)) ORDER BY a.attnum)
   FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid='public.site_settings'::regclass AND a.attnum>0 AND NOT a.attisdropped),
 'effective',(SELECT jsonb_agg(jsonb_build_array(r.rolname,r.rolsuper,r.rolbypassrls,
   (SELECT jsonb_agg(jsonb_build_array(v,has_table_privilege(r.oid,'public.site_settings',v)) ORDER BY v) FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) v),
   (SELECT jsonb_agg(jsonb_build_array(a,has_column_privilege(r.oid,'public.site_settings',a,'SELECT')) ORDER BY a) FROM unnest(ARRAY['key','value','updated_at','updated_by']) a)) ORDER BY r.rolname)
   FROM pg_roles r WHERE rolname IN ('anon','authenticated','service_role')),
 'private_schema',(SELECT jsonb_build_array(pg_get_userbyid(nspowner),
   (SELECT jsonb_agg(jsonb_build_array(CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,a.privilege_type,a.is_grantable)
    ORDER BY a.grantee=0,pg_get_userbyid(a.grantee),a.privilege_type) FROM aclexplode(coalesce(nspacl,acldefault('n',nspowner))) a)) FROM pg_namespace WHERE nspname='company_contact_private')
) AS catalog;
