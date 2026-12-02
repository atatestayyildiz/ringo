-- Eski aşama anahtarları kapandı (20261203000300_close_legacy_stages): set_pipeline_stage yalnız yeni 5 anahtarı
-- kabul eder; kapanış aşamaları aramayı kapatır, thinking ve appointment açık kalır; geçmiş olay kısıtı eski
-- anahtarları kabul etmeye devam eder; yetkiler.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-00000000f461', 'authenticated', 'authenticated', 'legacy-mgr@test.test');
insert into public.tenants (id, name) values ('10000000-0000-4000-8000-00000000f461', 'Test Kiracı Eski Aşama');
insert into public.members (id, tenant_id, user_id, full_name, role) values
  ('30000000-0000-4000-8000-00000000f461', '10000000-0000-4000-8000-00000000f461', '20000000-0000-4000-8000-00000000f461', 'Yönetici Eski', 'manager');
insert into public.customers (id, tenant_id, full_name, phone, call_status, assigned_to) values
  ('40000000-0000-4000-8000-00000000f461', '10000000-0000-4000-8000-00000000f461', 'Kurgu Aşama', '05327787001', 'retry', '30000000-0000-4000-8000-00000000f461');

select ok(has_function_privilege('authenticated', 'public.set_pipeline_stage(uuid, text, text)', 'EXECUTE'), 'authenticated set_pipeline_stage çağırır');
select ok(not has_function_privilege('anon', 'public.set_pipeline_stage(uuid, text, text)', 'EXECUTE'), 'anon set_pipeline_stage çağıramaz');

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-00000000f461","role":"authenticated"}', true);
set local role authenticated;

select throws_ok($$select public.set_pipeline_stage('40000000-0000-4000-8000-00000000f461', 'visited')$$, '22023', 'Geçersiz huni aşaması.', 'visited reddedilir');
select throws_ok($$select public.set_pipeline_stage('40000000-0000-4000-8000-00000000f461', 'applied')$$, '22023', 'Geçersiz huni aşaması.', 'applied reddedilir');
select throws_ok($$select public.set_pipeline_stage('40000000-0000-4000-8000-00000000f461', 'approved')$$, '22023', 'Geçersiz huni aşaması.', 'approved reddedilir');
select throws_ok($$select public.set_pipeline_stage('40000000-0000-4000-8000-00000000f461', 'not_interested')$$, '22023', 'Geçersiz huni aşaması.', 'not_interested reddedilir');
select throws_ok($$select public.set_pipeline_stage('40000000-0000-4000-8000-00000000f461', 'missed_appointment')$$, '22023', 'Geçersiz huni aşaması.', 'sistem olayı anahtarı aşama olarak reddedilir');

select is((public.set_pipeline_stage('40000000-0000-4000-8000-00000000f461', 'thinking')).call_status, 'retry', 'thinking açık kalır');
select is((public.set_pipeline_stage('40000000-0000-4000-8000-00000000f461', 'appointment')).pipeline_stage, 'appointment', 'appointment kabul edilir');
select is((public.set_pipeline_stage('40000000-0000-4000-8000-00000000f461', 'declined')).call_status, 'done', 'declined kapatır');
select is((public.set_pipeline_stage('40000000-0000-4000-8000-00000000f461', 'rejected')).call_status, 'done', 'rejected kapatır');
select is((public.set_pipeline_stage('40000000-0000-4000-8000-00000000f461', 'completed')).pipeline_stage, 'completed', 'completed kabul edilir');
reset role;

select is((select call_status from public.customers where id = '40000000-0000-4000-8000-00000000f461'), 'done', 'completed sonrası arama kapalı');
select is((select count(*)::int from public.pipeline_events where customer_id = '40000000-0000-4000-8000-00000000f461'), 5, 'her geçerli aşama olay yazar, reddedilenler yazmaz');
select lives_ok(
  $$insert into public.pipeline_events (tenant_id, customer_id, member_id, stage)
    values ('10000000-0000-4000-8000-00000000f461', '40000000-0000-4000-8000-00000000f461', '30000000-0000-4000-8000-00000000f461', 'visited')$$,
  'geçmiş olay kısıtı eski anahtarı kabul etmeye devam eder');

select * from finish();
rollback;
