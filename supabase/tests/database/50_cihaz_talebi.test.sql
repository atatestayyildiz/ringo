-- Cihaz talebi (migration 20261208000100_cihaz_talebi): RLS ve yetkiler, anon/kilitli/pasif ret, kiracı ayrımı,
-- çalışan akışı (talep aç, geldi, iptal), yalnız yönetici bekliyora alır, IMEI tekilliği + Luhn, gecikme hesabı,
-- müşteri seçici kapsamı, katalog önerisi, çalışanın stok tablolarını hâlâ görmemesi, device_delay_days yetkisi,
-- müşteri kaydına dokunulmaması, müşteri silinince kopyanın kalması. Tüm veri kurgusal.
begin;
create extension if not exists pgtap with schema extensions;
select plan(92);

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000e1', 'authenticated', 'authenticated', 'ct-mgr@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000e2', 'authenticated', 'authenticated', 'ct-ag@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000e3', 'authenticated', 'authenticated', 'ct-lock@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000e4', 'authenticated', 'authenticated', 'ct-pasif@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000e5', 'authenticated', 'authenticated', 'ct-mgr2@test.test');

insert into public.tenants (id, name) values
  ('10000000-0000-4000-8000-0000000000e1', 'Test Kiracı Cihaz'),
  ('10000000-0000-4000-8000-0000000000e2', 'Test Kiracı Cihaz 2');

insert into public.members (id, tenant_id, user_id, full_name, role, is_active, permissions) values
  ('30000000-0000-4000-8000-0000000000e1', '10000000-0000-4000-8000-0000000000e1', '20000000-0000-4000-8000-0000000000e1', 'Yönetici Cihaz', 'manager', true, '{}'),
  ('30000000-0000-4000-8000-0000000000e2', '10000000-0000-4000-8000-0000000000e1', '20000000-0000-4000-8000-0000000000e2', 'Ajan Cihaz', 'agent', true, '{}'),
  ('30000000-0000-4000-8000-0000000000e3', '10000000-0000-4000-8000-0000000000e1', '20000000-0000-4000-8000-0000000000e3', 'Kilitli Ajan', 'agent', true, '{}'),
  ('30000000-0000-4000-8000-0000000000e4', '10000000-0000-4000-8000-0000000000e1', '20000000-0000-4000-8000-0000000000e4', 'Pasif Ajan', 'agent', false, '{}'),
  ('30000000-0000-4000-8000-0000000000e5', '10000000-0000-4000-8000-0000000000e2', '20000000-0000-4000-8000-0000000000e5', 'Yönetici Cihaz 2', 'manager', true, '{}');

update public.members set locked_at = now() where id = '30000000-0000-4000-8000-0000000000e3';

insert into public.customers (id, tenant_id, full_name, phone, assigned_to) values
  ('40000000-0000-4000-8000-0000000000e1', '10000000-0000-4000-8000-0000000000e1', 'Kurgu Atanmış Bir', '05329990001', '30000000-0000-4000-8000-0000000000e2'),
  ('40000000-0000-4000-8000-0000000000e2', '10000000-0000-4000-8000-0000000000e1', 'Kurgu Bekir Deneme', '05329990002', null),
  ('40000000-0000-4000-8000-0000000000e3', '10000000-0000-4000-8000-0000000000e1', 'Kurgu Silinecek Üç', '05329990003', null),
  ('40000000-0000-4000-8000-0000000000e9', '10000000-0000-4000-8000-0000000000e2', 'Kurgu Diğer Kiracı', '05329990009', null);

insert into public.daily_assignments (tenant_id, day, customer_id, member_id, position) values
  ('10000000-0000-4000-8000-0000000000e1', public.tr_today(), '40000000-0000-4000-8000-0000000000e1', '30000000-0000-4000-8000-0000000000e2', 1);

