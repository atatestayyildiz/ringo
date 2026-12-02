-- Messenger (sözleşme: docs/spec-messenger.md, "Kararlar" ve "Teknik").
-- 1. Bayrak altyapısı (genel): feature_flags, has_feature, set_feature_flag
-- 2. Messenger tabloları: messenger_threads, messenger_messages, messenger_attachments, quick_replies
-- 3. Üye RPC'leri: okundu, gönderim hazırlama/tamamlama/yeniden deneme, müşteri ekle + randevu, bağla/çöz,
--    hazır cevap yönetimi, kişisel bildirim tercihi
-- 4. Servis (service_role) fonksiyonları: _messenger_ingest, _messenger_add_attachment, _messenger_push_targets
-- 5. Depolama (gelen fotoğraflar), Realtime yayını
--
-- KARARLAR
-- * Sayfa -> kiracı: meta_connections.page_id zaten benzersiz (bir kiracı bir sayfa). Yeni tablo yok.
-- * Müşteri kaynağı: customers.source = 'messenger' (check genişletilir), source_detail = 'Messenger'
--   (arayüz, dışa aktarma ve raporlar source_detail'i gösterir).
-- * messenger_complete_send authenticated: yalnız gönderen üyenin kendi 'pending' mesajını günceller, başka
--   satıra dokunmaz, silmez; mid başka satırda varsa yazılmaz. Sunucu kullanıcı oturumuyla çağırır, service
--   role anahtarı gönderim yoluna girmez. Echo yarışı (_messenger_ingest önce gelirse) Send API metadata'sına
--   konan Ringo mesaj kimliğiyle (p_ringo_message) çözülür; mid eşlemesini yalnız servis fonksiyonu yapar.
-- * Messenger'dan eklenen müşteri ekleyen üyeye atanır (import kuyruk kaydıdır, atanmaz; randevulu müşteri
--   sahipsiz kalırsa "tümünü gör" izni olmayan çalışan göremez). Arama kapanır (call_status 'done'),
--   log_call randevu sonucundaki gibi.
-- * Müşteri ekleme yetkisi: bayrağı açık her aktif üye (spec karar 2; bayrak erişimi sınırlar).

begin;
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Bayrak altyapısı
-- ---------------------------------------------------------------------------
create table public.feature_flags (
  tenant_id uuid not null references public.tenants on delete cascade,
  key text not null check (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  audience text not null default 'off' check (audience in ('off', 'members', 'all')),
  member_ids uuid[] not null default '{}',
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (tenant_id, key),
  foreign key (tenant_id, updated_by) references public.members (tenant_id, id) on delete set null (updated_by)
);

alter table public.feature_flags enable row level security;

create policy feature_flags_select on public.feature_flags
  for select to authenticated
  using (
    tenant_id = (select public.auth_tenant_id())
    and (select public.auth_unlocked())
  );

revoke all on table public.feature_flags from public, anon, authenticated;
grant select on table public.feature_flags to authenticated;

-- İç: belirli üyenin bir özelliğe erişimi (servis tarafı hedefleme ve has_feature ortak kuralı)
create or replace function public._feature_allows(p_tenant uuid, p_member uuid, p_key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select case f.audience
             when 'all' then true
             when 'members' then p_member = any (f.member_ids)
             else false
           end
    from public.feature_flags f
    where f.tenant_id = p_tenant and f.key = p_key
  ), false)
$$;

revoke execute on function public._feature_allows(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public._feature_allows(uuid, uuid, text) to service_role;

-- Çağıran aktif üyenin erişimi. RLS politikaları ve sunucu (menü, sayfa) kullanır.
create or replace function public.has_feature(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select public._feature_allows(m.tenant_id, m.id, p_key)
    from public.members m
    where m.user_id = auth.uid() and m.is_active
  ), false)
$$;

revoke execute on function public.has_feature(text) from public, anon;
grant execute on function public.has_feature(text) to authenticated;

create or replace function public.set_feature_flag(
  p_key text,
  p_audience text,
  p_member_ids uuid[] default '{}'
)
returns public.feature_flags
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public.current_member();
  v_key text := lower(btrim(p_key));
  v_ids uuid[];
  r public.feature_flags;
