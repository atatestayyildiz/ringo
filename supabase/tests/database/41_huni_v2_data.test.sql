-- Huni v2 Migration B (20261202000200_huni_v2_data): veri taşıma eşlemeleri, not_interested ayrımı,
-- idempotentlik, Meta kuyruğuna taşımadan sinyal düşmemesi, updated_at korunması, olay üyesi ve kiracı ayrımı,
-- log_call 'not_interested' yeni davranışı (Kayıp sinyali korunur), _archive_eligible, rapor hunisi.
begin;
create extension if not exists pgtap with schema extensions;
select plan(55);

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-00000000f301', 'authenticated', 'authenticated', 'hv2b-mgr@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-00000000f302', 'authenticated', 'authenticated', 'hv2b-old@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-00000000f303', 'authenticated', 'authenticated', 'hv2b-agent@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-00000000f304', 'authenticated', 'authenticated', 'hv2b-other@test.test');

insert into public.tenants (id, name) values
  ('10000000-0000-4000-8000-00000000f301', 'Test Kiracı HV2B'),
  ('10000000-0000-4000-8000-00000000f302', 'Test Kiracı HV2B Diğer'),
  ('10000000-0000-4000-8000-00000000f303', 'Test Kiracı HV2B Üyesiz');

-- A: en eski üye pasif yönetici, sonra aktif yönetici, sonra ajan. Olay üyesi aktif yönetici olmalı.
insert into public.members (id, tenant_id, user_id, full_name, role, is_active, created_at) values
  ('30000000-0000-4000-8000-00000000f302', '10000000-0000-4000-8000-00000000f301', '20000000-0000-4000-8000-00000000f302', 'Eski Yönetici', 'manager', false, now() - interval '300 days'),
  ('30000000-0000-4000-8000-00000000f303', '10000000-0000-4000-8000-00000000f301', '20000000-0000-4000-8000-00000000f303', 'Ajan HV2B', 'agent', true, now() - interval '250 days'),
  ('30000000-0000-4000-8000-00000000f301', '10000000-0000-4000-8000-00000000f301', '20000000-0000-4000-8000-00000000f301', 'Yönetici HV2B', 'manager', true, now() - interval '200 days'),
  ('30000000-0000-4000-8000-00000000f304', '10000000-0000-4000-8000-00000000f302', '20000000-0000-4000-8000-00000000f304', 'Diğer Yönetici', 'manager', true, now() - interval '100 days');

-- Eski aşamalardaki müşteriler (kurgusal). updated_at 40 gün önce: taşıma bunu korumalı.
insert into public.customers (id, tenant_id, full_name, phone, call_status, pipeline_stage, last_outcome, consent, updated_at) values
  ('40000000-0000-4000-8000-00000000f301', '10000000-0000-4000-8000-00000000f301', 'Kurgu Geldi',      '05327785001', 'done', 'visited',        'appointment',    true, now() - interval '40 days'),
  ('40000000-0000-4000-8000-00000000f302', '10000000-0000-4000-8000-00000000f301', 'Kurgu Başvuru',    '05327785002', 'done', 'applied',        'appointment',    true, now() - interval '40 days'),
  ('40000000-0000-4000-8000-00000000f303', '10000000-0000-4000-8000-00000000f301', 'Kurgu Onay',       '05327785003', 'done', 'approved',       'appointment',    true, now() - interval '40 days'),
  ('40000000-0000-4000-8000-00000000f304', '10000000-0000-4000-8000-00000000f301', 'Kurgu Dükkanda Hayır', '05327785004', 'done', 'not_interested', 'appointment', true, now() - interval '40 days'),
  ('40000000-0000-4000-8000-00000000f305', '10000000-0000-4000-8000-00000000f301', 'Kurgu Telefonda Hayır', '05327785005', 'done', 'not_interested', 'not_interested', true, now() - interval '40 days'),
  ('40000000-0000-4000-8000-00000000f306', '10000000-0000-4000-8000-00000000f301', 'Kurgu Olumsuz',    '05327785006', 'done', 'rejected',       'appointment',    true, now() - interval '40 days'),
  ('40000000-0000-4000-8000-00000000f307', '10000000-0000-4000-8000-00000000f301', 'Kurgu Randevulu',  '05327785007', 'done', 'appointment',    'appointment',    true, now() - interval '40 days'),
  ('40000000-0000-4000-8000-00000000f308', '10000000-0000-4000-8000-00000000f301', 'Kurgu Elle Hayır', '05327785008', 'done', 'not_interested', 'callback',       true, now() - interval '40 days'),
  ('40000000-0000-4000-8000-00000000f309', '10000000-0000-4000-8000-00000000f301', 'Kurgu Aranacak',   '05327785009', 'pending', null,          null,             true, now()),
  ('40000000-0000-4000-8000-00000000f311', '10000000-0000-4000-8000-00000000f302', 'Kurgu Diğer Geldi', '05327785011', 'done', 'visited',       'appointment',    true, now() - interval '40 days'),
  ('40000000-0000-4000-8000-00000000f321', '10000000-0000-4000-8000-00000000f303', 'Kurgu Üyesiz Onay', '05327785021', 'done', 'approved',      'appointment',    true, now() - interval '40 days');

