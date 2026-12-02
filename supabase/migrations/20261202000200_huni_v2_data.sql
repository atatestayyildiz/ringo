-- Huni v2, Migration B (docs/spec-huni-v2.md "Yayın" 3. adım): veri taşıma + telefonda "İlgilenmiyor".
--  * Eski aşamalar tek seferlik taşınır (_huni_v2_migrate, idempotent): visited/applied -> thinking,
--    approved -> completed, not_interested -> declined (geçmişinde appointment olayı varsa) ya da huniden çıkar.
--  * log_call 'not_interested' artık huniye sokmaz: yalnız aramayı kapatır (call_status='done'), olay yazmaz.
--  * Bağımlılıklar birlikte uyarlanır: _archive_eligible, Meta sinyali (son arama sonucu yolu), rapor hunisi.
--  * set_pipeline_stage eski anahtarları kabul etmeye devam eder (sıkılaştırma 4. adımda).

-- Kilit sırası (deadlock önlemi): log_call/set_pipeline_stage önce customers, sonra pipeline_events yazar.
-- Bu migration da aynı sırayı izler. customers SHARE ROW EXCLUSIVE, taşıma fonksiyonunun
-- "alter table customers disable trigger" kilidiyle aynı seviyedir (aynı işlemde yükseltme gerekmez).
begin;
set local lock_timeout = '5s';
lock table public.customers in share row exclusive mode;
lock table public.pipeline_events in access exclusive mode;

-- ---------------------------------------------------------------------------
-- pipeline_events.migrated: sistem taşıma olayı. Geri izleme için yazılır; rapor sayımlarına girmez
-- (taşıma günü raporunda ~200 "Düşünecek" ve taşıyan yöneticinin "İşlem tamam" primi görünmesin).
-- ---------------------------------------------------------------------------
alter table public.pipeline_events
  add column if not exists migrated boolean not null default false;

-- ---------------------------------------------------------------------------
-- log_call: gövde 20261005000500_appointment_time.sql ile aynı. Değişen yalnız 'not_interested' dalı:
-- pipeline_stage ve pipeline_events yazılmaz, arama kapanır. Sonuç call_attempts ve last_outcome'da durur.
-- ---------------------------------------------------------------------------
create or replace function public.log_call(
  p_customer uuid,
  p_outcome text,
  p_note text default null,
  p_callback_at timestamptz default null,
  p_appointment_day date default null,
  p_appointment_time time default null
)
returns public.customers
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public.current_member();
  s public.tenant_settings;
  c public.customers;
  v_note text := nullif(btrim(p_note), '');
  v_tz constant text := 'Europe/Istanbul';
