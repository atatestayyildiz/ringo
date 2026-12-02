-- Stok ve satış (sözleşme: docs/spec-stok.md, "Kararlar", "Şef kararları", "Veri modeli", "RPC'ler").
-- 1. İç yardımcılar: _stock_norm, _stock_code, _stock_imei_valid, _stock_member, _stock_uuid, _stock_amount,
--    _stock_int, _stock_date, _stock_check_serial, _stock_validate_attrs, _stock_lock
-- 2. Tablolar: stock_categories, stock_category_fields, stock_products, stock_units, stock_parties,
--    stock_purchases, stock_purchase_lines, stock_sales, stock_sale_lines, stock_movements
-- 3. RLS (okuma yalnız aktif + kilitsiz yönetici), tablo yetkileri (authenticated yalnız select)
-- 4. Yazma RPC'leri, 5. Okuma RPC'leri, 6. Mevcut kiracılara başlangıç kategorileri
--
-- KARARLAR
-- * Yetki: her RPC ilk iş _stock_member() çağırır: current_member() (aktif değilse ya da panel kilitliyse 42501),
--   rol 'manager' değilse 42501 "Stok bölümü yalnız yöneticiye açık.". İzin anahtarı (permissions) ve
--   feature_flags hiçbir yerde okunmaz. Tablo okuma politikası: kiracı + auth_is_manager() + auth_unlocked().
-- * Stok olayları audit_log'a yazılmaz; kim/ne zaman: stock_movements, created_by, cancelled_by, updated_by.
-- * Müşteri bağı: (tenant_id, customer_id) -> customers on delete set null (customer_id). Ad/telefon kopyası
--   (customer_name, customer_phone) kalır. "Hat alışında müşteri zorunlu" ve "satışta müşteri zorunlu" kuralı
--   yalnız RPC'de; tablo check'i customer_id istemez (yoksa müşteri silme akışları kırılır).
-- * Birim durumları: in_stock | sold | void. 'void' = cihazı ilk kez stoğa sokan alış iptal edildi (spec'te yok;
--   hareket satırları cihaza bağlı olduğundan satır silinemez). Yeniden alımda 'sold' gibi aynı satır kullanılır.
-- * Seri/IMEI saklama biçimi: boşluklar atılır, büyük harf; yalnız rakam ve tire ise tireler de atılır.
--   serial ve serial2 kiracı içinde çapraz benzersizdir (tetikleyici + benzersiz indeksler).
-- * Eşzamanlılık: her yazma RPC'si kiracı başına pg_advisory_xact_lock alır (ortalama maliyet ve seri kontrolü).
-- * Sıra: stock_movements.id (identity) olay sırasıdır; "sonra başka hareket var mı" bu sırayla bakılır.
-- * İptal kuralları: alış iptali, her cihaz hâlâ stokta ve son alışı (last_purchase_id) bu alışsa; adetli satırda
--   üründeki son hareket (stock_movements.id) bu alışınsa (değilse "Önce sonraki işlemleri iptal edin"). Geri
--   yükleme satırdaki önceki durum kopyasından (prev_unit, prev_qty, prev_avg_cost). Satış iptali, cihaz 'sold' ve
--   son alışı satış anındaki alışla (stock_sale_lines.purchase_id) aynıysa (arada yeniden alınmamışsa; iptal edilmiş
--   yeniden alım engel değildir); adetli üründe adet satıştaki maliyet kopyasıyla geri girer, ortalama ağırlıklı
--   yeniden hesaplanır.
-- * Aynı alış ya da satışta aynı cihaz / aynı adetli ürün iki satırda olamaz.
-- * Müşteri hattından alış yalnız IMEI ya da seri takipli ürün alır (adetli ürün tedarikçiden).
-- * Alan türü ve seviyesi oluşturulduktan sonra değişmez (eski değerler bozulmasın); ad, seçenekler, zorunluluk,
--   aktiflik değişir. Kartın kategorisi yalnız kartta hiç cihaz ve hareket yokken değişir.
-- * Tarihler (purchased_on, sold_on) bugünden ileri olamaz (Europe/Istanbul). Rapor ve listeler bu tarihlere göre.
-- * Başlangıç kategorileri yalnız bu migration anında var olan kiracılara eklenir. Yeni kiracı akışı
--   (scripts/bootstrap.mjs) değişmedi; boş kategoride ekran "Kategori ekle" gösterir.
-- * Para: numeric(12,2) birim tutarları (en fazla 9.999.999,99), toplamlar numeric(14,2). Tutar en çok 2 ondalık.
--
-- SÖZLEŞME (UI şeritleri için). Hepsi authenticated'a açık, yalnız yönetici çalıştırır. Girdi jsonb; uuid ve tarih
-- alanları metin ("2026-12-03"), tutarlar sayı ya da sayı metni, adet tam sayı. Hata: 42501 yetki, 22023 girdi,
-- 23505 benzersizlik. Mesajlar Türkçe ve kullanıcıya gösterilebilir.
--
-- stock_save_category(p jsonb) -> jsonb (stock_categories satırı)
--   p: {id?, name, tracking: 'imei'|'serial'|'qty', is_active?: bool}. id yoksa yeni (sort sona eklenir).
-- stock_reorder_categories(p_ids uuid[]) -> void        p_ids: kiracının TÜM kategorileri istenen sırada.
-- stock_save_field(p jsonb) -> jsonb (stock_category_fields satırı)
--   p: {id?, category_id (yeni için), label, type: 'text'|'number'|'select'|'date' (yeni için),
--       level: 'product'|'unit' (yeni için), options?: text[] (select), required?: bool, is_active?: bool}
-- stock_reorder_fields(p_category uuid, p_ids uuid[]) -> void   p_ids: kategorinin TÜM alanları.
-- stock_save_product(p jsonb) -> jsonb (stock_products satırı)
--   p: {id?, category_id, brand, model, attrs?: {alan_key: değer}, is_active?: bool}
-- stock_save_party(p jsonb) -> jsonb (stock_parties satırı)
--   p: {id?, kind: 'firm'|'person', name, phone?, note?, is_active?: bool}
-- stock_create_purchase(p_header jsonb, p_lines jsonb) -> jsonb {id, total}
--   header: {source: 'supplier'|'line', party_id (supplier), customer_id (line), payment_method: 'cash'|'card',
--            purchased_on?: tarih (varsayılan bugün), note?, operator?: 'VF'|'TC'|'TT', installment_total?,
--            installment_months?: 1-60}   (operator/taksit yalnız line)
--   lines:  [{product_id, unit_cost, serial?, serial2?, attrs? (cihaz seviyesi), qty? (adetli üründe zorunlu)}]
-- stock_create_sale(p_header jsonb, p_lines jsonb) -> jsonb {id, total, cost_total, profit}
--   header: {buyer_kind: 'party'|'customer'|'retail', party_id | customer_id | retail_name + retail_phone?,
--            payment_method: 'cash'|'card'|'transfer', sold_on?: tarih, note?}
--   lines:  [{unit_id | serial, unit_price}]  seri takipli;  [{product_id, qty, unit_price}]  adetli.
-- stock_cancel_purchase(p_id uuid, p_reason text) -> jsonb {id, status}
-- stock_cancel_sale(p_id uuid, p_reason text) -> jsonb {id, status}
-- stock_search(p_q text, p_limit int = 20) -> jsonb
--   {units: [{unit_id, serial, serial2, status, cost, product_id, brand, model, category}],
--    products: [{product_id, brand, model, category, tracking, qty_on_hand, avg_cost}],
--    parties: [{party_id, kind, name, phone, is_active}], customers: [{id, full_name, phone}],
--    purchases: [{purchase_id, purchased_on, customer_id, customer_name, customer_phone, total, status}],
--    sales: [{sale_id, sold_on, buyer_kind, name, phone, customer_id, total, status}]}   (q en az 2 karakter)
-- stock_unit_history(p_unit uuid) -> jsonb {unit: {...}, events: [{seq, kind, at, ref_type, ref_id, date,
--   source|buyer_kind, counterparty, amount, unit_cost, profit, payment_method, ref_status, cancel_reason, by}]}
-- stock_customer_history(p_customer uuid) -> jsonb {purchases: [{purchase_id, purchased_on, total, payment_method,
--   status, operator, installment_total, installment_months, units: [{unit_id, serial, brand, model, unit_cost,
--   unit_status, sold_to, sold_on, sold_price}]}], sales: [{sale_id, sold_on, total, payment_method, status,
--   lines: [{brand, model, serial, qty, unit_price}]}]}
-- stock_party_history(p_party uuid) -> jsonb {party: {...}, purchases: [{purchase_id, purchased_on, total,
--   payment_method, status, line_count}], sales: [{sale_id, sold_on, total, payment_method, status, line_count}]}
-- stock_report(p_from date, p_to date) -> jsonb {from, to, purchase_total, sale_total, cost_total, profit,
--   by_category: [{category_id, category, sale_total, cost_total, profit, qty}],
--   by_source: [{source: 'line'|'supplier', purchase_total, sale_total, cost_total, profit}],
--   lines: [{sale_id, sold_on, product_id, brand, model, category, unit_id, serial, qty, unit_cost, unit_price,
--            profit, source, buyer}]}   (yalnız active işlemler; lines en fazla 2000)
-- stock_summary() -> jsonb {units_in_stock, qty_in_stock, stock_value, month_sale_total, month_profit}
-- stock_list_stock(p_category uuid = null, p_limit int = 50, p_offset int = 0) -> jsonb {total, items: [{kind:
--   'unit'|'qty', unit_id, product_id, category_id, category, brand, model, serial, serial2, attrs, cost, qty,
--   avg_cost, purchased_on}]}   (stoktaki cihazlar + adedi > 0 adetli ürünler)
-- stock_list_transactions(p_kind text = null ('purchase'|'sale'), p_from date = null, p_to date = null,
--   p_status text = null ('active'|'cancelled'), p_limit int = 50, p_offset int = 0) -> jsonb {total, items:
--   [{kind, id, date, created_at, source|buyer_kind (subtype), counterparty, total, payment_method, status,
--     line_count}]}
-- stock_purchase_detail(p_id uuid) -> jsonb {..stock_purchases alanları, party, created_by_name,
--   cancelled_by_name, lines: [{line_id, product_id, brand, model, category, tracking, unit_id, serial, serial2,
--   qty, unit_cost, amount, unit_status}]}
-- stock_sale_detail(p_id uuid) -> jsonb {..stock_sales alanları, party, cost_total, profit, created_by_name,
--   cancelled_by_name, lines: [{line_id, product_id, brand, model, category, unit_id, serial, qty, unit_price,
--   unit_cost, profit}]}

