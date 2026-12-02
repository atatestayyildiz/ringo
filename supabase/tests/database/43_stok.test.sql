-- Stok (migration 20261203000100_stok): yalnız yönetici, kiracı ayrımı, IMEI + Luhn, seri benzersizliği, alış/satış,
-- ortalama maliyet, iptaller, hareket tablosu, ek alanlar, müşteri kaydına dokunulmaması, müşteri silme akışları,
-- view_team çalışanın rapor/Yönetim fonksiyonlarında stok verisi görmemesi, rapor toplamları.
begin;
create extension if not exists pgtap with schema extensions;
select plan(147);

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000d1', 'authenticated', 'authenticated', 'st-mgr@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000d2', 'authenticated', 'authenticated', 'st-ag@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000d3', 'authenticated', 'authenticated', 'st-lock@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000d4', 'authenticated', 'authenticated', 'st-pasif@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000d5', 'authenticated', 'authenticated', 'st-mgr2@test.test');

insert into public.tenants (id, name) values
  ('10000000-0000-4000-8000-0000000000d1', 'Test Kiracı Stok'),
  ('10000000-0000-4000-8000-0000000000d2', 'Test Kiracı Stok 2');

insert into public.members (id, tenant_id, user_id, full_name, role, is_active, permissions) values
  ('30000000-0000-4000-8000-0000000000d1', '10000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-0000000000d1', 'Yönetici Stok', 'manager', true, '{}'),
  ('30000000-0000-4000-8000-0000000000d2', '10000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-0000000000d2', 'Ajan Stok', 'agent', true,
   '{"view_all_customers": true, "import_customers": true, "delete_customers": true, "reassign": true, "export": true, "view_reports": true, "view_team": true}'),
  ('30000000-0000-4000-8000-0000000000d3', '10000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-0000000000d3', 'Kilitli Yönetici', 'manager', true, '{}'),
  ('30000000-0000-4000-8000-0000000000d4', '10000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-0000000000d4', 'Pasif Yönetici', 'manager', false, '{}'),
  ('30000000-0000-4000-8000-0000000000d5', '10000000-0000-4000-8000-0000000000d2', '20000000-0000-4000-8000-0000000000d5', 'Yönetici Stok 2', 'manager', true, '{}');

update public.members set locked_at = now() where id = '30000000-0000-4000-8000-0000000000d3';

-- İzin anahtarı ya da bayrak stok yetkisi vermez
insert into public.feature_flags (tenant_id, key, audience) values
  ('10000000-0000-4000-8000-0000000000d1', 'stock', 'all'),
  ('10000000-0000-4000-8000-0000000000d1', 'stok', 'all');

insert into public.customers (id, tenant_id, full_name, phone, assigned_to) values
  ('40000000-0000-4000-8000-0000000000d1', '10000000-0000-4000-8000-0000000000d1', 'Kurgu Hat Bir', '05327770001', '30000000-0000-4000-8000-0000000000d2'),
  ('40000000-0000-4000-8000-0000000000d2', '10000000-0000-4000-8000-0000000000d1', 'Kurgu Hat İki', '05327770002', null),
  ('40000000-0000-4000-8000-0000000000d3', '10000000-0000-4000-8000-0000000000d1', 'Kurgu Alıcı Üç', '05327770003', null);

-- Yardımcılar ---------------------------------------------------------------
-- 14 haneye Luhn kontrol hanesi ekler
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

-- Her stock_ RPC'sini boş argümanla çağırır; 42501 vermeyenleri döner (boş = hepsi reddetti)
create function pg_temp.stock_not_denied() returns text language plpgsql as $f$
declare r record; v_sql text; v_bad text[] := '{}';
begin
  for r in
    select p.oid, p.proname,
           coalesce((select string_agg(format('null::%s', format_type(t, null)), ', ' order by o)
                     from unnest(p.proargtypes::oid[]) with ordinality a(t, o)), '') as args
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'stock\_%'
  loop
    v_sql := format('select public.%I(%s)', r.proname, r.args);
    begin
      execute v_sql;
      v_bad := v_bad || (r.proname || ':ok');
    exception when others then
      if sqlstate <> '42501' then v_bad := v_bad || (r.proname || ':' || sqlstate); end if;
    end;
  end loop;
  return array_to_string(v_bad, ',');
end $f$;

-- Çağıranın görebildiği stok satırı sayısı (tüm stok tabloları)
create function pg_temp.stock_visible() returns int language plpgsql as $f$
declare r record; n int; v int := 0;
begin
  for r in select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'stock\_%' loop
    execute format('select count(*) from public.%I', r.relname) into n;
    v := v + n;
  end loop;
  return v;
end $f$;

-- view_team / view_reports çalışanın açabildiği rapor ve Yönetim fonksiyonlarının çıktısı
create function pg_temp.team_view() returns text language plpgsql as $f$
declare v text := ''; d date := public.tr_today();
begin
  begin v := v || '|rr:' || coalesce(public.report_range(d, d)::text, '-'); exception when others then v := v || '|rr:E' || sqlstate; end;
  begin v := v || '|rm:' || coalesce(public.report_range_member(d, d, '30000000-0000-4000-8000-0000000000d2')::text, '-'); exception when others then v := v || '|rm:E' || sqlstate; end;
  begin v := v || '|ds:' || coalesce((select jsonb_agg(to_jsonb(x) order by x.member_id)::text from public.day_summary(d) x), '-'); exception when others then v := v || '|ds:E' || sqlstate; end;
  begin v := v || '|lc:' || coalesce(public.lost_customers()::text, '-'); exception when others then v := v || '|lc:E' || sqlstate; end;
  begin v := v || '|ri:' || coalesce(public.report_intake(d, d)::text, '-'); exception when others then v := v || '|ri:E' || sqlstate; end;
  begin v := v || '|pt:' || coalesce(public.push_team_status()::text, '-'); exception when others then v := v || '|pt:E' || sqlstate; end;
  return v;
end $f$;

