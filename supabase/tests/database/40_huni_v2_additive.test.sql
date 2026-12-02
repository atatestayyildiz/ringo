-- Huni v2 Migration A (20261202000100_huni_v2_additive): yeni aşama anahtarları (thinking, declined),
-- eski anahtarların sürmesi, kapanış davranışı, kiracı ayrımı, geciken randevu kolonları ve yetkileri.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-00000000f201', 'authenticated', 'authenticated', 'hv2-mgr@test.test');

insert into public.tenants (id, name) values
  ('10000000-0000-4000-8000-00000000f201', 'Test Kiracı HV2'),
  ('10000000-0000-4000-8000-00000000f202', 'Test Kiracı HV2 Diğer');

insert into public.members (id, tenant_id, user_id, full_name, role, permissions) values
  ('30000000-0000-4000-8000-00000000f201', '10000000-0000-4000-8000-00000000f201', '20000000-0000-4000-8000-00000000f201', 'Yönetici HV2', 'manager', '{}');

insert into public.customers (id, tenant_id, full_name, phone, call_status, pipeline_stage, assigned_to) values
  ('40000000-0000-4000-8000-00000000f201', '10000000-0000-4000-8000-00000000f201', 'Kurgu Düşünen', '05327784001', 'retry', 'appointment', '30000000-0000-4000-8000-00000000f201'),
  ('40000000-0000-4000-8000-00000000f202', '10000000-0000-4000-8000-00000000f201', 'Kurgu Kabul Etmeyen', '05327784002', 'retry', 'appointment', '30000000-0000-4000-8000-00000000f201'),
  ('40000000-0000-4000-8000-00000000f203', '10000000-0000-4000-8000-00000000f201', 'Kurgu Eski Anahtar', '05327784003', 'retry', 'appointment', '30000000-0000-4000-8000-00000000f201'),
  ('40000000-0000-4000-8000-00000000f204', '10000000-0000-4000-8000-00000000f202', 'Kurgu Diğer Mağaza', '05327784004', 'retry', 'appointment', null);

-- Meta başvurusuna bağlı müşteriler (sinyal kontrolü için)
insert into public.meta_leads (tenant_id, leadgen_id, form_id, created_time, result) values
  ('10000000-0000-4000-8000-00000000f201', '920000000000201', 'fhv2', now() - interval '1 hour', 'invalid'),
  ('10000000-0000-4000-8000-00000000f201', '920000000000202', 'fhv2', now() - interval '1 hour', 'invalid');
update public.meta_leads set result = 'inserted', customer_id = '40000000-0000-4000-8000-00000000f201' where leadgen_id = '920000000000201';
update public.meta_leads set result = 'inserted', customer_id = '40000000-0000-4000-8000-00000000f202' where leadgen_id = '920000000000202';

-- Yetkiler
select ok(not has_function_privilege('anon', 'public.set_pipeline_stage(uuid, text, text)', 'EXECUTE'), 'anon set_pipeline_stage çağıramaz');
select ok(has_function_privilege('authenticated', 'public.set_pipeline_stage(uuid, text, text)', 'EXECUTE'), 'authenticated set_pipeline_stage çağırır');
select ok(not has_column_privilege('authenticated', 'public.customers', 'missed_appointments', 'UPDATE'), 'missed_appointments istemciden güncellenemez');
select ok(not has_column_privilege('authenticated', 'public.customers', 'returned_reason', 'UPDATE'), 'returned_reason istemciden güncellenemez');
select ok(not has_column_privilege('authenticated', 'public.customers', 'returned_at', 'UPDATE'), 'returned_at istemciden güncellenemez');

-- Yeni kolon varsayılanları
select is((select missed_appointments from public.customers where id = '40000000-0000-4000-8000-00000000f201'),
          0, 'missed_appointments varsayılanı 0');
select ok((select returned_reason is null and returned_at is null from public.customers where id = '40000000-0000-4000-8000-00000000f201'),
          'returned_reason ve returned_at varsayılanı null');
select is((select missed_daily_cap from public.tenant_settings where tenant_id = '10000000-0000-4000-8000-00000000f201'),
          50, 'missed_daily_cap varsayılanı 50');

-- Kısıtlar
select throws_ok($$update public.tenant_settings set missed_daily_cap = 0 where tenant_id = '10000000-0000-4000-8000-00000000f201'$$,
          '23514', null, 'missed_daily_cap 1-1000 dışında reddedilir');
