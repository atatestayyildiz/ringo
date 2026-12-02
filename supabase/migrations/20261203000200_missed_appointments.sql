-- Huni v2, geciken randevular (docs/spec-huni-v2.md bölüm 3 ve 4).
-- Kural: pipeline_stage='appointment' ve appointment_day < bugün - 7 gün (Europe/Istanbul) olan, izinli (consent)
-- müşteri günde en fazla tenant_settings.missed_daily_cap kadar (en eski randevu önce) huniden çıkar ve
-- aranacaklara döner. Kolonlar 20261202000100_huni_v2_additive.sql ile eklendi.
--  * Dönüş: aşama ve randevu alanları null, call_status 'pending', sahibi kalkar (assigned_to null),
--    attempts_in_round 0, next_call_at = çalışma anı (gece biriken kuyruğun arkasına, gün içinde gelen yeni
--    başvuruların önüne). pool_count ve max_rounds tüketilmez. Bugün ve sonrası için günlük atama satırı silinir.
--    Her dağıtım modunda dağıtım (auto_even) ya da claim_next / yönetici ataması (free_pool, manual) alır.
--  * İşaret: missed_appointments + 1, returned_reason 'missed_appointment', returned_at. Müşteri yeniden huniye
--    girince ya da arama kapanınca (done, disqualified, unreachable) tetikleyici temizler.
--  * Kayıt: pipeline_events'e sistem olayı (stage 'missed_appointment', member_id null) ve kiracı başına
--    audit_log özeti. Günlük üst sınır bu olayların günlük sayısıyla uygulanır: 5 dakikada bir çalışmada
--    idempotenttir, aynı gün ikinci çalışma sınırı aşmaz, sınır gün içinde artırılırsa fark taşınır.
--  * Çalışma: run_scheduled_distribution (pg_cron 'telefoncu-distribution', 5 dakikada bir) dağıtımdan önce,
--    dağıtım saati geçmiş her kiracı için. Kiracı hatası dağıtımı durdurmaz (alt işlem, uyarı).
--  * Günü belli olmayanlar (appointment_day is null, "Müsaitken") kurala girmez.

-- ---------------------------------------------------------------------------
-- pipeline_events: sistem olayı. member_id yalnız 'missed_appointment' olayında boş olabilir.
-- Aşama kısıtı geçmiş kayıtlar için eski anahtarları da kabul etmeye devam eder; customers kısıtı değişmez.
-- ---------------------------------------------------------------------------
alter table public.pipeline_events alter column member_id drop not null;

alter table public.pipeline_events drop constraint pipeline_events_stage_check;
alter table public.pipeline_events add constraint pipeline_events_stage_check
  check (stage in ('appointment', 'visited', 'applied', 'approved', 'rejected', 'completed',
                   'not_interested', 'thinking', 'declined', 'missed_appointment'));

alter table public.pipeline_events add constraint pipeline_events_system_member_check
  check (member_id is not null or stage = 'missed_appointment');

create index if not exists pipeline_events_missed_idx
  on public.pipeline_events (tenant_id, created_at)
  where stage = 'missed_appointment';

-- ---------------------------------------------------------------------------
-- İşaret temizliği: yeniden huniye giren ya da araması kapanan müşteride dönüş işareti kalkar.
-- Dönüş güncellemesinin kendisi (aşama null, 'pending') işareti korur. callback/pool işareti korur.
-- ---------------------------------------------------------------------------
create or replace function public._customer_clear_returned()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.returned_reason = 'missed_appointment'
     and (new.pipeline_stage is not null or new.call_status in ('done', 'disqualified', 'unreachable')) then
    new.returned_reason := null;
    new.returned_at := null;
  end if;
  return new;
end;
$$;

revoke execute on function public._customer_clear_returned() from public, anon, authenticated;

drop trigger if exists customers_clear_returned on public.customers;
create trigger customers_clear_returned
before update on public.customers
for each row execute function public._customer_clear_returned();

-- ---------------------------------------------------------------------------
-- _return_missed_for: bir kiracı için günlük kalan sınır kadar geciken randevuyu döndürür.
-- p_now test edilebilirlik için (gün sınırı ve gün dönümü). Döndürülen müşteri sayısını döner.
-- ---------------------------------------------------------------------------
create or replace function public._return_missed_for(p_tenant uuid, p_now timestamptz)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_today date := (p_now at time zone 'Europe/Istanbul')::date;
  v_cap int;
  v_used int;
  v_ids uuid[] := '{}';
  r record;