select set_config('t.i1', pg_temp.imei('35000000000001'), true);
select set_config('t.i2', pg_temp.imei('35000000000002'), true);
select set_config('t.i3', pg_temp.imei('35000000000003'), true);
select set_config('t.i4', pg_temp.imei('35000000000004'), true);
select set_config('t.i5', pg_temp.imei('35000000000005'), true);
select set_config('t.i6', pg_temp.imei('35000000000006'), true);
select set_config('t.bad', left(current_setting('t.i5'), 14) || ((right(current_setting('t.i5'), 1)::int + 1) % 10)::text, true);

-- ---------------------------------------------------------------------------
-- Katalog: RLS, yetkiler, IMEI
-- ---------------------------------------------------------------------------
select is((select count(*)::int from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
           and relname like 'stock\_%' and relrowsecurity), 10, 'RLS 10 stok tablosunun hepsinde açık');
select is((select count(*)::int from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
           and relname like 'stock\_%'
           and (has_table_privilege('authenticated', oid, 'INSERT') or has_table_privilege('authenticated', oid, 'UPDATE')
                or has_table_privilege('authenticated', oid, 'DELETE') or has_table_privilege('authenticated', oid, 'TRUNCATE')
                or has_table_privilege('anon', oid, 'SELECT') or not has_table_privilege('authenticated', oid, 'SELECT'))),
          0, 'authenticated yalnız select, anon hiçbir şey');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and proname like 'stock\_%'), 20,
          '20 stok RPC''si');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and proname like 'stock\_%'
           and prosecdef and 'search_path=public, pg_temp' = any (proconfig)
           and has_function_privilege('authenticated', oid, 'EXECUTE') and not has_function_privilege('anon', oid, 'EXECUTE')),
          20, 'RPC''ler security definer, search_path sabit, anon kapalı, authenticated açık');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and proname like '\_stock\_%'
           and (has_function_privilege('authenticated', oid, 'EXECUTE') or has_function_privilege('anon', oid, 'EXECUTE'))),
          0, 'iç _stock_ fonksiyonları authenticated ve anon için kapalı');
select ok(public._stock_imei_valid('490154203237518') and public._stock_imei_valid(current_setting('t.i1')),
          'geçerli IMEI (Luhn) kabul');
select ok(not public._stock_imei_valid('490154203237519') and not public._stock_imei_valid(current_setting('t.bad'))
          and not public._stock_imei_valid('49015420323751') and not public._stock_imei_valid('49015420323751A'),
          'Luhn hatalı, 14 haneli ya da harfli IMEI ret');
select is(public._stock_norm('  İSTANBUL  Çiçek Şığ '), 'istanbul cicek sig', 'Türkçe katlama');
select ok(coalesce((select bool_and((select count(*) from public.stock_categories c where c.tenant_id = t.id
                                     and c.name in ('Telefon', 'Tablet', 'Saat', 'Aksesuar')) = 4)
                    from public.tenants t
                    where t.id not in ('10000000-0000-4000-8000-0000000000d1', '10000000-0000-4000-8000-0000000000d2')), true),
          'migration öncesi kiracılara 4 başlangıç kategorisi');

-- Görünüm/Yönetim çıktısı ve audit sayısı: stok işlemlerinden önce
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000d2","role":"authenticated"}', true);
set local role authenticated;
select set_config('t.team_before', pg_temp.team_view(), true);
reset role;
select set_config('t.audit_before', (select count(*)::text from public.audit_log where tenant_id = '10000000-0000-4000-8000-0000000000d1'), true);
select set_config('t.cust_before', (select string_agg(row(id, pipeline_stage, call_status, assigned_to, updated_at, attempts_in_round, last_outcome, next_call_at)::text, ';' order by id)
                                    from public.customers where tenant_id = '10000000-0000-4000-8000-0000000000d1'), true);
select set_config('t.pe_before', (select count(*)::text from public.pipeline_events
                                  where customer_id in ('40000000-0000-4000-8000-0000000000d1', '40000000-0000-4000-8000-0000000000d2', '40000000-0000-4000-8000-0000000000d3')), true);

-- ---------------------------------------------------------------------------
-- Yönetici: kategoriler, alanlar
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
select set_config('t.cat_tel', public.stock_save_category('{"name":"Telefon","tracking":"imei"}') ->> 'id', true);
select set_config('t.cat_tab', public.stock_save_category('{"name":"Tablet","tracking":"imei"}') ->> 'id', true);
select set_config('t.cat_saat', public.stock_save_category('{"name":"Saat","tracking":"serial"}') ->> 'id', true);
select set_config('t.cat_aks', public.stock_save_category('{"name":"Aksesuar","tracking":"qty"}') ->> 'id', true);
select is((select string_agg(name || ':' || sort, ',' order by sort) from public.stock_categories), 'Telefon:0,Tablet:1,Saat:2,Aksesuar:3',
          'yönetici kategorileri sırayla okur');
select throws_ok($$select public.stock_save_category('{"name":"  TELEFON ","tracking":"qty"}')$$,
          '23505', 'Bu adda bir kategori zaten var.', 'kategori adı (katlanmış) benzersiz');
select throws_ok($$select public.stock_save_category('{"name":"Kulaklık","tracking":"kutu"}')$$,
          '22023', 'Takip türü geçersiz.', 'geçersiz takip türü');
select lives_ok($$select public.stock_reorder_categories(array[current_setting('t.cat_aks'), current_setting('t.cat_tel'),
                  current_setting('t.cat_tab'), current_setting('t.cat_saat')]::uuid[])$$, 'kategoriler sıralanır');
select throws_ok($$select public.stock_reorder_categories(array[current_setting('t.cat_aks')]::uuid[])$$,
          '22023', 'Sıralama listesi güncel değil. Sayfayı yenileyin.', 'eksik sıralama listesi ret');
select throws_ok($$insert into public.stock_categories (tenant_id, name, tracking) values ('10000000-0000-4000-8000-0000000000d1', 'X', 'qty')$$,
          '42501', null, 'yönetici de tabloya doğrudan yazamaz');

select set_config('t.f_renk', public.stock_save_field(jsonb_build_object('category_id', current_setting('t.cat_tel'),
         'label', 'Renk', 'type', 'select', 'level', 'unit', 'options', jsonb_build_array('Siyah', 'Beyaz', 'Siyah'), 'required', true)) ->> 'key', true);
select set_config('t.f_gar', public.stock_save_field(jsonb_build_object('category_id', current_setting('t.cat_tel'),
         'label', 'Garanti', 'type', 'number', 'level', 'product')) ->> 'key', true);
