-- Geciken randevular (20261203000200_missed_appointments): 7 gün sınırı, en eski önce, günlük üst sınır ve
-- aynı gün idempotentlik, gün içinde sınır artışı, gün dönümü, dağıtım saati, Müsaitken ve izinsiz hariç,
-- dönüş alanları (pool_count korunur), günlük atama temizliği, sistem olayı, işaret temizliği, yetkiler, kiracı ayrımı.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-00000000f451', 'authenticated', 'authenticated', 'missed-agent@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-00000000f452', 'authenticated', 'authenticated', 'missed-other@test.test');

insert into public.tenants (id, name) values
  ('10000000-0000-4000-8000-00000000f451', 'Test Kiracı Geciken'),
  ('10000000-0000-4000-8000-00000000f452', 'Test Kiracı Geciken Diğer');

update public.tenant_settings set distribution_hour = 8, distribution_minute = 0, missed_daily_cap = 3
where tenant_id = '10000000-0000-4000-8000-00000000f451';
update public.tenant_settings set distribution_hour = 8, distribution_minute = 0
where tenant_id = '10000000-0000-4000-8000-00000000f452';

insert into public.members (id, tenant_id, user_id, full_name, role, is_active) values
  ('30000000-0000-4000-8000-00000000f451', '10000000-0000-4000-8000-00000000f451', '20000000-0000-4000-8000-00000000f451', 'Ajan Geciken', 'agent', true),
  ('30000000-0000-4000-8000-00000000f452', '10000000-0000-4000-8000-00000000f452', '20000000-0000-4000-8000-00000000f452', 'Diğer Yönetici', 'manager', true);

-- Çalışma günü (Europe/Istanbul) 2026-12-10; 7 gün sınırı: appointment_day < 2026-12-03
insert into public.customers (id, tenant_id, full_name, phone, call_status, pipeline_stage, appointment_day, appointment_time,
                              consent, assigned_to, pool_count, attempts_in_round, last_outcome) values
  ('40000000-0000-4000-8000-00000000f451', '10000000-0000-4000-8000-00000000f451', 'Kurgu Bir',    '05327786001', 'done', 'appointment', '2026-11-20', null,    true,  '30000000-0000-4000-8000-00000000f451', 2, 1, 'appointment'),
  ('40000000-0000-4000-8000-00000000f452', '10000000-0000-4000-8000-00000000f451', 'Kurgu İki',    '05327786002', 'done', 'appointment', '2026-11-25', null,    true,  null, 0, 0, 'appointment'),
  ('40000000-0000-4000-8000-00000000f453', '10000000-0000-4000-8000-00000000f451', 'Kurgu Üç',     '05327786003', 'done', 'appointment', '2026-11-30', '10:00', true,  null, 0, 0, 'appointment'),
  ('40000000-0000-4000-8000-00000000f454', '10000000-0000-4000-8000-00000000f451', 'Kurgu Dört',   '05327786004', 'done', 'appointment', '2026-11-30', null,    true,  null, 0, 0, 'appointment'),
  ('40000000-0000-4000-8000-00000000f455', '10000000-0000-4000-8000-00000000f451', 'Kurgu Beş',    '05327786005', 'done', 'appointment', '2026-12-02', null,    true,  null, 0, 0, 'appointment'),
  ('40000000-0000-4000-8000-00000000f456', '10000000-0000-4000-8000-00000000f451', 'Kurgu Altı',   '05327786006', 'done', 'appointment', '2026-12-03', null,    true,  null, 0, 0, 'appointment'),
  ('40000000-0000-4000-8000-00000000f457', '10000000-0000-4000-8000-00000000f451', 'Kurgu Yedi',   '05327786007', 'done', 'appointment', null,         null,    true,  null, 0, 0, 'appointment'),
  ('40000000-0000-4000-8000-00000000f458', '10000000-0000-4000-8000-00000000f451', 'Kurgu Sekiz',  '05327786008', 'done', 'thinking',    '2026-11-01', null,    true,  null, 0, 0, 'appointment'),
  ('40000000-0000-4000-8000-00000000f459', '10000000-0000-4000-8000-00000000f451', 'Kurgu Dokuz',  '05327786009', 'done', 'appointment', '2026-11-01', null,    false, null, 0, 0, 'appointment'),
  ('40000000-0000-4000-8000-00000000f461', '10000000-0000-4000-8000-00000000f452', 'Kurgu Diğer',  '05327786011', 'done', 'appointment', '2026-11-01', null,    true,  null, 0, 0, 'appointment');