begin
  if p_tenant is null or p_now is null then
    raise exception 'Kiracı ve zaman zorunludur.' using errcode = '22023';
  end if;

  select s.missed_daily_cap into v_cap from public.tenant_settings s where s.tenant_id = p_tenant;
  if not found then
    return 0;
  end if;

  -- Dağıtımla aynı kilit: dağıtım ve dönüş aynı kiracıda sıralı çalışır
  perform pg_advisory_xact_lock(hashtext('telefoncu.distribute_day'), hashtext(p_tenant::text));

  select count(*)::int into v_used
  from public.pipeline_events e
  where e.tenant_id = p_tenant and e.stage = 'missed_appointment'
    and e.created_at >= public.tr_day_start(v_today) and e.created_at < public.tr_day_start(v_today + 1);

  if v_used >= v_cap then
    return 0;
  end if;

  for r in
    select c.id, c.appointment_day
    from public.customers c
    where c.tenant_id = p_tenant
      and c.pipeline_stage = 'appointment'
      and c.appointment_day < v_today - 7
      and c.consent
    order by c.appointment_day, c.appointment_time nulls last, c.id
    limit v_cap - v_used
    for update of c skip locked
  loop
    update public.customers set
      pipeline_stage = null,
      appointment_day = null,
      appointment_time = null,
      call_status = 'pending',
      assigned_to = null,
      attempts_in_round = 0,
      next_call_at = p_now,
      missed_appointments = missed_appointments + 1,
      returned_reason = 'missed_appointment',
      returned_at = p_now,
      updated_at = now()
    where id = r.id;

    insert into public.pipeline_events (tenant_id, customer_id, member_id, stage, note, created_at)
    values (p_tenant, r.id, null, 'missed_appointment',
            'Randevu günü ' || to_char(r.appointment_day, 'DD.MM.YYYY') || ', gelmedi. Yeniden aranacak.', p_now);

    v_ids := v_ids || r.id;
  end loop;

  if cardinality(v_ids) > 0 then
    delete from public.daily_assignments d
    where d.tenant_id = p_tenant and d.customer_id = any(v_ids) and d.day >= v_today;

    perform public._audit(p_tenant, null, 'return_missed_appointments', 'tenant', p_tenant,
      jsonb_build_object('day', v_today, 'returned', cardinality(v_ids), 'cap', v_cap, 'used_before', v_used));
  end if;

  return cardinality(v_ids);
end;
$$;

revoke execute on function public._return_missed_for(uuid, timestamptz) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- _return_missed_at: dağıtım saati geçmiş her kiracı için dönüş. Kiracı hatası diğerlerini ve dağıtımı
-- durdurmaz (alt işlem geri alınır, uyarı yazılır).
-- ---------------------------------------------------------------------------
create or replace function public._return_missed_at(p_now timestamptz)
returns int
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_local timestamp := p_now at time zone 'Europe/Istanbul';
  v_total int := 0;
  t record;
begin
  for t in
    select s.tenant_id from public.tenant_settings s
    where v_local::time >= make_time(s.distribution_hour, s.distribution_minute, 0)
    order by s.tenant_id
  loop
    begin
      v_total := v_total + public._return_missed_for(t.tenant_id, p_now);
    exception when others then
      raise warning 'Geciken randevu dönüşü başarısız (kiracı %): %', t.tenant_id, sqlerrm;
    end;
  end loop;
  return v_total;
end;
$$;

revoke execute on function public._return_missed_at(timestamptz) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- run_scheduled_distribution: gövde 20261005000700_schedule_minutes.sql ile aynı; önce geciken dönüşü.
-- ---------------------------------------------------------------------------
create or replace function public.run_scheduled_distribution()
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._return_missed_at(now());
  return public._scheduled_distribution_at(now());
end;
$$;

revoke execute on function public.run_scheduled_distribution() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- rules_summary_text: gövde 20261004000400_rpc.sql ile aynı; sona geciken randevu kuralı cümlesi eklendi
-- (ekrandaki canlı önizleme src/components/ayarlar/shared.ts rulesSummary ile aynı metin). ACL değişmez.
-- ---------------------------------------------------------------------------
create or replace function public.rules_summary_text()
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public.current_member();
  s public.tenant_settings;
begin
  select * into s from public.tenant_settings where tenant_id = m.tenant_id;
  if not found then
    raise exception 'Kiracı ayarları bulunamadı.' using errcode = 'P0002';
  end if;
  return format(
    'Ulaşılamayan müşteri aynı gün tekrar aranır. %s başarısız denemeden sonra havuza düşer ve %s gün sonra listeye geri çıkar. Havuza en fazla %s kez düşer, sonra ''ulaşılamadı'' olarak kapanır. Randevusundan 7 gün geçip gelmeyen müşteri yeniden aranacaklara döner.',
    s.max_attempts, s.pool_wait_days, s.max_rounds);
end;
$$;