select set_config('t.f_tarih', public.stock_save_field(jsonb_build_object('category_id', current_setting('t.cat_tel'),
         'label', 'Çıkış tarihi', 'type', 'date', 'level', 'product')) ->> 'key', true);
select is((select options from public.stock_category_fields where key = current_setting('t.f_renk')), array['Siyah', 'Beyaz'],
          'seçenekler tekilleşir, sıra korunur');
select throws_ok($$select public.stock_save_field(jsonb_build_object('category_id', current_setting('t.cat_aks'),
                   'label', 'Renk', 'type', 'text', 'level', 'unit'))$$,
          '22023', 'Adetli kategoride cihaz seviyesi alan olmaz.', 'adetli kategoride cihaz alanı ret');
select throws_ok($$select public.stock_save_field(jsonb_build_object('id', (select id from public.stock_category_fields where key = current_setting('t.f_gar')),
                   'label', 'Garanti', 'type', 'text'))$$,
          '22023', 'Alanın türü ve seviyesi sonradan değişmez. Yeni alan ekleyin.', 'alan türü sonradan değişmez');
select throws_ok($$select public.stock_save_field(jsonb_build_object('category_id', current_setting('t.cat_tel'),
                   'label', 'Seçim', 'type', 'select', 'level', 'product', 'options', '[]'::jsonb))$$,
          '22023', 'Seçim alanında 1-100 seçenek olmalı (her biri en fazla 60 karakter).', 'seçeneksiz seçim alanı ret');

-- ---------------------------------------------------------------------------
-- Ürün kartları, ek alan doğrulaması, takip türü
-- ---------------------------------------------------------------------------
select set_config('t.a52', public.stock_save_product(jsonb_build_object('category_id', current_setting('t.cat_tel'),
         'brand', 'Samsung', 'model', 'A52', 'attrs', jsonb_build_object(current_setting('t.f_gar'), '24'))) ->> 'id', true);
select is((select attrs from public.stock_products where id = current_setting('t.a52')::uuid),
          jsonb_build_object(current_setting('t.f_gar'), 24), 'sayı alanı sayıya çevrilir');
select set_config('t.ip14', public.stock_save_product(jsonb_build_object('category_id', current_setting('t.cat_tel'),
         'brand', 'Apple', 'model', 'iPhone 14')) ->> 'id', true);
select set_config('t.saat', public.stock_save_product(jsonb_build_object('category_id', current_setting('t.cat_saat'),
         'brand', 'Kurgu', 'model', 'Saat X')) ->> 'id', true);
select set_config('t.kilif', public.stock_save_product(jsonb_build_object('category_id', current_setting('t.cat_aks'),
         'brand', 'Kurgu', 'model', 'Kılıf')) ->> 'id', true);
select throws_ok($$select public.stock_save_product(jsonb_build_object('category_id', current_setting('t.cat_tel'), 'brand', ' SAMSUNG ', 'model', 'a52'))$$,
          '23505', 'Bu marka ve model bu kategoride zaten var.', 'kategori + marka + model benzersiz');
select throws_ok($$select public.stock_save_product(jsonb_build_object('category_id', current_setting('t.cat_tel'), 'brand', 'Xiaomi', 'model', 'Note',
                   'attrs', '{"f_yokyokyok1": "x"}'::jsonb))$$,
          '22023', 'Tanımsız ek alan: f_yokyokyok1.', 'tanımsız ek alan ret');
select throws_ok($$select public.stock_save_product(jsonb_build_object('category_id', current_setting('t.cat_tel'), 'brand', 'Xiaomi', 'model', 'Note',
                   'attrs', jsonb_build_object(current_setting('t.f_gar'), 'iki yıl')))$$,
          '22023', '"Garanti" alanı sayı olmalı.', 'sayı alanına metin ret');
select throws_ok($$select public.stock_save_product(jsonb_build_object('category_id', current_setting('t.cat_tel'), 'brand', 'Xiaomi', 'model', 'Note',
                   'attrs', jsonb_build_object(current_setting('t.f_tarih'), '2026-02-30')))$$,
          '22023', '"Çıkış tarihi" alanı tarih olmalı (YYYY-AA-GG).', 'geçersiz tarih ret');
select throws_ok($$select public.stock_save_product(jsonb_build_object('category_id', current_setting('t.cat_tel'), 'brand', 'Xiaomi', 'model', 'Note',
                   'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Siyah')))$$,
          '22023', 'Tanımsız ek alan: ' || current_setting('t.f_renk') || '.', 'cihaz seviyesi alan karta girilmez');
select throws_ok($$select public.stock_save_category(jsonb_build_object('id', current_setting('t.cat_tel'), 'name', 'Telefon', 'tracking', 'serial'))$$,
          '22023', 'Kategoride ürün varken takip türü değişmez.', 'ürün varken takip türü değişmez');
select is(public.stock_save_category(jsonb_build_object('id', current_setting('t.cat_tab'), 'name', 'Tablet', 'tracking', 'serial')) ->> 'tracking',
          'serial', 'ürünsüz kategoride takip türü değişir');

select set_config('t.sup', public.stock_save_party('{"kind":"firm","name":"Kurgu Toptan","phone":"0532 777 00 10"}') ->> 'id', true);
select set_config('t.buy', public.stock_save_party('{"kind":"firm","name":"Kurgu Bayi"}') ->> 'id', true);
select is((select phone from public.stock_parties where id = current_setting('t.sup')::uuid), '05327770010', 'cari telefonu normalize edilir');
select throws_ok($$select public.stock_save_party('{"kind":"person","name":"Kurgu Kişi","phone":"123"}')$$,
          '22023', 'Telefon numarası geçersiz.', 'geçersiz cari telefonu ret');

-- ---------------------------------------------------------------------------
-- Alışlar
-- ---------------------------------------------------------------------------
select set_config('t.p1', public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(
    jsonb_build_object('product_id', current_setting('t.a52'), 'serial', current_setting('t.i1'), 'unit_cost', 10000,
                       'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Siyah')),
    jsonb_build_object('product_id', current_setting('t.ip14'), 'serial', current_setting('t.i2'), 'serial2', current_setting('t.i6'),
                       'unit_cost', '20000', 'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Beyaz')),
    jsonb_build_object('product_id', current_setting('t.kilif'), 'qty', 10, 'unit_cost', 50))) ->> 'id', true);