-- Geçmiş huni olayları (30 gün önce): f304 dükkandan geçmiş (appointment), f305 yalnız telefonda hayır.
insert into public.pipeline_events (tenant_id, customer_id, member_id, stage, created_at) values
  ('10000000-0000-4000-8000-00000000f301', '40000000-0000-4000-8000-00000000f304', '30000000-0000-4000-8000-00000000f303', 'appointment',    now() - interval '31 days'),
  ('10000000-0000-4000-8000-00000000f301', '40000000-0000-4000-8000-00000000f304', '30000000-0000-4000-8000-00000000f303', 'not_interested', now() - interval '30 days'),
  ('10000000-0000-4000-8000-00000000f301', '40000000-0000-4000-8000-00000000f305', '30000000-0000-4000-8000-00000000f303', 'not_interested', now() - interval '30 days'),
  ('10000000-0000-4000-8000-00000000f302', '40000000-0000-4000-8000-00000000f311', '30000000-0000-4000-8000-00000000f304', 'appointment',    now() - interval '31 days');

-- Meta başvuruları (sinyali değişecek aşamalar + log_call müşterisi)
insert into public.meta_leads (tenant_id, leadgen_id, form_id, created_time, result) values
  ('10000000-0000-4000-8000-00000000f301', '930000000000301', 'fhv2b', now() - interval '1 hour', 'invalid'),
  ('10000000-0000-4000-8000-00000000f301', '930000000000302', 'fhv2b', now() - interval '1 hour', 'invalid'),
  ('10000000-0000-4000-8000-00000000f301', '930000000000303', 'fhv2b', now() - interval '1 hour', 'invalid'),
  ('10000000-0000-4000-8000-00000000f301', '930000000000304', 'fhv2b', now() - interval '1 hour', 'invalid'),
  ('10000000-0000-4000-8000-00000000f301', '930000000000309', 'fhv2b', now() - interval '1 hour', 'invalid');
update public.meta_leads set result = 'inserted', customer_id = ('40000000-0000-4000-8000-00000000f' || right(leadgen_id, 3))::uuid
where leadgen_id in ('930000000000301', '930000000000302', '930000000000303', '930000000000304', '930000000000309');

create temp table meta_before as
  select count(*)::int as n from public.meta_feedback_events where tenant_id = '10000000-0000-4000-8000-00000000f301';

-- Yetkiler
select ok(not has_function_privilege('authenticated', 'public._huni_v2_migrate()', 'EXECUTE'), 'authenticated taşıma fonksiyonunu çağıramaz');
select ok(not has_function_privilege('service_role', 'public._huni_v2_migrate()', 'EXECUTE'), 'service_role taşıma fonksiyonunu çağıramaz');
select ok(not has_function_privilege('anon', 'public._huni_v2_migrate()', 'EXECUTE'), 'anon taşıma fonksiyonunu çağıramaz');
select ok(not has_function_privilege('authenticated', 'public._meta_signal(text, text, text)', 'EXECUTE'), 'authenticated _meta_signal(3) çağıramaz');
select ok(has_function_privilege('authenticated', 'public.log_call(uuid, text, text, timestamptz, date, time)', 'EXECUTE'), 'authenticated log_call çağırır');
select ok(not has_function_privilege('anon', 'public.log_call(uuid, text, text, timestamptz, date, time)', 'EXECUTE'), 'anon log_call çağıramaz');

