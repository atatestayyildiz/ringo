-- Cihaz talebi takibi (sözleşme: docs/spec-cihaz-talebi.md, "Kararlar", "Veri modeli", "RPC'ler").
-- Stok modülünün yerine geçer; stok tabloları, RLS'i, yetkileri ve RPC'leri DEĞİŞMEZ (yalnız _stock_norm,
-- _stock_code, _stock_imei_valid, _stock_date, _stock_uuid iç yardımcıları yeniden kullanılır).
-- 1. tenant_settings.device_delay_days (1-60, varsayılan 7). Yazma mevcut tenant_settings_update politikasıyla
--    yalnız yönetici (aktif + kilitsiz); ek grant gerekmez, çalışanın update'i 0 satır etkiler.
-- 2. Tablolar: device_dealers, device_requests. RLS okuma: kiracı + aktif + kilitsiz üye (rol fark etmez).
--    authenticated yalnız select; yazma yalnız RPC.
-- 3. İç yardımcılar (_device_*), 4. RPC'ler (device_*), 5. Yetkiler.
--
-- KARARLAR
-- * Yetki: her RPC ilk iş current_member() çağırır (aktif değilse ya da panel kilitliyse 42501). Yönetici ve
--   çalışan aynı yetkide; tek istisna device_reopen_request (yalnız yönetici, 42501).
-- * Müşteri: yeni talepte müşteri aynı kiracıda olmalı; görme kontrolü yapılmaz (spec karar 12). Ad ve telefon
--   kopyası sunucuda doldurulur. Müşteri silinirse customer_id null olur, kopya kalır.
-- * Talep işlemleri müşteriye, pipeline_events'e, audit_log'a yazmaz.
-- * Geri alma gerekçesi için spec'te sütun yoktu: reopen_reason, reopened_by, reopened_at eklendi (son geri alma).
--   Geri almada arrived_* alanları temizlenir.
-- * "Geldi": talepte IMEI varsa p_imei boş ya da aynı olmalı (farklıysa 22023, önce talep düzenlenir).
-- * IMEI saklama: _stock_code biçimi (boşluk/tire atılır), 15 hane + Luhn. Tekillik: kiracıda iptal edilmemiş
--   taleplerde (kısmi benzersiz indeks), ihlal 23505 Türkçe mesaj.
-- * Gecikme: status = 'waiting' ve tr_today() - requested_on > device_delay_days.
--
-- SÖZLEŞME (UI için). Girdi jsonb; uuid ve tarih alanları metin ("2026-12-08"). Hata: 42501 yetki, 22023 girdi,
-- 23505 benzersizlik. Mesajlar Türkçe ve kullanıcıya gösterilebilir.
--
-- device_save_dealer(p jsonb) -> jsonb (device_dealers satırı)
--   p: {id?, name, phone?, note?, is_active?: bool}. id yoksa yeni.
-- device_save_request(p jsonb) -> jsonb (device_requests satırı)
--   p: {id?, customer_id (yeni için zorunlu; düzenlemede boşsa değişmez), operator: 'VF'|'TC'|'TT', brand, model,
--       imei?, dealer_id, requested_on? (yeni: varsayılan bugün; düzenleme: boşsa değişmez), note?}
--   Düzenleme yalnız 'waiting' talepte. Pasif bayi yalnız talebin mevcut bayisiyse kabul.
-- device_mark_arrived(p_id uuid, p_arrived_on date, p_imei text default null) -> jsonb (device_requests satırı)
-- device_cancel_request(p_id uuid, p_reason text) -> jsonb (device_requests satırı)      yalnız 'waiting'
-- device_reopen_request(p_id uuid, p_reason text) -> jsonb (device_requests satırı)      yönetici, 'arrived'
-- device_catalog_suggest(p_q text) -> table(brand text, model text)                    en çok 20
-- device_customer_lookup(p_q text) -> table(id uuid, full_name text, phone text)         en çok 20
-- device_overdue_count() -> int
-- device_list(p_filter text = 'waiting', p_q text = null, p_limit int = 50, p_offset int = 0,
--             p_customer uuid = null, p_dealer uuid = null) -> table(...) (sütunlar fonksiyon tanımında)