select is((select total from public.stock_purchases where id = current_setting('t.p1')::uuid), 30500.00::numeric, 'alış toplamı satırlardan');
select is((select count(*)::int from public.stock_units where status = 'in_stock'), 2, 'iki cihaz stokta');
select is((select qty_on_hand || '|' || avg_cost from public.stock_products where id = current_setting('t.kilif')::uuid), '10|50.00',
          'adetli ürün adedi ve ortalaması');
select is((select count(*)::int from public.stock_movements where ref_id = current_setting('t.p1')::uuid and kind = 'purchase'), 3,
          'her satır için hareket yazılır');

select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a52'), 'serial', current_setting('t.bad'), 'unit_cost', 1,
                                       'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Siyah'))))$$,
          '22023', 'Satır 1: IMEI 15 haneli ve geçerli olmalı.', 'Luhn hatalı IMEI ile alış ret');
select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a52'), 'serial', '1234567890', 'unit_cost', 1,
                                       'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Siyah'))))$$,
          '22023', 'Satır 1: IMEI 15 haneli ve geçerli olmalı.', '15 haneden kısa IMEI ret');
select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a52'), 'serial', current_setting('t.i1'), 'unit_cost', 1,
                                       'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Siyah'))))$$,
          '22023', 'Satır 1: ' || current_setting('t.i1') || ' zaten stokta. Stoktaki cihaz yeniden alınamaz.', 'stoktaki cihaz ikinci kez alınamaz');
select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.ip14'), 'serial', current_setting('t.i6'), 'unit_cost', 1,
                                       'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Siyah'))))$$,
          '22023', 'Satır 1: ' || current_setting('t.i6') || ' zaten stokta. Stoktaki cihaz yeniden alınamaz.', 'ikinci IMEI ile kayıtlı cihaz da bulunur');
select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a52'), 'serial', current_setting('t.i5'), 'serial2', current_setting('t.i1'),
                                       'unit_cost', 1, 'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Siyah'))))$$,
          '23505', 'Satır 1: ikinci IMEI başka bir cihazda kayıtlı.', 'serial2 başka cihazın serial''i olamaz (çapraz benzersiz)');
select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(
    jsonb_build_object('product_id', current_setting('t.a52'), 'serial', current_setting('t.i5'), 'unit_cost', 1, 'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Siyah')),
    jsonb_build_object('product_id', current_setting('t.a52'), 'serial', current_setting('t.i5'), 'unit_cost', 1, 'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Siyah'))))$$,
          '22023', 'Satır 2: aynı IMEI ya da seri bu alışta iki kez girildi.', 'aynı IMEI bir alışta iki kez ret');
select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a52'), 'serial', current_setting('t.i5'), 'unit_cost', 1)))$$,
          '22023', '"Renk" alanı zorunlu.', 'zorunlu cihaz alanı eksikse ret');
select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a52'), 'serial', current_setting('t.i5'), 'unit_cost', 1,
                                       'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Mor'))))$$,
          '22023', '"Renk" alanı için geçersiz seçim.', 'seçim dışı değer ret');
select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a52'), 'serial', current_setting('t.i5'), 'unit_cost', -5,
                                       'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Siyah'))))$$,
          '22023', 'Satır 1: Alış fiyatı geçersiz.', 'negatif tutar ret');
select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'havale'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.kilif'), 'qty', 1, 'unit_cost', 1)))$$,
          '22023', 'Ödeme şeklini seçin (nakit ya da kart).', 'alışta havale yok');
select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash',
                     'purchased_on', (public.tr_today() + 1)::text),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.kilif'), 'qty', 1, 'unit_cost', 1)))$$,
          '22023', 'Alış tarihi ileri bir gün olamaz.', 'ileri tarihli alış ret');
select is((select count(*)::int from public.stock_purchases), 1, 'reddedilen alışlar iz bırakmaz');

-- Müşteri hattından alış (müşteri kaydına dokunmaz)
select set_config('t.p2', public.stock_create_purchase(
  jsonb_build_object('source', 'line', 'customer_id', '40000000-0000-4000-8000-0000000000d1', 'payment_method', 'cash',
                     'operator', 'vf', 'installment_total', 85000, 'installment_months', 12),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a52'), 'serial', current_setting('t.i3'), 'unit_cost', 50000,
                                       'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Siyah')))) ->> 'id', true);
select is((select customer_name || '|' || customer_phone || '|' || operator || '|' || installment_total || '|' || installment_months || '|' || total
           from public.stock_purchases where id = current_setting('t.p2')::uuid),
          'Kurgu Hat Bir|05327770001|VF|85000.00|12|50000.00', 'hat alışı: müşteri kopyası, operatör, taksit bilgisi; toplam verilen nakit');
select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'line', 'customer_id', '40000000-0000-4000-8000-0000000000d1', 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.kilif'), 'qty', 1, 'unit_cost', 1)))$$,
          '22023', 'Satır 1: müşteri hattından yalnız IMEI ya da seri takipli cihaz alınır.', 'hattan adetli ürün alınmaz');
select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'line', 'customer_id', '40000000-0000-4000-8000-0000000000d9', 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a52'), 'serial', current_setting('t.i5'), 'unit_cost', 1)))$$,
          '22023', 'Müşteri seçin.', 'olmayan müşteriyle hat alışı ret');