begin
  if m.role <> 'manager' then
    raise exception 'Bu ayarı yalnız yönetici değiştirebilir.' using errcode = '42501';
  end if;
  if v_key is null or v_key !~ '^[a-z][a-z0-9_]{1,39}$' then
    raise exception 'Geçersiz özellik anahtarı.' using errcode = '22023';
  end if;
  if p_audience is null or p_audience not in ('off', 'members', 'all') then
    raise exception 'Geçersiz erişim seçimi.' using errcode = '22023';
  end if;

  v_ids := coalesce(array(
    select distinct x from unnest(coalesce(p_member_ids, '{}'::uuid[])) as x where x is not null order by x
  ), '{}');

  if p_audience = 'members' and cardinality(v_ids) = 0 then
    raise exception 'En az bir kişi seçin.' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(v_ids) as x
    where not exists (
      select 1 from public.members mm where mm.id = x and mm.tenant_id = m.tenant_id and mm.is_active)
  ) then
    raise exception 'Seçilen kişilerden biri bu mağazada aktif değil.' using errcode = '22023';
  end if;

  insert into public.feature_flags (tenant_id, key, audience, member_ids, updated_at, updated_by)
  values (m.tenant_id, v_key, p_audience, v_ids, now(), m.id)
  on conflict (tenant_id, key) do update
    set audience = excluded.audience,
        member_ids = excluded.member_ids,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by
  returning * into r;

  perform public._audit(m.tenant_id, m.id, 'set_feature_flag', 'feature_flag', null,
    jsonb_build_object('key', v_key, 'audience', p_audience, 'member_ids', to_jsonb(v_ids)));
  return r;
end;
$$;

revoke execute on function public.set_feature_flag(text, text, uuid[]) from public, anon;
grant execute on function public.set_feature_flag(text, text, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Müşteri kaynağı: 'messenger'
-- ---------------------------------------------------------------------------
-- DROP/ADD CONSTRAINT tablo üzerinde ACCESS EXCLUSIVE kilit alır ve işlem sonuna dek tutar; NOT VALID + VALIDATE
-- bu kilidi kısaltmaz (aynı işlemde). Tablo küçük (birkaç bin satır), tek taramalı ADD yeterli; bekleme
-- lock_timeout (5 sn) ile sınırlı, kilit alınamazsa migration başarısız olur ve yeniden denenir.
alter table public.customers drop constraint customers_source_check;
alter table public.customers
  add constraint customers_source_check
  check (source in ('manual', 'import', 'meta_api', 'messenger'));

-- Kişisel Messenger bildirim tercihi (spec karar 6)
alter table public.members add column notify_messenger boolean not null default true;
grant select (notify_messenger) on table public.members to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Messenger tabloları
-- ---------------------------------------------------------------------------
create table public.messenger_threads (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants on delete cascade,
  page_id text not null check (btrim(page_id) <> ''),
  psid text not null check (btrim(psid) <> ''),
  full_name text check (full_name is null or length(full_name) <= 200),
  customer_id uuid,
  last_inbound_at timestamptz,
  last_message_at timestamptz not null default now(),
  last_snippet text,
  last_direction text check (last_direction in ('in', 'out')),
  unread_count int not null default 0 check (unread_count >= 0),
  last_notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, page_id, psid),
  unique (tenant_id, id),
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id) on delete set null (customer_id)
);

create index messenger_threads_tenant_last_idx on public.messenger_threads (tenant_id, last_message_at desc);
create index messenger_threads_customer_idx on public.messenger_threads (tenant_id, customer_id)
  where customer_id is not null;

create table public.messenger_messages (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants on delete cascade,
  thread_id uuid not null,
  mid text unique check (mid is null or btrim(mid) <> ''),
  direction text not null check (direction in ('in', 'out')),
  source text check (source in ('ringo', 'business_suite')),
  body text,
  sender_member_id uuid,
  status text not null default 'sent' check (status in ('pending', 'sent', 'failed')),
  error text check (error is null or length(error) <= 500),
  created_at timestamptz not null default now(),
  -- 'pending' durumuna son geçiş (prepare_send, retry_send): takılı kalan gönderimi ayırt etmek için
  pending_since timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, thread_id) references public.messenger_threads (tenant_id, id) on delete cascade,
  foreign key (tenant_id, sender_member_id) references public.members (tenant_id, id),
  constraint messenger_messages_source_dir check ((direction = 'in') = (source is null)),
  constraint messenger_messages_sender_ringo check (sender_member_id is null or source = 'ringo'),
  constraint messenger_messages_in_sent check (direction = 'out' or status = 'sent'),
  constraint messenger_messages_ringo_body check (source is distinct from 'ringo' or body is not null)
);

create index messenger_messages_thread_created_idx on public.messenger_messages (thread_id, created_at);

create table public.messenger_attachments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants on delete cascade,
  message_id uuid not null,
  position int not null default 0 check (position between 0 and 99),
  kind text not null check (kind in ('image', 'video', 'audio', 'file', 'location', 'other')),
  storage_path text check (storage_path is null or (length(storage_path) <= 500 and storage_path !~ '\.\.')),
  created_at timestamptz not null default now(),
  unique (message_id, position),
  foreign key (tenant_id, message_id) references public.messenger_messages (tenant_id, id) on delete cascade
);