-- Stok kataloğu (yalnız test kiracısı): imei takipli Telefon, adetli Aksesuar
insert into public.stock_categories (tenant_id, name, tracking, sort) values
  ('10000000-0000-4000-8000-0000000000e1', 'Telefon', 'imei', 0),
  ('10000000-0000-4000-8000-0000000000e1', 'Aksesuar', 'qty', 1)
on conflict (tenant_id, name_norm) do nothing;
insert into public.stock_products (tenant_id, category_id, brand, model, is_active)
select '10000000-0000-4000-8000-0000000000e1', k.id, v.brand, v.model, v.active
from (values ('telefon', 'Apple', 'iPhone Kurgu 15', true),
             ('telefon', 'Apple', 'iPhone Kurgu Eski', false),
             ('aksesuar', 'Kurgu', 'iPhone Kurgu Kılıf', true)) v(cat, brand, model, active)
join public.stock_categories k on k.tenant_id = '10000000-0000-4000-8000-0000000000e1' and k.name_norm = v.cat;

-- Yardımcılar ---------------------------------------------------------------
create function pg_temp.imei(p14 text) returns text language plpgsql as $f$
declare s int := 0; d int; i int;
begin
  for i in 1..14 loop
    d := substr(p14, 15 - i, 1)::int;
    if i % 2 = 1 then d := d * 2; if d > 9 then d := d - 9; end if; end if;
    s := s + d;
  end loop;
  return p14 || ((10 - s % 10) % 10)::text;
end $f$;

-- Her device_ RPC'sini boş argümanla çağırır; 42501 vermeyenleri döner (boş = hepsi reddetti)
create function pg_temp.device_not_denied() returns text language plpgsql as $f$
declare r record; v_sql text; v_bad text[] := '{}';
begin
  for r in
    select p.proname,
           coalesce((select string_agg(format('null::%s', format_type(t, null)), ', ' order by o)
                     from unnest(p.proargtypes::oid[]) with ordinality a(t, o)), '') as args,
           p.proretset
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'device\_%'
  loop
    v_sql := case when r.proretset then format('select count(*) from public.%I(%s)', r.proname, r.args)
                  else format('select public.%I(%s)', r.proname, r.args) end;
    begin
      execute v_sql;
      v_bad := v_bad || (r.proname || ':ok');
    exception when others then
      if sqlstate <> '42501' then v_bad := v_bad || (r.proname || ':' || sqlstate); end if;
    end;
  end loop;
  return array_to_string(v_bad, ',');
end $f$;

create function pg_temp.stock_visible() returns int language plpgsql as $f$
declare r record; n int; v int := 0;
begin
  for r in select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'stock\_%' loop
    execute format('select count(*) from public.%I', r.relname) into n;
    v := v + n;
  end loop;
  return v;
end $f$;

select set_config('t.i1', pg_temp.imei('35100000000001'), true);
select set_config('t.i2', pg_temp.imei('35100000000002'), true);
select set_config('t.i3', pg_temp.imei('35100000000003'), true);
select set_config('t.bad', left(current_setting('t.i3'), 14) || ((right(current_setting('t.i3'), 1)::int + 1) % 10)::text, true);
select set_config('t.d8', (public.tr_today() - 8)::text, true);
select set_config('t.d7', (public.tr_today() - 7)::text, true);
select set_config('t.tomorrow', (public.tr_today() + 1)::text, true);

select set_config('t.cust_before', (select string_agg(row(id, full_name, phone, pipeline_stage, call_status, assigned_to, updated_at,
                                                         attempts_in_round, last_outcome, next_call_at)::text, ';' order by id)
                                    from public.customers where tenant_id = '10000000-0000-4000-8000-0000000000e1'
                                      and id <> '40000000-0000-4000-8000-0000000000e3'), true);
select set_config('t.pe_before', (select count(*)::text from public.pipeline_events where tenant_id = '10000000-0000-4000-8000-0000000000e1'), true);
select set_config('t.audit_before', (select count(*)::text from public.audit_log where tenant_id = '10000000-0000-4000-8000-0000000000e1'), true);