-- Adetli ikinci alış: ağırlıklı ortalama
select set_config('t.p3', public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'card'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.kilif'), 'qty', '10', 'unit_cost', '70'))) ->> 'id', true);
select is((select qty_on_hand || '|' || avg_cost from public.stock_products where id = current_setting('t.kilif')::uuid), '20|60.00',
          'avg_cost ağırlıklı ortalama (10x50 + 10x70)');

-- Seri takipli saat; sonra kategori pasif
select set_config('t.psaat', public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.saat'), 'serial', ' sn kurgu-001 ', 'unit_cost', 3000))) ->> 'id', true);
select is((select serial from public.stock_units where product_id = current_setting('t.saat')::uuid), 'SNKURGU-001',
          'seri numarası boşluksuz, büyük harf saklanır');
select lives_ok($$select public.stock_save_category(jsonb_build_object('id', current_setting('t.cat_saat'), 'name', 'Saat', 'tracking', 'serial', 'is_active', false))$$,
          'kategori pasife alınır');
select throws_ok($$select public.stock_save_product(jsonb_build_object('category_id', current_setting('t.cat_saat'), 'brand', 'Kurgu', 'model', 'Saat Y'))$$,
          '22023', '"Saat" kategorisi pasif. Pasif kategoriye ürün eklenmez.', 'pasif kategoriye ürün eklenmez');
select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.saat'), 'serial', 'SN-KURGU-002', 'unit_cost', 1)))$$,
          '22023', 'Satır 1: "Saat" kategorisi pasif, alış yapılamaz.', 'pasif kategoride alış yapılmaz');
select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.ip14'), 'serial', 'SN-KURGU-001', 'unit_cost', 1)))$$,
          '22023', 'Satır 1: IMEI 15 haneli ve geçerli olmalı.', 'IMEI kategorisinde serbest seri ret');

-- ---------------------------------------------------------------------------
-- Satışlar
-- ---------------------------------------------------------------------------
select set_config('t.s1', public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'retail', 'retail_name', 'Kurgu Perakende', 'retail_phone', '0532 777 00 20', 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('serial', current_setting('t.i1'), 'unit_price', 15000),
                    jsonb_build_object('product_id', current_setting('t.kilif'), 'qty', 5, 'unit_price', 100))) ->> 'id', true);
select is((select string_agg(unit_cost::text, ',' order by position) from public.stock_sale_lines where sale_id = current_setting('t.s1')::uuid),
          '10000.00,60.00', 'satışta maliyet kopyalanır (cihaz maliyeti, adetlide o anki ortalama)');
select is((select total || '|' || retail_phone from public.stock_sales where id = current_setting('t.s1')::uuid), '15500.00|05327770020',
          'satış toplamı, perakende telefonu normalize');
select is((select status from public.stock_units where serial = current_setting('t.i1')), 'sold', 'satılan cihaz sold');
select is((select qty_on_hand from public.stock_products where id = current_setting('t.kilif')::uuid), 15, 'adet düşer');
select throws_ok($$select public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'retail', 'retail_name', 'Kurgu Perakende', 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('serial', current_setting('t.i1'), 'unit_price', 15000)))$$,
          '22023', 'Satır 1: ' || current_setting('t.i1') || ' stokta değil.', 'stokta olmayan cihaz satılamaz');
select throws_ok($$select public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'retail', 'retail_name', 'Kurgu Perakende', 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('serial', current_setting('t.i5'), 'unit_price', 15000)))$$,
          '22023', 'Satır 1: cihaz bulunamadı.', 'kayıtsız IMEI satılamaz');
select throws_ok($$select public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'retail', 'retail_name', 'Kurgu Perakende', 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.kilif'), 'qty', 16, 'unit_price', 100)))$$,
          '22023', 'Satır 1: stokta yeterli adet yok (en fazla 15).', 'adet eksiye düşmez');
select throws_ok($$select public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'retail', 'retail_name', 'Kurgu Perakende', 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('serial', current_setting('t.i2'), 'unit_price', 0)))$$,
          '22023', 'Satır 1: Satış fiyatı 0''dan büyük olmalı.', 'satış fiyatı 0 olamaz');
select throws_ok($$select public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'retail', 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('serial', current_setting('t.i2'), 'unit_price', 1)))$$,
          '22023', 'Alıcının adını girin (2-120 karakter).', 'perakendede ad zorunlu');
select is((select qty_on_hand from public.stock_products where id = current_setting('t.kilif')::uuid), 15, 'reddedilen satış adedi değiştirmez');

select set_config('t.s2', public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'customer', 'customer_id', '40000000-0000-4000-8000-0000000000d2', 'payment_method', 'transfer'),
  jsonb_build_array(jsonb_build_object('unit_id', (select id from public.stock_units where serial = current_setting('t.i3')), 'unit_price', 60000))) ->> 'id', true);
select is((select customer_name || '|' || customer_phone from public.stock_sales where id = current_setting('t.s2')::uuid),
          'Kurgu Hat İki|05327770002', 'müşteriye satışta ad/telefon kopyası');
select set_config('t.s3', public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'party', 'party_id', current_setting('t.buy'), 'payment_method', 'card'),
  jsonb_build_array(jsonb_build_object('serial', current_setting('t.i6'), 'unit_price', 25000))) ->> 'id', true);
select is((select unit_cost from public.stock_sale_lines where sale_id = current_setting('t.s3')::uuid), 20000.00::numeric,
          'ikinci IMEI ile satış doğru cihazı bulur');
select set_config('t.s4', public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'retail', 'retail_name', 'Kurgu Saatçi', 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('serial', 'snkurgu-001', 'unit_price', 4000))) ->> 'id', true);
select is((select status from public.stock_units where serial = 'SNKURGU-001'), 'sold', 'pasif kategorideki stok cihazı satılabilir');

-- ---------------------------------------------------------------------------
-- İptaller, yeniden alım
-- ---------------------------------------------------------------------------
select throws_ok($$select public.stock_cancel_purchase(current_setting('t.p1')::uuid, 'Yanlış giriş')$$,
          '22023', 'Bu alıştaki ' || current_setting('t.i1') || ' cihazı satılmış ya da sonra işlem görmüş. Önce sonraki işlemleri iptal edin.',
          'cihazı satılmış alış iptal edilemez');
select throws_ok($$select public.stock_cancel_purchase(current_setting('t.p3')::uuid, 'Yanlış giriş')$$,
          '22023', '"Kurgu Kılıf" ürününde bu alıştan sonra başka işlem var. Önce sonraki işlemleri iptal edin.',
          'adetli üründe sonraki hareket varken alış iptali ret');
select throws_ok($$select public.stock_cancel_sale(current_setting('t.s1')::uuid, '  ')$$,
          '22023', 'İptal gerekçesi girin (3-500 karakter).', 'gerekçesiz iptal ret');