create table public.quick_replies (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  body text not null check (char_length(body) between 1 and 2000),
  position int not null default 0 check (position >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id)
);

create index quick_replies_tenant_position_idx on public.quick_replies (tenant_id, position);

-- RLS: okuma = kiracı üyesi, kilit açık, bayrak açık. Yazma yalnız RPC / servis.
alter table public.messenger_threads enable row level security;
alter table public.messenger_messages enable row level security;
alter table public.messenger_attachments enable row level security;
alter table public.quick_replies enable row level security;

create policy messenger_threads_select on public.messenger_threads
  for select to authenticated
  using (
    tenant_id = (select public.auth_tenant_id())
    and (select public.auth_unlocked())
    and (select public.has_feature('messenger'))
  );

create policy messenger_messages_select on public.messenger_messages
  for select to authenticated
  using (
    tenant_id = (select public.auth_tenant_id())
    and (select public.auth_unlocked())
    and (select public.has_feature('messenger'))
  );

create policy messenger_attachments_select on public.messenger_attachments
  for select to authenticated
  using (
    tenant_id = (select public.auth_tenant_id())
    and (select public.auth_unlocked())
    and (select public.has_feature('messenger'))
  );

create policy quick_replies_select on public.quick_replies
  for select to authenticated
  using (
    tenant_id = (select public.auth_tenant_id())
    and (select public.auth_unlocked())
    and (select public.has_feature('messenger'))
  );

revoke all on table
  public.messenger_threads, public.messenger_messages, public.messenger_attachments, public.quick_replies
from public, anon, authenticated;
grant select on table
  public.messenger_threads, public.messenger_messages, public.messenger_attachments, public.quick_replies
to authenticated;

-- ---------------------------------------------------------------------------
-- 4. İç yardımcılar
-- ---------------------------------------------------------------------------
-- Çağıran aktif, kilidi açık ve Messenger bayrağı açık üye
create or replace function public._messenger_member()
returns public.members
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public.current_member();
begin
  if not public._feature_allows(m.tenant_id, m.id, 'messenger') then
    raise exception 'Mesajlar bu hesap için açık değil.' using errcode = '42501';
  end if;
  return m;
end;
$$;

revoke execute on function public._messenger_member() from public, anon, authenticated;

