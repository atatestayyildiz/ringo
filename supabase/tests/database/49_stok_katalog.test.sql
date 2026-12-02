-- Stok katalog (migration 20261203000700): _stock_seed_catalog doğrulanmış kalemleri ekler, eksik kategoriyi ve
-- mevcut kartı atlar, tekrar çağrıda eklemez; stock_delete_product kullanılmamış kartı siler.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000a1', 'authenticated', 'authenticated', 'sk-mgr@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000a2', 'authenticated', 'authenticated', 'sk-agent@test.test');
insert into public.tenants (id, name) values
  ('10000000-0000-4000-8000-0000000000a1', 'Test Kiracı Katalog'),
  ('10000000-0000-4000-8000-0000000000a2', 'Test Kiracı Katalog İki');
insert into public.members (id, tenant_id, user_id, full_name, role, is_active, permissions) values
  ('30000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a1', '20000000-0000-4000-8000-0000000000a1', 'Yönetici Katalog', 'manager', true, '{}'),
  ('30000000-0000-4000-8000-0000000000a2', '10000000-0000-4000-8000-0000000000a1', '20000000-0000-4000-8000-0000000000a2', 'Ajan Katalog', 'agent', true, '{}');

-- Saat kategorisi yok; adlar büyük-küçük farklı
insert into public.stock_categories (id, tenant_id, name, tracking, sort) values
  ('40000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a1', 'TELEFON', 'imei', 0),
  ('40000000-0000-4000-8000-0000000000a2', '10000000-0000-4000-8000-0000000000a1', 'tablet', 'imei', 1),
  ('40000000-0000-4000-8000-0000000000a3', '10000000-0000-4000-8000-0000000000a1', 'Aksesuar', 'qty', 3),
  ('40000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000a2', 'Aksesuar', 'qty', 0);
-- Katalogdaki bir kalemle çakışan mevcut kart
insert into public.stock_products (id, tenant_id, category_id, brand, model) values
  ('50000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a1', '40000000-0000-4000-8000-0000000000a1', 'APPLE', 'iphone 15  pro max'),
  ('50000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000a2', '40000000-0000-4000-8000-0000000000b1', 'Kurgu', 'Kılıf');

select set_config('t.n1', public._stock_seed_catalog('10000000-0000-4000-8000-0000000000a1')::text, true);
select ok((select count(*) from public.stock_products
           where tenant_id = '10000000-0000-4000-8000-0000000000a1' and category_id = '40000000-0000-4000-8000-0000000000a1') > 300,
          'Telefon kartı sayısı 300 üstü');
select is((select count(*)::int from public.stock_products where tenant_id = '10000000-0000-4000-8000-0000000000a1'), 504,
          'Telefon + Tablet + Aksesuar (Saat yok) toplamı, çakışan kalem tek');
select is(current_setting('t.n1')::int, 503, 'eklenen sayı döner');
select ok(exists (select 1 from public.stock_products where tenant_id = '10000000-0000-4000-8000-0000000000a1'
                  and brand = 'Samsung' and model = 'Galaxy S24 Ultra' and is_active and attrs = '{}'::jsonb),
          'doğrulanmış örnek kart var, aktif, attrs boş');
select is((select array_agg(id) from public.stock_products where tenant_id = '10000000-0000-4000-8000-0000000000a1'
           and brand_norm = 'apple' and model_norm = 'iphone 15 pro max'),
          array['50000000-0000-4000-8000-0000000000a1'::uuid], 'mevcut kart korunur, kopya eklenmez');
select ok(not exists (select 1 from public.stock_products where tenant_id = '10000000-0000-4000-8000-0000000000a1'
                      and brand = 'Apple' and model = 'iPhone 17e'), 'doğrulanmamış (check) kalem eklenmez');
select is(public._stock_seed_catalog('10000000-0000-4000-8000-0000000000a1'), 0, 'ikinci çağrı eklemez');
select is((select count(*)::int from public.stock_products where tenant_id = '10000000-0000-4000-8000-0000000000a1'), 504,
          'ikinci çağrıdan sonra sayı aynı');
select ok((select count(*) from public.stock_products p join public.stock_categories c on c.id = p.category_id
           where p.tenant_id = '11111111-1111-1111-1111-111111111111' and c.name_norm = 'telefon') > 300
          or not exists (select 1 from public.stock_categories
                         where tenant_id = '11111111-1111-1111-1111-111111111111' and name_norm = 'telefon'),
          'demo kiracıda Telefon kategorisi varsa katalog yüklü');
select ok(not has_function_privilege('authenticated', 'public._stock_seed_catalog(uuid)', 'EXECUTE'),
          '_stock_seed_catalog istemciye kapalı');
select ok(not has_function_privilege('anon', 'public.stock_delete_product(uuid)', 'EXECUTE')
          and has_function_privilege('authenticated', 'public.stock_delete_product(uuid)', 'EXECUTE'),
          'stock_delete_product yalnız authenticated');

-- Silme
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select set_config('t.free', public.stock_save_product(jsonb_build_object(
  'category_id', '40000000-0000-4000-8000-0000000000a3', 'brand', 'Kurgu', 'model', 'Boş Kart')) ->> 'id', true);
select set_config('t.used', public.stock_save_product(jsonb_build_object(
  'category_id', '40000000-0000-4000-8000-0000000000a3', 'brand', 'Kurgu', 'model', 'Alınan Kart')) ->> 'id', true);
select set_config('t.sup', public.stock_save_party('{"kind":"firm","name":"Kurgu Tedarik Katalog"}') ->> 'id', true);
select public.stock_create_purchase(
  jsonb_build_object('source', 'supplier', 'party_id', current_setting('t.sup'), 'payment_method', 'cash'),
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.used'), 'qty', 2, 'unit_cost', 50)));

select lives_ok($$select public.stock_delete_product(current_setting('t.free')::uuid)$$, 'kullanılmamış kart silinir');
select throws_ok($$select public.stock_delete_product(current_setting('t.used')::uuid)$$, '22023',
  'Bu kart alış ya da satışta kullanıldı; silinemez. Pasife alabilirsiniz.', 'alışta kullanılan kart silinmez');
select throws_ok($$select public.stock_delete_product('50000000-0000-4000-8000-0000000000b1')$$, '22023',
  'Stok kartı bulunamadı.', 'başka kiracının kartı bulunamaz');

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
select throws_ok($$select public.stock_delete_product(current_setting('t.used')::uuid)$$, '42501',
  'Stok bölümü yalnız yöneticiye açık.', 'çalışan silemez');
reset role;

select is((select count(*)::int from public.stock_products
           where id in (current_setting('t.free')::uuid, current_setting('t.used')::uuid, '50000000-0000-4000-8000-0000000000b1')),
          2, 'yalnız kullanılmamış kart silindi');

select * from finish();
rollback;
