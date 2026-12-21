/* eslint-disable @typescript-eslint/no-require-imports -- Disposable PG17 test utility; no production connection accepted. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/\r\n/g,'\n');
function fixture(){
  const name='aka-bridge-adapter-'+crypto.randomBytes(5).toString('hex');let owned=false;
  function docker(args,input){const r=spawnSync('docker',args,{input,encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024});assert.equal(r.status,0,r.stderr||r.error?.message);return r.stdout.trim();}
  function query(text,db='case0071',options={}){
    assert.ok(owned&&name.startsWith('aka-bridge-adapter-'));
    const result=spawnSync('docker',['exec','-i',name,'psql','-h','127.0.0.1','-X','-qAt','-U','postgres','-d',db,'-v','ON_ERROR_STOP=1'],{input:text,encoding:'utf8',timeout:60000,maxBuffer:8*1024*1024});
    if(!options.allowFailure)assert.equal(result.status,0,result.stderr||result.error?.message);return result;
  }
  const sql=text=>query(text).stdout.trim();
  function close(){if(owned){docker(['rm','-f','-v',name]);owned=false;}}
  try{
    docker(['run','-d','--name',name,'--label','aka.task=bridge-operator-adapter','--network','none','--tmpfs','/var/lib/postgresql/data:rw,size=256m',
      '--mount',`type=bind,source=${path.join(root,'docs/sql')},target=/reviewed,readonly`,'-e','POSTGRES_HOST_AUTH_METHOD=trust','postgres:17-bookworm']);owned=true;
    let ready=false;for(let i=0;i<60;i++){if(query('SELECT 1;','postgres',{allowFailure:true}).status===0){ready=true;break;}Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,500);}assert.ok(ready);
    query('CREATE ROLE anon NOLOGIN;CREATE ROLE authenticated NOLOGIN;CREATE ROLE service_role NOLOGIN BYPASSRLS;CREATE DATABASE case0071;','postgres');
    const base=read('supabase/migrations/20261027151100_production_baseline.sql');
    const capability=base.match(/CREATE OR REPLACE FUNCTION "public"\."has_cms_capability"[\s\S]*?\$\$;/)[0];
    const settings=base.match(/CREATE TABLE IF NOT EXISTS "public"\."site_settings"[\s\S]*?\n\);/)[0];
    const policies=base.split('\n').filter(v=>v.startsWith('CREATE POLICY "settings_')).join('\n');
    const targets=['ai_chat_sessions','articles','audit_log','brands','careers','contact_messages','distribution_entities','document_download_leads','group_companies','media_items','newsletter_subscribers','order_items','orders','partners','product_categories','product_hotspots','product_photo_hotspots','product_translations','product_variants','products','profiles','quotation_requests','research_portfolios','revisions','rfq_rate_limits','shipping_rates','shipping_zone_regions','shipping_zones','site_settings','team_members','technical_documents','whatsapp_leads'];
    sql(`CREATE SCHEMA extensions;CREATE EXTENSION pgcrypto WITH SCHEMA extensions;CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
      CREATE SCHEMA supabase_migrations;CREATE TABLE supabase_migrations.schema_migrations(version text PRIMARY KEY,name text,statements text[]);
      INSERT INTO supabase_migrations.schema_migrations(version) VALUES('20261027151100'),('20261027152000');
      CREATE TABLE public.profiles(id uuid PRIMARY KEY,email text,role text,is_active boolean);
      INSERT INTO public.profiles VALUES('00000000-0000-4000-8000-000000000001','fixture@example.invalid','super_admin',true);
      CREATE TABLE public.audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,user_email text,action text,entity_type text,entity_id text,details jsonb,created_at timestamptz DEFAULT now());
      ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
      ${settings} ALTER TABLE public.site_settings ADD CONSTRAINT site_settings_pkey PRIMARY KEY(key);ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
      ${capability} REVOKE ALL ON FUNCTION public.has_cms_capability(text) FROM PUBLIC;GRANT ALL ON FUNCTION public.has_cms_capability(text) TO anon,authenticated,service_role;
      ${policies}
      ${targets.filter(t=>!['site_settings','profiles','audit_log'].includes(t)).map(t=>`CREATE TABLE public.${t}(id text PRIMARY KEY,payload jsonb);`).join('\n')}
      GRANT ALL ON ALL TABLES IN SCHEMA public TO anon,authenticated,service_role;
      ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres,anon,authenticated,service_role;
      ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres,anon,authenticated,service_role;
      INSERT INTO public.products VALUES('fixture-product','{"stock":7}');INSERT INTO public.orders VALUES('fixture-order','{"status":"pending"}');
      INSERT INTO public.site_settings(key,value) VALUES
      ('contact','{"address":"Fixture Office","email":"fixture@example.invalid","waNumber":"6289900000000"}'),
      ('socials','[{"platform":"instagram","label":"Fixture","href":"https://instagram.com/fixture","active":true}]'),
      ('whatsapp','{"ppicAka":{"label":"PPIC fixture","division":"Fixture","number":"6281100000001","active":true,"sort_order":0},"mikaSales":{"label":"Sales fixture","division":"Fixture","number":"6281100000002","active":true,"sort_order":1},"additionalContacts":[]}'),('store','{"unchanged":true}');
      REVOKE TRUNCATE ON public.site_settings,public.audit_log FROM PUBLIC,anon,authenticated;`);
    sql(read('scripts/fixtures/contact-0071-legacy.sql'));
    const catalog=read('docs/sql/release/contact_privacy_catalog.sql').replace(/;\s*$/,'');
    const hash=()=>sql("SET search_path='';WITH c AS ("+catalog+") SELECT encode(extensions.digest(catalog::text,'sha256'),'hex') FROM c;");
    function input(){const rows=JSON.parse(sql("SELECT jsonb_agg(to_jsonb(s) ORDER BY key COLLATE \"C\") FROM public.site_settings s WHERE key IN ('contact','socials','contact_page','whatsapp');"));return {
      id:'00000000-0000-4000-8000-000000000071',expectedRows:rows,contact:{address:'Fixture Office',email:'fixture@example.invalid'},socials:rows.find(r=>r.key==='socials').value,contact_page:{},
      master:{schemaVersion:2,contacts:[{id:'ppicAka',label:'PPIC fixture',division:'Fixture',number:'6281100000001',state:'active',sort_order:0},{id:'mikaSales',label:'Sales fixture',division:'Fixture',number:'6281100000002',state:'active',sort_order:1}]},socialWhatsAppClassification:'absent'};}
    return {name,sql,query,close,hash,input,read};
  }catch(error){close();throw error;}
}
module.exports={fixture};
if(require.main===module){const f=fixture();try{
  f.sql(f.read('docs/sql/staged-migrations/20261029013309_revoke_application_truncate.sql'));f.sql("INSERT INTO supabase_migrations.schema_migrations(version) VALUES('20261029013309');");
  f.sql("SET aka_contact_0071.approved='prepare';\\i /reviewed/release/0071/bridge-prepare.sql\n");const prepared=f.hash();
  f.sql(f.read('docs/sql/staged-migrations/company_contact_privacy_safe_additive.sql'));f.sql("INSERT INTO supabase_migrations.schema_migrations(version) VALUES('20261029090000');");const additive=f.hash();
  const value=JSON.stringify(f.input()).replaceAll('\\','\\\\').replaceAll("'","\\'");
  f.sql("\\set approved_cutover '"+value+"'\nSET company_contact.privacy_cutover_approved='on';\n\\i /reviewed/company_contact_privacy_operator_cutover.sql\n");
  console.log(JSON.stringify({preparedCatalogSha256:prepared,additiveCatalogSha256:additive,cutoverCatalogSha256:f.hash()},null,2));
}finally{f.close();}}