-- Taşıma (1. çalıştırma)
select is(public._huni_v2_migrate(),
          '{"thinking":3,"completed":2,"declined":1,"cleared":2,"cleared_other_outcome":1,"events_skipped_no_member":1}'::jsonb,
          'taşıma sayımları (A: 2 düşünecek, 1 tamam, 1 kabul etmedi, 2 huniden çıkan; B: 1 düşünecek; C: 1 tamam)');

select is((select pipeline_stage from public.customers where id = '40000000-0000-4000-8000-00000000f301'), 'thinking', 'visited -> thinking');
select is((select pipeline_stage from public.customers where id = '40000000-0000-4000-8000-00000000f302'), 'thinking', 'applied -> thinking');
select is((select pipeline_stage from public.customers where id = '40000000-0000-4000-8000-00000000f303'), 'completed', 'approved -> completed');
select is((select pipeline_stage from public.customers where id = '40000000-0000-4000-8000-00000000f304'), 'declined', 'not_interested + appointment olayı -> declined');
select ok((select pipeline_stage is null from public.customers where id = '40000000-0000-4000-8000-00000000f305'), 'not_interested, appointment olayı yok -> huniden çıkar');
select ok((select pipeline_stage is null from public.customers where id = '40000000-0000-4000-8000-00000000f308'), 'elle not_interested (son sonuç başka) -> huniden çıkar');
select is((select pipeline_stage from public.customers where id = '40000000-0000-4000-8000-00000000f306'), 'rejected', 'rejected değişmez');
select is((select pipeline_stage from public.customers where id = '40000000-0000-4000-8000-00000000f307'), 'appointment', 'appointment değişmez');
select is((select call_status from public.customers where id = '40000000-0000-4000-8000-00000000f305'), 'done', 'huniden çıkanın araması kapalı kalır');
select is((select count(*)::int from public.customers
           where id between '40000000-0000-4000-8000-00000000f301' and '40000000-0000-4000-8000-00000000f308'
             and updated_at = now() - interval '40 days'),
          8, 'taşıma updated_at''i korur');

-- Olaylar: üye, not, migrated, kiracı ayrımı
select is((select count(*)::int from public.pipeline_events where migrated and tenant_id = '10000000-0000-4000-8000-00000000f301'),
          4, 'A: aşaması değişen 4 müşteri için taşıma olayı (huniden çıkanlara olay yok)');
select is((select count(*)::int from public.pipeline_events
           where migrated and tenant_id = '10000000-0000-4000-8000-00000000f301'
             and member_id = '30000000-0000-4000-8000-00000000f301' and note = 'Huni v2 geçişi'),
          4, 'A: olay üyesi en eski aktif yönetici, not Huni v2 geçişi');
select is((select stage from public.pipeline_events where migrated and customer_id = '40000000-0000-4000-8000-00000000f304'),
          'declined', 'olay aşaması yeni aşama');
select is((select count(*)::int from public.pipeline_events
           where customer_id in ('40000000-0000-4000-8000-00000000f305', '40000000-0000-4000-8000-00000000f308') and migrated),
          0, 'huniden çıkana taşıma olayı yazılmaz');
select is((select member_id from public.pipeline_events where migrated and customer_id = '40000000-0000-4000-8000-00000000f311'),
          '30000000-0000-4000-8000-00000000f304'::uuid, 'B: olay üyesi kendi kiracısının yöneticisi');
select is((select stage from public.pipeline_events where migrated and customer_id = '40000000-0000-4000-8000-00000000f311'),
          'thinking', 'B: kendi müşterisi taşındı');
select is((select pipeline_stage from public.customers where id = '40000000-0000-4000-8000-00000000f321'),
          'completed', 'C (üyesiz): aşama yine taşınır');
select is((select count(*)::int from public.pipeline_events where customer_id = '40000000-0000-4000-8000-00000000f321'),
          0, 'C (üyesiz): olay yazılmaz');

-- Audit
select is((select count(*)::int from public.audit_log
           where action = 'huni_v2_migrate' and member_id is null and tenant_id = '10000000-0000-4000-8000-00000000f301'),
          6, 'A: taşınan her müşteri için sistem audit kaydı');
select is((select data from public.audit_log where action = 'huni_v2_migrate' and entity_id = '40000000-0000-4000-8000-00000000f305'),
          '{"from":"not_interested","to":null}'::jsonb, 'audit eski/yeni aşamayı yazar');