begin
  if p_outcome is null or p_outcome not in
     ('appointment', 'callback', 'no_answer', 'busy', 'disqualified', 'not_interested', 'wrong_number') then
    raise exception 'Geçersiz arama sonucu. Listeden bir sonuç seçin.' using errcode = '22023';
  end if;

  if p_outcome <> 'appointment' and (p_appointment_day is not null or p_appointment_time is not null) then
    raise exception 'Randevu günü ve saati yalnız "Dükkana gelecek" sonucunda girilebilir.' using errcode = '22023';
  end if;
  if p_appointment_time is not null and p_appointment_day is null then
    raise exception 'Randevu saati için önce gün seçin.' using errcode = '22023';
  end if;
  if p_appointment_day is not null and p_appointment_day < public.tr_today() then
    raise exception 'Randevu günü bugünden önce olamaz.' using errcode = '22023';
  end if;

  select * into c from public.customers
  where id = p_customer and tenant_id = m.tenant_id
  for update;
  if not found or not public._can_work(m, c) then
    raise exception 'Müşteri bulunamadı veya bu müşteri için işlem yetkiniz yok.' using errcode = '42501';
  end if;

  if c.call_status not in ('pending', 'retry') then
    raise exception 'Bu müşteri için arama kaydı açık değil (durum: %).',
      case c.call_status
        when 'pool' then 'havuzda'
        when 'done' then 'tamamlandı'
        when 'unreachable' then 'ulaşılamadı'
        when 'disqualified' then 'uygun değil'
        else c.call_status
      end
      using errcode = '22023';
  end if;

  select * into s from public.tenant_settings where tenant_id = m.tenant_id;
  if not found then
    raise exception 'Kiracı ayarları bulunamadı. Yöneticinize başvurun.' using errcode = 'P0002';
  end if;

  if p_outcome = 'callback' then
    if p_callback_at is null or p_callback_at <= now() then
      raise exception 'Geri arama zamanı gelecekte bir tarih ve saat olmalı.' using errcode = '22023';
    end if;
  end if;

  insert into public.call_attempts (tenant_id, customer_id, member_id, outcome, note, callback_at)
  values (m.tenant_id, c.id, m.id, p_outcome, v_note,
          case when p_outcome = 'callback' then p_callback_at end);

  c.last_outcome := p_outcome;
  c.last_note := v_note;

  case p_outcome
    when 'appointment' then
      c.call_status := 'done';
      c.pipeline_stage := 'appointment';
      c.appointment_day := p_appointment_day;
      c.appointment_time := p_appointment_time;
      insert into public.pipeline_events (tenant_id, customer_id, member_id, stage, note)
      values (m.tenant_id, c.id, m.id, 'appointment', v_note);
    when 'not_interested' then
      -- Huni v2: huniye sokmaz, yalnız aramayı kapatır
      c.call_status := 'done';
      -- Açık huni aşamasındaki (randevu, düşünecek) müşteri huniden çıkar; kapanmışlar (completed, rejected,
      -- declined) aynen kalır. Meta Kayıp sinyali 3 parametreli _meta_signal ile bu yolda da üretilir.
      if c.pipeline_stage in ('appointment', 'thinking') then
        c.pipeline_stage := null;
        c.appointment_day := null;
        c.appointment_time := null;
      end if;
    when 'disqualified', 'wrong_number' then
      c.call_status := 'disqualified';
    when 'callback' then
      c.call_status := 'retry';
      c.next_call_at := p_callback_at;
    else -- no_answer, busy
      c.attempts_in_round := c.attempts_in_round + 1;
      if c.attempts_in_round < s.max_attempts then
        c.call_status := 'retry';
        c.next_call_at := now();
      elsif c.pool_count < s.max_rounds then
        c.call_status := 'pool';
        c.pool_count := c.pool_count + 1;
        c.attempts_in_round := 0;
        c.next_call_at := public.tr_day_start(((now() at time zone v_tz)::date + s.pool_wait_days));
      else
        c.call_status := 'unreachable';
      end if;
  end case;

  update public.customers set
    call_status = c.call_status,
    pipeline_stage = c.pipeline_stage,
    attempts_in_round = c.attempts_in_round,
    pool_count = c.pool_count,
    next_call_at = c.next_call_at,
    last_outcome = c.last_outcome,
    last_note = c.last_note,
    appointment_day = c.appointment_day,
    appointment_time = c.appointment_time,
    updated_at = now()
  where id = c.id
  returning * into c;

  perform public._audit(m.tenant_id, m.id, 'log_call', 'customer', c.id,
    jsonb_build_object('outcome', p_outcome, 'call_status', c.call_status,
                       'attempts_in_round', c.attempts_in_round, 'pool_count', c.pool_count)
    || case when p_outcome = 'appointment'
         then jsonb_build_object('appointment_day', c.appointment_day, 'appointment_time', c.appointment_time)
         else '{}'::jsonb end);
  return c;
end;
$$;

revoke execute on function public.log_call(uuid, text, text, timestamptz, date, time) from public, anon;
grant execute on function public.log_call(uuid, text, text, timestamptz, date, time) to authenticated;

