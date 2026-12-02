-- Huni v2, Yayın 4. adım (docs/spec-huni-v2.md): eski aşama anahtarları kapanır.
--  * set_pipeline_stage yalnız yeni 5 anahtarı kabul eder: appointment, rejected, declined, thinking, completed.
--  * Kısıtlar DEĞİŞMEZ: pipeline_events geçmiş olaylarda eski anahtarları ve 'missed_appointment' sistem olayını
--    taşır; customers kısıtı da eski anahtarları kabul etmeye devam eder (taşıma fonksiyonu _huni_v2_migrate ve
--    testi eski anahtarlı satıra dayanır). Uygulama yolları artık eski anahtar yazmaz: log_call (Migration B) ve
--    set_pipeline_stage (bu migration). Canlıda eski anahtarda müşteri yok (2026-12-02 sayımı).

-- ---------------------------------------------------------------------------
-- set_pipeline_stage: gövde 20261202000100_huni_v2_additive.sql ile aynı. Değişen yalnız geçerli anahtar listesi
-- ve kapanış listesinden eski 'not_interested'in çıkması.
-- ---------------------------------------------------------------------------
create or replace function public.set_pipeline_stage(
  p_customer uuid,
  p_stage text,
  p_note text default null
)
returns public.customers
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public.current_member();
  c public.customers;
  v_note text := nullif(btrim(p_note), '');
  v_enter_appt boolean;
begin
  if p_stage is null or p_stage not in ('appointment', 'rejected', 'declined', 'thinking', 'completed') then
    raise exception 'Geçersiz huni aşaması.' using errcode = '22023';
  end if;

  select * into c from public.customers
  where id = p_customer and tenant_id = m.tenant_id
  for update;
  if not found or not public._can_manage(m, c) then
    raise exception 'Müşteri bulunamadı veya bu müşteri için işlem yetkiniz yok.' using errcode = '42501';
  end if;

  v_enter_appt := p_stage = 'appointment' and c.pipeline_stage is distinct from 'appointment';

  update public.customers set
    pipeline_stage = p_stage,
    call_status = case when p_stage in ('completed', 'rejected', 'declined') then 'done' else call_status end,
    appointment_day = case when v_enter_appt then null else appointment_day end,
    appointment_time = case when v_enter_appt then null else appointment_time end,
    updated_at = now()
  where id = c.id
  returning * into c;

  insert into public.pipeline_events (tenant_id, customer_id, member_id, stage, note)
  values (m.tenant_id, c.id, m.id, p_stage, v_note);

  perform public._audit(m.tenant_id, m.id, 'set_pipeline_stage', 'customer', c.id,
    jsonb_build_object('stage', p_stage));
  return c;
end;
$$;

revoke execute on function public.set_pipeline_stage(uuid, text, text) from public, anon;
grant execute on function public.set_pipeline_stage(uuid, text, text) to authenticated;
