-- Cihaz talebi düzeltmeleri (inceleme bulguları): düzenlemede imei/not anahtarı yoksa korunur, talep tarihi
-- en fazla 365 gün geriye, arama rakam modu yalnız rakam girdisinde, müşteri satırı kilidi + FK hatası çevirisi.
-- İmzalar aynı (overload yok).
begin;

create or replace function public.device_save_request(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  me public.members := public.current_member();
  v_id uuid;
  v_customer uuid;
  v_dealer uuid;
  v_operator text;
  v_brand text;
  v_model text;
  v_imei text;
  v_note text;
  v_on date;
  c public.customers;
  d public.device_dealers;
  old public.device_requests;
  r public.device_requests;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Talep bilgisi eksik.' using errcode = '22023';
  end if;
  v_id := public._stock_uuid(p ->> 'id');
  if nullif(btrim(coalesce(p ->> 'id', '')), '') is not null and v_id is null then
    raise exception 'Talep bulunamadı.' using errcode = '22023';
  end if;
  if v_id is not null then
    select * into old from public.device_requests x where x.id = v_id and x.tenant_id = me.tenant_id for update;
    if not found then
      raise exception 'Talep bulunamadı.' using errcode = '22023';
    end if;
    if old.status <> 'waiting' then
      raise exception 'Yalnız bekleyen talep düzenlenir.' using errcode = '22023';
    end if;
  end if;

  -- Müşteri
  v_customer := public._stock_uuid(p ->> 'customer_id');
  if v_customer is null and v_id is null then
    raise exception 'Müşteri seçin.' using errcode = '22023';
  end if;
  if v_customer is not null and (v_id is null or v_customer is distinct from old.customer_id) then
    select * into c from public.customers x where x.id = v_customer and x.tenant_id = me.tenant_id for key share;
    if not found then
      raise exception 'Müşteri bulunamadı.' using errcode = '22023';
    end if;
  end if;

  -- Cihaz
  v_operator := btrim(coalesce(p ->> 'operator', ''));
  if v_operator not in ('VF', 'TC', 'TT') then
    raise exception 'Operatör seçin.' using errcode = '22023';
  end if;
  v_brand := btrim(regexp_replace(coalesce(p ->> 'brand', ''), '\s+', ' ', 'g'));
  v_model := btrim(regexp_replace(coalesce(p ->> 'model', ''), '\s+', ' ', 'g'));
  if char_length(v_brand) not between 1 and 60 then
    raise exception 'Marka 1-60 karakter olmalı.' using errcode = '22023';
  end if;
  if char_length(v_model) not between 1 and 100 then
    raise exception 'Model 1-100 karakter olmalı.' using errcode = '22023';
  end if;
  if v_id is not null and not (p ? 'imei') then
    v_imei := old.imei;
  else
    v_imei := public._device_imei(p ->> 'imei');
  end if;
  perform public._device_imei_free(me.tenant_id, v_imei, v_id);

  -- Bayi
  v_dealer := public._stock_uuid(p ->> 'dealer_id');
  if v_dealer is null then
    raise exception 'Bayi seçin.' using errcode = '22023';
  end if;
  select * into d from public.device_dealers x where x.id = v_dealer and x.tenant_id = me.tenant_id;
  if not found then
    raise exception 'Bayi bulunamadı.' using errcode = '22023';
  end if;
  if not d.is_active and (v_id is null or v_dealer is distinct from old.dealer_id) then
    raise exception 'Pasif bayi seçilemez.' using errcode = '22023';
  end if;

  -- Tarih ve not
  v_on := public._stock_date(p ->> 'requested_on', 'Talep tarihi');
  if v_on is null then
    v_on := case when v_id is null then public.tr_today() else old.requested_on end;
  end if;
  if v_on > public.tr_today() then
    raise exception 'Talep tarihi ileri bir gün olamaz.' using errcode = '22023';
  end if;
  if v_on < public.tr_today() - 365 then
    raise exception 'Talep tarihi bir yıldan eski olamaz.' using errcode = '22023';
  end if;
  if v_id is not null and not (p ? 'note') then
    v_note := old.note;
  else
    v_note := nullif(btrim(coalesce(p ->> 'note', '')), '');
  end if;
  if char_length(v_note) > 500 then
    raise exception 'Not en fazla 500 karakter olabilir.' using errcode = '22023';
  end if;

  begin
    if v_id is null then
      insert into public.device_requests (tenant_id, customer_id, customer_name, customer_phone, operator, brand,
                                          model, imei, dealer_id, requested_on, note, created_by, updated_by)
      values (me.tenant_id, c.id, c.full_name, c.phone, v_operator, v_brand, v_model, v_imei, v_dealer, v_on,
              v_note, me.id, me.id)
      returning * into r;
    else
      update public.device_requests x
      set customer_id = coalesce(c.id, x.customer_id),
          customer_name = coalesce(c.full_name, x.customer_name),
          customer_phone = coalesce(c.phone, x.customer_phone),
          operator = v_operator, brand = v_brand, model = v_model, imei = v_imei, dealer_id = v_dealer,
          requested_on = v_on, note = v_note, updated_by = me.id, updated_at = now()
      where x.id = v_id
      returning * into r;
    end if;
  exception
    when unique_violation then
      raise exception 'Bu IMEI başka bir açık talepte kayıtlı.' using errcode = '23505';
    when foreign_key_violation then
      raise exception 'Müşteri bulunamadı.' using errcode = '22023';
  end;
  return to_jsonb(r);
end;
$$;

create or replace function public.device_list(
  p_filter text default 'waiting',
  p_q text default null,
  p_limit int default 50,
  p_offset int default 0,
  p_customer uuid default null,
  p_dealer uuid default null
)
returns table (
  id uuid,
  customer_id uuid,
  customer_name text,
  customer_phone text,
  can_view_customer boolean,
  operator text,
  brand text,
  model text,
  imei text,
  dealer_id uuid,
  dealer_name text,
  dealer_phone text,
  dealer_is_active boolean,
  requested_on date,
  note text,
  status text,
  arrived_on date,
  arrived_at timestamptz,
  arrived_by_name text,
  cancel_reason text,
  cancelled_at timestamptz,
  cancelled_by_name text,
  reopen_reason text,
  reopened_at timestamptz,
  reopened_by_name text,
  created_at timestamptz,
  created_by_name text,
  updated_at timestamptz,
  days_waiting int,
  is_overdue boolean,
  total_count int
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  me public.members := public.current_member();
  v_filter text := coalesce(nullif(btrim(p_filter), ''), 'waiting');
  v_today date := public.tr_today();
  v_delay int;
  v_like text := public._device_like(p_q);
  v_digits text := regexp_replace(coalesce(p_q, ''), '[^0-9]', '', 'g');
  v_phone text := public.normalize_tr_phone(p_q);
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
begin
  if v_filter not in ('waiting', 'overdue', 'arrived', 'cancelled', 'all') then
    raise exception 'Süzgeç geçersiz.' using errcode = '22023';
  end if;
  select s.device_delay_days into v_delay from public.tenant_settings s where s.tenant_id = me.tenant_id;
  v_delay := coalesce(v_delay, 7);
  if char_length(v_digits) < 3 or coalesce(p_q, '') !~ '^[0-9[:space:]+()-]+$' then
    v_digits := null;
  end if;

  return query
  with base as (
    select r.*, d.name as d_name, d.phone as d_phone, d.is_active as d_active,
           (r.status = 'waiting' and v_today - r.requested_on > v_delay) as overdue
    from public.device_requests r
    join public.device_dealers d on d.id = r.dealer_id and d.tenant_id = r.tenant_id
    where r.tenant_id = me.tenant_id
      and (p_customer is null or r.customer_id = p_customer)
      and (p_dealer is null or r.dealer_id = p_dealer)
      and (p_q is null or btrim(p_q) = ''
           or (v_like is not null and (public._stock_norm(r.customer_name) like v_like
                                       or public._stock_norm(r.brand || ' ' || r.model) like v_like
                                       or d.name_norm like v_like))
           or (v_digits is not null and (r.customer_phone like '%' || v_digits || '%'
                                         or r.imei like '%' || v_digits || '%'))
           or (v_digits is not null and v_phone is not null and r.customer_phone = v_phone))
  ),
  f as (
    select b.* from base b
    where case v_filter
            when 'waiting' then b.status = 'waiting'
            when 'overdue' then b.overdue
            when 'arrived' then b.status = 'arrived'
            when 'cancelled' then b.status = 'cancelled'
            else true
          end
  )
  select f.id, f.customer_id, f.customer_name, f.customer_phone,
         (f.customer_id is not null and public._can_view(me, cu)),
         f.operator, f.brand, f.model, f.imei, f.dealer_id, f.d_name, f.d_phone, f.d_active,
         f.requested_on, f.note, f.status, f.arrived_on, f.arrived_at, ma.full_name,
         f.cancel_reason, f.cancelled_at, mc.full_name, f.reopen_reason, f.reopened_at, mr.full_name,
         f.created_at, mk.full_name, f.updated_at,
         case f.status
           when 'waiting' then v_today - f.requested_on
           when 'arrived' then f.arrived_on - f.requested_on
         end,
         f.overdue,
         (count(*) over ())::int
  from f
  left join public.customers cu on cu.id = f.customer_id and cu.tenant_id = f.tenant_id
  left join public.members ma on ma.id = f.arrived_by
  left join public.members mc on mc.id = f.cancelled_by
  left join public.members mr on mr.id = f.reopened_by
  left join public.members mk on mk.id = f.created_by
  order by
    case when v_filter in ('waiting', 'overdue') then f.requested_on end asc,
    case when v_filter = 'arrived' then f.arrived_at end desc,
    case when v_filter = 'cancelled' then f.cancelled_at end desc,
    f.created_at desc,
    f.id
  limit v_limit offset v_offset;
end;
$$;

revoke execute on function public.device_save_request(jsonb) from public, anon;
grant execute on function public.device_save_request(jsonb) to authenticated;
revoke execute on function public.device_list(text, text, int, int, uuid, uuid) from public, anon;
grant execute on function public.device_list(text, text, int, int, uuid, uuid) to authenticated;

commit;