insert into public.daily_assignments (tenant_id, day, customer_id, member_id, position) values
  ('10000000-0000-4000-8000-00000000f451', '2026-12-09', '40000000-0000-4000-8000-00000000f451', '30000000-0000-4000-8000-00000000f451', 1),
  ('10000000-0000-4000-8000-00000000f451', '2026-12-10', '40000000-0000-4000-8000-00000000f451', '30000000-0000-4000-8000-00000000f451', 1);

-- Yetkiler
select ok(not has_function_privilege('authenticated', 'public._return_missed_for(uuid, timestamptz)', 'EXECUTE'), 'authenticated _return_missed_for çağıramaz');
select ok(not has_function_privilege('service_role', 'public._return_missed_for(uuid, timestamptz)', 'EXECUTE'), 'service_role _return_missed_for çağıramaz');
select ok(not has_function_privilege('anon', 'public._return_missed_for(uuid, timestamptz)', 'EXECUTE'), 'anon _return_missed_for çağıramaz');
select ok(not has_function_privilege('authenticated', 'public._return_missed_at(timestamptz)', 'EXECUTE'), 'authenticated _return_missed_at çağıramaz');
select ok(not has_function_privilege('service_role', 'public._return_missed_at(timestamptz)', 'EXECUTE'), 'service_role _return_missed_at çağıramaz');
select ok(not has_function_privilege('authenticated', 'public.run_scheduled_distribution()', 'EXECUTE'), 'authenticated run_scheduled_distribution çağıramaz');
select ok(not has_function_privilege('authenticated', 'public._customer_clear_returned()', 'EXECUTE'), 'authenticated tetikleyici fonksiyonunu çağıramaz');

-- Dağıtım saatinden önce çalışmaz
select is(public._return_missed_at('2026-12-10 07:59:00+03'), 0, 'dağıtım saatinden önce dönüş yok');

-- 1. çalışma: A sınırı 3 (en eski önce: Bir, İki, Üç; aynı gün saatli önce), B 1
select ok(public._return_missed_at('2026-12-10 09:00:00+03') >= 4, 'ilk çalışma: A 3 (sınır), B 1 (yerel seed kiracıları da olabilir)');
select results_eq(
  $$select id from public.customers where tenant_id = '10000000-0000-4000-8000-00000000f451' and returned_reason = 'missed_appointment' order by id$$,
  $$values ('40000000-0000-4000-8000-00000000f451'::uuid), ('40000000-0000-4000-8000-00000000f452'::uuid), ('40000000-0000-4000-8000-00000000f453'::uuid)$$,
  'en eski üç randevu döndü (aynı gün saatli olan saatsizden önce)');
select is((select pipeline_stage from public.customers where id = '40000000-0000-4000-8000-00000000f454'), 'appointment', 'sınır dolunca dördüncü bekler');

-- Dönüş alanları
select ok((select pipeline_stage is null and appointment_day is null and appointment_time is null
           from public.customers where id = '40000000-0000-4000-8000-00000000f451'), 'aşama ve randevu alanları boş');
select is((select call_status from public.customers where id = '40000000-0000-4000-8000-00000000f451'), 'pending', 'aranacaklara döner (pending)');
select ok((select assigned_to is null from public.customers where id = '40000000-0000-4000-8000-00000000f451'), 'sahibi kalkar');
select is((select attempts_in_round from public.customers where id = '40000000-0000-4000-8000-00000000f451'), 0, 'tur içi deneme sıfırlanır');
select is((select pool_count from public.customers where id = '40000000-0000-4000-8000-00000000f451'), 2, 'pool_count tüketilmez');
select is((select missed_appointments from public.customers where id = '40000000-0000-4000-8000-00000000f451'), 1, 'missed_appointments + 1');
select is((select returned_at from public.customers where id = '40000000-0000-4000-8000-00000000f451'), '2026-12-10 09:00:00+03'::timestamptz, 'returned_at çalışma anı');
select is((select next_call_at from public.customers where id = '40000000-0000-4000-8000-00000000f451'), '2026-12-10 09:00:00+03'::timestamptz, 'next_call_at çalışma anı');
select is((select count(*)::int from public.daily_assignments where customer_id = '40000000-0000-4000-8000-00000000f451' and day = '2026-12-10'), 0, 'bugünkü atama satırı silinir');
select is((select count(*)::int from public.daily_assignments where customer_id = '40000000-0000-4000-8000-00000000f451' and day = '2026-12-09'), 1, 'geçmiş atama satırı kalır');

-- Sistem olayı ve audit
select is((select count(*)::int from public.pipeline_events
           where tenant_id = '10000000-0000-4000-8000-00000000f451' and stage = 'missed_appointment' and member_id is null), 3,
          'her dönüş için üyesiz sistem olayı');
select is((select note from public.pipeline_events where customer_id = '40000000-0000-4000-8000-00000000f451' and stage = 'missed_appointment'),
          'Randevu günü 20.11.2026, gelmedi. Yeniden aranacak.', 'olay notu randevu gününü taşır');