begin;
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. İç yardımcılar
-- ---------------------------------------------------------------------------
-- Türkçe katlama: küçük harf, ı/i, ş/s, ğ/g, ü/u, ö/o, ç/c, şapkalılar; boşluk tekleşir.
create or replace function public._stock_norm(p text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select nullif(btrim(regexp_replace(
    translate(lower(translate(coalesce(p, ''), 'İIŞĞÜÖÇÂÎÛ', 'iisguocaiu')), 'ışğüöçâîû', 'isguocaiu'),
    '\s+', ' ', 'g')), '')
$$;

-- IMEI / seri saklama biçimi
create or replace function public._stock_code(p text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v text := upper(regexp_replace(coalesce(p, ''), '\s', '', 'g'));
begin
  if v ~ '^[0-9-]+$' then
    v := replace(v, '-', '');
  end if;
  return nullif(v, '');
end;
$$;

-- 15 hane + Luhn
create or replace function public._stock_imei_valid(p text)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  s int := 0;
  d int;
  i int;
begin
  if p is null or p !~ '^[0-9]{15}$' then
    return false;
  end if;
  for i in 1..15 loop
    d := substr(p, 16 - i, 1)::int;
    if i % 2 = 0 then
      d := d * 2;
      if d > 9 then
        d := d - 9;
      end if;
    end if;
    s := s + d;
  end loop;
  return s % 10 = 0;
end;
$$;

create or replace function public._stock_member()
returns public.members
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public.current_member();
begin
  if m.role is distinct from 'manager' then
    raise exception 'Stok bölümü yalnız yöneticiye açık.' using errcode = '42501';
  end if;
  return m;
end;
$$;

create or replace function public._stock_uuid(p text)
returns uuid
language plpgsql
immutable
set search_path = public, pg_temp
as $$
begin
  return nullif(btrim(p), '')::uuid;
exception when others then
  return null;
end;
$$;

-- Tutar: sayı ya da sayı metni, 0..9.999.999,99, en çok 2 ondalık. p_positive: 0 kabul edilmez.
create or replace function public._stock_amount(p jsonb, p_label text, p_positive boolean)
returns numeric
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  t text;
  v numeric;
begin
  if p is null or jsonb_typeof(p) not in ('number', 'string') then
    raise exception '% girin.', p_label using errcode = '22023';
  end if;
  t := replace(btrim(p #>> '{}'), ',', '.');
  if t !~ '^[0-9]+(\.[0-9]+)?$' then
    raise exception '% geçersiz.', p_label using errcode = '22023';
  end if;
  v := t::numeric;
  if v <> round(v, 2) then
    raise exception '% en fazla 2 ondalık olabilir.', p_label using errcode = '22023';
  end if;
  if v > 9999999.99 then
    raise exception '% çok büyük.', p_label using errcode = '22023';
  end if;
  if p_positive and v <= 0 then
    raise exception '% 0''dan büyük olmalı.', p_label using errcode = '22023';
  end if;
  return v;
end;
$$;

create or replace function public._stock_int(p jsonb, p_label text, p_min int, p_max int)
returns int
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  t text;
begin
  if p is null or jsonb_typeof(p) not in ('number', 'string') then
    raise exception '% girin.', p_label using errcode = '22023';
  end if;
  t := btrim(p #>> '{}');
  if t !~ '^[0-9]{1,9}$' or t::int < p_min or t::int > p_max then
    raise exception '% % ile % arasında tam sayı olmalı.', p_label, p_min, p_max using errcode = '22023';
  end if;
  return t::int;
end;
$$;

create or replace function public._stock_date(p text, p_label text)
returns date
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  t text := nullif(btrim(coalesce(p, '')), '');
begin
  if t is null then
    return null;
  end if;
  if t !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception '% geçersiz.', p_label using errcode = '22023';
  end if;
  begin
    return t::date;
  exception when others then
    raise exception '% geçersiz.', p_label using errcode = '22023';
  end;
end;
$$;

-- Satır başı IMEI/seri biçim kontrolü (p_prefix: "Satır 2: ")
create or replace function public._stock_check_serial(p_tracking text, p_serial text, p_serial2 text, p_prefix text)
returns void
language plpgsql
immutable
set search_path = public, pg_temp
as $$
begin
  if p_tracking = 'imei' then
    if p_serial is null then
      raise exception '%IMEI girin.', p_prefix using errcode = '22023';
    end if;
    if not public._stock_imei_valid(p_serial) then
      raise exception '%IMEI 15 haneli ve geçerli olmalı.', p_prefix using errcode = '22023';
    end if;
    if p_serial2 is not null then
      if not public._stock_imei_valid(p_serial2) then
        raise exception '%İkinci IMEI 15 haneli ve geçerli olmalı.', p_prefix using errcode = '22023';
      end if;
      if p_serial2 = p_serial then
        raise exception '%İkinci IMEI birinciyle aynı olamaz.', p_prefix using errcode = '22023';
      end if;
    end if;
  else
    if p_serial is null then
      raise exception '%Seri numarası girin.', p_prefix using errcode = '22023';
    end if;
    if char_length(p_serial) not between 3 and 40 then
      raise exception '%Seri numarası 3-40 karakter olmalı.', p_prefix using errcode = '22023';
    end if;
    if p_serial2 is not null then
      raise exception '%İkinci IMEI yalnız IMEI takipli üründe girilir.', p_prefix using errcode = '22023';
    end if;
  end if;
end;
$$;

-- Kiracı başına yazma kilidi (işlem sonuna dek)
create or replace function public._stock_lock(p_tenant uuid)
returns void
language sql
volatile
set search_path = public, pg_temp
as $$ select pg_advisory_xact_lock(hashtextextended('stock:' || p_tenant::text, 0)) $$;

-- ---------------------------------------------------------------------------
-- 2. Tablolar
-- ---------------------------------------------------------------------------
create table public.stock_categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  name_norm text generated always as (public._stock_norm(name)) stored,
  tracking text not null check (tracking in ('imei', 'serial', 'qty')),
  sort int not null default 0 check (sort >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (tenant_id, id),
  unique (tenant_id, name_norm),
  foreign key (tenant_id, updated_by) references public.members (tenant_id, id)
);

create table public.stock_category_fields (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants,
  category_id uuid not null,
  key text not null check (key ~ '^f_[a-z0-9]{10}$'),
  label text not null check (char_length(btrim(label)) between 1 and 40),
  label_norm text generated always as (public._stock_norm(label)) stored,
  type text not null check (type in ('text', 'number', 'select', 'date')),
  options text[] not null default '{}',
  required boolean not null default false,
  level text not null check (level in ('product', 'unit')),
  sort int not null default 0 check (sort >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (tenant_id, id),
  unique (category_id, key),
  unique (category_id, label_norm),
  check ((type = 'select') = (cardinality(options) > 0)),
  foreign key (tenant_id, category_id) references public.stock_categories (tenant_id, id),
  foreign key (tenant_id, updated_by) references public.members (tenant_id, id)
);

create table public.stock_products (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants,
  category_id uuid not null,
  brand text not null check (char_length(btrim(brand)) between 1 and 60),
  model text not null check (char_length(btrim(model)) between 1 and 100),
  brand_norm text generated always as (public._stock_norm(brand)) stored,
  model_norm text generated always as (public._stock_norm(model)) stored,
  search_norm text generated always as (public._stock_norm(brand || ' ' || model)) stored,
  attrs jsonb not null default '{}' check (jsonb_typeof(attrs) = 'object'),
  is_active boolean not null default true,
  qty_on_hand int not null default 0 check (qty_on_hand >= 0),
  avg_cost numeric(12,2) not null default 0 check (avg_cost >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (tenant_id, id),
  unique (tenant_id, category_id, brand_norm, model_norm),
  foreign key (tenant_id, category_id) references public.stock_categories (tenant_id, id),
  foreign key (tenant_id, updated_by) references public.members (tenant_id, id)
);

create index stock_products_tenant_search_idx on public.stock_products (tenant_id, search_norm);

create table public.stock_parties (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants,
  kind text not null check (kind in ('firm', 'person')),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  name_norm text generated always as (public._stock_norm(name)) stored,
  phone text check (phone is null or phone ~ '^05[0-9]{9}$'),
  note text check (note is null or char_length(note) <= 500),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (tenant_id, id),
  foreign key (tenant_id, updated_by) references public.members (tenant_id, id)
);

create table public.stock_purchases (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants,
  source text not null check (source in ('supplier', 'line')),
  party_id uuid,
  customer_id uuid,
  customer_name text,
  customer_phone text,
  payment_method text not null check (payment_method in ('cash', 'card')),
  purchased_on date not null default public.tr_today(),
  total numeric(14,2) not null default 0 check (total >= 0),
  note text check (note is null or char_length(note) <= 500),
  operator text check (operator in ('VF', 'TC', 'TT')),
  installment_total numeric(12,2) check (installment_total >= 0),
  installment_months int check (installment_months between 1 and 60),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  cancel_reason text,
  cancelled_at timestamptz,
  cancelled_by uuid,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  constraint stock_purchases_supplier check (
    source <> 'supplier' or (party_id is not null and customer_id is null and customer_name is null
      and operator is null and installment_total is null and installment_months is null)),
  constraint stock_purchases_line check (source <> 'line' or (party_id is null and customer_name is not null)),
  constraint stock_purchases_cancel check (
    (status = 'cancelled') = (cancel_reason is not null and cancelled_at is not null and cancelled_by is not null)),
  foreign key (tenant_id, party_id) references public.stock_parties (tenant_id, id),
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id) on delete set null (customer_id),
  foreign key (tenant_id, created_by) references public.members (tenant_id, id),
  foreign key (tenant_id, cancelled_by) references public.members (tenant_id, id)
);

create index stock_purchases_tenant_date_idx on public.stock_purchases (tenant_id, purchased_on desc);
create index stock_purchases_customer_idx on public.stock_purchases (tenant_id, customer_id) where customer_id is not null;
create index stock_purchases_party_idx on public.stock_purchases (tenant_id, party_id) where party_id is not null;

create table public.stock_units (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants,
  product_id uuid not null,
  serial text not null check (serial = upper(serial) and serial !~ '\s' and char_length(serial) between 3 and 40),
  serial2 text check (serial2 is null or (serial2 ~ '^[0-9]{15}$' and serial2 <> serial)),
  attrs jsonb not null default '{}' check (jsonb_typeof(attrs) = 'object'),
  status text not null default 'in_stock' check (status in ('in_stock', 'sold', 'void')),
  cost numeric(12,2) not null default 0 check (cost >= 0),
  last_purchase_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, serial),
  foreign key (tenant_id, product_id) references public.stock_products (tenant_id, id),
  foreign key (tenant_id, last_purchase_id) references public.stock_purchases (tenant_id, id)
);

create unique index stock_units_serial2_uq on public.stock_units (tenant_id, serial2) where serial2 is not null;
create index stock_units_product_idx on public.stock_units (tenant_id, product_id, status);

create table public.stock_purchase_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants,
  purchase_id uuid not null,
  position int not null check (position >= 1),
  product_id uuid not null,
  unit_id uuid,
  qty int not null check (qty >= 1),
  unit_cost numeric(12,2) not null check (unit_cost >= 0),
  prev_unit jsonb,
  prev_qty int,
  prev_avg_cost numeric(12,2),
  unique (purchase_id, position),
  check (unit_id is null or qty = 1),
  check (unit_id is not null or (prev_qty is not null and prev_avg_cost is not null)),
  foreign key (tenant_id, purchase_id) references public.stock_purchases (tenant_id, id),
  foreign key (tenant_id, product_id) references public.stock_products (tenant_id, id),
  foreign key (tenant_id, unit_id) references public.stock_units (tenant_id, id)
);

create index stock_purchase_lines_unit_idx on public.stock_purchase_lines (unit_id) where unit_id is not null;

create table public.stock_sales (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants,
  buyer_kind text not null check (buyer_kind in ('party', 'customer', 'retail')),
  party_id uuid,
  customer_id uuid,
  customer_name text,
  customer_phone text,
  retail_name text check (retail_name is null or char_length(btrim(retail_name)) between 2 and 120),
  retail_phone text check (retail_phone is null or retail_phone ~ '^05[0-9]{9}$'),
  payment_method text not null check (payment_method in ('cash', 'card', 'transfer')),
  sold_on date not null default public.tr_today(),
  total numeric(14,2) not null default 0 check (total >= 0),
  note text check (note is null or char_length(note) <= 500),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  cancel_reason text,
  cancelled_at timestamptz,
  cancelled_by uuid,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  constraint stock_sales_party check (
    buyer_kind <> 'party' or (party_id is not null and customer_id is null and customer_name is null and retail_name is null)),
  constraint stock_sales_customer check (
    buyer_kind <> 'customer' or (party_id is null and customer_name is not null and retail_name is null)),
  constraint stock_sales_retail check (
    buyer_kind <> 'retail' or (party_id is null and customer_id is null and customer_name is null and retail_name is not null)),
  constraint stock_sales_cancel check (
    (status = 'cancelled') = (cancel_reason is not null and cancelled_at is not null and cancelled_by is not null)),
  foreign key (tenant_id, party_id) references public.stock_parties (tenant_id, id),
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id) on delete set null (customer_id),
  foreign key (tenant_id, created_by) references public.members (tenant_id, id),
  foreign key (tenant_id, cancelled_by) references public.members (tenant_id, id)
);

create index stock_sales_tenant_date_idx on public.stock_sales (tenant_id, sold_on desc);
create index stock_sales_customer_idx on public.stock_sales (tenant_id, customer_id) where customer_id is not null;
create index stock_sales_party_idx on public.stock_sales (tenant_id, party_id) where party_id is not null;

create table public.stock_sale_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants,
  sale_id uuid not null,
  position int not null check (position >= 1),
  product_id uuid not null,
  unit_id uuid,
  qty int not null check (qty >= 1),
  unit_price numeric(12,2) not null check (unit_price > 0),
  unit_cost numeric(12,2) not null check (unit_cost >= 0),
  purchase_id uuid,
  unique (sale_id, position),
  check (unit_id is null or qty = 1),
  foreign key (tenant_id, sale_id) references public.stock_sales (tenant_id, id),
  foreign key (tenant_id, product_id) references public.stock_products (tenant_id, id),
  foreign key (tenant_id, unit_id) references public.stock_units (tenant_id, id),
  foreign key (tenant_id, purchase_id) references public.stock_purchases (tenant_id, id)
);

create index stock_sale_lines_unit_idx on public.stock_sale_lines (unit_id) where unit_id is not null;

create table public.stock_movements (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants,
  product_id uuid not null,
  unit_id uuid,
  qty_delta int not null check (qty_delta <> 0),
  kind text not null check (kind in ('purchase', 'sale', 'purchase_cancel', 'sale_cancel')),
  ref_type text not null check (ref_type in ('purchase', 'sale')),
  ref_id uuid not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  check ((kind in ('purchase', 'purchase_cancel')) = (ref_type = 'purchase')),
  foreign key (tenant_id, product_id) references public.stock_products (tenant_id, id),
  foreign key (tenant_id, unit_id) references public.stock_units (tenant_id, id),
  foreign key (tenant_id, created_by) references public.members (tenant_id, id)
);

create index stock_movements_unit_idx on public.stock_movements (unit_id, id) where unit_id is not null;
create index stock_movements_product_idx on public.stock_movements (product_id, id);
create index stock_movements_ref_idx on public.stock_movements (ref_id);

-- Hareket tablosu yalnız ekleme
create or replace function public._stock_movements_immutable()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'Stok hareketleri değiştirilemez ve silinemez.' using errcode = '42501';
end;
$$;

create trigger stock_movements_no_update
before update or delete on public.stock_movements
for each row execute function public._stock_movements_immutable();

create trigger stock_movements_no_truncate
before truncate on public.stock_movements
for each statement execute function public._stock_movements_immutable();

-- serial / serial2 kiracı içinde çapraz benzersiz
create or replace function public._stock_units_codes_unique()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if exists (
    select 1 from public.stock_units u
    where u.tenant_id = new.tenant_id and u.id <> new.id
      and (u.serial in (new.serial, new.serial2) or u.serial2 in (new.serial, new.serial2))
  ) then
    raise exception 'Bu IMEI ya da seri numarası başka bir cihazda kayıtlı.' using errcode = '23505';
  end if;
  return new;
end;
$$;

create trigger stock_units_codes_unique
before insert or update of serial, serial2 on public.stock_units
for each row execute function public._stock_units_codes_unique();

-- ---------------------------------------------------------------------------
-- 3. RLS ve tablo yetkileri
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['stock_categories', 'stock_category_fields', 'stock_products', 'stock_units',
                           'stock_parties', 'stock_purchases', 'stock_purchase_lines', 'stock_sales',
                           'stock_sale_lines', 'stock_movements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using ('
      || 'tenant_id = (select public.auth_tenant_id()) and (select public.auth_is_manager()) '
      || 'and (select public.auth_unlocked()))', t || '_select', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select on table public.%I to authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Ek alan doğrulaması (tanıma göre tür, zorunluluk, seçim; tanımsız anahtar reddedilir). Temizlenmiş jsonb döner.
-- Pasif alanın eski değeri kabul edilir ama zorunlu sayılmaz.
-- ---------------------------------------------------------------------------
create or replace function public._stock_validate_attrs(p_category uuid, p_level text, p_attrs jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_in jsonb := coalesce(p_attrs, '{}'::jsonb);
  v_out jsonb := '{}'::jsonb;
  k text;
  v jsonb;
  t text;
  f public.stock_category_fields;
begin
  if v_in = 'null'::jsonb then
    v_in := '{}'::jsonb;
  end if;
  if jsonb_typeof(v_in) <> 'object' then
    raise exception 'Ek alanlar geçersiz.' using errcode = '22023';
  end if;

  for k, v in select e.key, e.value from jsonb_each(v_in) e loop
    select * into f from public.stock_category_fields
    where category_id = p_category and key = k and level = p_level;
    if not found then
      raise exception 'Tanımsız ek alan: %.', k using errcode = '22023';
    end if;
    if v = 'null'::jsonb or (jsonb_typeof(v) = 'string' and btrim(v #>> '{}') = '') then
      continue;
    end if;
    if f.type = 'text' then
      if jsonb_typeof(v) not in ('string', 'number') or char_length(btrim(v #>> '{}')) > 200 then
        raise exception '"%" alanı metin olmalı (en fazla 200 karakter).', f.label using errcode = '22023';
      end if;
      v := to_jsonb(btrim(v #>> '{}'));
    elsif f.type = 'number' then
      t := replace(btrim(v #>> '{}'), ',', '.');
      if jsonb_typeof(v) not in ('string', 'number') or t !~ '^-?[0-9]{1,12}(\.[0-9]{1,6})?$' then
        raise exception '"%" alanı sayı olmalı.', f.label using errcode = '22023';
      end if;
      v := to_jsonb(t::numeric);
    elsif f.type = 'select' then
      if jsonb_typeof(v) <> 'string' or not (btrim(v #>> '{}') = any (f.options)) then
        raise exception '"%" alanı için geçersiz seçim.', f.label using errcode = '22023';
      end if;
      v := to_jsonb(btrim(v #>> '{}'));
    else
      t := btrim(v #>> '{}');
      if jsonb_typeof(v) <> 'string' or t !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception '"%" alanı tarih olmalı (YYYY-AA-GG).', f.label using errcode = '22023';
      end if;
      begin
        perform t::date;
      exception when others then
        raise exception '"%" alanı tarih olmalı (YYYY-AA-GG).', f.label using errcode = '22023';
      end;
      v := to_jsonb(t);
    end if;
    v_out := v_out || jsonb_build_object(k, v);
  end loop;

  for f in
    select * from public.stock_category_fields
    where category_id = p_category and level = p_level and is_active and required
    order by sort
  loop
    if not v_out ? f.key then
      raise exception '"%" alanı zorunlu.', f.label using errcode = '22023';
    end if;
  end loop;
  return v_out;
end;
$$;

-- İç fonksiyonlar authenticated'a kapalı
revoke execute on function public._stock_norm(text) from public, anon, authenticated;
revoke execute on function public._stock_code(text) from public, anon, authenticated;
revoke execute on function public._stock_imei_valid(text) from public, anon, authenticated;
revoke execute on function public._stock_member() from public, anon, authenticated;
revoke execute on function public._stock_uuid(text) from public, anon, authenticated;
revoke execute on function public._stock_amount(jsonb, text, boolean) from public, anon, authenticated;
revoke execute on function public._stock_int(jsonb, text, int, int) from public, anon, authenticated;
revoke execute on function public._stock_date(text, text) from public, anon, authenticated;
revoke execute on function public._stock_check_serial(text, text, text, text) from public, anon, authenticated;
revoke execute on function public._stock_lock(uuid) from public, anon, authenticated;
revoke execute on function public._stock_movements_immutable() from public, anon, authenticated;
revoke execute on function public._stock_units_codes_unique() from public, anon, authenticated;
revoke execute on function public._stock_validate_attrs(uuid, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Yazma RPC'leri
-- ---------------------------------------------------------------------------
create or replace function public.stock_save_category(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  v_id uuid;
  v_name text;
  v_tracking text;
  v_active boolean;
  c public.stock_categories;
  r public.stock_categories;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Kategori bilgisi eksik.' using errcode = '22023';
  end if;
  perform public._stock_lock(m.tenant_id);
  v_id := public._stock_uuid(p ->> 'id');
  v_name := btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
  v_tracking := p ->> 'tracking';
  if char_length(v_name) not between 1 and 40 then
    raise exception 'Kategori adı 1-40 karakter olmalı.' using errcode = '22023';
  end if;
  if v_tracking is null or v_tracking not in ('imei', 'serial', 'qty') then
    raise exception 'Takip türü geçersiz.' using errcode = '22023';
  end if;
  if p ? 'is_active' and jsonb_typeof(p -> 'is_active') <> 'boolean' then
    raise exception 'Aktiflik değeri geçersiz.' using errcode = '22023';
  end if;
  v_active := coalesce((p ->> 'is_active')::boolean, true);

  if exists (select 1 from public.stock_categories
             where tenant_id = m.tenant_id and name_norm = public._stock_norm(v_name)
               and id is distinct from v_id) then
    raise exception 'Bu adda bir kategori zaten var.' using errcode = '23505';
  end if;

  if v_id is null then
    insert into public.stock_categories (tenant_id, name, tracking, sort, is_active, updated_by)
    values (m.tenant_id, v_name, v_tracking,
            coalesce((select max(sort) + 1 from public.stock_categories where tenant_id = m.tenant_id), 0),
            v_active, m.id)
    returning * into r;
  else
    select * into c from public.stock_categories where id = v_id and tenant_id = m.tenant_id for update;
    if not found then
      raise exception 'Kategori bulunamadı.' using errcode = '22023';
    end if;
    if c.tracking <> v_tracking
       and exists (select 1 from public.stock_products where category_id = c.id) then
      raise exception 'Kategoride ürün varken takip türü değişmez.' using errcode = '22023';
    end if;
    update public.stock_categories
    set name = v_name, tracking = v_tracking, is_active = v_active, updated_at = now(), updated_by = m.id
    where id = c.id
    returning * into r;
  end if;
  return to_jsonb(r);
end;
$$;

create or replace function public.stock_reorder_categories(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
begin
  perform public._stock_lock(m.tenant_id);
  if p_ids is null or cardinality(p_ids) = 0
     or cardinality(p_ids) <> (select count(distinct x) from unnest(p_ids) x)
     or (select array_agg(x order by x) from unnest(p_ids) x)
        is distinct from (select array_agg(id order by id) from public.stock_categories where tenant_id = m.tenant_id) then
    raise exception 'Sıralama listesi güncel değil. Sayfayı yenileyin.' using errcode = '22023';
  end if;
  update public.stock_categories c
  set sort = o.n - 1, updated_at = now(), updated_by = m.id
  from unnest(p_ids) with ordinality as o(id, n)
  where c.id = o.id and c.tenant_id = m.tenant_id;
end;
$$;

create or replace function public.stock_save_field(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  v_id uuid;
  v_label text;
  v_type text;
  v_level text;
  v_options text[];
  v_required boolean;
  v_active boolean;
  c public.stock_categories;
  f public.stock_category_fields;
  r public.stock_category_fields;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Alan bilgisi eksik.' using errcode = '22023';
  end if;
  perform public._stock_lock(m.tenant_id);
  v_id := public._stock_uuid(p ->> 'id');
  v_label := btrim(regexp_replace(coalesce(p ->> 'label', ''), '\s+', ' ', 'g'));
  if char_length(v_label) not between 1 and 40 then
    raise exception 'Alan adı 1-40 karakter olmalı.' using errcode = '22023';
  end if;
  if (p ? 'required' and jsonb_typeof(p -> 'required') <> 'boolean')
     or (p ? 'is_active' and jsonb_typeof(p -> 'is_active') <> 'boolean') then
    raise exception 'Alan ayarı geçersiz.' using errcode = '22023';
  end if;
  if p ? 'options' and p -> 'options' <> 'null'::jsonb and jsonb_typeof(p -> 'options') <> 'array' then
    raise exception 'Seçenekler geçersiz.' using errcode = '22023';
  end if;

  if v_id is not null then
    select * into f from public.stock_category_fields where id = v_id and tenant_id = m.tenant_id for update;
    if not found then
      raise exception 'Alan bulunamadı.' using errcode = '22023';
    end if;
    if (p ? 'type' and p ->> 'type' is distinct from f.type) or (p ? 'level' and p ->> 'level' is distinct from f.level) then
      raise exception 'Alanın türü ve seviyesi sonradan değişmez. Yeni alan ekleyin.' using errcode = '22023';
    end if;
    select * into c from public.stock_categories where id = f.category_id;
    v_type := f.type;
    v_level := f.level;
  else
    select * into c from public.stock_categories
    where id = public._stock_uuid(p ->> 'category_id') and tenant_id = m.tenant_id;
    if not found then
      raise exception 'Kategori bulunamadı.' using errcode = '22023';
    end if;
    v_type := p ->> 'type';
    v_level := p ->> 'level';
    if v_type is null or v_type not in ('text', 'number', 'select', 'date') then
      raise exception 'Alan türü geçersiz.' using errcode = '22023';
    end if;
    if v_level is null or v_level not in ('product', 'unit') then
      raise exception 'Alan seviyesi geçersiz.' using errcode = '22023';
    end if;
    if v_level = 'unit' and c.tracking = 'qty' then
      raise exception 'Adetli kategoride cihaz seviyesi alan olmaz.' using errcode = '22023';
    end if;
  end if;

  if v_type = 'select' then
    if p ? 'options' and jsonb_typeof(p -> 'options') = 'array' then
      if exists (select 1 from jsonb_array_elements(p -> 'options') e where jsonb_typeof(e) <> 'string') then
        raise exception 'Seçenekler geçersiz.' using errcode = '22023';
      end if;
      select coalesce(array_agg(o order by n), '{}') into v_options
      from (
        select btrim(e #>> '{}') as o, min(n) as n
        from jsonb_array_elements(p -> 'options') with ordinality as x(e, n)
        where btrim(e #>> '{}') <> ''
        group by btrim(e #>> '{}')
      ) s;
    else
      v_options := coalesce(f.options, '{}');
    end if;
    if cardinality(v_options) not between 1 and 100
       or exists (select 1 from unnest(v_options) o where char_length(o) > 60) then
      raise exception 'Seçim alanında 1-100 seçenek olmalı (her biri en fazla 60 karakter).' using errcode = '22023';
    end if;
  else
    v_options := '{}';
  end if;
  v_required := coalesce((p ->> 'required')::boolean, f.required, false);
  v_active := coalesce((p ->> 'is_active')::boolean, f.is_active, true);

  if exists (select 1 from public.stock_category_fields
             where category_id = c.id and label_norm = public._stock_norm(v_label) and id is distinct from v_id) then
    raise exception 'Bu kategoride aynı adda bir alan var.' using errcode = '23505';
  end if;

  if v_id is null then
    insert into public.stock_category_fields
      (tenant_id, category_id, key, label, type, options, required, level, sort, is_active, updated_by)
    values (m.tenant_id, c.id, 'f_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10), v_label, v_type,
            v_options, v_required, v_level,
            coalesce((select max(sort) + 1 from public.stock_category_fields where category_id = c.id), 0),
            v_active, m.id)
    returning * into r;
  else
    update public.stock_category_fields
    set label = v_label, options = v_options, required = v_required, is_active = v_active,
        updated_at = now(), updated_by = m.id
    where id = f.id
    returning * into r;
  end if;
  update public.stock_categories set updated_at = now(), updated_by = m.id where id = c.id;
  return to_jsonb(r);
end;
$$;

create or replace function public.stock_reorder_fields(p_category uuid, p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
begin
  perform public._stock_lock(m.tenant_id);
  if not exists (select 1 from public.stock_categories where id = p_category and tenant_id = m.tenant_id) then
    raise exception 'Kategori bulunamadı.' using errcode = '22023';
  end if;
  if p_ids is null or cardinality(p_ids) = 0
     or cardinality(p_ids) <> (select count(distinct x) from unnest(p_ids) x)
     or (select array_agg(x order by x) from unnest(p_ids) x)
        is distinct from (select array_agg(id order by id) from public.stock_category_fields where category_id = p_category) then
    raise exception 'Sıralama listesi güncel değil. Sayfayı yenileyin.' using errcode = '22023';
  end if;
  update public.stock_category_fields f
  set sort = o.n - 1, updated_at = now(), updated_by = m.id
  from unnest(p_ids) with ordinality as o(id, n)
  where f.id = o.id and f.category_id = p_category;
end;
$$;

create or replace function public.stock_save_product(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  v_id uuid;
  v_brand text;
  v_model text;
  v_active boolean;
  v_attrs jsonb;
  c public.stock_categories;
  old public.stock_products;
  r public.stock_products;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Ürün bilgisi eksik.' using errcode = '22023';
  end if;
  perform public._stock_lock(m.tenant_id);
  v_id := public._stock_uuid(p ->> 'id');
  v_brand := btrim(regexp_replace(coalesce(p ->> 'brand', ''), '\s+', ' ', 'g'));
  v_model := btrim(regexp_replace(coalesce(p ->> 'model', ''), '\s+', ' ', 'g'));
  if char_length(v_brand) not between 1 and 60 then
    raise exception 'Marka 1-60 karakter olmalı.' using errcode = '22023';
  end if;
  if char_length(v_model) not between 1 and 100 then
    raise exception 'Model 1-100 karakter olmalı.' using errcode = '22023';
  end if;
  if p ? 'is_active' and jsonb_typeof(p -> 'is_active') <> 'boolean' then
    raise exception 'Aktiflik değeri geçersiz.' using errcode = '22023';
  end if;

  if v_id is not null then
    select * into old from public.stock_products where id = v_id and tenant_id = m.tenant_id for update;
    if not found then
      raise exception 'Ürün bulunamadı.' using errcode = '22023';
    end if;
  end if;

  select * into c from public.stock_categories
  where id = coalesce(public._stock_uuid(p ->> 'category_id'), old.category_id) and tenant_id = m.tenant_id;
  if not found then
    raise exception 'Kategori seçin.' using errcode = '22023';
  end if;
  if old.id is null or c.id <> old.category_id then
    if not c.is_active then
      raise exception '"%" kategorisi pasif. Pasif kategoriye ürün eklenmez.', c.name using errcode = '22023';
    end if;
  end if;
  if old.id is not null and c.id <> old.category_id
     and (exists (select 1 from public.stock_units where product_id = old.id)
          or exists (select 1 from public.stock_movements where product_id = old.id)) then
    raise exception 'İşlem görmüş ürünün kategorisi değişmez.' using errcode = '22023';
  end if;

  v_attrs := public._stock_validate_attrs(c.id, 'product', p -> 'attrs');
  v_active := coalesce((p ->> 'is_active')::boolean, old.is_active, true);

  if exists (select 1 from public.stock_products
             where tenant_id = m.tenant_id and category_id = c.id
               and brand_norm = public._stock_norm(v_brand) and model_norm = public._stock_norm(v_model)
               and id is distinct from v_id) then
    raise exception 'Bu marka ve model bu kategoride zaten var.' using errcode = '23505';
  end if;

  if old.id is null then
    insert into public.stock_products (tenant_id, category_id, brand, model, attrs, is_active, updated_by)
    values (m.tenant_id, c.id, v_brand, v_model, v_attrs, v_active, m.id)
    returning * into r;
  else
    update public.stock_products
    set category_id = c.id, brand = v_brand, model = v_model, attrs = v_attrs, is_active = v_active,
        updated_at = now(), updated_by = m.id
    where id = old.id
    returning * into r;
  end if;
  return to_jsonb(r);
end;
$$;

create or replace function public.stock_save_party(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  v_id uuid;
  v_kind text;
  v_name text;
  v_phone text;
  v_note text;
  v_active boolean;
  old public.stock_parties;
  r public.stock_parties;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Cari bilgisi eksik.' using errcode = '22023';
  end if;
  v_id := public._stock_uuid(p ->> 'id');
  v_kind := p ->> 'kind';
  v_name := btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
  v_note := nullif(btrim(coalesce(p ->> 'note', '')), '');
  if v_kind is null or v_kind not in ('firm', 'person') then
    raise exception 'Cari türü geçersiz.' using errcode = '22023';
  end if;
  if char_length(v_name) not between 2 and 120 then
    raise exception 'Cari adı 2-120 karakter olmalı.' using errcode = '22023';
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

  if v_id is null then
    insert into public.stock_parties (tenant_id, kind, name, phone, note, is_active, updated_by)
    values (m.tenant_id, v_kind, v_name, v_phone, v_note, coalesce((p ->> 'is_active')::boolean, true), m.id)
    returning * into r;
  else
    select * into old from public.stock_parties where id = v_id and tenant_id = m.tenant_id for update;
    if not found then
      raise exception 'Cari bulunamadı.' using errcode = '22023';
    end if;
    update public.stock_parties
    set kind = v_kind, name = v_name, phone = v_phone, note = v_note,
        is_active = coalesce((p ->> 'is_active')::boolean, old.is_active),
        updated_at = now(), updated_by = m.id
    where id = old.id
    returning * into r;
  end if;
  return to_jsonb(r);
end;
$$;

create or replace function public.stock_create_purchase(p_header jsonb, p_lines jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  v_source text;
  v_pay text;
  v_on date;
  v_note text;
  v_op text;
  v_inst_total numeric;
  v_inst_months int;
  v_party public.stock_parties;
  v_cust public.customers;
  v_id uuid;
  v_total numeric(14,2) := 0;
  l jsonb;
  v_pos int := 0;
  v_pre text;
  pr public.stock_products;
  c public.stock_categories;
  v_cost numeric(12,2);
  v_qty int;
  v_serial text;
  v_serial2 text;
  v_attrs jsonb;
  u public.stock_units;
  u2 public.stock_units;
  v_unit uuid;
  v_prev jsonb;
  v_seen text[] := '{}';
  v_seen_products uuid[] := '{}';
begin
  if p_header is null or jsonb_typeof(p_header) <> 'object' then
    raise exception 'Alış bilgisi eksik.' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'En az bir ürün satırı girin.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) > 200 then
    raise exception 'Bir alışta en fazla 200 satır olabilir.' using errcode = '22023';
  end if;
  perform public._stock_lock(m.tenant_id);

  v_source := p_header ->> 'source';
  if v_source is null or v_source not in ('supplier', 'line') then
    raise exception 'Alış kaynağı geçersiz.' using errcode = '22023';
  end if;
  v_pay := p_header ->> 'payment_method';
  if v_pay is null or v_pay not in ('cash', 'card') then
    raise exception 'Ödeme şeklini seçin (nakit ya da kart).' using errcode = '22023';
  end if;
  v_on := coalesce(public._stock_date(p_header ->> 'purchased_on', 'Alış tarihi'), public.tr_today());
  if v_on > public.tr_today() then
    raise exception 'Alış tarihi ileri bir gün olamaz.' using errcode = '22023';
  end if;
  v_note := nullif(btrim(coalesce(p_header ->> 'note', '')), '');
  if char_length(v_note) > 500 then
    raise exception 'Not en fazla 500 karakter olabilir.' using errcode = '22023';
  end if;

  if v_source = 'supplier' then
    select * into v_party from public.stock_parties
    where id = public._stock_uuid(p_header ->> 'party_id') and tenant_id = m.tenant_id;
    if not found then
      raise exception 'Tedarikçi (cari) seçin.' using errcode = '22023';
    end if;
    if not v_party.is_active then
      raise exception 'Seçilen cari pasif.' using errcode = '22023';
    end if;
    if coalesce(p_header ->> 'operator', p_header ->> 'installment_total', p_header ->> 'installment_months') is not null then
      raise exception 'Operatör ve taksit yalnız müşteri hattından alışta girilir.' using errcode = '22023';
    end if;
  else
    select * into v_cust from public.customers
    where id = public._stock_uuid(p_header ->> 'customer_id') and tenant_id = m.tenant_id;
    if not found then
      raise exception 'Müşteri seçin.' using errcode = '22023';
    end if;
    v_op := nullif(upper(btrim(coalesce(p_header ->> 'operator', ''))), '');
    if v_op is not null and v_op not in ('VF', 'TC', 'TT') then
      raise exception 'Operatör geçersiz.' using errcode = '22023';
    end if;
    if p_header ->> 'installment_total' is not null then
      v_inst_total := public._stock_amount(p_header -> 'installment_total', 'Taksit toplamı', false);
    end if;
    if p_header ->> 'installment_months' is not null then
      v_inst_months := public._stock_int(p_header -> 'installment_months', 'Taksit ay sayısı', 1, 60);
    end if;
  end if;

  insert into public.stock_purchases
    (tenant_id, source, party_id, customer_id, customer_name, customer_phone, payment_method, purchased_on,
     note, operator, installment_total, installment_months, created_by)
  values
    (m.tenant_id, v_source, v_party.id, v_cust.id, v_cust.full_name, v_cust.phone, v_pay, v_on,
     v_note, v_op, v_inst_total, v_inst_months, m.id)
  returning id into v_id;

  for l in select value from jsonb_array_elements(p_lines) loop
    v_pos := v_pos + 1;
    v_pre := 'Satır ' || v_pos || ': ';
    if jsonb_typeof(l) <> 'object' then
      raise exception '%geçersiz.', v_pre using errcode = '22023';
    end if;
    select * into pr from public.stock_products
    where id = public._stock_uuid(l ->> 'product_id') and tenant_id = m.tenant_id
    for update;
    if not found then
      raise exception '%ürün seçin.', v_pre using errcode = '22023';
    end if;
    select * into c from public.stock_categories where id = pr.category_id;
    if not c.is_active then
      raise exception '%"%" kategorisi pasif, alış yapılamaz.', v_pre, c.name using errcode = '22023';
    end if;
    if not pr.is_active then
      raise exception '%ürün pasif, alış yapılamaz.', v_pre using errcode = '22023';
    end if;
    v_cost := public._stock_amount(l -> 'unit_cost', v_pre || 'Alış fiyatı', false);

    if c.tracking in ('imei', 'serial') then
      if l ->> 'qty' is not null and btrim(l ->> 'qty') <> '1' then
        raise exception '%IMEI ya da seri takipli üründe adet 1''dir.', v_pre using errcode = '22023';
      end if;
      v_serial := public._stock_code(l ->> 'serial');
      v_serial2 := public._stock_code(l ->> 'serial2');
      perform public._stock_check_serial(c.tracking, v_serial, v_serial2, v_pre);
      if v_serial = any (v_seen) or v_serial2 = any (v_seen) then
        raise exception '%aynı IMEI ya da seri bu alışta iki kez girildi.', v_pre using errcode = '22023';
      end if;
      v_seen := v_seen || v_serial;
      if v_serial2 is not null then
        v_seen := v_seen || v_serial2;
      end if;
      v_attrs := public._stock_validate_attrs(c.id, 'unit', l -> 'attrs');

      select * into u from public.stock_units
      where tenant_id = m.tenant_id and (serial = v_serial or serial2 = v_serial)
      for update;
      if v_serial2 is not null then
        select * into u2 from public.stock_units
        where tenant_id = m.tenant_id and (serial = v_serial2 or serial2 = v_serial2);
        if found and (u.id is null or u2.id <> u.id) then
          raise exception '%ikinci IMEI başka bir cihazda kayıtlı.', v_pre using errcode = '23505';
        end if;
      end if;

      if u.id is not null then
        if u.status = 'in_stock' then
          raise exception '%', v_pre || v_serial || ' zaten stokta. Stoktaki cihaz yeniden alınamaz.' using errcode = '22023';
        end if;
        if u.product_id <> pr.id then
          raise exception '%bu IMEI ya da seri başka bir ürüne kayıtlı.', v_pre using errcode = '22023';
        end if;
        if v_serial2 is not null and u.serial2 is not null and v_serial2 not in (u.serial, u.serial2) then
          raise exception '%ikinci IMEI kayıttakinden farklı.', v_pre using errcode = '22023';
        end if;
        v_prev := jsonb_build_object('status', u.status, 'cost', u.cost, 'last_purchase_id', u.last_purchase_id,
                                     'attrs', u.attrs, 'serial2', u.serial2);
        update public.stock_units
        set status = 'in_stock', cost = v_cost, last_purchase_id = v_id, attrs = v_attrs,
            serial2 = case when u.serial2 is null and v_serial2 is not null and v_serial2 <> u.serial
                           then v_serial2 else u.serial2 end,
            updated_at = now()
        where id = u.id;
        v_unit := u.id;
      else
        v_prev := null;
        insert into public.stock_units (tenant_id, product_id, serial, serial2, attrs, status, cost, last_purchase_id)
        values (m.tenant_id, pr.id, v_serial, v_serial2, v_attrs, 'in_stock', v_cost, v_id)
        returning id into v_unit;
      end if;

      insert into public.stock_purchase_lines (tenant_id, purchase_id, position, product_id, unit_id, qty, unit_cost, prev_unit)
      values (m.tenant_id, v_id, v_pos, pr.id, v_unit, 1, v_cost, v_prev);
      insert into public.stock_movements (tenant_id, product_id, unit_id, qty_delta, kind, ref_type, ref_id, created_by)
      values (m.tenant_id, pr.id, v_unit, 1, 'purchase', 'purchase', v_id, m.id);
      v_total := v_total + v_cost;
    else
      if v_source = 'line' then
        raise exception '%müşteri hattından yalnız IMEI ya da seri takipli cihaz alınır.', v_pre using errcode = '22023';
      end if;
      if nullif(btrim(coalesce(l ->> 'serial', '')), '') is not null
         or nullif(btrim(coalesce(l ->> 'serial2', '')), '') is not null then
        raise exception '%adetli üründe IMEI ya da seri girilmez.', v_pre using errcode = '22023';
      end if;
      if l ? 'attrs' and l -> 'attrs' not in ('null'::jsonb, '{}'::jsonb) then
        raise exception '%adetli üründe cihaz alanı girilmez.', v_pre using errcode = '22023';
      end if;
      if pr.id = any (v_seen_products) then
        raise exception '%aynı ürün bu alışta iki kez girildi.', v_pre using errcode = '22023';
      end if;
      v_seen_products := v_seen_products || pr.id;
      v_qty := public._stock_int(l -> 'qty', v_pre || 'Adet', 1, 100000);

      insert into public.stock_purchase_lines
        (tenant_id, purchase_id, position, product_id, qty, unit_cost, prev_qty, prev_avg_cost)
      values (m.tenant_id, v_id, v_pos, pr.id, v_qty, v_cost, pr.qty_on_hand, pr.avg_cost);
      update public.stock_products
      set qty_on_hand = pr.qty_on_hand + v_qty,
          avg_cost = round((pr.qty_on_hand * pr.avg_cost + v_qty * v_cost) / (pr.qty_on_hand + v_qty), 2),
          updated_at = now()
      where id = pr.id;
      insert into public.stock_movements (tenant_id, product_id, qty_delta, kind, ref_type, ref_id, created_by)
      values (m.tenant_id, pr.id, v_qty, 'purchase', 'purchase', v_id, m.id);
      v_total := v_total + v_qty * v_cost;
    end if;
  end loop;

  update public.stock_purchases set total = v_total where id = v_id;
  return jsonb_build_object('id', v_id, 'total', v_total);
end;
$$;

create or replace function public.stock_create_sale(p_header jsonb, p_lines jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  v_kind text;
  v_pay text;
  v_on date;
  v_note text;
  v_party public.stock_parties;
  v_cust public.customers;
  v_rname text;
  v_rphone text;
  v_id uuid;
  v_total numeric(14,2) := 0;
  v_cost_total numeric(14,2) := 0;
  l jsonb;
  v_pos int := 0;
  v_pre text;
  pr public.stock_products;
  u public.stock_units;
  v_price numeric(12,2);
  v_qty int;
  v_code text;
  v_seen_units uuid[] := '{}';
  v_seen_products uuid[] := '{}';
begin
  if p_header is null or jsonb_typeof(p_header) <> 'object' then
    raise exception 'Satış bilgisi eksik.' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'En az bir ürün satırı girin.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) > 200 then
    raise exception 'Bir satışta en fazla 200 satır olabilir.' using errcode = '22023';
  end if;
  perform public._stock_lock(m.tenant_id);

  v_kind := p_header ->> 'buyer_kind';
  if v_kind is null or v_kind not in ('party', 'customer', 'retail') then
    raise exception 'Alıcı türü geçersiz.' using errcode = '22023';
  end if;
  v_pay := p_header ->> 'payment_method';
  if v_pay is null or v_pay not in ('cash', 'card', 'transfer') then
    raise exception 'Ödeme şeklini seçin (nakit, kart ya da havale).' using errcode = '22023';
  end if;
  v_on := coalesce(public._stock_date(p_header ->> 'sold_on', 'Satış tarihi'), public.tr_today());
  if v_on > public.tr_today() then
    raise exception 'Satış tarihi ileri bir gün olamaz.' using errcode = '22023';
  end if;
  v_note := nullif(btrim(coalesce(p_header ->> 'note', '')), '');
  if char_length(v_note) > 500 then
    raise exception 'Not en fazla 500 karakter olabilir.' using errcode = '22023';
  end if;

  if v_kind = 'party' then
    select * into v_party from public.stock_parties
    where id = public._stock_uuid(p_header ->> 'party_id') and tenant_id = m.tenant_id;
    if not found then
      raise exception 'Alıcı cariyi seçin.' using errcode = '22023';
    end if;
    if not v_party.is_active then
      raise exception 'Seçilen cari pasif.' using errcode = '22023';
    end if;
  elsif v_kind = 'customer' then
    select * into v_cust from public.customers
    where id = public._stock_uuid(p_header ->> 'customer_id') and tenant_id = m.tenant_id;
    if not found then
      raise exception 'Müşteri seçin.' using errcode = '22023';
    end if;
  else
    v_rname := btrim(regexp_replace(coalesce(p_header ->> 'retail_name', ''), '\s+', ' ', 'g'));
    if char_length(v_rname) not between 2 and 120 then
      raise exception 'Alıcının adını girin (2-120 karakter).' using errcode = '22023';
    end if;
    if nullif(btrim(coalesce(p_header ->> 'retail_phone', '')), '') is not null then
      v_rphone := public.normalize_tr_phone(p_header ->> 'retail_phone');
      if v_rphone is null then
        raise exception 'Telefon numarası geçersiz.' using errcode = '22023';
      end if;
    end if;
  end if;

  insert into public.stock_sales
    (tenant_id, buyer_kind, party_id, customer_id, customer_name, customer_phone, retail_name, retail_phone,
     payment_method, sold_on, note, created_by)
  values
    (m.tenant_id, v_kind, v_party.id, v_cust.id, v_cust.full_name, v_cust.phone, v_rname, v_rphone,
     v_pay, v_on, v_note, m.id)
  returning id into v_id;

  for l in select value from jsonb_array_elements(p_lines) loop
    v_pos := v_pos + 1;
    v_pre := 'Satır ' || v_pos || ': ';
    if jsonb_typeof(l) <> 'object' then
      raise exception '%geçersiz.', v_pre using errcode = '22023';
    end if;
    v_price := public._stock_amount(l -> 'unit_price', v_pre || 'Satış fiyatı', true);

    if l ->> 'unit_id' is not null or l ->> 'serial' is not null then
      v_code := public._stock_code(l ->> 'serial');
      select * into u from public.stock_units
      where tenant_id = m.tenant_id
        and (id = public._stock_uuid(l ->> 'unit_id')
             or (public._stock_uuid(l ->> 'unit_id') is null and (serial = v_code or serial2 = v_code)))
      for update;
      if not found then
        raise exception '%cihaz bulunamadı.', v_pre using errcode = '22023';
      end if;
      if u.status <> 'in_stock' then
        raise exception '%', v_pre || u.serial || ' stokta değil.' using errcode = '22023';
      end if;
      if u.id = any (v_seen_units) then
        raise exception '%aynı cihaz bu satışta iki kez girildi.', v_pre using errcode = '22023';
      end if;
      v_seen_units := v_seen_units || u.id;

      insert into public.stock_sale_lines
        (tenant_id, sale_id, position, product_id, unit_id, qty, unit_price, unit_cost, purchase_id)
      values (m.tenant_id, v_id, v_pos, u.product_id, u.id, 1, v_price, u.cost, u.last_purchase_id);
      update public.stock_units set status = 'sold', updated_at = now() where id = u.id;
      insert into public.stock_movements (tenant_id, product_id, unit_id, qty_delta, kind, ref_type, ref_id, created_by)
      values (m.tenant_id, u.product_id, u.id, -1, 'sale', 'sale', v_id, m.id);
      v_total := v_total + v_price;
      v_cost_total := v_cost_total + u.cost;
    else
      select p.* into pr from public.stock_products p
      join public.stock_categories c on c.id = p.category_id
      where p.id = public._stock_uuid(l ->> 'product_id') and p.tenant_id = m.tenant_id and c.tracking = 'qty'
      for update of p;
      if not found then
        raise exception '%ürün seçin (IMEI ya da seri takipli üründe cihaz seçilir).', v_pre using errcode = '22023';
      end if;
      if pr.id = any (v_seen_products) then
        raise exception '%aynı ürün bu satışta iki kez girildi.', v_pre using errcode = '22023';
      end if;
      v_seen_products := v_seen_products || pr.id;
      v_qty := public._stock_int(l -> 'qty', v_pre || 'Adet', 1, 100000);
      if v_qty > pr.qty_on_hand then
        raise exception '%stokta yeterli adet yok (en fazla %).', v_pre, pr.qty_on_hand using errcode = '22023';
      end if;

      insert into public.stock_sale_lines (tenant_id, sale_id, position, product_id, qty, unit_price, unit_cost)
      values (m.tenant_id, v_id, v_pos, pr.id, v_qty, v_price, pr.avg_cost);
      update public.stock_products set qty_on_hand = pr.qty_on_hand - v_qty, updated_at = now() where id = pr.id;
      insert into public.stock_movements (tenant_id, product_id, qty_delta, kind, ref_type, ref_id, created_by)
      values (m.tenant_id, pr.id, -v_qty, 'sale', 'sale', v_id, m.id);
      v_total := v_total + v_qty * v_price;
      v_cost_total := v_cost_total + v_qty * pr.avg_cost;
    end if;
  end loop;

  update public.stock_sales set total = v_total where id = v_id;
  return jsonb_build_object('id', v_id, 'total', v_total, 'cost_total', v_cost_total, 'profit', v_total - v_cost_total);
end;
$$;

create or replace function public.stock_cancel_purchase(p_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  v_reason text := btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g'));
  pu public.stock_purchases;
  ln public.stock_purchase_lines;
  u public.stock_units;
  pr public.stock_products;
  v_last bigint;
  v_mine bigint;
begin
  perform public._stock_lock(m.tenant_id);
  select * into pu from public.stock_purchases where id = p_id and tenant_id = m.tenant_id for update;
  if not found then
    raise exception 'Alış bulunamadı.' using errcode = '22023';
  end if;
  if pu.status <> 'active' then
    raise exception 'Bu alış zaten iptal edilmiş.' using errcode = '22023';
  end if;
  if char_length(v_reason) not between 3 and 500 then
    raise exception 'İptal gerekçesi girin (3-500 karakter).' using errcode = '22023';
  end if;

  for ln in select * from public.stock_purchase_lines where purchase_id = pu.id order by position loop
    if ln.unit_id is not null then
      select * into u from public.stock_units where id = ln.unit_id for update;
      if u.status <> 'in_stock' or u.last_purchase_id is distinct from pu.id then
        raise exception 'Bu alıştaki % cihazı satılmış ya da sonra işlem görmüş. Önce sonraki işlemleri iptal edin.', u.serial
          using errcode = '22023';
      end if;
      if ln.prev_unit is null then
        update public.stock_units set status = 'void', updated_at = now() where id = u.id;
      else
        update public.stock_units
        set status = ln.prev_unit ->> 'status',
            cost = (ln.prev_unit ->> 'cost')::numeric,
            last_purchase_id = (ln.prev_unit ->> 'last_purchase_id')::uuid,
            attrs = coalesce(ln.prev_unit -> 'attrs', '{}'::jsonb),
            serial2 = ln.prev_unit ->> 'serial2',
            updated_at = now()
        where id = u.id;
      end if;
      insert into public.stock_movements (tenant_id, product_id, unit_id, qty_delta, kind, ref_type, ref_id, created_by)
      values (m.tenant_id, ln.product_id, u.id, -1, 'purchase_cancel', 'purchase', pu.id, m.id);
    else
      select * into pr from public.stock_products where id = ln.product_id for update;
      select max(id) into v_last from public.stock_movements where product_id = pr.id;
      select max(id) into v_mine from public.stock_movements
      where product_id = pr.id and ref_id = pu.id and kind = 'purchase';
      if v_last is distinct from v_mine or pr.qty_on_hand < ln.qty then
        raise exception '"% %" ürününde bu alıştan sonra başka işlem var. Önce sonraki işlemleri iptal edin.',
          pr.brand, pr.model using errcode = '22023';
      end if;
      update public.stock_products
      set qty_on_hand = pr.qty_on_hand - ln.qty, avg_cost = ln.prev_avg_cost, updated_at = now()
      where id = pr.id;
      insert into public.stock_movements (tenant_id, product_id, qty_delta, kind, ref_type, ref_id, created_by)
      values (m.tenant_id, pr.id, -ln.qty, 'purchase_cancel', 'purchase', pu.id, m.id);
    end if;
  end loop;

  update public.stock_purchases
  set status = 'cancelled', cancel_reason = v_reason, cancelled_at = now(), cancelled_by = m.id
  where id = pu.id;
  return jsonb_build_object('id', pu.id, 'status', 'cancelled');
end;
$$;

create or replace function public.stock_cancel_sale(p_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  v_reason text := btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g'));
  s public.stock_sales;
  ln public.stock_sale_lines;
  u public.stock_units;
  pr public.stock_products;
begin
  perform public._stock_lock(m.tenant_id);
  select * into s from public.stock_sales where id = p_id and tenant_id = m.tenant_id for update;
  if not found then
    raise exception 'Satış bulunamadı.' using errcode = '22023';
  end if;
  if s.status <> 'active' then
    raise exception 'Bu satış zaten iptal edilmiş.' using errcode = '22023';
  end if;
  if char_length(v_reason) not between 3 and 500 then
    raise exception 'İptal gerekçesi girin (3-500 karakter).' using errcode = '22023';
  end if;

  for ln in select * from public.stock_sale_lines where sale_id = s.id order by position loop
    if ln.unit_id is not null then
      select * into u from public.stock_units where id = ln.unit_id for update;
      if u.status <> 'sold' or u.last_purchase_id is distinct from ln.purchase_id then
        raise exception '% cihazı bu satıştan sonra işlem görmüş. Önce sonraki işlemleri iptal edin.', u.serial
          using errcode = '22023';
      end if;
      update public.stock_units set status = 'in_stock', updated_at = now() where id = u.id;
      insert into public.stock_movements (tenant_id, product_id, unit_id, qty_delta, kind, ref_type, ref_id, created_by)
      values (m.tenant_id, ln.product_id, u.id, 1, 'sale_cancel', 'sale', s.id, m.id);
    else
      select * into pr from public.stock_products where id = ln.product_id for update;
      update public.stock_products
      set qty_on_hand = pr.qty_on_hand + ln.qty,
          avg_cost = round((pr.qty_on_hand * pr.avg_cost + ln.qty * ln.unit_cost) / (pr.qty_on_hand + ln.qty), 2),
          updated_at = now()
      where id = pr.id;
      insert into public.stock_movements (tenant_id, product_id, qty_delta, kind, ref_type, ref_id, created_by)
      values (m.tenant_id, pr.id, ln.qty, 'sale_cancel', 'sale', s.id, m.id);
    end if;
  end loop;

  update public.stock_sales
  set status = 'cancelled', cancel_reason = v_reason, cancelled_at = now(), cancelled_by = m.id
  where id = s.id;
  return jsonb_build_object('id', s.id, 'status', 'cancelled');
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Okuma RPC'leri
-- ---------------------------------------------------------------------------
create or replace function public.stock_search(p_q text, p_limit int default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  v_lim int := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_norm text := public._stock_norm(p_q);
  v_code text := public._stock_code(p_q);
  v_digits text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g');
  v_like text;
  v_clike text;
  v_dlike text;
begin
  if v_norm is null or char_length(v_norm) < 2 then
    raise exception 'Aramak için en az 2 karakter girin.' using errcode = '22023';
  end if;
  v_like := '%' || replace(replace(replace(v_norm, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_clike := '%' || replace(replace(replace(coalesce(v_code, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_dlike := case when char_length(v_digits) >= 3 then '%' || v_digits || '%' end;

  return jsonb_build_object(
    'units', coalesce((
      select jsonb_agg(x order by x ->> 'status' = 'in_stock' desc, x ->> 'brand', x ->> 'model', x ->> 'serial')
      from (
        select jsonb_build_object('unit_id', u.id, 'serial', u.serial, 'serial2', u.serial2, 'status', u.status,
                                  'cost', u.cost, 'product_id', p.id, 'brand', p.brand, 'model', p.model,
                                  'category', c.name) as x
        from public.stock_units u
        join public.stock_products p on p.id = u.product_id
        join public.stock_categories c on c.id = p.category_id
        where u.tenant_id = m.tenant_id
          and (u.serial like v_clike or u.serial2 like v_clike or p.search_norm like v_like)
        order by (u.status = 'in_stock') desc, p.search_norm, u.serial
        limit v_lim
      ) s), '[]'::jsonb),
    'products', coalesce((
      select jsonb_agg(x)
      from (
        select jsonb_build_object('product_id', p.id, 'brand', p.brand, 'model', p.model, 'category', c.name,
                                  'tracking', c.tracking, 'qty_on_hand', p.qty_on_hand, 'avg_cost', p.avg_cost,
                                  'is_active', p.is_active) as x
        from public.stock_products p
        join public.stock_categories c on c.id = p.category_id
        where p.tenant_id = m.tenant_id and p.search_norm like v_like
        order by p.search_norm
        limit v_lim
      ) s), '[]'::jsonb),
    'parties', coalesce((
      select jsonb_agg(x)
      from (
        select jsonb_build_object('party_id', t.id, 'kind', t.kind, 'name', t.name, 'phone', t.phone,
                                  'is_active', t.is_active) as x
        from public.stock_parties t
        where t.tenant_id = m.tenant_id and (t.name_norm like v_like or t.phone like v_dlike)
        order by t.name_norm
        limit v_lim
      ) s), '[]'::jsonb),
    'customers', coalesce((
      select jsonb_agg(x)
      from (
        select jsonb_build_object('id', cu.id, 'full_name', cu.full_name, 'phone', cu.phone) as x
        from public.customers cu
        where cu.tenant_id = m.tenant_id
          and (public._stock_norm(cu.full_name) like v_like or cu.phone like v_dlike or cu.phone_alt like v_dlike)
        order by cu.full_name
        limit v_lim
      ) s), '[]'::jsonb),
    'purchases', coalesce((
      select jsonb_agg(x)
      from (
        select jsonb_build_object('purchase_id', pu.id, 'purchased_on', pu.purchased_on, 'customer_id', pu.customer_id,
                                  'customer_name', pu.customer_name, 'customer_phone', pu.customer_phone,
                                  'total', pu.total, 'status', pu.status) as x
        from public.stock_purchases pu
        where pu.tenant_id = m.tenant_id and pu.source = 'line'
          and (public._stock_norm(pu.customer_name) like v_like or pu.customer_phone like v_dlike)
        order by pu.purchased_on desc, pu.created_at desc
        limit v_lim
      ) s), '[]'::jsonb),
    'sales', coalesce((
      select jsonb_agg(x)
      from (
        select jsonb_build_object('sale_id', sa.id, 'sold_on', sa.sold_on, 'buyer_kind', sa.buyer_kind,
                                  'name', coalesce(sa.customer_name, sa.retail_name),
                                  'phone', coalesce(sa.customer_phone, sa.retail_phone),
                                  'customer_id', sa.customer_id, 'total', sa.total, 'status', sa.status) as x
        from public.stock_sales sa
        where sa.tenant_id = m.tenant_id and sa.buyer_kind in ('customer', 'retail')
          and (public._stock_norm(coalesce(sa.customer_name, sa.retail_name)) like v_like
               or coalesce(sa.customer_phone, sa.retail_phone) like v_dlike)
        order by sa.sold_on desc, sa.created_at desc
        limit v_lim
      ) s), '[]'::jsonb)
  );
end;
$$;

create or replace function public.stock_unit_history(p_unit uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  u public.stock_units;
begin
  select * into u from public.stock_units where id = p_unit and tenant_id = m.tenant_id;
  if not found then
    raise exception 'Cihaz bulunamadı.' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'unit', (
      select jsonb_build_object('unit_id', u.id, 'serial', u.serial, 'serial2', u.serial2, 'status', u.status,
                                'cost', u.cost, 'attrs', u.attrs, 'product_id', p.id, 'brand', p.brand,
                                'model', p.model, 'category_id', c.id, 'category', c.name, 'tracking', c.tracking)
      from public.stock_products p join public.stock_categories c on c.id = p.category_id
      where p.id = u.product_id),
    'events', coalesce((
      select jsonb_agg(e order by (e ->> 'seq')::bigint)
      from (
        select jsonb_build_object(
          'seq', mv.id, 'kind', mv.kind, 'at', mv.created_at, 'ref_type', mv.ref_type, 'ref_id', mv.ref_id,
          'by', mb.full_name,
          'date', coalesce(pu.purchased_on, sa.sold_on),
          'source', pu.source, 'buyer_kind', sa.buyer_kind,
          'counterparty', case
             when pu.id is not null then case pu.source when 'supplier' then pp.name else pu.customer_name end
             else case sa.buyer_kind when 'party' then sp.name when 'customer' then sa.customer_name
                                     else sa.retail_name end end,
          'customer_id', coalesce(pu.customer_id, sa.customer_id),
          'party_id', coalesce(pu.party_id, sa.party_id),
          'amount', coalesce(pl.unit_cost, sl.unit_price),
          'unit_cost', coalesce(pl.unit_cost, sl.unit_cost),
          'profit', case when sl.id is not null then sl.unit_price - sl.unit_cost end,
          'payment_method', coalesce(pu.payment_method, sa.payment_method),
          'ref_status', coalesce(pu.status, sa.status),
          'cancel_reason', coalesce(pu.cancel_reason, sa.cancel_reason)) as e
        from public.stock_movements mv
        left join public.members mb on mb.id = mv.created_by
        left join public.stock_purchases pu on mv.ref_type = 'purchase' and pu.id = mv.ref_id
        left join public.stock_purchase_lines pl on pl.purchase_id = pu.id and pl.unit_id = mv.unit_id
        left join public.stock_parties pp on pp.id = pu.party_id
        left join public.stock_sales sa on mv.ref_type = 'sale' and sa.id = mv.ref_id
        left join public.stock_sale_lines sl on sl.sale_id = sa.id and sl.unit_id = mv.unit_id
        left join public.stock_parties sp on sp.id = sa.party_id
        where mv.unit_id = u.id
      ) s), '[]'::jsonb)
  );
end;
$$;

create or replace function public.stock_customer_history(p_customer uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
begin
  return jsonb_build_object(
    'purchases', coalesce((
      select jsonb_agg(x order by x ->> 'purchased_on' desc, x ->> 'created_at' desc)
      from (
        select jsonb_build_object(
          'purchase_id', pu.id, 'purchased_on', pu.purchased_on, 'created_at', pu.created_at, 'total', pu.total,
          'payment_method', pu.payment_method, 'status', pu.status, 'operator', pu.operator,
          'installment_total', pu.installment_total, 'installment_months', pu.installment_months,
          'units', coalesce((
            select jsonb_agg(jsonb_build_object(
              'unit_id', un.id, 'serial', un.serial, 'brand', p.brand, 'model', p.model, 'unit_cost', pl.unit_cost,
              'unit_status', un.status,
              'sold_to', ls.buyer, 'sold_on', ls.sold_on, 'sold_price', ls.unit_price) order by pl.position)
            from public.stock_purchase_lines pl
            join public.stock_units un on un.id = pl.unit_id
            join public.stock_products p on p.id = pl.product_id
            left join lateral (
              select sl.unit_price, sa.sold_on,
                     case sa.buyer_kind when 'party' then sp.name when 'customer' then sa.customer_name
                                        else sa.retail_name end as buyer
              from public.stock_sale_lines sl
              join public.stock_sales sa on sa.id = sl.sale_id and sa.status = 'active'
              left join public.stock_parties sp on sp.id = sa.party_id
              where sl.unit_id = un.id and sl.purchase_id = pu.id
              order by sa.created_at desc
              limit 1
            ) ls on true
            where pl.purchase_id = pu.id), '[]'::jsonb)) as x
        from public.stock_purchases pu
        where pu.tenant_id = m.tenant_id and pu.customer_id = p_customer
      ) s), '[]'::jsonb),
    'sales', coalesce((
      select jsonb_agg(x order by x ->> 'sold_on' desc, x ->> 'created_at' desc)
      from (
        select jsonb_build_object(
          'sale_id', sa.id, 'sold_on', sa.sold_on, 'created_at', sa.created_at, 'total', sa.total,
          'payment_method', sa.payment_method, 'status', sa.status,
          'lines', coalesce((
            select jsonb_agg(jsonb_build_object('brand', p.brand, 'model', p.model, 'serial', un.serial,
                                                'qty', sl.qty, 'unit_price', sl.unit_price) order by sl.position)
            from public.stock_sale_lines sl
            join public.stock_products p on p.id = sl.product_id
            left join public.stock_units un on un.id = sl.unit_id
            where sl.sale_id = sa.id), '[]'::jsonb)) as x
        from public.stock_sales sa
        where sa.tenant_id = m.tenant_id and sa.customer_id = p_customer
      ) s), '[]'::jsonb)
  );
end;
$$;

create or replace function public.stock_party_history(p_party uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  t public.stock_parties;
begin
  select * into t from public.stock_parties where id = p_party and tenant_id = m.tenant_id;
  if not found then
    raise exception 'Cari bulunamadı.' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'party', to_jsonb(t),
    'purchases', coalesce((
      select jsonb_agg(jsonb_build_object('purchase_id', pu.id, 'purchased_on', pu.purchased_on, 'total', pu.total,
                                          'payment_method', pu.payment_method, 'status', pu.status,
                                          'line_count', (select count(*) from public.stock_purchase_lines pl where pl.purchase_id = pu.id))
                       order by pu.purchased_on desc, pu.created_at desc)
      from public.stock_purchases pu where pu.tenant_id = m.tenant_id and pu.party_id = t.id), '[]'::jsonb),
    'sales', coalesce((
      select jsonb_agg(jsonb_build_object('sale_id', sa.id, 'sold_on', sa.sold_on, 'total', sa.total,
                                          'payment_method', sa.payment_method, 'status', sa.status,
                                          'line_count', (select count(*) from public.stock_sale_lines sl where sl.sale_id = sa.id))
                       order by sa.sold_on desc, sa.created_at desc)
      from public.stock_sales sa where sa.tenant_id = m.tenant_id and sa.party_id = t.id), '[]'::jsonb)
  );
end;
$$;

create or replace function public.stock_report(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
begin
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Dönem geçersiz.' using errcode = '22023';
  end if;
  if p_to - p_from > 3700 then
    raise exception 'Dönem en fazla 10 yıl olabilir.' using errcode = '22023';
  end if;

  return (
    with sl as (
      select l.*, sa.sold_on, sa.buyer_kind, sa.party_id as sale_party, sa.customer_name, sa.retail_name,
             coalesce(pu.source, 'supplier') as src
      from public.stock_sale_lines l
      join public.stock_sales sa on sa.id = l.sale_id
      left join public.stock_purchases pu on pu.id = l.purchase_id
      where sa.tenant_id = m.tenant_id and sa.status = 'active' and sa.sold_on between p_from and p_to
    ),
    pu as (
      select * from public.stock_purchases
      where tenant_id = m.tenant_id and status = 'active' and purchased_on between p_from and p_to
    )
    select jsonb_build_object(
      'from', p_from, 'to', p_to,
      'purchase_total', (select coalesce(sum(total), 0) from pu),
      'sale_total', (select coalesce(sum(qty * unit_price), 0) from sl),
      'cost_total', (select coalesce(sum(qty * unit_cost), 0) from sl),
      'profit', (select coalesce(sum(qty * (unit_price - unit_cost)), 0) from sl),
      'by_category', coalesce((
        select jsonb_agg(jsonb_build_object('category_id', c.id, 'category', c.name, 'qty', g.qty,
                                            'sale_total', g.st, 'cost_total', g.ct, 'profit', g.st - g.ct)
                         order by c.sort, c.name)
        from (
          select p.category_id, sum(sl.qty) as qty, sum(sl.qty * sl.unit_price) as st, sum(sl.qty * sl.unit_cost) as ct
          from sl join public.stock_products p on p.id = sl.product_id
          group by p.category_id
        ) g join public.stock_categories c on c.id = g.category_id), '[]'::jsonb),
      'by_source', (
        select jsonb_agg(jsonb_build_object(
                 'source', s.src,
                 'purchase_total', (select coalesce(sum(total), 0) from pu where pu.source = s.src),
                 'sale_total', (select coalesce(sum(qty * unit_price), 0) from sl where sl.src = s.src),
                 'cost_total', (select coalesce(sum(qty * unit_cost), 0) from sl where sl.src = s.src),
                 'profit', (select coalesce(sum(qty * (unit_price - unit_cost)), 0) from sl where sl.src = s.src))
               order by s.src)
        from (values ('line'), ('supplier')) as s(src)),
      'lines', coalesce((
        select jsonb_agg(x order by x ->> 'sold_on' desc, (x ->> 'pos')::int)
        from (
          select jsonb_build_object(
            'sale_id', sl.sale_id, 'sold_on', sl.sold_on, 'pos', sl.position, 'product_id', p.id, 'brand', p.brand,
            'model', p.model, 'category', c.name, 'unit_id', sl.unit_id, 'serial', un.serial, 'qty', sl.qty,
            'unit_cost', sl.unit_cost, 'unit_price', sl.unit_price, 'profit', sl.qty * (sl.unit_price - sl.unit_cost),
            'source', sl.src,
            'buyer', case sl.buyer_kind when 'party' then tp.name when 'customer' then sl.customer_name
                                        else sl.retail_name end) as x
          from sl
          join public.stock_products p on p.id = sl.product_id
          join public.stock_categories c on c.id = p.category_id
          left join public.stock_units un on un.id = sl.unit_id
          left join public.stock_parties tp on tp.id = sl.sale_party
          order by sl.sold_on desc, sl.sale_id, sl.position
          limit 2000
        ) s), '[]'::jsonb)
    )
  );
end;
$$;

create or replace function public.stock_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  v_from date := date_trunc('month', public.tr_today())::date;
begin
  return jsonb_build_object(
    'units_in_stock', (select count(*) from public.stock_units where tenant_id = m.tenant_id and status = 'in_stock'),
    'qty_in_stock', (select coalesce(sum(qty_on_hand), 0) from public.stock_products where tenant_id = m.tenant_id),
    'stock_value',
      (select coalesce(sum(cost), 0) from public.stock_units where tenant_id = m.tenant_id and status = 'in_stock')
      + (select coalesce(sum(qty_on_hand * avg_cost), 0) from public.stock_products where tenant_id = m.tenant_id),
    'month_sale_total', (
      select coalesce(sum(l.qty * l.unit_price), 0)
      from public.stock_sale_lines l join public.stock_sales s on s.id = l.sale_id
      where s.tenant_id = m.tenant_id and s.status = 'active' and s.sold_on >= v_from),
    'month_profit', (
      select coalesce(sum(l.qty * (l.unit_price - l.unit_cost)), 0)
      from public.stock_sale_lines l join public.stock_sales s on s.id = l.sale_id
      where s.tenant_id = m.tenant_id and s.status = 'active' and s.sold_on >= v_from)
  );
end;
$$;

create or replace function public.stock_list_stock(p_category uuid default null, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  v_lim int := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_off int := greatest(coalesce(p_offset, 0), 0);
begin
  return (
    with items as (
      select 'unit' as kind, u.id as unit_id, p.id as product_id, c.id as category_id, c.name as category, c.sort,
             p.brand, p.model, p.search_norm, u.serial, u.serial2, u.attrs, u.cost, 1 as qty, null::numeric as avg_cost,
             pu.purchased_on
      from public.stock_units u
      join public.stock_products p on p.id = u.product_id
      join public.stock_categories c on c.id = p.category_id
      left join public.stock_purchases pu on pu.id = u.last_purchase_id
      where u.tenant_id = m.tenant_id and u.status = 'in_stock' and (p_category is null or c.id = p_category)
      union all
      select 'qty', null, p.id, c.id, c.name, c.sort, p.brand, p.model, p.search_norm, null, null, p.attrs, null,
             p.qty_on_hand, p.avg_cost, null
      from public.stock_products p
      join public.stock_categories c on c.id = p.category_id
      where p.tenant_id = m.tenant_id and c.tracking = 'qty' and p.qty_on_hand > 0
        and (p_category is null or c.id = p_category)
    )
    select jsonb_build_object(
      'total', (select count(*) from items),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'kind', i.kind, 'unit_id', i.unit_id, 'product_id', i.product_id, 'category_id', i.category_id,
                 'category', i.category, 'brand', i.brand, 'model', i.model, 'serial', i.serial, 'serial2', i.serial2,
                 'attrs', i.attrs, 'cost', i.cost, 'qty', i.qty, 'avg_cost', i.avg_cost, 'purchased_on', i.purchased_on)
               order by i.sort, i.category, i.search_norm, i.serial)
        from (select * from items order by sort, category, search_norm, serial limit v_lim offset v_off) i), '[]'::jsonb)
    )
  );
end;
$$;

create or replace function public.stock_list_transactions(
  p_kind text default null,
  p_from date default null,
  p_to date default null,
  p_status text default null,
  p_limit int default 50,
  p_offset int default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  v_lim int := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_off int := greatest(coalesce(p_offset, 0), 0);
begin
  if p_kind is not null and p_kind not in ('purchase', 'sale') then
    raise exception 'İşlem türü geçersiz.' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('active', 'cancelled') then
    raise exception 'Durum geçersiz.' using errcode = '22023';
  end if;
  return (
    with t as (
      select 'purchase' as kind, pu.id, pu.purchased_on as d, pu.created_at, pu.source as subtype,
             case pu.source when 'supplier' then pp.name else pu.customer_name end as counterparty,
             pu.total, pu.payment_method, pu.status,
             (select count(*) from public.stock_purchase_lines pl where pl.purchase_id = pu.id) as line_count
      from public.stock_purchases pu
      left join public.stock_parties pp on pp.id = pu.party_id
      where pu.tenant_id = m.tenant_id and (p_kind is null or p_kind = 'purchase')
        and (p_from is null or pu.purchased_on >= p_from) and (p_to is null or pu.purchased_on <= p_to)
        and (p_status is null or pu.status = p_status)
      union all
      select 'sale', sa.id, sa.sold_on, sa.created_at, sa.buyer_kind,
             case sa.buyer_kind when 'party' then sp.name when 'customer' then sa.customer_name else sa.retail_name end,
             sa.total, sa.payment_method, sa.status,
             (select count(*) from public.stock_sale_lines sl where sl.sale_id = sa.id)
      from public.stock_sales sa
      left join public.stock_parties sp on sp.id = sa.party_id
      where sa.tenant_id = m.tenant_id and (p_kind is null or p_kind = 'sale')
        and (p_from is null or sa.sold_on >= p_from) and (p_to is null or sa.sold_on <= p_to)
        and (p_status is null or sa.status = p_status)
    )
    select jsonb_build_object(
      'total', (select count(*) from t),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object('kind', x.kind, 'id', x.id, 'date', x.d, 'created_at', x.created_at,
                                            'subtype', x.subtype, 'counterparty', x.counterparty, 'total', x.total,
                                            'payment_method', x.payment_method, 'status', x.status,
                                            'line_count', x.line_count)
                         order by x.d desc, x.created_at desc, x.id)
        from (select * from t order by d desc, created_at desc, id limit v_lim offset v_off) x), '[]'::jsonb)
    )
  );
end;
$$;

create or replace function public.stock_purchase_detail(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  pu public.stock_purchases;
begin
  select * into pu from public.stock_purchases where id = p_id and tenant_id = m.tenant_id;
  if not found then
    raise exception 'Alış bulunamadı.' using errcode = '22023';
  end if;
  return to_jsonb(pu) || jsonb_build_object(
    'party', (select jsonb_build_object('id', t.id, 'kind', t.kind, 'name', t.name, 'phone', t.phone)
              from public.stock_parties t where t.id = pu.party_id),
    'created_by_name', (select full_name from public.members where id = pu.created_by),
    'cancelled_by_name', (select full_name from public.members where id = pu.cancelled_by),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
               'line_id', pl.id, 'product_id', p.id, 'brand', p.brand, 'model', p.model, 'category', c.name,
               'tracking', c.tracking, 'unit_id', un.id, 'serial', un.serial, 'serial2', un.serial2, 'qty', pl.qty,
               'unit_cost', pl.unit_cost, 'amount', pl.qty * pl.unit_cost, 'unit_status', un.status)
             order by pl.position)
      from public.stock_purchase_lines pl
      join public.stock_products p on p.id = pl.product_id
      join public.stock_categories c on c.id = p.category_id
      left join public.stock_units un on un.id = pl.unit_id
      where pl.purchase_id = pu.id), '[]'::jsonb)
  );
end;
$$;

create or replace function public.stock_sale_detail(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members := public._stock_member();
  sa public.stock_sales;
  v_cost numeric;
begin
  select * into sa from public.stock_sales where id = p_id and tenant_id = m.tenant_id;
  if not found then
    raise exception 'Satış bulunamadı.' using errcode = '22023';
  end if;
  select coalesce(sum(qty * unit_cost), 0) into v_cost from public.stock_sale_lines where sale_id = sa.id;
  return to_jsonb(sa) || jsonb_build_object(
    'party', (select jsonb_build_object('id', t.id, 'kind', t.kind, 'name', t.name, 'phone', t.phone)
              from public.stock_parties t where t.id = sa.party_id),
    'cost_total', v_cost,
    'profit', sa.total - v_cost,
    'created_by_name', (select full_name from public.members where id = sa.created_by),
    'cancelled_by_name', (select full_name from public.members where id = sa.cancelled_by),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
               'line_id', sl.id, 'product_id', p.id, 'brand', p.brand, 'model', p.model, 'category', c.name,
               'unit_id', un.id, 'serial', un.serial, 'qty', sl.qty, 'unit_price', sl.unit_price,
               'unit_cost', sl.unit_cost, 'profit', sl.qty * (sl.unit_price - sl.unit_cost))
             order by sl.position)
      from public.stock_sale_lines sl
      join public.stock_products p on p.id = sl.product_id
      join public.stock_categories c on c.id = p.category_id
      left join public.stock_units un on un.id = sl.unit_id
      where sl.sale_id = sa.id), '[]'::jsonb)
  );
end;
$$;

-- RPC yetkileri: anon kapalı, authenticated açık (iç kontrol yalnız yöneticiye izin verir)
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'stock\_%'
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Mevcut kiracılara başlangıç kategorileri
-- ---------------------------------------------------------------------------
insert into public.stock_categories (tenant_id, name, tracking, sort)
select t.id, v.name, v.tracking, v.sort
from public.tenants t
cross join (values ('Telefon', 'imei', 0), ('Tablet', 'imei', 1), ('Saat', 'serial', 2), ('Aksesuar', 'qty', 3))
  as v(name, tracking, sort)
on conflict (tenant_id, name_norm) do nothing;

commit;