begin;
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Ayar
-- ---------------------------------------------------------------------------
alter table public.tenant_settings
  add column device_delay_days int not null default 7
    constraint tenant_settings_device_delay_days_check check (device_delay_days between 1 and 60);

-- ---------------------------------------------------------------------------
-- 2. Tablolar
-- ---------------------------------------------------------------------------
create table public.device_dealers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  name_norm text generated always as (public._stock_norm(name)) stored,
  phone text check (phone is null or phone ~ '^05[0-9]{9}$'),
  note text check (note is null or char_length(note) <= 500),
  is_active boolean not null default true,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, name_norm),
  foreign key (tenant_id, created_by) references public.members (tenant_id, id),
  foreign key (tenant_id, updated_by) references public.members (tenant_id, id)
);

create table public.device_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants,
  customer_id uuid,
  customer_name text not null check (btrim(customer_name) <> ''),
  customer_phone text not null,
  operator text not null check (operator in ('VF', 'TC', 'TT')),
  brand text not null check (char_length(btrim(brand)) between 1 and 60),
  model text not null check (char_length(btrim(model)) between 1 and 100),
  imei text check (imei is null or public._stock_imei_valid(imei)),
  dealer_id uuid not null,
  requested_on date not null default public.tr_today(),
  note text check (note is null or char_length(note) <= 500),
  status text not null default 'waiting' check (status in ('waiting', 'arrived', 'cancelled')),
  arrived_on date,
  arrived_by uuid,
  arrived_at timestamptz,
  cancel_reason text,
  cancelled_by uuid,
  cancelled_at timestamptz,
  reopen_reason text,
  reopened_by uuid,
  reopened_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  constraint device_requests_arrived check (
    (status = 'arrived') = (arrived_on is not null and arrived_by is not null and arrived_at is not null)),
  constraint device_requests_arrived_imei check (status <> 'arrived' or imei is not null),
  constraint device_requests_arrived_order check (arrived_on is null or arrived_on >= requested_on),
  constraint device_requests_cancel check (
    (status = 'cancelled') = (cancel_reason is not null and cancelled_by is not null and cancelled_at is not null)),
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id) on delete set null (customer_id),
  foreign key (tenant_id, dealer_id) references public.device_dealers (tenant_id, id) on delete restrict,
  foreign key (tenant_id, arrived_by) references public.members (tenant_id, id),
  foreign key (tenant_id, cancelled_by) references public.members (tenant_id, id),
  foreign key (tenant_id, reopened_by) references public.members (tenant_id, id),
  foreign key (tenant_id, created_by) references public.members (tenant_id, id),
  foreign key (tenant_id, updated_by) references public.members (tenant_id, id)
);

create index device_requests_status_idx on public.device_requests (tenant_id, status, requested_on);
create index device_requests_customer_idx on public.device_requests (tenant_id, customer_id);
create index device_requests_dealer_idx on public.device_requests (tenant_id, dealer_id);
create unique index device_requests_imei_uidx on public.device_requests (tenant_id, imei)
  where status <> 'cancelled' and imei is not null;

-- RLS ve tablo yetkileri
do $$
declare
  t text;