-- ---------------------------------------------------------------------------
-- Şema, RLS, yetkiler
-- ---------------------------------------------------------------------------
select is((select count(*)::int from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
           and relname in ('device_dealers', 'device_requests') and relrowsecurity), 2, 'RLS iki tabloda açık');
select is((select count(*)::int from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
           and relname in ('device_dealers', 'device_requests')
           and (has_table_privilege('authenticated', oid, 'INSERT') or has_table_privilege('authenticated', oid, 'UPDATE')
                or has_table_privilege('authenticated', oid, 'DELETE') or has_table_privilege('authenticated', oid, 'TRUNCATE')
                or has_table_privilege('anon', oid, 'SELECT') or has_table_privilege('anon', oid, 'INSERT')
                or not has_table_privilege('authenticated', oid, 'SELECT'))),
          0, 'authenticated yalnız select, anon hiçbir şey');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and proname like 'device\_%'), 9,
          '9 device RPC''si');
select is((select count(*)::int - count(distinct proname)::int from pg_proc
           where pronamespace = 'public'::regnamespace and proname like 'device\_%'), 0, 'her device RPC''sinden tek overload');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and proname like 'device\_%'
           and prosecdef and 'search_path=public, pg_temp' = any (proconfig)
           and has_function_privilege('authenticated', oid, 'EXECUTE') and not has_function_privilege('anon', oid, 'EXECUTE')),
          9, 'RPC''ler security definer, search_path sabit, anon kapalı, authenticated açık');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and proname like '\_device\_%'
           and not has_function_privilege('authenticated', oid, 'EXECUTE') and not has_function_privilege('anon', oid, 'EXECUTE')),
          (select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and proname like '\_device\_%'),
          'iç _device_ fonksiyonları authenticated ve anon için kapalı');
select is((select device_delay_days from public.tenant_settings where tenant_id = '10000000-0000-4000-8000-0000000000e1'), 7,
          'device_delay_days varsayılan 7');
select ok(public._device_imei(' ' || substr(current_setting('t.i1'), 1, 5) || '-' || substr(current_setting('t.i1'), 6) || ' ')
            = current_setting('t.i1') and public._device_imei('  ') is null,
          'IMEI boşluk/tire atılır, boş girdi null');

-- ---------------------------------------------------------------------------
-- anon
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select is(pg_temp.device_not_denied(), '', 'anon hiçbir device RPC''sini çağıramaz');
select throws_ok($$select count(*) from public.device_requests$$, '42501', null, 'anon device_requests okuyamaz');
select throws_ok($$select count(*) from public.device_dealers$$, '42501', null, 'anon device_dealers okuyamaz');
reset role;

-- ---------------------------------------------------------------------------
-- Çalışan akışı
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000e2","role":"authenticated"}', true);
set local role authenticated;

select set_config('t.dl1', public.device_save_dealer('{"name": "Kurgu Bayi  Merkez", "phone": "0532 111 22 33"}') ->> 'id', true);
select is((select name || '|' || phone from public.device_dealers where id = current_setting('t.dl1')::uuid),
          'Kurgu Bayi Merkez|05321112233', 'çalışan bayi ekler, ad tekleşir, telefon normalize');
select throws_ok($$select public.device_save_dealer('{"name": "KURGU BAYİ MERKEZ"}')$$, '23505', null,
                 'aynı (katlanmış) adla ikinci bayi ret');
select throws_ok($$select public.device_save_dealer('{"name": "Kurgu Bayi Tel", "phone": "12345"}')$$, '22023', null,
                 'geçersiz bayi telefonu ret');
select set_config('t.dl2', public.device_save_dealer('{"name": "Kurgu Bayi Pasif"}') ->> 'id', true);
select is(public.device_save_dealer(jsonb_build_object('id', current_setting('t.dl2'), 'name', 'Kurgu Bayi Pasif', 'is_active', false))
            ->> 'is_active', 'false', 'çalışan bayiyi pasife alır');