select throws_ok($$update public.customers set returned_reason = 'baska' where id = '40000000-0000-4000-8000-00000000f201'$$,
          '23514', null, 'returned_reason yalnız missed_appointment');
select throws_ok($$insert into public.pipeline_events (tenant_id, customer_id, member_id, stage)
                   values ('10000000-0000-4000-8000-00000000f201', '40000000-0000-4000-8000-00000000f201',
                           '30000000-0000-4000-8000-00000000f201', 'gecersiz')$$,
          '23514', null, 'pipeline_events geçersiz aşamayı reddeder');
select lives_ok($$update public.customers set returned_reason = 'missed_appointment', returned_at = now(), missed_appointments = 1
                  where id = '40000000-0000-4000-8000-00000000f203'$$,
          'DB fonksiyonu (sahip rol) geciken kolonlarını yazabilir');

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-00000000f201","role":"authenticated"}', true);
set local role authenticated;

select throws_ok($$update public.customers set missed_appointments = 5 where id = '40000000-0000-4000-8000-00000000f201'$$,
          '42501', null, 'istemci missed_appointments kolonunu doğrudan güncelleyemez');

-- thinking: açık kalır
select is((public.set_pipeline_stage('40000000-0000-4000-8000-00000000f201', 'thinking', 'düşünecek')).pipeline_stage,
          'thinking', 'thinking kabul edilir');
select is((select call_status from public.customers where id = '40000000-0000-4000-8000-00000000f201'),
          'retry', 'thinking aramayı kapatmaz');

-- declined: kapanır
select is((public.set_pipeline_stage('40000000-0000-4000-8000-00000000f202', 'declined')).pipeline_stage,
          'declined', 'declined kabul edilir');
select is((select call_status from public.customers where id = '40000000-0000-4000-8000-00000000f202'),
          'done', 'declined aramayı kapatır');

-- Eski anahtarlar Yayın 4. adımda kapandı (20261203000300_close_legacy_stages)
select throws_ok($$select public.set_pipeline_stage('40000000-0000-4000-8000-00000000f203', 'visited')$$,
          '22023', 'Geçersiz huni aşaması.', 'eski ara aşama (visited) reddedilir');
select throws_ok($$select public.set_pipeline_stage('40000000-0000-4000-8000-00000000f203', 'not_interested')$$,
          '22023', 'Geçersiz huni aşaması.', 'eski not_interested reddedilir');

select throws_ok($$select public.set_pipeline_stage('40000000-0000-4000-8000-00000000f201', 'gecersiz')$$,
          '22023', 'Geçersiz huni aşaması.', 'bilinmeyen aşama reddedilir');

-- Randevuya dönüşte gün/saat sıfırlanır (korunan davranış)
select ok((select appointment_day is null and appointment_time is null
           from public.set_pipeline_stage('40000000-0000-4000-8000-00000000f201', 'appointment')),
          'thinking -> appointment: randevu günü/saati belli değil');

-- Kiracı ayrımı
select throws_ok($$select public.set_pipeline_stage('40000000-0000-4000-8000-00000000f204', 'declined')$$,
          '42501', 'Müşteri bulunamadı veya bu müşteri için işlem yetkiniz yok.', 'başka mağazanın müşterisinde aşama değişmez');
reset role;

select is((select stage from public.pipeline_events
           where customer_id = '40000000-0000-4000-8000-00000000f202' order by created_at desc limit 1),
          'declined', 'declined olayı pipeline_events''e yazılır');
select is((select call_status || '/' || pipeline_stage from public.customers where id = '40000000-0000-4000-8000-00000000f204'),
          'retry/appointment', 'başka mağazanın müşterisi değişmedi');

-- Meta sinyali: thinking -> visited (Uygun), declined -> rejected (Kayıp)
select is(public._meta_signal('retry', 'thinking'), 'visited', '_meta_signal thinking -> visited');
select is(public._meta_signal('done', 'declined'), 'rejected', '_meta_signal declined -> rejected');
select ok(exists (select 1 from public.meta_feedback_events where leadgen_id = '920000000000201' and signal = 'visited'),
          'thinking aşaması Meta kuyruğuna Uygun (visited) sinyali yazar');
select ok(exists (select 1 from public.meta_feedback_events where leadgen_id = '920000000000202' and signal = 'rejected'),
          'declined aşaması Meta kuyruğuna Kayıp (rejected) sinyali yazar');
select is(public._meta_signal('done', 'not_interested'), 'not_interested', 'eski eşleme aynen (not_interested)');

select * from finish();
rollback;
