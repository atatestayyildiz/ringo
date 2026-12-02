-- Stok ek alanları (migration 20261203000500_stok_ek): cari geçmişinde kalem özeti ve listesi, stok listesinde kaynak,
-- işlem listesinde kalem özeti; çalışan çağıramaz, iç yardımcılar kapalı.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000e1', 'authenticated', 'authenticated', 'se-mgr@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000e2', 'authenticated', 'authenticated', 'se-ag@test.test');

insert into public.tenants (id, name) values ('10000000-0000-4000-8000-0000000000e1', 'Test Kiracı Stok Ek');

insert into public.members (id, tenant_id, user_id, full_name, role, is_active, permissions) values
  ('30000000-0000-4000-8000-0000000000e1', '10000000-0000-4000-8000-0000000000e1', '20000000-0000-4000-8000-0000000000e1', 'Yönetici Ek', 'manager', true, '{}'),
  ('30000000-0000-4000-8000-0000000000e2', '10000000-0000-4000-8000-0000000000e1', '20000000-0000-4000-8000-0000000000e2', 'Ajan Ek', 'agent', true,
   '{"view_all_customers": true, "view_reports": true, "view_team": true}');

insert into public.customers (id, tenant_id, full_name, phone) values
  ('40000000-0000-4000-8000-0000000000e1', '10000000-0000-4000-8000-0000000000e1', 'Kurgu Hat Ek', '05327780001');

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

select set_config('t.i1', pg_temp.imei('35100000000001'), true);
select set_config('t.i2', pg_temp.imei('35100000000002'), true);
select set_config('t.i3', pg_temp.imei('35100000000003'), true);

-- Katalog --------------------------------------------------------------------
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace
           and proname in ('_stock_tx_items', '_stock_items_summary')
           and not has_function_privilege('authenticated', oid, 'EXECUTE') and not has_function_privilege('anon', oid, 'EXECUTE')),
          2, 'iç yardımcılar authenticated ve anon için kapalı');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace
           and proname in ('stock_party_history', 'stock_list_stock', 'stock_list_transactions')
           and prosecdef and has_function_privilege('authenticated', oid, 'EXECUTE') and not has_function_privilege('anon', oid, 'EXECUTE')),
          3, 'üç RPC security definer, anon kapalı, authenticated açık');
select is(public._stock_items_summary('[]'::jsonb), null, 'boş kalem listesinde özet null');

-- Veri (yönetici) --------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
select set_config('t.cat_tel', public.stock_save_category('{"name":"Telefon","tracking":"imei"}') ->> 'id', true);
select set_config('t.cat_aks', public.stock_save_category('{"name":"Aksesuar","tracking":"qty"}') ->> 'id', true);
select set_config('t.a52', public.stock_save_product(jsonb_build_object('category_id', current_setting('t.cat_tel'),
         'brand', 'Samsung', 'model', 'A52')) ->> 'id', true);
select set_config('t.ip14', public.stock_save_product(jsonb_build_object('category_id', current_setting('t.cat_tel'),
         'brand', 'Apple', 'model', 'iPhone 14')) ->> 'id', true);
select set_config('t.kilif', public.stock_save_product(jsonb_build_object('category_id', current_setting('t.cat_aks'),
         'brand', 'Kurgu', 'model', 'Kılıf')) ->> 'id', true);
select set_config('t.sup', public.stock_save_party('{"kind":"firm","name":"Kurgu Tedarik"}') ->> 'id', true);

select set_config('t.p1', public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash', 'purchased_on', '2026-01-10'),
  jsonb_build_array(
    jsonb_build_object('product_id', current_setting('t.a52'), 'serial', current_setting('t.i1'), 'unit_cost', 10000),
    jsonb_build_object('product_id', current_setting('t.ip14'), 'serial', current_setting('t.i2'), 'unit_cost', 20000),
    jsonb_build_object('product_id', current_setting('t.kilif'), 'qty', 5, 'unit_cost', 50))) ->> 'id', true);