-- Meta: taşıma sinyal üretmez; tetikleyiciler yeniden açık
select is((select count(*)::int from public.meta_feedback_events where tenant_id = '10000000-0000-4000-8000-00000000f301'),
          (select n from meta_before), 'taşıma Meta kuyruğuna sinyal yazmaz');
select ok(not exists (select 1 from public.meta_feedback_events
                      where leadgen_id in ('930000000000302', '930000000000303', '930000000000304') and signal <> 'lead'),
          'applied->thinking, approved->completed, not_interested->declined sinyal üretmedi');
select is((select string_agg(tgname || ':' || tgenabled::text, ',' order by tgname) from pg_trigger
           where tgrelid = 'public.customers'::regclass and tgname in ('customers_meta_feedback', 'customers_before_write')),
          'customers_before_write:O,customers_meta_feedback:O', 'taşıma sonrası tetikleyiciler açık');

-- İdempotentlik
create temp table counts_after1 as
  select (select count(*) from public.pipeline_events) as pe,
         (select count(*) from public.audit_log where action = 'huni_v2_migrate') as au;
select is(public._huni_v2_migrate(),
          '{"thinking":0,"completed":0,"declined":0,"cleared":0,"cleared_other_outcome":0,"events_skipped_no_member":0}'::jsonb,
          'ikinci çalıştırma değişiklik yapmaz');
select ok((select pe = (select count(*) from public.pipeline_events)
              and au = (select count(*) from public.audit_log where action = 'huni_v2_migrate') from counts_after1),
          'ikinci çalıştırma olay ya da audit yazmaz');

-- Tetikleyici gerçekten çalışıyor: taşıma sonrası normal aşama değişikliği Kayıp sinyali üretir
update public.customers set pipeline_stage = 'declined' where id = '40000000-0000-4000-8000-00000000f301';
select ok(exists (select 1 from public.meta_feedback_events where leadgen_id = '930000000000301' and signal = 'rejected'),
          'taşıma sonrası aşama değişikliği Meta sinyali üretir');

-- _archive_eligible
select ok((select public._archive_eligible(c) from public.customers c where id = '40000000-0000-4000-8000-00000000f304'), 'declined arşivlenebilir');
select ok((select public._archive_eligible(c) from public.customers c where id = '40000000-0000-4000-8000-00000000f305'), 'huniden çıkan (done, aşamasız) arşivlenebilir');
select ok((select public._archive_eligible(c) from public.customers c where id = '40000000-0000-4000-8000-00000000f308'), 'elle not_interested olan arşivden düşmez');
select ok((select not public._archive_eligible(c) from public.customers c where id = '40000000-0000-4000-8000-00000000f302'), 'thinking açık: arşivlenemez');
select ok((select public._archive_eligible(c) from public.customers c where id = '40000000-0000-4000-8000-00000000f306'), 'rejected arşivlenebilir (korunan)');

-- _meta_signal 3 parametre
select is(public._meta_signal('done', null, 'not_interested'), 'not_interested', '_meta_signal: telefonda ilgilenmiyor -> not_interested');
select ok(public._meta_signal('pending', null, 'not_interested') is null, '_meta_signal: kapalı değilse sinyal yok');

-- log_call 'not_interested': aramayı kapatır, huniye sokmaz
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-00000000f301","role":"authenticated"}', true);
set local role authenticated;
select is((public.log_call('40000000-0000-4000-8000-00000000f309', 'not_interested', 'istemiyor')).call_status,
          'done', 'log_call ilgilenmiyor: arama kapanır');
select ok((public.set_pipeline_stage('40000000-0000-4000-8000-00000000f307', 'thinking')).pipeline_stage = 'thinking',
          'rapor için thinking olayı');
reset role;

select ok((select pipeline_stage is null from public.customers where id = '40000000-0000-4000-8000-00000000f309'),
          'log_call ilgilenmiyor: pipeline_stage yazılmaz');
select is((select count(*)::int from public.pipeline_events where customer_id = '40000000-0000-4000-8000-00000000f309'),
          0, 'log_call ilgilenmiyor: pipeline_events yazılmaz');
select is((select outcome from public.call_attempts where customer_id = '40000000-0000-4000-8000-00000000f309'),
          'not_interested', 'sonuç arama geçmişinde durur');
select ok(exists (select 1 from public.meta_feedback_events where leadgen_id = '930000000000309' and signal = 'not_interested'),
          'log_call ilgilenmiyor Meta Kayıp (not_interested) sinyalini üretmeye devam eder');