create or replace function public._messenger_snippet(p_text text, p_kinds text[])
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select left(coalesce(
    nullif(btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g')), ''),
    case
      when 'image' = any (coalesce(p_kinds, '{}')) then 'Fotoğraf'
      when cardinality(coalesce(p_kinds, '{}')) > 0 then 'Ek'
    end), 120)
$$;

revoke execute on function public._messenger_snippet(text, text[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Üye RPC'leri
-- ---------------------------------------------------------------------------
create or replace function public.messenger_mark_read(p_thread uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._messenger_member();
begin
  update public.messenger_threads
  set unread_count = 0
  where id = p_thread and tenant_id = m.tenant_id and unread_count <> 0;
  if not found and not exists (
    select 1 from public.messenger_threads where id = p_thread and tenant_id = m.tenant_id) then
    raise exception 'Konuşma bulunamadı.' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.messenger_mark_read(uuid) from public, anon;
grant execute on function public.messenger_mark_read(uuid) to authenticated;

-- Gönderim adım 1: kontrol + 'pending' satır. Dönüş: {message_id, page_id, psid, text}
-- 24 saat dolmuşsa hint 'messenger_window_closed'.
create or replace function public.messenger_prepare_send(p_thread uuid, p_text text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._messenger_member();
  t public.messenger_threads;
  v_text text := nullif(regexp_replace(coalesce(p_text, ''), '^\s+|\s+$', '', 'g'), '');
  v_id uuid;
begin
  if v_text is null then
    raise exception 'Mesaj boş olamaz.' using errcode = '22023';
  end if;
  if char_length(v_text) > 2000 then
    raise exception 'Mesaj en fazla 2000 karakter olabilir.' using errcode = '22023';
  end if;

  select * into t from public.messenger_threads
  where id = p_thread and tenant_id = m.tenant_id
  for update;
  if not found then
    raise exception 'Konuşma bulunamadı.' using errcode = '42501';
  end if;

  if t.last_inbound_at is null or t.last_inbound_at <= now() - interval '24 hours' then
    raise exception 'Müşterinin son mesajının üzerinden 24 saat geçti. Bu konuşmaya cevap yazılamaz.'
      using errcode = '22023', hint = 'messenger_window_closed';
  end if;

  insert into public.messenger_messages (tenant_id, thread_id, direction, source, body, sender_member_id, status)
  values (m.tenant_id, t.id, 'out', 'ringo', v_text, m.id, 'pending')
  returning id into v_id;

  update public.messenger_threads set
    last_message_at = greatest(last_message_at, now()),
    last_snippet = public._messenger_snippet(v_text, null),
    last_direction = 'out',
    updated_at = now()
  where id = t.id;

  return jsonb_build_object('message_id', v_id, 'page_id', t.page_id, 'psid', t.psid, 'text', v_text);
end;
$$;

revoke execute on function public.messenger_prepare_send(uuid, text) from public, anon;
grant execute on function public.messenger_prepare_send(uuid, text) to authenticated;

-- Gönderim adım 2: sonuç. Yalnız gönderen üye, yalnız kendi 'pending' mesajı. 'sent' ise değiştirmeden döner
-- (echo önce eşleşmiş olabilir). Bayrak kontrolü yok: gönderilmiş mesajın sonucu her durumda yazılmalı.
create or replace function public.messenger_complete_send(
  p_message uuid,
  p_mid text,
  p_ok boolean,
  p_error text default null
)
returns public.messenger_messages
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public.current_member();
  r public.messenger_messages;
  v_mid text := nullif(btrim(p_mid), '');
begin
  select * into r from public.messenger_messages
  where id = p_message and tenant_id = m.tenant_id and sender_member_id = m.id and direction = 'out'
  for update;
  if not found then
    raise exception 'Mesaj bulunamadı.' using errcode = '42501';
  end if;

  if r.status = 'sent' then
    return r;
  end if;
  if r.status <> 'pending' then
    raise exception 'Bu mesaj gönderim beklemiyor.' using errcode = '22023';
  end if;
  if p_ok is null then
    raise exception 'Gönderim sonucu eksik.' using errcode = '22023';
  end if;

  if p_ok then
    if v_mid is null then
      raise exception 'Gönderim kimliği eksik.' using errcode = '22023';
    end if;
    -- mid başka satırdaysa (beklenmez) dokunulmaz; bu satır kimliksiz gönderildi sayılır
    if exists (select 1 from public.messenger_messages where mid = v_mid and id <> r.id) then
      v_mid := null;
    end if;
    update public.messenger_messages
    set status = 'sent', mid = coalesce(v_mid, mid), error = null
    where id = r.id
    returning * into r;
  else
    update public.messenger_messages
    set status = 'failed', error = left(coalesce(nullif(btrim(p_error), ''), 'Gönderilemedi'), 500)
    where id = r.id
    returning * into r;
  end if;
  return r;
end;
$$;

revoke execute on function public.messenger_complete_send(uuid, text, boolean, text) from public, anon;
grant execute on function public.messenger_complete_send(uuid, text, boolean, text) to authenticated;

-- Gönderilemeyen (ya da 2 dakikadan uzun süre pending kalan) kendi mesajını yeniden 'pending' yapar (24 saat kontrolü yeniden). Dönüş prepare_send ile aynı.
create or replace function public.messenger_retry_send(p_message uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._messenger_member();
  r public.messenger_messages;
  t public.messenger_threads;
begin
  select * into r from public.messenger_messages
  where id = p_message and tenant_id = m.tenant_id and sender_member_id = m.id and direction = 'out'
  for update;
  if not found then
    raise exception 'Mesaj bulunamadı.' using errcode = '42501';
  end if;
  -- 'failed' ya da 2 dakikadan uzun süredir 'pending' (istemci/sunucu sonucu yazamadan düşmüş) olanlar denenir.
  -- Takılı pending gerçekte gönderilmiş olabilir: o zaman Meta'nın echo'su (Send API metadata'sındaki Ringo mesaj
  -- kimliği) satırı mid ile eşler ve yeniden gönderim müşteriye ikinci kopya olarak ulaşabilir. Bu risk, mesajın
  -- sonsuza dek "gönderiliyor" kalmasından daha küçük kabul edilir; arayüz bunu uyarı metniyle belirtir.
  if not (r.status = 'failed' or (r.status = 'pending' and r.pending_since < now() - interval '2 minutes')) then
    raise exception 'Yalnız gönderilemeyen ya da takılı kalan mesaj yeniden denenebilir.' using errcode = '22023';
  end if;

  select * into t from public.messenger_threads where id = r.thread_id and tenant_id = m.tenant_id;
  if t.last_inbound_at is null or t.last_inbound_at <= now() - interval '24 hours' then
    raise exception 'Müşterinin son mesajının üzerinden 24 saat geçti. Bu konuşmaya cevap yazılamaz.'
      using errcode = '22023', hint = 'messenger_window_closed';
  end if;

  update public.messenger_messages set status = 'pending', error = null, pending_since = now() where id = r.id;
  return jsonb_build_object('message_id', r.id, 'page_id', t.page_id, 'psid', t.psid, 'text', r.body);
end;
$$;

revoke execute on function public.messenger_retry_send(uuid) from public, anon;
grant execute on function public.messenger_retry_send(uuid) to authenticated;

-- Müşteri olarak ekle + randevu (tek işlem). Müşteri kuralı _ingest_customer_row, aşama set_pipeline_stage,
-- randevu günü/saati set_appointment ile; kural kopyalanmaz.
-- Telefon kayıtlıysa: errcode 23505. Müşteri çağırana görünüyorsa hint 'messenger_customer_exists' ve detail =
-- müşteri id; görünmüyorsa hint 'messenger_customer_hidden', id verilmez.
create or replace function public.messenger_add_customer(
  p_thread uuid,
  p_full_name text,
  p_phone text,
  p_appointment_day date default null,
  p_appointment_time time default null
)
returns public.customers
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._messenger_member();
  t public.messenger_threads;
  v_res jsonb;
  v_id uuid;
  c public.customers;
  ex public.customers;
begin
  select * into t from public.messenger_threads
  where id = p_thread and tenant_id = m.tenant_id
  for update;
  if not found then
    raise exception 'Konuşma bulunamadı.' using errcode = '42501';
  end if;
  if t.customer_id is not null then
    raise exception 'Bu konuşma zaten bir müşteriye bağlı.' using errcode = '22023';
  end if;

  -- p_applied_at null: kayıtlı telefon yeniden açılmaz, 'duplicate' döner
  v_res := public._ingest_customer_row(
    m.tenant_id, m.id, 'messenger', 'Messenger',
    p_full_name, p_phone, null, null, null, null, null
  );

  case v_res ->> 'result'
    when 'inserted' then
      v_id := (v_res ->> 'customer_id')::uuid;
    when 'duplicate', 'reopened' then
      -- Müşteri kimliği yalnız çağıran o müşteriyi görebiliyorsa verilir (customers_select kuralı: _can_view).
      select * into ex from public.customers
      where id = (v_res ->> 'customer_id')::uuid and tenant_id = m.tenant_id;
      if found and public._can_view(m, ex) then
        raise exception 'Bu telefon numarası kayıtlı bir müşteriye ait. Mevcut müşteriye bağlayın.'
          using errcode = '23505', hint = 'messenger_customer_exists', detail = ex.id::text;
      end if;
      raise exception 'Bu telefon numarası başka bir çalışanın müşterisine ait.'
        using errcode = '23505', hint = 'messenger_customer_hidden';
    else
      raise exception '%.', coalesce(v_res ->> 'reason', 'Müşteri bilgisi geçersiz') using errcode = '22023';
  end case;

  perform public.set_pipeline_stage(v_id, 'appointment', null);
  perform public.set_appointment(v_id, p_appointment_day, p_appointment_time);

  update public.customers
  set call_status = 'done', assigned_to = m.id, updated_at = now()
  where id = v_id
  returning * into c;

  update public.messenger_threads set customer_id = v_id, updated_at = now() where id = t.id;

  perform public._audit(m.tenant_id, m.id, 'messenger_add_customer', 'customer', v_id,
    jsonb_build_object('thread_id', t.id));
  return c;
end;
$$;

revoke execute on function public.messenger_add_customer(uuid, text, text, date, time) from public, anon;
grant execute on function public.messenger_add_customer(uuid, text, text, date, time) to authenticated;

create or replace function public.messenger_link_customer(p_thread uuid, p_customer uuid)
returns public.messenger_threads
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._messenger_member();
  t public.messenger_threads;
  c public.customers;
begin
  select * into c from public.customers where id = p_customer and tenant_id = m.tenant_id;
  -- Görünürlük customers_select ile aynı kural (_can_view); görünmeyen müşteri "yok" gibi davranır.
  if not found or not public._can_view(m, c) then
    raise exception 'Müşteri bulunamadı.' using errcode = '42501';
  end if;

  update public.messenger_threads
  set customer_id = p_customer, updated_at = now()
  where id = p_thread and tenant_id = m.tenant_id
  returning * into t;
  if not found then
    raise exception 'Konuşma bulunamadı.' using errcode = '42501';
  end if;

  perform public._audit(m.tenant_id, m.id, 'messenger_link_customer', 'customer', p_customer,
    jsonb_build_object('thread_id', t.id));
  return t;
end;
$$;

revoke execute on function public.messenger_link_customer(uuid, uuid) from public, anon;
grant execute on function public.messenger_link_customer(uuid, uuid) to authenticated;

create or replace function public.messenger_unlink_customer(p_thread uuid)
returns public.messenger_threads
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._messenger_member();
  t public.messenger_threads;
  v_old uuid;
begin
  select customer_id into v_old from public.messenger_threads
  where id = p_thread and tenant_id = m.tenant_id
  for update;
  if not found then
    raise exception 'Konuşma bulunamadı.' using errcode = '42501';
  end if;

  update public.messenger_threads
  set customer_id = null, updated_at = now()
  where id = p_thread
  returning * into t;

  if v_old is not null then
    perform public._audit(m.tenant_id, m.id, 'messenger_unlink_customer', 'customer', v_old,
      jsonb_build_object('thread_id', t.id));
  end if;
  return t;
end;
$$;

revoke execute on function public.messenger_unlink_customer(uuid) from public, anon;
grant execute on function public.messenger_unlink_customer(uuid) to authenticated;

-- Kişisel Messenger bildirim tercihi
create or replace function public.set_my_messenger_push(p_enabled boolean)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public.current_member();
begin
  if p_enabled is null then
    raise exception 'Geçersiz seçim.' using errcode = '22023';
  end if;
  update public.members set notify_messenger = p_enabled where id = m.id;
  return p_enabled;
end;
$$;

revoke execute on function public.set_my_messenger_push(boolean) from public, anon;
grant execute on function public.set_my_messenger_push(boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Hazır cevaplar (yalnız yönetici)
-- ---------------------------------------------------------------------------
create or replace function public.quick_reply_upsert(p_id uuid, p_title text, p_body text)
returns public.quick_replies
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public.current_member();
  v_title text := nullif(btrim(p_title), '');
  v_body text := nullif(regexp_replace(coalesce(p_body, ''), '^\s+|\s+$', '', 'g'), '');
  r public.quick_replies;
begin
  if m.role <> 'manager' then
    raise exception 'Hazır cevapları yalnız yönetici düzenleyebilir.' using errcode = '42501';
  end if;
  if v_title is null or v_body is null then
    raise exception 'Başlık ve metin boş olamaz.' using errcode = '22023';
  end if;
  if char_length(v_title) > 60 then
    raise exception 'Başlık en fazla 60 karakter olabilir.' using errcode = '22023';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'Metin en fazla 2000 karakter olabilir.' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.quick_replies (tenant_id, title, body, position)
    values (m.tenant_id, v_title, v_body,
            coalesce((select max(position) + 1 from public.quick_replies where tenant_id = m.tenant_id), 0))
    returning * into r;
  else
    update public.quick_replies
    set title = v_title, body = v_body, updated_at = now()
    where id = p_id and tenant_id = m.tenant_id
    returning * into r;
    if not found then
      raise exception 'Hazır cevap bulunamadı.' using errcode = '42501';
    end if;
  end if;

  perform public._audit(m.tenant_id, m.id, 'quick_reply_upsert', 'quick_reply', r.id, '{}'::jsonb);
  return r;
end;
$$;

revoke execute on function public.quick_reply_upsert(uuid, text, text) from public, anon;
grant execute on function public.quick_reply_upsert(uuid, text, text) to authenticated;

create or replace function public.quick_reply_delete(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public.current_member();
begin
  if m.role <> 'manager' then
    raise exception 'Hazır cevapları yalnız yönetici düzenleyebilir.' using errcode = '42501';
  end if;
  delete from public.quick_replies where id = p_id and tenant_id = m.tenant_id;
  if not found then
    raise exception 'Hazır cevap bulunamadı.' using errcode = '42501';
  end if;
  perform public._audit(m.tenant_id, m.id, 'quick_reply_delete', 'quick_reply', p_id, '{}'::jsonb);
end;
$$;

revoke execute on function public.quick_reply_delete(uuid) from public, anon;
grant execute on function public.quick_reply_delete(uuid) to authenticated;

-- p_ids: kiracının tüm hazır cevapları, yeni sırayla (eksik/fazla varsa reddedilir)
create or replace function public.quick_reply_reorder(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public.current_member();
begin
  if m.role <> 'manager' then
    raise exception 'Hazır cevapları yalnız yönetici düzenleyebilir.' using errcode = '42501';
  end if;
  if p_ids is null
     or cardinality(p_ids) <> (select count(distinct x) from unnest(p_ids) as x where x is not null)
     or (select count(*) from public.quick_replies where tenant_id = m.tenant_id) <> cardinality(p_ids)
     or exists (
       select 1 from unnest(p_ids) as x
       where not exists (select 1 from public.quick_replies q where q.id = x and q.tenant_id = m.tenant_id)) then
    raise exception 'Sıralama listesi güncel değil. Sayfayı yenileyin.' using errcode = '22023';
  end if;

  update public.quick_replies q
  set position = o.ord - 1, updated_at = now()
  from unnest(p_ids) with ordinality as o(id, ord)
  where q.id = o.id and q.tenant_id = m.tenant_id;

  perform public._audit(m.tenant_id, m.id, 'quick_reply_reorder', 'quick_reply', null, '{}'::jsonb);
end;
$$;

revoke execute on function public.quick_reply_reorder(uuid[]) from public, anon;
grant execute on function public.quick_reply_reorder(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Servis fonksiyonları (webhook, geri doldurma, bildirim; yalnız service_role)
-- ---------------------------------------------------------------------------
-- Gelen (in) ya da echo (out) mesajı idempotent kaydeder. p_psid her iki yönde de kullanıcının PSID'si.
-- p_ringo_message: echo'nun metadata'sındaki Ringo mesaj kimliği (Ringo'dan gönderilenin echo'su).
-- p_count_unread false: geri doldurma (okunmamış ve bildirim yok).
-- Dönüş: {result: inserted|matched|duplicate|unknown_page, tenant_id, thread_id, message_id, notify}
create or replace function public._messenger_ingest(
  p_page_id text,
  p_psid text,
  p_mid text,
  p_direction text,
  p_text text,
  p_sent_at timestamptz,
  p_name text default null,
  p_attachment_kinds text[] default '{}',
  p_ringo_message uuid default null,
  p_count_unread boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tenant uuid;
  v_mid text := nullif(btrim(p_mid), '');
  v_psid text := nullif(btrim(p_psid), '');
  v_page text := nullif(btrim(p_page_id), '');
  v_at timestamptz := least(coalesce(p_sent_at, now()), now());
  v_text text := case when nullif(btrim(p_text), '') is null then null else p_text end;
  v_snip text;
  v_thread uuid;
  v_msg uuid;
  v_notify boolean := false;
  t public.messenger_threads;
begin
  if v_mid is null or v_psid is null or v_page is null then
    raise exception 'Eksik mesaj bilgisi.' using errcode = '22023';
  end if;
  if p_direction is null or p_direction not in ('in', 'out') then
    raise exception 'Geçersiz mesaj yönü.' using errcode = '22023';
  end if;

  select tenant_id into v_tenant from public.meta_connections where page_id = v_page;
  if v_tenant is null then
    return jsonb_build_object('result', 'unknown_page');
  end if;

  select id, thread_id into v_msg, v_thread from public.messenger_messages where mid = v_mid;
  if v_msg is not null then
    return jsonb_build_object('result', 'duplicate', 'tenant_id', v_tenant, 'thread_id', v_thread,
                              'message_id', v_msg, 'notify', false);
  end if;

  insert into public.messenger_threads (tenant_id, page_id, psid, full_name, last_message_at)
  values (v_tenant, v_page, v_psid, left(nullif(btrim(p_name), ''), 200), v_at)
  on conflict (tenant_id, page_id, psid) do update
    set full_name = coalesce(excluded.full_name, public.messenger_threads.full_name)
  returning id into v_thread;

  -- Ringo'dan gönderilenin echo'su: kendi satırına mid yazılır, yeni satır açılmaz
  if p_direction = 'out' and p_ringo_message is not null then
    update public.messenger_messages
    set mid = v_mid, status = 'sent', error = null
    where id = p_ringo_message and tenant_id = v_tenant and thread_id = v_thread
      and direction = 'out' and source = 'ringo' and mid is null
    returning id into v_msg;
    if v_msg is not null then
      return jsonb_build_object('result', 'matched', 'tenant_id', v_tenant, 'thread_id', v_thread,
                                'message_id', v_msg, 'notify', false);
    end if;
  end if;

  insert into public.messenger_messages (tenant_id, thread_id, mid, direction, source, body, status, created_at)
  values (v_tenant, v_thread, v_mid, p_direction,
          case when p_direction = 'out' then 'business_suite' end, v_text, 'sent', v_at)
  on conflict (mid) do nothing
  returning id into v_msg;

  if v_msg is null then
    select id, thread_id into v_msg, v_thread from public.messenger_messages where mid = v_mid;
    return jsonb_build_object('result', 'duplicate', 'tenant_id', v_tenant, 'thread_id', v_thread,
                              'message_id', v_msg, 'notify', false);
  end if;

  select * into t from public.messenger_threads where id = v_thread for update;
  v_snip := public._messenger_snippet(v_text, p_attachment_kinds);
  v_notify := p_direction = 'in' and coalesce(p_count_unread, true)
              and (t.last_notified_at is null or t.last_notified_at < now() - interval '1 minute');

  update public.messenger_threads set
    last_message_at = greatest(last_message_at, v_at),
    last_snippet = case when v_at >= last_message_at then v_snip else last_snippet end,
    last_direction = case when v_at >= last_message_at then p_direction else last_direction end,
    last_inbound_at = case when p_direction = 'in' then greatest(coalesce(last_inbound_at, v_at), v_at)
                           else last_inbound_at end,
    unread_count = unread_count
                   + case when p_direction = 'in' and coalesce(p_count_unread, true) then 1 else 0 end,
    last_notified_at = case when v_notify then now() else last_notified_at end,
    updated_at = now()
  where id = v_thread;

  return jsonb_build_object('result', 'inserted', 'tenant_id', v_tenant, 'thread_id', v_thread,
                            'message_id', v_msg, 'notify', v_notify);
end;
$$;

revoke execute on function public._messenger_ingest(text, text, text, text, text, timestamptz, text, text[], uuid, boolean)
  from public, anon, authenticated;
grant execute on function public._messenger_ingest(text, text, text, text, text, timestamptz, text, text[], uuid, boolean)
  to service_role;

-- Ek kaydı (idempotent: aynı mesaj + sıra güncellenir). storage_path: messenger-media içinde
-- <tenant_id>/<thread_id>/<dosya>; desteklenmeyen ek için null.
create or replace function public._messenger_add_attachment(
  p_message uuid,
  p_position int,
  p_kind text,
  p_storage_path text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  msg public.messenger_messages;
  v_path text := nullif(btrim(p_storage_path), '');
  v_id uuid;
begin
  select * into msg from public.messenger_messages where id = p_message;
  if not found then
    raise exception 'Mesaj bulunamadı.' using errcode = '22023';
  end if;
  if p_kind is null or p_kind not in ('image', 'video', 'audio', 'file', 'location', 'other') then
    raise exception 'Geçersiz ek türü.' using errcode = '22023';
  end if;
  if v_path is not null and split_part(v_path, '/', 1) <> msg.tenant_id::text then
    raise exception 'Ek yolu kiracı önekiyle başlamalı.' using errcode = '22023';
  end if;

  insert into public.messenger_attachments (tenant_id, message_id, position, kind, storage_path)
  values (msg.tenant_id, msg.id, coalesce(p_position, 0), p_kind, v_path)
  on conflict (message_id, position) do update
    set kind = excluded.kind,
        storage_path = coalesce(excluded.storage_path, public.messenger_attachments.storage_path)
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public._messenger_add_attachment(uuid, int, text, text) from public, anon, authenticated;
grant execute on function public._messenger_add_attachment(uuid, int, text, text) to service_role;

-- Yeni gelen mesaj bildirimi alacak üyeler: aktif, bayrak açık, kişisel tercih açık, kiracı bildirimi açık.
-- Abonelikler sunucuda push_subscriptions'tan member_id ile okunur (mevcut notify.ts kalıbı).
create or replace function public._messenger_push_targets(p_tenant uuid)
returns table (member_id uuid)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.id
  from public.members m
  join public.tenant_settings s on s.tenant_id = m.tenant_id
  where m.tenant_id = p_tenant
    and m.is_active
    and m.notify_messenger
    and s.push_enabled
    and public._feature_allows(m.tenant_id, m.id, 'messenger')
$$;

revoke execute on function public._messenger_push_targets(uuid) from public, anon, authenticated;
grant execute on function public._messenger_push_targets(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 8. Depolama: gelen fotoğraflar (özel bucket, yükleme yalnız service role)
-- Yol: <tenant_id>/<thread_id>/<dosya>. Okuma: aynı kiracı, kilit açık, bayrak açık.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('messenger-media', 'messenger-media', false, 10485760,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

create policy messenger_media_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'messenger-media'
    and (storage.foldername(name))[1] = (select public.auth_tenant_id())::text
    and (select public.auth_unlocked())
    and (select public.has_feature('messenger'))
  );

-- ---------------------------------------------------------------------------
-- 9. Realtime: konuşma listesi ve sohbet canlı (RLS realtime'da da uygulanır)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messenger_threads') then
      alter publication supabase_realtime add table public.messenger_threads;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messenger_messages') then
      alter publication supabase_realtime add table public.messenger_messages;
    end if;
  end if;
end $$;

commit;