select is((select (data ->> 'returned')::int from public.audit_log
           where tenant_id = '10000000-0000-4000-8000-00000000f451' and action = 'return_missed_appointments'), 3, 'audit özeti');
select throws_ok(
  $$insert into public.pipeline_events (tenant_id, customer_id, member_id, stage)
    values ('10000000-0000-4000-8000-00000000f451', '40000000-0000-4000-8000-00000000f454', null, 'appointment')$$,
  '23514', null, 'üyesiz olay yalnız missed_appointment için');

-- Hariç tutulanlar
select is((select pipeline_stage from public.customers where id = '40000000-0000-4000-8000-00000000f457'), 'appointment', 'günü belli olmayan (Müsaitken) kalır');
select is((select pipeline_stage from public.customers where id = '40000000-0000-4000-8000-00000000f458'), 'thinking', 'başka aşama kalır');
select is((select pipeline_stage from public.customers where id = '40000000-0000-4000-8000-00000000f459'), 'appointment', 'izinsiz müşteri kalır');

-- Kiracı ayrımı
select is((select returned_reason from public.customers where id = '40000000-0000-4000-8000-00000000f461'), 'missed_appointment', 'diğer kiracı kendi sınırıyla döner');
select is((select count(*)::int from public.pipeline_events where tenant_id = '10000000-0000-4000-8000-00000000f452' and stage = 'missed_appointment'), 1, 'diğer kiracının olayı ayrı');

-- Aynı gün ikinci çalışma: sınır dolu
select is(public._return_missed_at('2026-12-10 09:05:00+03'), 0, 'aynı gün ikinci çalışma sınırı aşmaz');

-- Gün içinde sınır artışı: kalan fark taşınır; tam 7 gün geciken (2026-12-03) dönmez
update public.tenant_settings set missed_daily_cap = 10 where tenant_id = '10000000-0000-4000-8000-00000000f451';
select is(public._return_missed_for('10000000-0000-4000-8000-00000000f451', '2026-12-10 12:00:00+03'), 2, 'sınır artınca kalan iki geciken döner');
select is((select returned_reason from public.customers where id = '40000000-0000-4000-8000-00000000f455'), 'missed_appointment', '8 gün geciken döner');
select is((select pipeline_stage from public.customers where id = '40000000-0000-4000-8000-00000000f456'), 'appointment', 'tam 7 gün geciken dönmez');

-- Gün dönümü: 2026-12-11'de sınır 2026-12-04, Altı döner
select is(public._return_missed_for('10000000-0000-4000-8000-00000000f451', '2026-12-11 09:00:00+03'), 1, 'ertesi gün yeni geciken döner');
select is((select returned_reason from public.customers where id = '40000000-0000-4000-8000-00000000f456'), 'missed_appointment', 'Altı ertesi gün döndü');

-- Meta: dönüş sinyal üretmez
select ok(public._meta_signal('pending', null, 'appointment') is null, 'dönüş durumu Meta sinyali üretmez');

-- İşaret temizliği
update public.customers set call_status = 'retry' where id = '40000000-0000-4000-8000-00000000f452';
select is((select returned_reason from public.customers where id = '40000000-0000-4000-8000-00000000f452'), 'missed_appointment', 'sonra ara (retry) işareti korur');
update public.customers set call_status = 'pool' where id = '40000000-0000-4000-8000-00000000f452';
select is((select returned_reason from public.customers where id = '40000000-0000-4000-8000-00000000f452'), 'missed_appointment', 'havuz işareti korur');
update public.customers set call_status = 'done' where id = '40000000-0000-4000-8000-00000000f452';
select ok((select returned_reason is null and returned_at is null from public.customers where id = '40000000-0000-4000-8000-00000000f452'), 'arama kapanınca işaret temizlenir');
update public.customers set call_status = 'done', pipeline_stage = 'appointment', appointment_day = '2026-12-20' where id = '40000000-0000-4000-8000-00000000f451';
select ok((select returned_reason is null and missed_appointments = 1 from public.customers where id = '40000000-0000-4000-8000-00000000f451'), 'yeniden huniye girince işaret temizlenir, sayaç kalır');
update public.customers set call_status = 'unreachable' where id = '40000000-0000-4000-8000-00000000f453';
select ok((select returned_reason is null from public.customers where id = '40000000-0000-4000-8000-00000000f453'), 'ulaşılamadı işareti temizler');
update public.customers set call_status = 'disqualified' where id = '40000000-0000-4000-8000-00000000f454';
select ok((select returned_reason is null from public.customers where id = '40000000-0000-4000-8000-00000000f454'), 'uygun değil işareti temizler');

select * from finish();
rollback;