-- Rapor: taşıma olayları sayılmaz; telefonda ilgilenmiyor calls'tan sayılır; yeni alanlar
select is((select jsonb_build_object('thinking', r -> 'totals' -> 'thinking', 'declined', r -> 'totals' -> 'declined',
                                     'completed', r -> 'totals' -> 'completed', 'not_interested', r -> 'totals' -> 'not_interested')
           from public._report_range('10000000-0000-4000-8000-00000000f301', null, public.tr_today(), public.tr_today()) r),
          '{"thinking":1,"declined":0,"completed":0,"not_interested":1}'::jsonb,
          'rapor: taşıma olayları sayılmaz, telefonda ilgilenmiyor sayılır, thinking/declined alanları');

-- log_call 'not_interested': açık aşamadaki müşteri huniden çıkar, kapanmış aşama kalır
insert into public.customers (id, tenant_id, full_name, phone, call_status, pipeline_stage, appointment_day, appointment_time, consent, assigned_to) values
  ('40000000-0000-4000-8000-00000000f331', '10000000-0000-4000-8000-00000000f301', 'Kurgu Randevu Hayır', '05327785031', 'pending', null, null, null, true, '30000000-0000-4000-8000-00000000f301'),
  ('40000000-0000-4000-8000-00000000f332', '10000000-0000-4000-8000-00000000f301', 'Kurgu Düşünen Hayır', '05327785032', 'pending', 'thinking', null, null, true, '30000000-0000-4000-8000-00000000f301'),
  ('40000000-0000-4000-8000-00000000f333', '10000000-0000-4000-8000-00000000f301', 'Kurgu Tamam Hayır', '05327785033', 'pending', 'completed', null, null, true, '30000000-0000-4000-8000-00000000f301');
update public.customers set pipeline_stage = 'appointment', appointment_day = public.tr_today() + 1, appointment_time = '14:00'
where id = '40000000-0000-4000-8000-00000000f331';
insert into public.meta_leads (tenant_id, leadgen_id, form_id, created_time, result) values
  ('10000000-0000-4000-8000-00000000f301', '930000000000331', 'fhv2b', now() - interval '1 hour', 'invalid'),
  ('10000000-0000-4000-8000-00000000f301', '930000000000332', 'fhv2b', now() - interval '1 hour', 'invalid'),
  ('10000000-0000-4000-8000-00000000f301', '930000000000333', 'fhv2b', now() - interval '1 hour', 'invalid');
update public.meta_leads set result = 'inserted', customer_id = ('40000000-0000-4000-8000-00000000f' || right(leadgen_id, 3))::uuid
where leadgen_id in ('930000000000331', '930000000000332', '930000000000333');

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-00000000f301","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$select public.log_call('40000000-0000-4000-8000-00000000f331', 'not_interested', 'x')$$, 'randevulu müşteri: ilgilenmiyor');
select lives_ok($$select public.log_call('40000000-0000-4000-8000-00000000f332', 'not_interested', 'x')$$, 'düşünecek müşteri: ilgilenmiyor');
select lives_ok($$select public.log_call('40000000-0000-4000-8000-00000000f333', 'not_interested', 'x')$$, 'tamamlanmış müşteri: ilgilenmiyor');
reset role;

select ok((select pipeline_stage is null and appointment_day is null and appointment_time is null and call_status = 'done'
           from public.customers where id = '40000000-0000-4000-8000-00000000f331'),
          'appointment aşamalı: aşama null, randevu alanları temiz, arama kapalı');
select ok((select pipeline_stage is null from public.customers where id = '40000000-0000-4000-8000-00000000f332'),
          'thinking aşamalı: aşama null');
select is((select pipeline_stage from public.customers where id = '40000000-0000-4000-8000-00000000f333'),
          'completed', 'kapanmış aşama (completed) değişmez');
select ok(exists (select 1 from public.meta_feedback_events where leadgen_id = '930000000000331' and signal = 'not_interested')
          and exists (select 1 from public.meta_feedback_events where leadgen_id = '930000000000332' and signal = 'not_interested'),
          'açık aşamadan çıkan müşteriler için Kayıp sinyali kuyruğa düşer');
select ok(not exists (select 1 from public.meta_feedback_events where leadgen_id = '930000000000333' and signal = 'not_interested'),
          'kapanmış aşamalı müşteri için Kayıp sinyali yok');

select * from finish();
rollback;