select set_config('t.p8', public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.kilif'), 'qty', 5, 'unit_cost', 80))) ->> 'id', true);
select is((select qty_on_hand || '|' || avg_cost from public.stock_products where id = current_setting('t.kilif')::uuid), '20|65.00',
          'ortalama (15x60 + 5x80)');
select is(public.stock_cancel_sale(current_setting('t.s1')::uuid, 'Müşteri iade etti') ->> 'status', 'cancelled', 'satış iptal edilir');
select is((select status from public.stock_units where serial = current_setting('t.i1')), 'in_stock', 'satış iptali cihazı stoğa döndürür');
select is((select qty_on_hand || '|' || avg_cost from public.stock_products where id = current_setting('t.kilif')::uuid), '25|64.00',
          'satış iptalinde adet kopya maliyetle döner, ortalama ağırlıklı (20x65 + 5x60)');
select is((select cancel_reason || '|' || (cancelled_by = '30000000-0000-4000-8000-0000000000d1')::text from public.stock_sales where id = current_setting('t.s1')::uuid),
          'Müşteri iade etti|true', 'iptal gerekçesi ve iptal eden yazılır');
select throws_ok($$select public.stock_cancel_sale(current_setting('t.s1')::uuid, 'Tekrar')$$,
          '22023', 'Bu satış zaten iptal edilmiş.', 'iptal edilmiş satış ikinci kez iptal edilmez');

-- Satılmış cihazın yeniden alımı aynı satırı kullanır
select set_config('t.u3', (select id::text from public.stock_units where serial = current_setting('t.i3')), true);
select set_config('t.p4', public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a52'), 'serial', current_setting('t.i3'), 'unit_cost', 40000,
                                       'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Beyaz')))) ->> 'id', true);
select is((select count(*)::int || '|' || max(id::text) || '|' || max(status) || '|' || max(cost) from public.stock_units where serial = current_setting('t.i3')),
          '1|' || current_setting('t.u3') || '|in_stock|40000.00', 'yeniden alım aynı cihaz satırını stoğa döndürür');
select throws_ok($$select public.stock_cancel_sale(current_setting('t.s2')::uuid, 'Deneme iptal')$$,
          '22023', current_setting('t.i3') || ' cihazı bu satıştan sonra işlem görmüş. Önce sonraki işlemleri iptal edin.',
          'yeniden alınmış cihazın eski satışı iptal edilemez');
select is(public.stock_cancel_purchase(current_setting('t.p4')::uuid, 'Yanlış cihaz') ->> 'status', 'cancelled', 'yeniden alım iptal edilir');
select is((select status || '|' || cost || '|' || last_purchase_id::text || '|' || (attrs ->> current_setting('t.f_renk'))
           from public.stock_units where id = current_setting('t.u3')::uuid),
          'sold|50000.00|' || current_setting('t.p2') || '|Siyah', 'alış iptali cihazı önceki durumuna döndürür');
select is((select count(*)::int from public.stock_movements where unit_id = current_setting('t.u3')::uuid), 4,
          'cihaz zinciri: alış, satış, yeniden alış, alış iptali');

-- Yeni cihazı oluşturan alışın iptali: void; sonra hattan yeniden alım aynı satır
select set_config('t.p6', public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'card'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a52'), 'serial', current_setting('t.i4'), 'unit_cost', 9000,
                                       'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Siyah')))) ->> 'id', true);
select lives_ok($$select public.stock_cancel_purchase(current_setting('t.p6')::uuid, 'Fatura hatalı')$$, 'yeni cihazlı alış iptal edilir');
select is((select status from public.stock_units where serial = current_setting('t.i4')), 'void', 'iptal edilen ilk alışın cihazı void');
select set_config('t.p7', public.stock_create_purchase(
  jsonb_build_object('source', 'line', 'customer_id', '40000000-0000-4000-8000-0000000000d3', 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a52'), 'serial', current_setting('t.i4'), 'unit_cost', 8000,
                                       'attrs', jsonb_build_object(current_setting('t.f_renk'), 'Siyah')))) ->> 'id', true);
select is((select count(*)::int || '|' || max(status) from public.stock_units where serial = current_setting('t.i4')), '1|in_stock',
          'void cihaz yeniden alınabilir (aynı satır)');
select set_config('t.s5', public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'party', 'party_id', current_setting('t.buy'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.kilif'), 'qty', 4, 'unit_price', 90))) ->> 'id', true);
select set_config('t.s6', public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'customer', 'customer_id', '40000000-0000-4000-8000-0000000000d3', 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('serial', current_setting('t.i4'), 'unit_price', 9500))) ->> 'id', true);
select is((public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'retail', 'retail_name', 'Kurgu Zarar', 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('serial', current_setting('t.i1'), 'unit_price', 9000))) ->> 'profit')::numeric, -1000::numeric,
          'maliyetin altında satış serbest (kâr eksi)');
select set_config('t.s7', (select id::text from public.stock_sales where retail_name = 'Kurgu Zarar'), true);
select lives_ok($$select public.stock_cancel_sale(current_setting('t.s7')::uuid, 'Vazgeçti')$$, 'zararına satış iptal edilir');
reset role;

-- ---------------------------------------------------------------------------
-- Hareket tablosu yalnız ekleme (postgres bile değiştiremez)
-- ---------------------------------------------------------------------------
select throws_ok($$update public.stock_movements set qty_delta = 99$$,
          '42501', 'Stok hareketleri değiştirilemez ve silinemez.', 'hareket güncellenemez (tetikleyici)');
select throws_ok($$delete from public.stock_movements$$,
          '42501', 'Stok hareketleri değiştirilemez ve silinemez.', 'hareket silinemez (tetikleyici)');
select throws_ok($$truncate public.stock_movements cascade$$,
          '42501', 'Stok hareketleri değiştirilemez ve silinemez.', 'hareket tablosu boşaltılamaz');

-- ---------------------------------------------------------------------------
-- Müşteri kaydına dokunulmadı; audit_log'a yazılmadı; view_team çalışanın görünümü değişmedi
-- ---------------------------------------------------------------------------
select is((select string_agg(row(id, pipeline_stage, call_status, assigned_to, updated_at, attempts_in_round, last_outcome, next_call_at)::text, ';' order by id)
           from public.customers where tenant_id = '10000000-0000-4000-8000-0000000000d1'),
          current_setting('t.cust_before'), 'müşterilerin aşama, durum, atama alanları değişmedi');