-- r1: görmediği müşteri (atanmamış), IMEI'siz
select set_config('t.r1', public.device_save_request(jsonb_build_object(
  'customer_id', '40000000-0000-4000-8000-0000000000e2', 'operator', 'VF', 'brand', 'Apple', 'model', 'iPhone Kurgu 15',
  'dealer_id', current_setting('t.dl1'))) ->> 'id', true);
select is((select status || '|' || customer_name || '|' || customer_phone || '|' || requested_on::text || '|' || coalesce(imei, '-')
           from public.device_requests where id = current_setting('t.r1')::uuid),
          'waiting|Kurgu Bekir Deneme|05329990002|' || public.tr_today()::text || '|-',
          'çalışan görmediği müşteriye talep açar; ad/telefon kopyası, bugün, IMEI boş');
select throws_ok(format($$select public.device_save_request(jsonb_build_object('customer_id', '40000000-0000-4000-8000-0000000000e2',
  'operator', 'VF', 'brand', 'Apple', 'model', 'X', 'dealer_id', %L))$$, current_setting('t.dl2')), '22023', null,
  'pasif bayi yeni talepte seçilemez');
select throws_ok(format($$select public.device_save_request(jsonb_build_object('customer_id', '40000000-0000-4000-8000-0000000000e2',
  'operator', 'VF', 'brand', 'Apple', 'model', 'X', 'dealer_id', %L, 'requested_on', %L))$$,
  current_setting('t.dl1'), current_setting('t.tomorrow')), '22023', null, 'ileri tarihli talep ret');
select throws_ok(format($$select public.device_save_request(jsonb_build_object('customer_id', '40000000-0000-4000-8000-0000000000e2',
  'operator', 'VF', 'brand', 'Apple', 'model', 'X', 'dealer_id', %L, 'imei', %L))$$,
  current_setting('t.dl1'), current_setting('t.bad')), '22023', null, 'Luhn hatalı IMEI ret');
select throws_ok(format($$select public.device_save_request(jsonb_build_object('customer_id', '40000000-0000-4000-8000-0000000000e2',
  'operator', 'VF', 'brand', 'Apple', 'model', 'X', 'dealer_id', %L, 'imei', '35100000000001'))$$,
  current_setting('t.dl1')), '22023', null, '14 haneli IMEI ret');
select throws_ok(format($$select public.device_save_request(jsonb_build_object('customer_id', '40000000-0000-4000-8000-0000000000e9',
  'operator', 'VF', 'brand', 'Apple', 'model', 'X', 'dealer_id', %L))$$, current_setting('t.dl1')), '22023', null,
  'başka kiracının müşterisine talep açılamaz');
select throws_ok(format($$select public.device_save_request(jsonb_build_object('customer_id', '40000000-0000-4000-8000-0000000000e2',
  'operator', 'XX', 'brand', 'Apple', 'model', 'X', 'dealer_id', %L))$$, current_setting('t.dl1')), '22023', null,
  'geçersiz operatör ret');
select throws_ok($$select public.device_save_request('{"operator": "VF", "brand": "Apple", "model": "X"}')$$, '22023', null,
  'müşterisiz yeni talep ret');

-- r2: IMEI'li, atanmış müşteri
select set_config('t.r2', public.device_save_request(jsonb_build_object(
  'customer_id', '40000000-0000-4000-8000-0000000000e1', 'operator', 'TC', 'brand', 'Samsung', 'model', 'Galaxy Kurgu',
  'dealer_id', current_setting('t.dl1'), 'imei', current_setting('t.i1'), 'note', 'kurgu not')) ->> 'id', true);
select is((select imei from public.device_requests where id = current_setting('t.r2')::uuid), current_setting('t.i1'),
          'IMEI''li talep kaydı');
select throws_ok(format($$select public.device_save_request(jsonb_build_object('customer_id', '40000000-0000-4000-8000-0000000000e1',
  'operator', 'TC', 'brand', 'Samsung', 'model', 'X', 'dealer_id', %L, 'imei', %L))$$,
  current_setting('t.dl1'), current_setting('t.i1')), '23505', null, 'açık talepteki IMEI ikinci talepte ret');

