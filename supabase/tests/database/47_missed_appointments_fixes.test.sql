-- Geciken randevu düzeltmeleri (20261203000400): günlük sınır müşteri silinince aşılmaz (audit toplamı),
-- işaret log_call ve set_pipeline_stage üzerinden de temizlenir, yetkiler korunur.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-00000000f471', 'authenticated', 'authenticated', 'missedfix-mgr@test.test');
insert into public.tenants (id, name) values ('10000000-0000-4000-8000-00000000f471', 'Test Kiracı Geciken Düzeltme');
update public.tenant_settings set distribution_hour = 8, distribution_minute = 0, missed_daily_cap = 2
where tenant_id = '10000000-0000-4000-8000-00000000f471';
insert into public.members (id, tenant_id, user_id, full_name, role) values
  ('30000000-0000-4000-8000-00000000f471', '10000000-0000-4000-8000-00000000f471', '20000000-0000-4000-8000-00000000f471', 'Yönetici Düzeltme', 'manager');

insert into public.customers (id, tenant_id, full_name, phone, call_status, pipeline_stage, appointment_day, consent) values
  ('40000000-0000-4000-8000-00000000f471', '10000000-0000-4000-8000-00000000f471', 'Kurgu Sil',   '05327788001', 'done', 'appointment', '2026-11-01', true),
  ('40000000-0000-4000-8000-00000000f472', '10000000-0000-4000-8000-00000000f471', 'Kurgu Arama', '05327788002', 'done', 'appointment', '2026-11-02', true),
  ('40000000-0000-4000-8000-00000000f473', '10000000-0000-4000-8000-00000000f471', 'Kurgu Bekle', '05327788003', 'done', 'appointment', '2026-11-03', true);

select ok(not has_function_privilege('authenticated', 'public._return_missed_for(uuid, timestamptz)', 'EXECUTE'), 'authenticated _return_missed_for çağıramaz');
select ok(not has_function_privilege('service_role', 'public._return_missed_at(timestamptz)', 'EXECUTE'), 'service_role _return_missed_at çağıramaz');

select is(public._return_missed_for('10000000-0000-4000-8000-00000000f471', '2026-12-10 09:00:00+03'), 2, 'sınır 2: iki geciken döner');

-- Dönen bir müşteri silinir (olayları da silinir); aynı gün sınır yine dolu sayılır
delete from public.customers where id = '40000000-0000-4000-8000-00000000f471';
select is(public._return_missed_for('10000000-0000-4000-8000-00000000f471', '2026-12-10 09:05:00+03'), 0, 'silme sonrası aynı gün sınır aşılmaz');
select is((select pipeline_stage from public.customers where id = '40000000-0000-4000-8000-00000000f473'), 'appointment', 'üçüncü geciken ertesi günü bekler');
select is(public._return_missed_for('10000000-0000-4000-8000-00000000f471', '2026-12-11 09:00:00+03'), 1, 'ertesi gün sıradaki döner');

-- İşaret RPC'ler üzerinden temizlenir
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-00000000f471","role":"authenticated"}', true);
set local role authenticated;
select is((public.log_call('40000000-0000-4000-8000-00000000f472', 'callback', null, now() + interval '1 day')).returned_reason,
          'missed_appointment', 'log_call sonra ara işareti korur');
select ok((public.set_pipeline_stage('40000000-0000-4000-8000-00000000f472', 'thinking')).returned_reason is null,
          'set_pipeline_stage ile huniye giren müşterinin işareti temizlenir');
select ok((public.log_call('40000000-0000-4000-8000-00000000f473', 'disqualified', 'kurgu neden')).returned_reason is null,
          'log_call uygun değil işareti temizler');
reset role;

select * from finish();
rollback;