select is((select count(*)::text from public.pipeline_events
           where customer_id in ('40000000-0000-4000-8000-0000000000d1', '40000000-0000-4000-8000-0000000000d2', '40000000-0000-4000-8000-0000000000d3')),
          current_setting('t.pe_before'), 'pipeline_events yazılmadı');
select is((select count(*)::text from public.audit_log where tenant_id = '10000000-0000-4000-8000-0000000000d1'),
          current_setting('t.audit_before'), 'stok işlemleri audit_log''a yazılmaz');
select is((select count(*)::int from public.customers where tenant_id = '10000000-0000-4000-8000-0000000000d1'), 3, 'stok işlemi müşteri kaydı oluşturmaz');

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000d2","role":"authenticated"}', true);
set local role authenticated;
select is(pg_temp.team_view(), current_setting('t.team_before'), 'view_team + view_reports çalışan: rapor ve Yönetim çıktıları stok işlemlerinden etkilenmez');
select ok(pg_temp.team_view() like '|rr:{%' and position(current_setting('t.i1') in pg_temp.team_view()) = 0
          and position('Kurgu Toptan' in pg_temp.team_view()) = 0,
          'çalışan raporu açabiliyor ve içinde stok verisi yok');
-- Tüm izinleri ve bayrakları açık çalışan
select is(pg_temp.stock_not_denied(), '', 'tüm izinleri açık çalışan hiçbir stok RPC''sini çalıştıramaz (42501)');
select is(pg_temp.stock_visible(), 0, 'tüm izinleri açık çalışan hiçbir stok tablosunu okuyamaz');
select throws_ok($$select public.stock_summary()$$, '42501', 'Stok bölümü yalnız yöneticiye açık.', 'çalışana açık hata metni');
select throws_ok($$select public.stock_customer_history('40000000-0000-4000-8000-0000000000d1')$$, '42501', 'Stok bölümü yalnız yöneticiye açık.',
          'çalışan müşteri kartı stok sorgusunu çalıştıramaz');
reset role;

-- Kilitli yönetici
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000d3","role":"authenticated"}', true);
set local role authenticated;
select is(pg_temp.stock_not_denied(), '', 'kilitli yönetici hiçbir stok RPC''sini çalıştıramaz');
select is(pg_temp.stock_visible(), 0, 'kilitli yönetici stok tablosu okuyamaz');
reset role;

-- Pasif yönetici
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000d4","role":"authenticated"}', true);
set local role authenticated;
select is(pg_temp.stock_not_denied(), '', 'pasif yönetici hiçbir stok RPC''sini çalıştıramaz');
select is(pg_temp.stock_visible(), 0, 'pasif yönetici stok tablosu okuyamaz');
reset role;

-- Başka kiracının yöneticisi
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000d5","role":"authenticated"}', true);
set local role authenticated;
select is(pg_temp.stock_visible(), 0, 'başka kiracı stok verisini görmez');
select throws_ok($$select public.stock_unit_history(current_setting('t.u3')::uuid)$$, '22023', 'Cihaz bulunamadı.', 'başka kiracının cihaz geçmişi açılmaz');
select throws_ok($$select public.stock_cancel_sale(current_setting('t.s2')::uuid, 'Kötü niyet')$$, '22023', 'Satış bulunamadı.', 'başka kiracının satışı iptal edilemez');
select throws_ok($$select public.stock_purchase_detail(current_setting('t.p1')::uuid)$$, '22023', 'Alış bulunamadı.', 'başka kiracının alış ayrıntısı açılmaz');
select is(public.stock_search(current_setting('t.i1')) -> 'units', '[]'::jsonb, 'başka kiracının cihazı aramada çıkmaz');
select is(public.stock_customer_history('40000000-0000-4000-8000-0000000000d1'), '{"sales": [], "purchases": []}'::jsonb, 'başka kiracının müşteri geçmişi boş');
select throws_ok($$select public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'retail', 'retail_name', 'Kurgu Kötü', 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('unit_id', current_setting('t.u3'), 'unit_price', 1)))$$,
          '22023', 'Satır 1: cihaz bulunamadı.', 'başka kiracının cihazı satılamaz');
select is(public.stock_summary() ->> 'units_in_stock', '0', 'başka kiracının özeti kendi verisi (boş)');
reset role;

-- ---------------------------------------------------------------------------
-- Yönetici okuma RPC'leri: özet, liste, arama, geçmiş, rapor
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
select ok(pg_temp.stock_visible() > 0, 'yönetici stok tablolarını okur');
select is(public.stock_summary(),
          jsonb_build_object('units_in_stock', 1, 'qty_in_stock', 21, 'stock_value', 11344.00, 'month_sale_total', 98860.00, 'month_profit', 17604.00),
          'özet: stoktaki cihaz, stok değeri, bu ay satış ve kâr');
select is((select (r ->> 'total') || '|' || jsonb_array_length(r -> 'items') from (select public.stock_list_stock() r) x), '2|2',
          'stok listesi: cihaz + adetli ürün');
select is(public.stock_list_stock(current_setting('t.cat_aks')::uuid) -> 'items' -> 0 ->> 'qty', '21', 'stok listesi kategori süzgeci');
select is((select (r ->> 'total') || '|' || jsonb_array_length(r -> 'items') from (select public.stock_list_transactions(null, null, null, null, 3, 0) r) x),
          '15|3', 'işlem listesi: alış + satış birleşik, sayfalı');