-- Geldi
select throws_ok(format($$select public.device_mark_arrived(%L, null)$$, current_setting('t.r1')), '22023', null,
                 'IMEI''siz talepte p_imei olmadan geldi ret');
select throws_ok(format($$select public.device_mark_arrived(%L, null, %L)$$, current_setting('t.r1'), current_setting('t.i1')),
                 '23505', null, 'geldi derken başka açık talepteki IMEI ret');
select throws_ok(format($$select public.device_mark_arrived(%L, null, %L)$$, current_setting('t.r1'), current_setting('t.bad')),
                 '22023', null, 'geldi derken Luhn hatalı IMEI ret');
select throws_ok(format($$select public.device_mark_arrived(%L, %L)$$, current_setting('t.r2'), current_setting('t.tomorrow')),
                 '22023', null, 'ileri geliş tarihi ret');
select throws_ok(format($$select public.device_mark_arrived(%L, %L)$$, current_setting('t.r2'), current_setting('t.d7')),
                 '22023', null, 'geliş tarihi talep tarihinden önce olamaz');
select throws_ok(format($$select public.device_mark_arrived(%L, null, %L)$$, current_setting('t.r2'), current_setting('t.i3')),
                 '22023', null, 'talepte IMEI varken farklı p_imei ret');
select is(public.device_mark_arrived(current_setting('t.r1')::uuid, null, current_setting('t.i2')) ->> 'status', 'arrived',
          'çalışan p_imei ile geldi der');
select is((select imei || '|' || arrived_on::text || '|' || arrived_by::text from public.device_requests where id = current_setting('t.r1')::uuid),
          current_setting('t.i2') || '|' || public.tr_today()::text || '|30000000-0000-4000-8000-0000000000e2',
          'IMEI ve geliş tek işlemde kaydedildi');
select throws_ok(format($$select public.device_mark_arrived(%L, null)$$, current_setting('t.r1')), '22023', null,
                 'gelen talep için tekrar geldi ret');
select throws_ok(format($$select public.device_save_request(jsonb_build_object('id', %L, 'operator', 'VF', 'brand', 'Apple',
  'model', 'Y', 'dealer_id', %L))$$, current_setting('t.r1'), current_setting('t.dl1')), '22023', null,
  'gelen talep düzenlenemez');
select throws_ok(format($$select public.device_cancel_request(%L, 'kurgu gerekçe')$$, current_setting('t.r1')), '22023', null,
                 'gelen talep iptal edilemez');

-- İptal ve IMEI'nin yeniden kullanımı
select throws_ok(format($$select public.device_cancel_request(%L, ' a ')$$, current_setting('t.r2')), '22023', null,
                 'gerekçesiz iptal ret');
select is(public.device_cancel_request(current_setting('t.r2')::uuid, 'Kurgu iptal gerekçesi') ->> 'status', 'cancelled',
          'çalışan iptal eder');
select set_config('t.r3', public.device_save_request(jsonb_build_object(
  'customer_id', '40000000-0000-4000-8000-0000000000e1', 'operator', 'TT', 'brand', 'Samsung', 'model', 'Galaxy Kurgu',
  'dealer_id', current_setting('t.dl1'), 'imei', current_setting('t.i1'))) ->> 'id', true);
select ok((select status = 'waiting' from public.device_requests where id = current_setting('t.r3')::uuid), 'iptal edilen talebin IMEI''si yeniden kullanılır');

-- Bekleyen talep düzenleme; pasif bayi talebin mevcut bayisiyse kalır
select set_config('t.r4', public.device_save_request(jsonb_build_object(
  'customer_id', '40000000-0000-4000-8000-0000000000e3', 'operator', 'VF', 'brand', 'Xiaomi', 'model', 'Kurgu Note',
  'dealer_id', current_setting('t.dl1'), 'requested_on', current_setting('t.d7'))) ->> 'id', true);