select set_config('t.p2', public.stock_create_purchase(
  jsonb_build_object('source', 'line', 'customer_id', '40000000-0000-4000-8000-0000000000e1', 'payment_method', 'card',
                     'purchased_on', '2026-01-12'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.ip14'), 'serial', current_setting('t.i3'), 'unit_cost', 15000))) ->> 'id', true);
select set_config('t.s1', public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'party', 'party_id', current_setting('t.sup'), 'payment_method', 'transfer', 'sold_on', '2026-01-15'),
  jsonb_build_array(jsonb_build_object('serial', current_setting('t.i1'), 'unit_price', 12000))) ->> 'id', true);

-- stock_party_history ------------------------------------------------------------
select set_config('t.ph', public.stock_party_history(current_setting('t.sup')::uuid)::text, true);
select is(current_setting('t.ph')::jsonb -> 'purchases' -> 0 ->> 'items_summary', 'Samsung A52, Apple iPhone 14 +1',
          'cari alışı: ilk 2 kalem ve +N');
select is(current_setting('t.ph')::jsonb -> 'purchases' -> 0 -> 'items' -> 0,
          jsonb_build_object('brand', 'Samsung', 'model', 'A52', 'serial', current_setting('t.i1'), 'qty', 1, 'amount', 10000.00),
          'cari alışı kalem: marka, model, seri, tutar');
select is(current_setting('t.ph')::jsonb -> 'purchases' -> 0 -> 'items' -> 2,
          jsonb_build_object('brand', 'Kurgu', 'model', 'Kılıf', 'serial', null, 'qty', 5, 'amount', 250.00),
          'adetli kalem: seri null, tutar = adet x maliyet');
select is((current_setting('t.ph')::jsonb -> 'purchases' -> 0 ->> 'line_count')::int, 3, 'line_count korunur');
select is(current_setting('t.ph')::jsonb -> 'sales' -> 0 ->> 'items_summary', 'Samsung A52', 'cari satışı: tek kalem özeti');
select is(current_setting('t.ph')::jsonb -> 'sales' -> 0 -> 'items',
          jsonb_build_array(jsonb_build_object('brand', 'Samsung', 'model', 'A52', 'serial', current_setting('t.i1'), 'qty', 1, 'amount', 12000.00)),
          'cari satışı kalem tutarı satış fiyatı');

-- stock_list_stock ------------------------------------------------------------------
select set_config('t.ls', public.stock_list_stock()::text, true);
select is((select e ->> 'source' || '|' || (e ->> 'source_name') || '|' || (e ->> 'purchased_on')
           from jsonb_array_elements(current_setting('t.ls')::jsonb -> 'items') e where e ->> 'serial' = current_setting('t.i2')),
          'supplier|Kurgu Tedarik|2026-01-10', 'tedarikçi cihazı: kaynak, cari adı, alış tarihi');
select is((select e ->> 'source' || '|' || (e ->> 'source_name') || '|' || (e ->> 'purchased_on')
           from jsonb_array_elements(current_setting('t.ls')::jsonb -> 'items') e where e ->> 'serial' = current_setting('t.i3')),
          'line|Kurgu Hat Ek|2026-01-12', 'hat cihazı: kaynak, müşteri adı kopyası, alış tarihi');
select is((select (e -> 'source') || (e -> 'source_name')
           from jsonb_array_elements(current_setting('t.ls')::jsonb -> 'items') e where e ->> 'kind' = 'qty'),
          '[null, null]'::jsonb, 'adetli satırda kaynak null');
select is((current_setting('t.ls')::jsonb ->> 'total')::int, 3, 'stok listesi toplamı değişmedi');

-- stock_list_transactions -------------------------------------------------------------
select set_config('t.lt', public.stock_list_transactions()::text, true);
select is((select string_agg(e ->> 'kind' || ':' || (e ->> 'items_summary'), ',' order by e ->> 'date')
           from jsonb_array_elements(current_setting('t.lt')::jsonb -> 'items') e),
          'purchase:Samsung A52, Apple iPhone 14 +1,purchase:Apple iPhone 14,sale:Samsung A52', 'işlem listesinde kalem özeti');
select is(public.stock_list_transactions('sale') -> 'items' -> 0 ->> 'items_summary', 'Samsung A52', 'tür süzgeciyle kalem özeti');
reset role;

-- İptal sonrası özet aynı kalır (kalemler silinmez)
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$select public.stock_cancel_sale(current_setting('t.s1')::uuid, 'Kurgu iptal')$$, 'satış iptali');
select is((select e ->> 'status' || '|' || (e ->> 'items_summary') from jsonb_array_elements(public.stock_list_transactions('sale') -> 'items') e),
          'cancelled|Samsung A52', 'iptal edilen satışta özet korunur');
reset role;

-- Çalışan çağıramaz -----------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000e2","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select public.stock_party_history(current_setting('t.sup')::uuid)$$, '42501', 'Stok bölümü yalnız yöneticiye açık.',
                 'çalışan cari geçmişini çağıramaz');
select throws_ok($$select public.stock_list_stock()$$, '42501', 'Stok bölümü yalnız yöneticiye açık.', 'çalışan stok listesini çağıramaz');
select throws_ok($$select public.stock_list_transactions()$$, '42501', 'Stok bölümü yalnız yöneticiye açık.',
                 'çalışan işlem listesini çağıramaz');
reset role;

select * from finish();
rollback;