select is(public.stock_list_transactions('sale', null, null, 'cancelled') ->> 'total', '2', 'işlem listesi tür ve durum süzgeci');
select is(public.stock_search('samsung a52') -> 'units' -> 0 ->> 'brand', 'Samsung', 'aramada marka + model (küçük harf)');
select is(jsonb_array_length(public.stock_search(right(current_setting('t.i3'), 6)) -> 'units'), 1, 'IMEI parçasıyla arama');
select is(public.stock_search('KURGU HAT') -> 'purchases' -> 0 ->> 'customer_name', 'Kurgu Hat Bir', 'aramada hat alışı müşteri kopyası');
select is(public.stock_search('7770020') -> 'sales' -> 0 ->> 'name', 'Kurgu Perakende', 'aramada perakende telefonu');
select is(public.stock_search('kurgu hat iki') -> 'customers' -> 0 ->> 'phone', '05327770002', 'aramada Ringo müşterisi (Türkçe katlama)');
select is(public.stock_search('toptan') -> 'parties' -> 0 ->> 'name', 'Kurgu Toptan', 'aramada cari adı');
select throws_ok($$select public.stock_search(' a ')$$, '22023', 'Aramak için en az 2 karakter girin.', 'tek karakterlik arama ret');
select is((select string_agg(e ->> 'kind', ',' order by (e ->> 'seq')::bigint) from jsonb_array_elements(public.stock_unit_history(current_setting('t.u3')::uuid) -> 'events') e),
          'purchase,sale,purchase,purchase_cancel', 'cihaz geçmişi zaman çizelgesi');
select is(public.stock_unit_history(current_setting('t.u3')::uuid) -> 'events' -> 1 ->> 'profit', '10000.00', 'geçmişte satış kârı');
select is((select (r -> 'purchases' -> 0 -> 'units' -> 0 ->> 'sold_to') || '|' || jsonb_array_length(r -> 'purchases')
           from (select public.stock_customer_history('40000000-0000-4000-8000-0000000000d1') r) x),
          'Kurgu Hat İki|1', 'müşteri geçmişi: hattından gelen cihaz ve kime satıldığı');
select is(jsonb_array_length(public.stock_customer_history('40000000-0000-4000-8000-0000000000d2') -> 'sales'), 1, 'müşteri geçmişi: ona satılanlar');
select is((select jsonb_array_length(r -> 'purchases') || '|' || jsonb_array_length(r -> 'sales')
           from (select public.stock_party_history(current_setting('t.sup')::uuid) r) x), '6|0', 'cari geçmişi');
select is(public.stock_purchase_detail(current_setting('t.p1')::uuid) -> 'lines' -> 1 ->> 'serial2', current_setting('t.i6'), 'alış ayrıntısı satırları');
select is((select (r ->> 'cost_total') || '|' || (r ->> 'profit') from (select public.stock_sale_detail(current_setting('t.s3')::uuid) r) x),
          '20000.00|5000.00', 'satış ayrıntısı maliyet ve kâr');

select is((select jsonb_build_object('p', r -> 'purchase_total', 's', r -> 'sale_total', 'c', r -> 'cost_total', 'k', r -> 'profit')
           from (select public.stock_report(public.tr_today(), public.tr_today()) r) x),
          '{"p": 92600.00, "s": 98860.00, "c": 81256.00, "k": 17604.00}'::jsonb, 'rapor toplamları (yalnız active)');
select is(public.stock_report(public.tr_today(), public.tr_today()) -> 'by_source',
          '[{"source": "line", "purchase_total": 58000.00, "sale_total": 69500.00, "cost_total": 58000.00, "profit": 11500.00},
            {"source": "supplier", "purchase_total": 34600.00, "sale_total": 29360.00, "cost_total": 23256.00, "profit": 6104.00}]'::jsonb,
          'rapor kaynak kırılımı (hat/tedarikçi)');
select is((select string_agg((e ->> 'category') || ':' || (e ->> 'qty') || ':' || (e ->> 'profit'), ',' order by e ->> 'category')
           from jsonb_array_elements(public.stock_report(public.tr_today(), public.tr_today()) -> 'by_category') e),
          'Aksesuar:4:104.00,Saat:1:1000.00,Telefon:3:16500.00', 'rapor kategori kırılımı');
select is(jsonb_array_length(public.stock_report(public.tr_today(), public.tr_today()) -> 'lines'), 5, 'rapor satış satırları (iptaller hariç)');
select is(public.stock_report('2020-01-01', '2020-01-31') ->> 'sale_total', '0', 'dönem dışı satış sayılmaz');
select throws_ok($$select public.stock_report(public.tr_today(), public.tr_today() - 1)$$, '22023', 'Dönem geçersiz.', 'ters dönem ret');
select throws_ok($$update public.stock_movements set qty_delta = 99$$, '42501', null, 'yönetici hareket tablosunu güncelleyemez');

-- ---------------------------------------------------------------------------
-- Müşteri silme akışları: stoğa bağlı müşteride başarılı, kopya kalır
-- ---------------------------------------------------------------------------
select lives_ok($$select public.delete_customer('40000000-0000-4000-8000-0000000000d1', 'Kurgu silme')$$, 'delete_customer stoğa bağlı müşteride başarılı');
reset role;
select is((select coalesce(customer_id::text, '-') || '|' || customer_name || '|' || customer_phone from public.stock_purchases where id = current_setting('t.p2')::uuid),
          '-|Kurgu Hat Bir|05327770001', 'silinen müşterinin alıştaki bağı boşalır, ad/telefon kopyası kalır');
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
select is(public.delete_customers(array['40000000-0000-4000-8000-0000000000d2']::uuid[]), 1, 'toplu silme stoğa bağlı müşteride başarılı');
reset role;
select is((select coalesce(customer_id::text, '-') || '|' || customer_name || '|' || customer_phone from public.stock_sales where id = current_setting('t.s2')::uuid),
          '-|Kurgu Hat İki|05327770002', 'toplu silmede satıştaki kopya kalır');
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
select is(public.delete_all_customers(1), 1, 'tümünü sil stoğa bağlı müşteride başarılı');
reset role;
select is((select count(*)::int from public.stock_purchases where customer_id is not null)
          + (select count(*)::int from public.stock_sales where customer_id is not null), 0, 'tüm müşteri bağları boşaldı');
select is((select customer_name from public.stock_purchases where id = current_setting('t.p7')::uuid) || '|'
          || (select customer_name from public.stock_sales where id = current_setting('t.s6')::uuid),
          'Kurgu Alıcı Üç|Kurgu Alıcı Üç', 'tümünü silde alış ve satış kopyası kalır');
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
select is(public.stock_search('alıcı üç') -> 'sales' -> 0 ->> 'name', 'Kurgu Alıcı Üç', 'silinen müşteri kopya alanlardan aranır');
select is(public.stock_report(public.tr_today(), public.tr_today()) ->> 'profit', '17604.00', 'müşteri silinince rapor değişmez');
reset role;

select * from finish();
rollback;