select set_config('t.r5', public.device_save_request(jsonb_build_object(
  'customer_id', '40000000-0000-4000-8000-0000000000e2', 'operator', 'VF', 'brand', 'Xiaomi', 'model', 'Kurgu Eski',
  'dealer_id', current_setting('t.dl1'), 'requested_on', current_setting('t.d8'))) ->> 'id', true);
select is(public.device_save_request(jsonb_build_object('id', current_setting('t.r3'), 'operator', 'TT', 'brand', 'Samsung',
  'model', 'Galaxy Kurgu Ultra', 'dealer_id', current_setting('t.dl1'), 'imei', current_setting('t.i1'))) ->> 'model',
  'Galaxy Kurgu Ultra', 'çalışan bekleyen talebi düzenler (müşteri ve tarih boşsa korunur)');
select is((select customer_id::text || '|' || requested_on::text from public.device_requests where id = current_setting('t.r3')::uuid),
          '40000000-0000-4000-8000-0000000000e1|' || public.tr_today()::text, 'düzenlemede müşteri ve tarih korundu');

select throws_ok(format($$select public.device_reopen_request(%L, 'kurgu gerekçe')$$, current_setting('t.r1')), '42501', null,
                 'çalışan bekliyora alamaz');
select throws_ok($$insert into public.device_dealers (tenant_id, name, created_by, updated_by) values
  ('10000000-0000-4000-8000-0000000000e1', 'Kurgu Doğrudan', '30000000-0000-4000-8000-0000000000e2', '30000000-0000-4000-8000-0000000000e2')$$,
  '42501', null, 'çalışan tabloya doğrudan yazamaz (insert)');
select throws_ok($$update public.device_requests set note = 'x'$$, '42501', null, 'çalışan tabloya doğrudan yazamaz (update)');
select throws_ok($$delete from public.device_requests$$, '42501', null, 'çalışan tabloya doğrudan yazamaz (delete)');
update public.tenant_settings set device_delay_days = 30 where tenant_id = '10000000-0000-4000-8000-0000000000e1';
select is(pg_temp.stock_visible(), 0, 'çalışan stok tablolarını hâlâ okuyamaz');
select is((select count(*)::int from public.device_requests), 5, 'çalışan kiracının tüm taleplerini görür');

-- Müşteri seçici
select is((select count(*)::int from public.device_customer_lookup('Bekir')), 0, 'ad ile atanmamış müşteri bulunmaz');
select is((select string_agg(id::text || '|' || full_name || '|' || phone, ',') from public.device_customer_lookup('+90 532 999 00 02')),
          '40000000-0000-4000-8000-0000000000e2|Kurgu Bekir Deneme|05329990002', 'tam telefonla atanmamış müşteri bulunur');
select is((select count(*)::int from public.device_customer_lookup('532999000')), 0, 'eksik telefonla bulunmaz');
select is((select string_agg(id::text, ',') from public.device_customer_lookup('atanmis')),
          '40000000-0000-4000-8000-0000000000e1', 'ad ile görülebilen müşteri bulunur (Türkçe katlama)');
select is((select count(*)::int from public.device_customer_lookup('05329990009')), 0, 'başka kiracının müşterisi telefonla bulunmaz');

-- Katalog önerisi
select is((select string_agg(brand || '|' || model, ',') from public.device_catalog_suggest('iphone kurgu')),
          'Apple|iPhone Kurgu 15', 'öneri: aktif kart, imei/seri kategori; pasif kart ve adetli kategori yok');
select is((select count(*)::int from public.device_catalog_suggest('  ')), 0, 'boş sorguda öneri yok');

-- Liste
select is((select string_agg(t.id::text, ',' order by t.n) from public.device_list('waiting') with ordinality t(id, customer_id, customer_name, customer_phone, can_view_customer, operator, brand, model, imei, dealer_id, dealer_name, dealer_phone, dealer_is_active, requested_on, note, status, arrived_on, arrived_at, arrived_by_name, cancel_reason, cancelled_at, cancelled_by_name, reopen_reason, reopened_at, reopened_by_name, created_at, created_by_name, updated_at, days_waiting, is_overdue, total_count, n)),
          current_setting('t.r5') || ',' || current_setting('t.r4') || ',' || current_setting('t.r3'),
          'bekleyenler en eski önce');