-- ---------------------------------------------------------------------------
-- _archive_eligible: gövde 20261008000400_archive_pool_cycle.sql ile aynı. Kapalı huni aşamalarına declined
-- eklendi (thinking açık, listelenmez). Telefonda "İlgilenmiyor" artık aşama yazmadığından kapanmış ve
-- aşamasız müşteri (done + pipeline_stage null) de uygundur: bu çift yalnız telefonda "İlgilenmiyor"
-- sonucundan doğar (randevu aşama yazar; yeniden açma yolları call_status'u pending yapar). Son arama
-- sonucuna (last_outcome) bağlanmaz: elle not_interested'e çekilmiş, son araması başka sonuçlu müşteriler
-- taşımada aşamasız kalır ve listeden düşmemelidir. Eski not_interested anahtarı 4. adıma kadar kabul edilir.
-- ---------------------------------------------------------------------------
create or replace function public._archive_eligible(c public.customers)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select c.consent
    and c.updated_at < now() - interval '1 day'
    and (
      c.call_status in ('disqualified', 'unreachable')
      or (c.call_status = 'done'
          and (c.pipeline_stage is null or c.pipeline_stage in ('not_interested', 'rejected', 'declined')))
    )
$$;

revoke execute on function public._archive_eligible(public.customers) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Meta sinyali: 3 parametreli sürüm son arama sonucunu da bilir. Telefonda "İlgilenmiyor" (done, aşamasız,
-- last_outcome='not_interested') eskisi gibi 'not_interested' (Kayıp) sinyali üretir. 2 parametreli
-- _meta_signal (20261202000100) değişmez; yalnız onun null döndüğü durumda yeni yol devreye girer.
-- ---------------------------------------------------------------------------
create or replace function public._meta_signal(p_status text, p_stage text, p_last_outcome text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(
    public._meta_signal(p_status, p_stage),
    case when p_status = 'done' and p_stage is null and p_last_outcome = 'not_interested'
         then 'not_interested' end)
$$;

revoke execute on function public._meta_signal(text, text, text) from public, anon, authenticated;

-- Tetikleyici fonksiyonu: gövde 20261008000500_meta_feedback.sql ile aynı; sinyal 3 parametreli sürümden.
create or replace function public._meta_feedback_on_customer()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sig text := public._meta_signal(new.call_status, new.pipeline_stage, new.last_outcome);
  v_lead text;
begin
  if v_sig is null
     or v_sig is not distinct from public._meta_signal(old.call_status, old.pipeline_stage, old.last_outcome) then
    return null;
  end if;
  if new.revive_active then
    return null;
  end if;

  select l.leadgen_id into v_lead
  from public.meta_leads l
  where l.tenant_id = new.tenant_id and l.customer_id = new.id and l.result in ('inserted', 'reopened')
  order by l.received_at desc nulls last
  limit 1;
  if v_lead is null then
    return null;
  end if;

  insert into public.meta_feedback_events (tenant_id, leadgen_id, customer_id, signal, event_time)
  values (new.tenant_id, v_lead, new.id, v_sig, now())
  on conflict (tenant_id, leadgen_id, signal) do nothing;
  return null;
end;
$$;

revoke execute on function public._meta_feedback_on_customer() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- _report_range: gövde 20261008000300_archive_calls.sql ile aynı. Değişenler ("Huni v2" yorumlu):
--  * pe: taşıma olayları (migrated) sayılmaz.
--  * not_interested: huni olayı (eski) ya da telefonda "İlgilenmiyor" araması (yeni) olan farklı müşteri.
--    Eski dönemde log_call ikisini birden yazdığından geçmiş aralıkların sayısı değişmez.
--  * totals'a yeni alanlar: thinking, declined. Mevcut alanlar aynen.
-- ---------------------------------------------------------------------------
create or replace function public._report_range(p_tenant uuid, p_member uuid, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_start timestamptz;
  v_end timestamptz;
  v_tz constant text := 'Europe/Istanbul';
  v_result jsonb;
begin
  if p_tenant is null then
    raise exception 'Raporları görme yetkiniz yok.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Tarih aralığı geçersiz.' using errcode = '22023';
  end if;
  if p_to - p_from > 365 then
    raise exception 'Rapor aralığı en fazla 366 gün olabilir.' using errcode = '22023';
  end if;
  if p_member is not null
     and not exists (select 1 from public.members x where x.id = p_member and x.tenant_id = p_tenant) then
    raise exception 'Bu çalışanın raporunu görme yetkiniz yok.' using errcode = '42501';
  end if;

  v_start := public.tr_day_start(p_from);
  v_end := public.tr_day_start(p_to + 1);

  with
  att as materialized (
    select a.customer_id, a.member_id, a.outcome, a.archive,
           (a.created_at at time zone v_tz)::date as dy,
           a.outcome in ('appointment', 'callback', 'not_interested', 'disqualified') as is_reached
    from public.call_attempts a
    where a.tenant_id = p_tenant and a.created_at >= v_start and a.created_at < v_end
      and (p_member is null or a.member_id = p_member)
  ),
  pe as materialized (
    select e.customer_id, e.member_id, e.stage
    from public.pipeline_events e
    where e.tenant_id = p_tenant and e.created_at >= v_start and e.created_at < v_end
      and not e.migrated -- Huni v2: taşıma olayları rapora girmez
      and (p_member is null
           or e.member_id = p_member
           or exists (select 1 from public.customers c
                      where c.id = e.customer_id and c.tenant_id = p_tenant and c.assigned_to = p_member)
           or exists (select 1 from public.call_attempts a2
                      where a2.customer_id = e.customer_id and a2.tenant_id = p_tenant and a2.member_id = p_member))
  ),
  fn as (
    select
      count(distinct customer_id) filter (where stage = 'visited')::int as visited,
      count(distinct customer_id) filter (where stage = 'applied')::int as applied,
      count(distinct customer_id) filter (where stage = 'approved')::int as approved,
      count(distinct customer_id) filter (where stage = 'completed')::int as completed,
      count(distinct customer_id) filter (where stage = 'rejected')::int as rejected,
      -- Huni v2: telefonda "İlgilenmiyor" araması da sayılır (artık huni olayı yazmaz)
      (select count(*)::int from (
         select x.customer_id from pe x where x.stage = 'not_interested'
         union
         select y.customer_id from att y where y.outcome = 'not_interested') ni) as not_interested,
      count(distinct customer_id) filter (where stage = 'thinking')::int as thinking,
      count(distinct customer_id) filter (where stage = 'declined')::int as declined
    from pe
  ),
  au as (
    select
      count(*) filter (where l.data ->> 'call_status' = 'pool')::int as pooled,
      count(*) filter (where l.data ->> 'call_status' = 'unreachable')::int as unreachable
    from public.audit_log l
    where l.tenant_id = p_tenant and l.action = 'log_call'
      and l.created_at >= v_start and l.created_at < v_end
      and (p_member is null or l.member_id = p_member)
  ),
  t as (
    select
      (select count(*) from att)::int as attempts,
      (select count(distinct customer_id) from att)::int as customers_called,
      (select count(distinct customer_id) from att where is_reached)::int as reached,
      (select count(*) from att where outcome = 'appointment')::int as appointments,
      (select count(*) from att where outcome = 'disqualified')::int as disqualified,
      (select count(*) from public.customers c
        where c.tenant_id = p_tenant and c.created_at >= v_start and c.created_at < v_end
          and (p_member is null or c.assigned_to = p_member))::int as new_customers,
      (select count(*) from public.daily_assignments d
        where d.tenant_id = p_tenant and d.day between p_from and p_to
          and (p_member is null or d.member_id = p_member))::int as assigned
  ),
  att_m as (
    select member_id,
      count(*)::int as attempts,
      count(distinct customer_id)::int as customers_called,
      count(distinct customer_id) filter (where is_reached)::int as reached,
      count(*) filter (where outcome = 'appointment')::int as appointments
    from att group by member_id
  ),
  pe_m as (
    select member_id,
      count(distinct customer_id) filter (where stage = 'completed')::int as completed
    from pe group by member_id
  ),
  bm as (
    select mm.id as member_id, mm.full_name,
      coalesce(am.attempts, 0) as attempts,
      coalesce(am.customers_called, 0) as customers_called,
      coalesce(am.reached, 0) as reached,
      coalesce(am.appointments, 0) as appointments,
      coalesce(pm.completed, 0) as completed
    from public.members mm
    left join att_m am on am.member_id = mm.id
    left join pe_m pm on pm.member_id = mm.id
    where mm.tenant_id = p_tenant
      and (case when p_member is null
                then (mm.is_active and mm.role = 'agent') or am.member_id is not null or pm.member_id is not null
                else mm.id = p_member end)
  ),
  bd as (
    select g.d as day,
      count(a.customer_id)::int as attempts,
      count(distinct a.customer_id) filter (where a.is_reached)::int as reached,
      count(a.customer_id) filter (where a.outcome = 'appointment')::int as appointments
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as g(d)
    left join att a on a.dy = g.d::date
    group by g.d
  ),
  bo as (
    select outcome, count(*)::int as cnt from att group by outcome
  ),
  att_c as (
    -- geçmiş dönem: kaynak ve operatör performansı yalnız normal (bugünkü form) aramalarını sayar
    select customer_id, count(*) filter (where outcome = 'appointment')::int as appts
    from att where not archive group by customer_id
  ),
  pe_c as (
    select distinct customer_id from pe where stage = 'completed'
  ),
  cs as (
    select c.id,
      coalesce(nullif(btrim(c.source_detail), ''), 'Belirtilmemiş') as src,
      coalesce(c.operator, 'Bilinmiyor') as op,
      ac.customer_id is not null as called,
      pc.customer_id is not null as completed,
      coalesce(ac.appts, 0) as appts
    from public.customers c
    left join att_c ac on ac.customer_id = c.id
    left join pe_c pc on pc.customer_id = c.id
    where c.tenant_id = p_tenant
      and (ac.customer_id is not null or pc.customer_id is not null)
  ),
  bs as (
    select src, count(*) filter (where called)::int as customers, sum(appts)::int as appointments,
           count(*) filter (where completed)::int as completed
    from cs group by src
  ),
  bop as (
    select op, count(*) filter (where called)::int as customers,
           count(*) filter (where completed)::int as completed
    from cs group by op
  ),
  -- geçmiş dönem: alınan müşteri sayısı audit kaydından, arama sayaçları arşiv bayraklı aramalardan
  arc_cl as (
    select l.member_id, count(*)::int as claimed
    from public.audit_log l
    where l.tenant_id = p_tenant and l.action = 'archive_claim'
      and l.created_at >= v_start and l.created_at < v_end
      and (p_member is null or l.member_id = p_member)
    group by l.member_id
  ),
  arc_m as (
    select member_id,
      count(*)::int as attempts,
      count(distinct customer_id)::int as customers_called,
      count(distinct customer_id) filter (where is_reached)::int as reached,
      count(*) filter (where outcome = 'appointment')::int as appointments
    from att where archive group by member_id
  ),
  arc_done as (
    select count(distinct pe.customer_id)::int as completed
    from pe
    where pe.stage = 'completed' and exists (select 1 from att a where a.archive and a.customer_id = pe.customer_id)
  ),
  arc_bm as (
    select mm.id as member_id, mm.full_name,
      coalesce(cl.claimed, 0) as claimed,
      coalesce(am.attempts, 0) as attempts,
      coalesce(am.customers_called, 0) as customers_called,
      coalesce(am.reached, 0) as reached,
      coalesce(am.appointments, 0) as appointments
    from public.members mm
    left join arc_cl cl on cl.member_id = mm.id
    left join arc_m am on am.member_id = mm.id
    where mm.tenant_id = p_tenant and (cl.member_id is not null or am.member_id is not null)
  )
  select jsonb_build_object(
    'scope', case when p_member is null then 'team' else 'member' end,
    'member_id', p_member,
    'totals', jsonb_build_object(
      'attempts', t.attempts,
      'customers_called', t.customers_called,
      'reached', t.reached,
      'appointments', t.appointments,
      'visited', fn.visited,
      'applied', fn.applied,
      'approved', fn.approved,
      'completed', fn.completed,
      'rejected', fn.rejected,
      'not_interested', fn.not_interested,
      'thinking', fn.thinking,
      'declined', fn.declined,
      'disqualified', t.disqualified,
      'pooled', au.pooled,
      'unreachable', au.unreachable,
      'new_customers', t.new_customers,
      'assigned', t.assigned
    ),
    'rates', jsonb_build_object(
      'reach_rate', case when t.customers_called = 0 then 0 else least(1, round(t.reached::numeric / t.customers_called, 4)) end,
      'appointment_rate', case when t.reached = 0 then 0 else least(1, round(t.appointments::numeric / t.reached, 4)) end,
      'visit_rate', case when t.appointments = 0 then 0 else least(1, round(fn.visited::numeric / t.appointments, 4)) end,
      'close_rate', case when t.appointments = 0 then 0 else least(1, round(fn.completed::numeric / t.appointments, 4)) end
    ),
    'by_member', coalesce((select jsonb_agg(jsonb_build_object(
        'member_id', bm.member_id, 'full_name', bm.full_name, 'attempts', bm.attempts,
        'customers_called', bm.customers_called, 'reached', bm.reached, 'appointments', bm.appointments, 'completed', bm.completed)
        order by bm.full_name, bm.member_id) from bm), '[]'::jsonb),
    'by_day', coalesce((select jsonb_agg(jsonb_build_object(
        'day', bd.day::date, 'attempts', bd.attempts, 'reached', bd.reached, 'appointments', bd.appointments)
        order by bd.day) from bd), '[]'::jsonb),
    'by_outcome', coalesce((select jsonb_agg(jsonb_build_object('outcome', bo.outcome, 'count', bo.cnt)
        order by bo.cnt desc, bo.outcome) from bo), '[]'::jsonb),
    'by_source', coalesce((select jsonb_agg(jsonb_build_object(
        'source_detail', bs.src, 'customers', bs.customers, 'appointments', bs.appointments, 'completed', bs.completed)
        order by bs.customers desc, bs.src) from bs), '[]'::jsonb),
    'by_operator', coalesce((select jsonb_agg(jsonb_build_object(
        'operator', bop.op, 'customers', bop.customers, 'completed', bop.completed)
        order by bop.customers desc, bop.op) from bop), '[]'::jsonb),
    'archive', jsonb_build_object(
      'claimed', coalesce((select sum(claimed) from arc_cl), 0)::int,
      'attempts', coalesce((select sum(attempts) from arc_m), 0)::int,
      'customers_called', (select count(distinct customer_id) from att where archive)::int,
      'reached', (select count(distinct customer_id) from att where archive and is_reached)::int,
      'appointments', (select count(*) from att where archive and outcome = 'appointment')::int,
      'completed', (select completed from arc_done),
      'by_member', coalesce((select jsonb_agg(jsonb_build_object(
          'member_id', ab.member_id, 'full_name', ab.full_name, 'claimed', ab.claimed, 'attempts', ab.attempts,
          'customers_called', ab.customers_called, 'reached', ab.reached, 'appointments', ab.appointments)
          order by ab.full_name, ab.member_id) from arc_bm ab), '[]'::jsonb)
    )
  )
  into v_result
  from t, fn, au;

  return v_result;
end;
$$;

revoke execute on function public._report_range(uuid, uuid, date, date) from public, anon, authenticated;
grant execute on function public._report_range(uuid, uuid, date, date) to service_role;

-- ---------------------------------------------------------------------------
-- _huni_v2_migrate: tek seferlik, idempotent veri taşıma. Yalnız eski aşamalardaki (visited, applied, approved,
-- not_interested) müşterilere dokunur; ikinci çalıştırmada aday kalmaz. 4. adıma kadar eski anahtarla yeni
-- kayıt oluşursa yeniden çağrılabilir.
--  * Olay üyesi (pipeline_events.member_id NOT NULL, kiracı içi FK): kiracının en eski aktif yöneticisi;
--    yoksa en eski yönetici, o da yoksa en eski üye. Hiç üye yoksa aşama yine taşınır, olay yazılmaz
--    (sayılır: events_skipped_no_member). Olay notu 'Huni v2 geçişi', migrated = true (rapora girmez).
--  * Huniden çıkan (not_interested, appointment olayı yok) müşteri için olay yazılmaz: aşama null olur,
--    pipeline_events.stage null kabul etmez ve "İlgilenmiyor" sonucu arama geçmişinde zaten durur.
--  * Her taşınan müşteri için audit_log 'huni_v2_migrate' (member_id null = sistem, from/to aşama).
--  * Meta: taşıma toplu düzeltmedir, reklam sinyali değildir. customers_meta_feedback tetikleyicisi taşıma
--    süresince kapatılır (applied->thinking, approved->completed, not_interested->declined yeni sinyal üretirdi).
--  * updated_at korunur: customers_before_write her güncellemede now() yazar; kapatılmazsa arşiv uygunluğu
--    (1 gün kuralı) ve arşivdeki kapanış tarihi (closed_at = updated_at) bozulur. Telefon zaten normalize.
--  * Tetikleyici kapatma ALTER TABLE'dır: işlem sonunda açılır, hata olursa işlemle birlikte geri alınır.
-- ---------------------------------------------------------------------------
create or replace function public._huni_v2_migrate()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_note constant text := 'Huni v2 geçişi';
  r record;
  v_new text;
  v_member uuid;
  v_tenant uuid;
  n_thinking int := 0;
  n_completed int := 0;
  n_declined int := 0;
  n_cleared int := 0;
  n_cleared_other_outcome int := 0;
  n_no_member int := 0;
begin
  alter table public.customers disable trigger customers_meta_feedback;
  alter table public.customers disable trigger customers_before_write;

  for r in
    select c.id, c.tenant_id, c.pipeline_stage, c.last_outcome,
           exists (select 1 from public.pipeline_events e
                   where e.tenant_id = c.tenant_id and e.customer_id = c.id and e.stage = 'appointment') as had_appt
    from public.customers c
    where c.pipeline_stage in ('visited', 'applied', 'approved', 'not_interested')
    order by c.tenant_id, c.id
  loop
    v_new := case
      when r.pipeline_stage in ('visited', 'applied') then 'thinking'
      when r.pipeline_stage = 'approved' then 'completed'
      when r.had_appt then 'declined'
      else null
    end;

    update public.customers set pipeline_stage = v_new where id = r.id;

    if v_tenant is distinct from r.tenant_id then
      v_tenant := r.tenant_id;
      select m.id into v_member
      from public.members m
      where m.tenant_id = r.tenant_id
      order by (m.role = 'manager' and m.is_active) desc, (m.role = 'manager') desc, m.is_active desc,
               m.created_at nulls last, m.id
      limit 1;
    end if;

    if v_new is not null then
      if v_member is not null then
        insert into public.pipeline_events (tenant_id, customer_id, member_id, stage, note, migrated)
        values (r.tenant_id, r.id, v_member, v_new, v_note, true);
      else
        n_no_member := n_no_member + 1;
      end if;
    end if;

    perform public._audit(r.tenant_id, null, 'huni_v2_migrate', 'customer', r.id,
      jsonb_build_object('from', r.pipeline_stage, 'to', v_new));

    case v_new
      when 'thinking' then n_thinking := n_thinking + 1;
      when 'completed' then n_completed := n_completed + 1;
      when 'declined' then n_declined := n_declined + 1;
      else
        n_cleared := n_cleared + 1;
        if r.last_outcome is distinct from 'not_interested' then
          n_cleared_other_outcome := n_cleared_other_outcome + 1;
        end if;
    end case;
  end loop;

  alter table public.customers enable trigger customers_before_write;
  alter table public.customers enable trigger customers_meta_feedback;

  return jsonb_build_object(
    'thinking', n_thinking,
    'completed', n_completed,
    'declined', n_declined,
    'cleared', n_cleared,
    'cleared_other_outcome', n_cleared_other_outcome,
    'events_skipped_no_member', n_no_member);
end;
$$;

-- Kalıcı kalır ama yalnız sahibi (postgres) çağırabilir; uygulama rollerine kapalı.
revoke execute on function public._huni_v2_migrate() from public, anon, authenticated, service_role;

-- Taşımayı çalıştır
select public._huni_v2_migrate();

commit;