begin
  foreach t in array array['device_dealers', 'device_requests'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using ('
      || 'tenant_id = (select public.auth_tenant_id()) and (select public.auth_unlocked()))', t || '_select', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select on table public.%I to authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. İç yardımcılar
-- ---------------------------------------------------------------------------
-- IMEI girdisi: boşsa null; doluysa saklama biçimi + 15 hane + Luhn (değilse 22023).
create or replace function public._device_imei(p text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v text := public._stock_code(p);
begin
  if v is null then
    return null;
  end if;
  if not public._stock_imei_valid(v) then
    raise exception 'IMEI 15 haneli ve geçerli olmalı.' using errcode = '22023';
  end if;
  return v;
end;
$$;

-- Aynı kiracıda iptal edilmemiş başka talepte aynı IMEI varsa 23505.
create or replace function public._device_imei_free(p_tenant uuid, p_imei text, p_except uuid)
returns void
language plpgsql
stable
set search_path = public, pg_temp
as $$
begin
  if p_imei is not null and exists (
    select 1 from public.device_requests r
    where r.tenant_id = p_tenant and r.imei = p_imei and r.status <> 'cancelled'
      and r.id is distinct from p_except
  ) then
    raise exception 'Bu IMEI başka bir açık talepte kayıtlı.' using errcode = '23505';
  end if;
end;
$$;

-- Gerekçe: boşluk tekleşir, 3-500 karakter.
create or replace function public._device_reason(p text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v text := btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'));
begin
  if char_length(v) < 3 then
    raise exception 'Gerekçe girin (en az 3 karakter).' using errcode = '22023';
  end if;
  if char_length(v) > 500 then
    raise exception 'Gerekçe en fazla 500 karakter olabilir.' using errcode = '22023';
  end if;
  return v;
end;
$$;

-- LIKE kalıbı: Türkçe katlanmış, joker karakterleri kaçışlı, iki uçta %. Boşsa null.
create or replace function public._device_like(p text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select '%' || replace(replace(replace(n, '\', '\\'), '%', '\%'), '_', '\_') || '%'
  from (select public._stock_norm(p) as n) x
  where n is not null
$$;

-- ---------------------------------------------------------------------------
-- 4. RPC'ler
-- ---------------------------------------------------------------------------
create or replace function public.device_save_dealer(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  me public.members := public.current_member();
  v_id uuid;
  v_name text;
  v_phone text;
  v_note text;
  old public.device_dealers;
  r public.device_dealers;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Bayi bilgisi eksik.' using errcode = '22023';
  end if;
  v_id := public._stock_uuid(p ->> 'id');
  if nullif(btrim(coalesce(p ->> 'id', '')), '') is not null and v_id is null then
    raise exception 'Bayi bulunamadı.' using errcode = '22023';
  end if;
  v_name := btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
  v_note := nullif(btrim(coalesce(p ->> 'note', '')), '');
  if char_length(v_name) not between 2 and 120 then
    raise exception 'Bayi adı 2-120 karakter olmalı.' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p ->> 'phone', '')), '') is not null then
    v_phone := public.normalize_tr_phone(p ->> 'phone');
    if v_phone is null then
      raise exception 'Telefon numarası geçersiz.' using errcode = '22023';
    end if;
  end if;
  if char_length(v_note) > 500 then
    raise exception 'Not en fazla 500 karakter olabilir.' using errcode = '22023';
  end if;
  if p ? 'is_active' and jsonb_typeof(p -> 'is_active') <> 'boolean' then
    raise exception 'Aktiflik değeri geçersiz.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.device_dealers d
    where d.tenant_id = me.tenant_id and d.name_norm = public._stock_norm(v_name) and d.id is distinct from v_id
  ) then
    raise exception 'Bu adla bir bayi zaten var.' using errcode = '23505';
  end if;

  begin
    if v_id is null then
      insert into public.device_dealers (tenant_id, name, phone, note, is_active, created_by, updated_by)
      values (me.tenant_id, v_name, v_phone, v_note, coalesce((p ->> 'is_active')::boolean, true), me.id, me.id)
      returning * into r;
    else
      select * into old from public.device_dealers d where d.id = v_id and d.tenant_id = me.tenant_id for update;
      if not found then
        raise exception 'Bayi bulunamadı.' using errcode = '22023';
      end if;
      update public.device_dealers d
      set name = v_name, phone = v_phone, note = v_note,
          is_active = coalesce((p ->> 'is_active')::boolean, old.is_active),
          updated_by = me.id, updated_at = now()
      where d.id = v_id
      returning * into r;
    end if;
  exception when unique_violation then
    raise exception 'Bu adla bir bayi zaten var.' using errcode = '23505';
  end;
  return to_jsonb(r);
end;
$$;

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
    select * into c from public.customers x where x.id = v_customer and x.tenant_id = me.tenant_id;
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
  v_imei := public._device_imei(p ->> 'imei');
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
  v_note := nullif(btrim(coalesce(p ->> 'note', '')), '');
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
  exception when unique_violation then
    raise exception 'Bu IMEI başka bir açık talepte kayıtlı.' using errcode = '23505';
  end;
  return to_jsonb(r);
end;
$$;

create or replace function public.device_mark_arrived(p_id uuid, p_arrived_on date, p_imei text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  me public.members := public.current_member();
  v_on date := coalesce(p_arrived_on, public.tr_today());
  v_imei text;
  old public.device_requests;
  r public.device_requests;
begin
  select * into old from public.device_requests x where x.id = p_id and x.tenant_id = me.tenant_id for update;
  if not found then
    raise exception 'Talep bulunamadı.' using errcode = '22023';
  end if;
  if old.status <> 'waiting' then
    raise exception 'Yalnız bekleyen talep için geldi denir.' using errcode = '22023';
  end if;
  v_imei := public._device_imei(p_imei);
  if old.imei is null then
    if v_imei is null then
      raise exception 'Cihazın IMEI numarasını girin.' using errcode = '22023';
    end if;
    perform public._device_imei_free(me.tenant_id, v_imei, old.id);
  elsif v_imei is not null and v_imei <> old.imei then
    raise exception 'Talepteki IMEI farklı. Önce talebi düzenleyin.' using errcode = '22023';
  end if;
  if v_on > public.tr_today() then
    raise exception 'Geliş tarihi ileri bir gün olamaz.' using errcode = '22023';
  end if;
  if v_on < old.requested_on then
    raise exception 'Geliş tarihi talep tarihinden önce olamaz.' using errcode = '22023';
  end if;

  begin
    update public.device_requests x
    set imei = coalesce(old.imei, v_imei), status = 'arrived', arrived_on = v_on, arrived_by = me.id,
        arrived_at = now(), updated_by = me.id, updated_at = now()
    where x.id = old.id
    returning * into r;
  exception when unique_violation then
    raise exception 'Bu IMEI başka bir açık talepte kayıtlı.' using errcode = '23505';
  end;
  return to_jsonb(r);
end;
$$;

create or replace function public.device_cancel_request(p_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  me public.members := public.current_member();
  v_reason text;
  old public.device_requests;
  r public.device_requests;
begin
  select * into old from public.device_requests x where x.id = p_id and x.tenant_id = me.tenant_id for update;
  if not found then
    raise exception 'Talep bulunamadı.' using errcode = '22023';
  end if;
  if old.status <> 'waiting' then
    raise exception 'Yalnız bekleyen talep iptal edilir.' using errcode = '22023';
  end if;
  v_reason := public._device_reason(p_reason);
  update public.device_requests x
  set status = 'cancelled', cancel_reason = v_reason, cancelled_by = me.id, cancelled_at = now(),
      updated_by = me.id, updated_at = now()
  where x.id = old.id
  returning * into r;
  return to_jsonb(r);
end;
$$;

create or replace function public.device_reopen_request(p_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  me public.members := public.current_member();
  v_reason text;
  old public.device_requests;
  r public.device_requests;
begin
  if me.role is distinct from 'manager' then
    raise exception 'Bu işlem için yönetici olmalısınız.' using errcode = '42501';
  end if;
  select * into old from public.device_requests x where x.id = p_id and x.tenant_id = me.tenant_id for update;
  if not found then
    raise exception 'Talep bulunamadı.' using errcode = '22023';
  end if;
  if old.status <> 'arrived' then
    raise exception 'Yalnız gelen talep bekliyora alınır.' using errcode = '22023';
  end if;
  v_reason := public._device_reason(p_reason);
  update public.device_requests x
  set status = 'waiting', arrived_on = null, arrived_by = null, arrived_at = null,
      reopen_reason = v_reason, reopened_by = me.id, reopened_at = now(),
      updated_by = me.id, updated_at = now()
  where x.id = old.id
  returning * into r;
  return to_jsonb(r);
end;
$$;

-- Marka/model önerisi: stok kataloğu (aktif kart, aktif ve imei/seri takipli kategori). Önce baştan eşleşen.
create or replace function public.device_catalog_suggest(p_q text)
returns table (brand text, model text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  me public.members := public.current_member();
  v_like text := public._device_like(p_q);
  v_prefix text := substr(v_like, 2);
begin
  if v_like is null then
    return;
  end if;
  return query
  select s.brand, s.model
  from (
    select distinct on (p.brand_norm, p.model_norm) p.brand, p.model, p.brand_norm, p.model_norm, p.search_norm
    from public.stock_products p
    join public.stock_categories k on k.id = p.category_id and k.tenant_id = p.tenant_id
    where p.tenant_id = me.tenant_id and p.is_active and k.is_active and k.tracking in ('imei', 'serial')
      and (p.search_norm like v_like or p.model_norm like v_like)
    order by p.brand_norm, p.model_norm, p.brand, p.model
  ) s
  order by (s.search_norm like v_prefix or s.model_norm like v_prefix) desc, s.brand_norm, s.model_norm
  limit 20;
end;
$$;

-- Müşteri seçici (spec karar 12): tam telefon (normalize, ana ya da ikinci telefon) kiracının tüm müşterileri;
-- ad ile yalnız görebildikleri (_can_view). Yalnız id, ad, telefon döner.
create or replace function public.device_customer_lookup(p_q text)
returns table (id uuid, full_name text, phone text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  me public.members := public.current_member();
  v_phone text := public.normalize_tr_phone(p_q);
  v_like text;
begin
  if v_phone is not null then
    return query
    select c.id, c.full_name, c.phone
    from public.customers c
    where c.tenant_id = me.tenant_id and (c.phone = v_phone or c.phone_alt = v_phone)
    order by c.full_name, c.id
    limit 20;
    return;
  end if;
  if char_length(coalesce(public._stock_norm(p_q), '')) < 2 then
    return;
  end if;
  v_like := public._device_like(p_q);
  return query
  select c.id, c.full_name, c.phone
  from public.customers c
  where c.tenant_id = me.tenant_id
    and public._stock_norm(c.full_name) like v_like
    and public._can_view(me, c)
  order by c.full_name, c.id
  limit 20;
end;
$$;

create or replace function public.device_overdue_count()
returns int
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  me public.members := public.current_member();
  v_delay int;
begin
  select s.device_delay_days into v_delay from public.tenant_settings s where s.tenant_id = me.tenant_id;
  return (
    select count(*)::int from public.device_requests r
    where r.tenant_id = me.tenant_id and r.status = 'waiting'
      and public.tr_today() - r.requested_on > coalesce(v_delay, 7)
  );
end;
$$;

-- Talep listesi. p_filter: waiting | overdue | arrived | cancelled | all. p_q: müşteri adı/telefon kopyası,
-- IMEI, marka/model, bayi adı. p_customer / p_dealer: isteğe bağlı daraltma (müşteri kartı, bayi sayfası).
-- Sıra: waiting/overdue en eski talep önce; arrived son gelen önce; cancelled son iptal önce; all son açılan önce.
-- days_waiting: waiting -> bugün - talep tarihi; arrived -> geliş - talep tarihi; cancelled -> null.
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
  if char_length(v_digits) < 3 then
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
           or (v_phone is not null and r.customer_phone = v_phone))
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

-- ---------------------------------------------------------------------------
-- 5. Yetkiler: device_* anon kapalı, authenticated açık; _device_* herkese kapalı
-- ---------------------------------------------------------------------------
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'device\_%'
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like '\_device\_%'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;

commit;