select is((select string_agg(id::text, ',') from public.device_list('all', current_setting('t.i2'))), current_setting('t.r1'),
          'IMEI ile arama');
select is((select count(*)::int from public.device_list('all', 'merkez')), 5, 'bayi adıyla arama');
select is((select string_agg(id::text, ',' order by id) from public.device_list('all', 'bekir')),
          (select string_agg(x, ',' order by x) from unnest(array[current_setting('t.r1'), current_setting('t.r5')]) x),
          'müşteri adı kopyasıyla arama');
select is((select count(*)::int from public.device_list('all', '0532 999 00 01')), 2, 'müşteri telefonuyla arama');
select is((select string_agg(id::text, ',') from public.device_list('all', 'galaxy ultra')), null, 'eşleşmeyen arama boş');
select is((select string_agg(id::text, ',') from public.device_list('all', 'kurgu ultra')), current_setting('t.r3'), 'marka/model ile arama');
select is((select can_view_customer::text || '|' || customer_name from public.device_list('all') where id = current_setting('t.r1')::uuid),
          'false|Kurgu Bekir Deneme', 'görmediği müşterinin adı listede, kart bağlantısı kapalı');
select is((select can_view_customer from public.device_list('all') where id = current_setting('t.r3')::uuid), true,
          'görebildiği müşteride kart bağlantısı açık');
select is((select total_count || '|' || count(*) from public.device_list('all', null, 2, 0) group by total_count), '5|2',
          'sayfalama: total_count tüm eşleşen, satır sayısı limit');
select is((select string_agg(id::text, ',') from public.device_list('all', null, 50, 0, '40000000-0000-4000-8000-0000000000e3')),
          current_setting('t.r4'), 'müşteriye göre daraltma');
select throws_ok($$select * from public.device_list('kurgu')$$, '22023', null, 'geçersiz süzgeç ret');

-- Gecikme (varsayılan 7 gün)
select is(public.device_overdue_count(), 1, 'bugün-8 geciken, bugün-7 gecikmeyen');
select is((select string_agg(id::text || '|' || days_waiting || '|' || is_overdue, ',') from public.device_list('overdue')),
          current_setting('t.r5') || '|8|true', 'geciken listesi ve gün sayısı');
select is((select days_waiting || '|' || is_overdue from public.device_list('waiting') where id = current_setting('t.r4')::uuid),
          '7|false', '7. gün henüz gecikmiş değil');
reset role;

select is((select device_delay_days from public.tenant_settings where tenant_id = '10000000-0000-4000-8000-0000000000e1'), 7,
          'çalışan device_delay_days yazamaz');

-- ---------------------------------------------------------------------------
-- Yönetici
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$update public.tenant_settings set device_delay_days = 61 where tenant_id = '10000000-0000-4000-8000-0000000000e1'$$,
                 '23514', null, 'device_delay_days 60''tan büyük olamaz');
update public.tenant_settings set device_delay_days = 10 where tenant_id = '10000000-0000-4000-8000-0000000000e1';
select is((select device_delay_days from public.tenant_settings), 10, 'yönetici device_delay_days yazar');
select is(public.device_overdue_count(), 0, 'süre 10 gün olunca bugün-8 gecikmiş değil');
select is((select count(*)::int from public.device_list('overdue')), 0, 'geciken listesi boş');
select is(pg_temp.stock_visible() > 0, true, 'yönetici stok tablolarını görür (karşılaştırma)');
select throws_ok(format($$select public.device_reopen_request(%L, ' ')$$, current_setting('t.r1')), '22023', null,
                 'gerekçesiz bekliyora alma ret');
