-- Cihaz talebi düzeltmeleri (migration 20261208000200): imei/not korunur, 365 gün sınırı, rakam araması, FK hatası, tek overload.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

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


select set_config('t.i1', pg_temp.imei('35100000000011'), true);
select set_config('t.i2', pg_temp.imei('35100000000012'), true);

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000e2","role":"authenticated"}', true);
set local role authenticated;

select set_config('t.dl1', public.device_save_dealer('{"name": "Kurgu Bayi Duzeltme"}') ->> 'id', true);
select set_config('t.r1', public.device_save_request(jsonb_build_object(
  'customer_id', '40000000-0000-4000-8000-0000000000e1', 'operator', 'VF', 'brand', 'Apple', 'model', 'iPhone Kurgu 15',
  'imei', current_setting('t.i1'), 'dealer_id', current_setting('t.dl1'), 'note', 'Kurgu not')) ->> 'id', true);

-- 1. anahtar yoksa korunur
select public.device_save_request(jsonb_build_object('id', current_setting('t.r1'), 'operator', 'VF', 'brand', 'Apple',
  'model', 'iPhone Kurgu 15', 'dealer_id', current_setting('t.dl1')));
select is((select imei || '|' || note from public.device_requests where id = current_setting('t.r1')::uuid),
          current_setting('t.i1') || '|Kurgu not', 'düzenlemede imei/not anahtarı yoksa korunur');
-- anahtar var ve boş: silinir
select public.device_save_request(jsonb_build_object('id', current_setting('t.r1'), 'operator', 'VF', 'brand', 'Apple',
  'model', 'iPhone Kurgu 15', 'dealer_id', current_setting('t.dl1'), 'imei', '', 'note', null));
select is((select coalesce(imei, 'null') || '|' || coalesce(note, 'null') from public.device_requests where id = current_setting('t.r1')::uuid),
          'null|null', 'anahtar var ve boş/null ise silinir');
-- kullanıcının müşteri/tarih davranışı aynı
select is((select customer_id::text || '|' || requested_on::text from public.device_requests where id = current_setting('t.r1')::uuid),
          '40000000-0000-4000-8000-0000000000e1|' || public.tr_today()::text, 'müşteri ve tarih değişmedi');

-- 2. tarih sınırı
select throws_ok(format($q$select public.device_save_request(jsonb_build_object('customer_id', '40000000-0000-4000-8000-0000000000e1',
  'operator', 'VF', 'brand', 'Apple', 'model', 'X', 'dealer_id', %L, 'requested_on', %L))$q$,
  current_setting('t.dl1'), (public.tr_today() - 366)::text), '22023', 'Talep tarihi bir yıldan eski olamaz.', '366 gün öncesi reddedilir');
select lives_ok(format($q$select public.device_save_request(jsonb_build_object('customer_id', '40000000-0000-4000-8000-0000000000e1',
  'operator', 'VF', 'brand', 'Apple', 'model', 'X', 'dealer_id', %L, 'requested_on', %L))$q$,
  current_setting('t.dl1'), (public.tr_today() - 365)::text), '365 gün öncesi kabul');
select throws_ok(format($q$select public.device_save_request(jsonb_build_object('customer_id', '40000000-0000-4000-8000-0000000000e1',
  'operator', 'VF', 'brand', 'Apple', 'model', 'X', 'dealer_id', %L, 'requested_on', %L))$q$,
  current_setting('t.dl1'), (public.tr_today() + 1)::text), '22023', 'Talep tarihi ileri bir gün olamaz.', 'gelecek tarih hâlâ reddedilir');

-- 3. rakam araması
select public.device_save_request(jsonb_build_object('id', current_setting('t.r1'), 'operator', 'VF', 'brand', 'Apple',
  'model', 'iPhone Kurgu 15', 'dealer_id', current_setting('t.dl1'), 'imei', current_setting('t.i2')));
select is((select count(*)::int from public.device_list('all', substr(current_setting('t.i2'), 4, 6)) where id = current_setting('t.r1')::uuid),
          1, 'rakam girdisi IMEI parçasıyla eşleşir');
select is((select count(*)::int from public.device_list('all', substr(current_setting('t.i2'), 4, 6) || ' ') where id = current_setting('t.r1')::uuid),
          1, 'boşluklu rakam girdisi de eşleşir');
select is((select count(*)::int from public.device_list('all', 'Apple ' || substr(current_setting('t.i2'), 4, 6))), 0,
          'karışık girdide rakam araması yapılmaz');
select is((select count(*)::int from public.device_list('all', 'iphone kurgu 15') where id = current_setting('t.r1')::uuid), 1,
          'metin araması çalışır');

-- 4. müşteri bulunamadı
select throws_ok(format($q$select public.device_save_request(jsonb_build_object('customer_id', '40000000-0000-4000-8000-00000000ffff',
  'operator', 'VF', 'brand', 'Apple', 'model', 'X', 'dealer_id', %L))$q$, current_setting('t.dl1')),
  '22023', 'Müşteri bulunamadı.', 'olmayan müşteri 22023');
reset role;

-- tek overload
select is((select count(*)::int - count(distinct proname)::int from pg_proc
           where pronamespace = 'public'::regnamespace and proname like 'device\_%'), 0, 'her device RPC''sinden tek overload');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and proname like 'device\_%'), 9,
          'hâlâ 9 device RPC''si');
select is((select count(*)::int from pg_proc where proname in ('device_save_request', 'device_list') and pronamespace = 'public'::regnamespace
           and has_function_privilege('anon', oid, 'EXECUTE')), 0, 'anon kapalı');

select * from finish();
rollback;
