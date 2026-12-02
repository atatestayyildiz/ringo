-- Stok düzeltme (migration 20261203000600): adetli alış iptali iptal edilmiş hareketleri saymaz, avg_cost yeniden
-- hesaplanır; aşan toplam 22023; stok sequence'leri kapalı.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000f1', 'authenticated', 'authenticated', 'sd-mgr@test.test');
insert into public.tenants (id, name) values ('10000000-0000-4000-8000-0000000000f1', 'Test Kiracı Stok Düzeltme');
insert into public.members (id, tenant_id, user_id, full_name, role, is_active, permissions) values
  ('30000000-0000-4000-8000-0000000000f1', '10000000-0000-4000-8000-0000000000f1', '20000000-0000-4000-8000-0000000000f1', 'Yönetici Düzeltme', 'manager', true, '{}');

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true);
set local role authenticated;
select set_config('t.cat', public.stock_save_category('{"name":"Aksesuar","tracking":"qty"}') ->> 'id', true);
select set_config('t.a', public.stock_save_product(jsonb_build_object('category_id', current_setting('t.cat'), 'brand', 'Kurgu', 'model', 'Kılıf')) ->> 'id', true);
select set_config('t.b', public.stock_save_product(jsonb_build_object('category_id', current_setting('t.cat'), 'brand', 'Kurgu', 'model', 'Kablo')) ->> 'id', true);
select set_config('t.sup', public.stock_save_party('{"kind":"firm","name":"Kurgu Tedarik Düzeltme"}') ->> 'id', true);

-- Senaryo 1: P1(10x100), P2(10x200), S1(5 satış), S1 iptal, P2 iptal
select set_config('t.p1', public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a'), 'qty', 10, 'unit_cost', 100))) ->> 'id', true);
select set_config('t.p2', public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a'), 'qty', 10, 'unit_cost', 200))) ->> 'id', true);
select set_config('t.s1', public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'retail', 'retail_name', 'Kurgu Alıcı', 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a'), 'qty', 5, 'unit_price', 300))) ->> 'id', true);

select throws_ok($$select public.stock_cancel_purchase(current_setting('t.p2')::uuid, 'Yanlış giriş')$$, '22023',
  '"Kurgu Kılıf" ürününde bu alıştan sonra başka işlem var. Önce sonraki işlemleri iptal edin.',
  'aktif satış varken alış iptali reddedilir');
select lives_ok($$select public.stock_cancel_sale(current_setting('t.s1')::uuid, 'Yanlış satış')$$, 'satış iptal edilir');
select lives_ok($$select public.stock_cancel_purchase(current_setting('t.p2')::uuid, 'Yanlış giriş')$$,
  'iptal edilmiş satıştan sonra alış iptali başarılı');
select is((select qty_on_hand from public.stock_products where id = current_setting('t.a')::uuid), 10, 'adet doğru');
select is((select avg_cost from public.stock_products where id = current_setting('t.a')::uuid), 100.00::numeric, 'ortalama maliyet doğru');

-- Aktif sonraki alış da engeller
select set_config('t.p3', public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a'), 'qty', 4, 'unit_cost', 200))) ->> 'id', true);
select throws_ok($$select public.stock_cancel_purchase(current_setting('t.p1')::uuid, 'Yanlış giriş')$$, '22023',
  '"Kurgu Kılıf" ürününde bu alıştan sonra başka işlem var. Önce sonraki işlemleri iptal edin.',
  'aktif sonraki alış varken iptal reddedilir');

-- Senaryo 2: aşan toplam
select throws_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a'), 'qty', 100000, 'unit_cost', 9999999.99),
                    jsonb_build_object('product_id', current_setting('t.b'), 'qty', 100000, 'unit_cost', 9999999.99)))$$,
  '22023', 'Toplam tutar çok büyük.', 'aşan alış toplamı 22023');
select lives_ok($$select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.b'), 'qty', 100000, 'unit_cost', 1)))$$, 'stok girişi');
select throws_ok($$select public.stock_create_sale(
  jsonb_build_object('buyer_kind', 'retail', 'retail_name', 'Kurgu Alıcı', 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.a'), 'qty', 14, 'unit_price', 9999999.99),
                    jsonb_build_object('product_id', current_setting('t.b'), 'qty', 100000, 'unit_price', 9999999.99)))$$,
  '22023', 'Toplam tutar çok büyük.', 'aşan satış toplamı 22023');
reset role;

-- Senaryo 3: sequence yetkisi
select is((select count(*)::int from pg_class c where c.relkind = 'S' and c.relnamespace = 'public'::regnamespace
           and c.relname like 'stock\_%'), 1, 'stok sequence sayısı beklenen');
select ok(not has_sequence_privilege('anon', 'public.stock_movements_id_seq', 'USAGE')
          and not has_sequence_privilege('anon', 'public.stock_movements_id_seq', 'SELECT')
          and not has_sequence_privilege('anon', 'public.stock_movements_id_seq', 'UPDATE'), 'anon sequence yetkisi yok');
select ok(not has_sequence_privilege('authenticated', 'public.stock_movements_id_seq', 'USAGE')
          and not has_sequence_privilege('authenticated', 'public.stock_movements_id_seq', 'SELECT')
          and not has_sequence_privilege('authenticated', 'public.stock_movements_id_seq', 'UPDATE'), 'authenticated sequence yetkisi yok');
select ok(not has_function_privilege('authenticated', 'public._stock_sum(numeric, numeric)', 'EXECUTE'), '_stock_sum kapalı');

select * from finish();
rollback;