select is((select r ->> 'status' || '|' || coalesce(r ->> 'arrived_on', '-') || '|' || (r ->> 'reopen_reason') || '|' || (r ->> 'imei')
           from (select public.device_reopen_request(current_setting('t.r1')::uuid, 'Kurgu yanlış geldi') as r) x),
          'waiting|-|Kurgu yanlış geldi|' || current_setting('t.i2'), 'yönetici gelen talebi bekliyora alır, IMEI kalır');
select throws_ok(format($$select public.device_reopen_request(%L, 'kurgu gerekçe')$$, current_setting('t.r3')), '22023', null,
                 'bekleyen talep bekliyora alınamaz');
reset role;

-- ---------------------------------------------------------------------------
-- Kilitli ve pasif üye
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000e3","role":"authenticated"}', true);
set local role authenticated;
select is(pg_temp.device_not_denied(), '', 'kilitli üye hiçbir device RPC''sini çağıramaz');
select is((select count(*)::int from public.device_requests) + (select count(*)::int from public.device_dealers), 0,
          'kilitli üye tabloları okuyamaz');
reset role;

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000e4","role":"authenticated"}', true);
set local role authenticated;
select is(pg_temp.device_not_denied(), '', 'pasif üye hiçbir device RPC''sini çağıramaz');
select is((select count(*)::int from public.device_requests) + (select count(*)::int from public.device_dealers), 0,
          'pasif üye tabloları okuyamaz');
reset role;

-- ---------------------------------------------------------------------------
-- Başka kiracı
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000e5","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.device_requests) + (select count(*)::int from public.device_dealers)
          + (select count(*)::int from public.device_list('all')), 0, 'başka kiracı talep ve bayileri göremez');
select throws_ok(format($$select public.device_mark_arrived(%L, null)$$, current_setting('t.r3')), '22023', null,
                 'başka kiracı geldi diyemez');
select throws_ok(format($$select public.device_cancel_request(%L, 'kurgu gerekçe')$$, current_setting('t.r3')), '22023', null,
                 'başka kiracı iptal edemez');
select throws_ok(format($$select public.device_save_request(jsonb_build_object('id', %L, 'operator', 'VF', 'brand', 'A',
  'model', 'B', 'dealer_id', %L))$$, current_setting('t.r3'), current_setting('t.dl1')), '22023', null,
  'başka kiracı düzenleyemez');
select throws_ok(format($$select public.device_reopen_request(%L, 'kurgu gerekçe')$$, current_setting('t.r1')), '22023', null,
                 'başka kiracının yöneticisi bekliyora alamaz');
select is(public.device_overdue_count(), 0, 'başka kiracının gecikme sayacı ayrı');
reset role;

-- ---------------------------------------------------------------------------
-- Müşteri kaydı ve silme
-- ---------------------------------------------------------------------------
select is((select string_agg(row(id, full_name, phone, pipeline_stage, call_status, assigned_to, updated_at,
                                 attempts_in_round, last_outcome, next_call_at)::text, ';' order by id)
           from public.customers where tenant_id = '10000000-0000-4000-8000-0000000000e1'
             and id <> '40000000-0000-4000-8000-0000000000e3'),
          current_setting('t.cust_before'), 'talep işlemleri müşteri kaydını değiştirmez');
select is((select count(*)::text from public.pipeline_events where tenant_id = '10000000-0000-4000-8000-0000000000e1'),
          current_setting('t.pe_before'), 'pipeline_events''e yazılmaz');
select is((select count(*)::text from public.audit_log where tenant_id = '10000000-0000-4000-8000-0000000000e1'),
          current_setting('t.audit_before'), 'audit_log''a yazılmaz');
delete from public.customers where id = '40000000-0000-4000-8000-0000000000e3';
select is((select coalesce(customer_id::text, 'null') || '|' || customer_name || '|' || customer_phone
           from public.device_requests where id = current_setting('t.r4')::uuid),
          'null|Kurgu Silinecek Üç|05329990003', 'müşteri silinince bağ kopar, kopya kalır');

select * from finish();
rollback;
