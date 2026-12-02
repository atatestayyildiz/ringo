-- Geciken randevular, inceleme düzeltmeleri (20261203000200_missed_appointments.sql üzerine):
--  1. Günlük sınır audit_log'daki 'return_missed_appointments' kayıtlarının returned toplamından hesaplanır.
--     pipeline_events müşteri silinince kayıtlarını da sildiği (on delete cascade) için sayım düşer ve sınır aşılırdı.
--  2. Satır hatası turu durdurmaz: her müşteri alt işlemde döner; hata veren atlanır, id'si audit'e yazılır
--     (en eski önce seçildiği için hatalı tek satır her 5 dakikada turu başa sarardı). Kiracı düzeyindeki hata da
--     audit_log'a 'return_missed_appointments_failed' olarak yazılır (yalnız Postgres günlüğünde kalmaz).
-- Davranış başka yönden değişmez.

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
  v_skipped uuid[] := '{}';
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

  select coalesce(sum((l.data ->> 'returned')::int), 0)::int into v_used
  from public.audit_log l
  where l.tenant_id = p_tenant and l.action = 'return_missed_appointments'
    and l.data ->> 'day' = v_today::text;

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
    begin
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
    exception when others then
      v_skipped := v_skipped || r.id;
    end;
  end loop;

  if cardinality(v_ids) > 0 then
    delete from public.daily_assignments d
    where d.tenant_id = p_tenant and d.customer_id = any(v_ids) and d.day >= v_today;
  end if;

  if cardinality(v_ids) > 0 or cardinality(v_skipped) > 0 then
    perform public._audit(p_tenant, null, 'return_missed_appointments', 'tenant', p_tenant,
      jsonb_build_object('day', v_today, 'returned', cardinality(v_ids), 'cap', v_cap, 'used_before', v_used)
      || case when cardinality(v_skipped) > 0 then jsonb_build_object('skipped', to_jsonb(v_skipped)) else '{}'::jsonb end);
  end if;

  return cardinality(v_ids);
end;
$$;

revoke execute on function public._return_missed_for(uuid, timestamptz) from public, anon, authenticated, service_role;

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
      begin
        perform public._audit(t.tenant_id, null, 'return_missed_appointments_failed', 'tenant', t.tenant_id,
          jsonb_build_object('error', sqlerrm, 'sqlstate', sqlstate));
      exception when others then
        null;
      end;
    end;
  end loop;
  return v_total;
end;
$$;

revoke execute on function public._return_missed_at(timestamptz) from public, anon, authenticated, service_role;
