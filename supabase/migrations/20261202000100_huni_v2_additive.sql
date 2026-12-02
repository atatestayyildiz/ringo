-- Huni v2, Migration A (docs/spec-huni-v2.md "Yayın" 1. adım): yalnız ekleme.
-- Canlıdaki eski arayüz bozulmaz: eski 7 aşama anahtarı geçerli kalır, yeni anahtarlar (thinking, declined)
-- da kabul edilir. Geciken randevu kuralı için kolonlar eklenir; kural bu migration'da yazılmaz.
-- log_call bu migration'da DEĞİŞMEZ: telefonda "İlgilenmiyor" -> pipeline_stage='not_interested'
-- arşiv uygunluğu (_archive_eligible), Meta sinyali (_meta_signal) ve rapor hunisi tarafından kullanılıyor;
-- davranış değişikliği bunlarla birlikte veri taşıma adımında (Migration B) yapılır.

-- ---------------------------------------------------------------------------
-- Aşama kısıtları: eski 7 anahtar + thinking + declined
-- ---------------------------------------------------------------------------
alter table public.customers drop constraint customers_pipeline_stage_check;
alter table public.customers add constraint customers_pipeline_stage_check
  check (pipeline_stage in ('appointment', 'visited', 'applied', 'approved', 'rejected', 'completed',
                            'not_interested', 'thinking', 'declined'));

alter table public.pipeline_events drop constraint pipeline_events_stage_check;
alter table public.pipeline_events add constraint pipeline_events_stage_check
  check (stage in ('appointment', 'visited', 'applied', 'approved', 'rejected', 'completed',
                   'not_interested', 'thinking', 'declined'));

-- ---------------------------------------------------------------------------
-- Geciken randevu kolonları. Yalnız DB fonksiyonları yazar: customers için istemciye kolon bazlı
-- UPDATE yetkisi (20261005000500_appointment_time.sql) bu kolonları kapsamaz, yeni grant verilmez.
-- missed_daily_cap mağaza ayarıdır; tenant_settings'in mevcut yönetici yetkisini izler.
-- ---------------------------------------------------------------------------
alter table public.customers
  add column missed_appointments int not null default 0,
  add column returned_reason text
    constraint customers_returned_reason_check check (returned_reason in ('missed_appointment')),
  add column returned_at timestamptz;

alter table public.tenant_settings
  add column missed_daily_cap int not null default 50
    constraint tenant_settings_missed_daily_cap_check check (missed_daily_cap between 1 and 1000);

-- ---------------------------------------------------------------------------
-- set_pipeline_stage: gövde 20261012000100_owner_actions.sql ile aynı (yetki _can_manage, randevuya
-- girişte gün/saat null, pipeline_events + audit). Değişen: geçerli anahtarlara thinking ve declined
-- eklendi; declined da kapanış aşaması (call_status='done'). thinking açık kalır.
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
  if p_stage is null or p_stage not in
     ('appointment', 'visited', 'applied', 'approved', 'rejected', 'completed', 'not_interested',
      'thinking', 'declined') then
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
    call_status = case when p_stage in ('completed', 'rejected', 'not_interested', 'declined') then 'done' else call_status end,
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

-- ---------------------------------------------------------------------------
-- _meta_signal: gövde 20261008000500_meta_feedback.sql ile aynı. Yeni aşamalar mevcut sinyal
-- değerlerine eşlenir (canlıdaki gönderici yeni değer bilmeden çalışır, kısıt değişmez):
-- thinking -> 'visited' (Uygun), declined -> 'rejected' (Kayıp). Eski eşlemeler aynen.
-- ---------------------------------------------------------------------------
create or replace function public._meta_signal(p_status text, p_stage text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select case
    when p_stage in ('appointment', 'visited', 'applied', 'approved', 'completed', 'rejected', 'not_interested') then p_stage
    when p_stage = 'thinking' then 'visited'
    when p_stage = 'declined' then 'rejected'
    when p_status = 'disqualified' then 'disqualified'
    when p_status = 'unreachable' then 'unreachable'
    else null
  end
$$;

revoke execute on function public._meta_signal(text, text) from public, anon, authenticated;
