-- Stok ek alanları (20261203000100_stok üzerine, yalnız ekleme). İmzalar aynı, dönüş tipi jsonb; yalnız alan eklenir,
-- mevcut alanlar ve yetki kuralları (yalnız aktif + kilitsiz yönetici, _stock_member) aynen korunur.
--
-- DEĞİŞEN DÖNÜŞ ALANLARI
-- stock_party_history(p_party uuid) -> jsonb {party, purchases: [{purchase_id, purchased_on, total, payment_method,
--   status, line_count, items_summary, items}], sales: [{sale_id, sold_on, total, payment_method, status,
--   line_count, items_summary, items}]}
--   items: [{brand, model, serial, qty, amount}] satır sırasıyla; amount = qty * unit_cost (alış) | qty * unit_price
--   (satış); serial adetli üründe null.
--   items_summary: ilk 2 kalem "Marka Model" virgülle, fazlası " +N" (ör. "Samsung A52, Apple iPhone 14 +1").
-- stock_list_stock(...) -> items[] yeni alanlar: source ('line'|'supplier'; adetli satırda null),
--   source_name (hat: alıştaki müşteri adı kopyası; tedarikçi: cari adı; adetli satırda null).
--   purchased_on zaten vardı (cihazın son alış tarihi).
-- stock_list_transactions(...) -> items[] yeni alan: items_summary (yukarıdaki biçim).
--
-- İç yardımcılar (authenticated ve anon kapalı): _stock_tx_items(p_kind text, p_id uuid) -> jsonb,
--   _stock_items_summary(p_items jsonb) -> text

begin;
set local lock_timeout = '5s';

-- Alış ya da satışın kalemleri (çağıran kiracı süzgecini kendisi uygular)
create or replace function public._stock_tx_items(p_kind text, p_id uuid)
returns jsonb
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object('brand', x.brand, 'model', x.model, 'serial', x.serial,
                                               'qty', x.qty, 'amount', x.amount) order by x.position), '[]'::jsonb)
  from (
    select pl.position, p.brand, p.model, un.serial, pl.qty, pl.qty * pl.unit_cost as amount
    from public.stock_purchase_lines pl
    join public.stock_products p on p.id = pl.product_id
    left join public.stock_units un on un.id = pl.unit_id
    where p_kind = 'purchase' and pl.purchase_id = p_id
    union all
    select sl.position, p.brand, p.model, un.serial, sl.qty, sl.qty * sl.unit_price
    from public.stock_sale_lines sl
    join public.stock_products p on p.id = sl.product_id
    left join public.stock_units un on un.id = sl.unit_id
    where p_kind = 'sale' and sl.sale_id = p_id
  ) x
$$;

-- "Marka Model, Marka Model +N"; boş listede null
create or replace function public._stock_items_summary(p_items jsonb)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select string_agg((e ->> 'brand') || ' ' || (e ->> 'model'), ', ' order by o) filter (where o <= 2)
         || case when count(*) > 2 then ' +' || (count(*) - 2) else '' end
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) with ordinality a(e, o)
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
                                          'line_count', jsonb_array_length(i.items),
                                          'items_summary', public._stock_items_summary(i.items), 'items', i.items)
                       order by pu.purchased_on desc, pu.created_at desc)
      from public.stock_purchases pu
      cross join lateral (select public._stock_tx_items('purchase', pu.id) as items) i
      where pu.tenant_id = m.tenant_id and pu.party_id = t.id), '[]'::jsonb),
    'sales', coalesce((
      select jsonb_agg(jsonb_build_object('sale_id', sa.id, 'sold_on', sa.sold_on, 'total', sa.total,
                                          'payment_method', sa.payment_method, 'status', sa.status,
                                          'line_count', jsonb_array_length(i.items),
                                          'items_summary', public._stock_items_summary(i.items), 'items', i.items)
                       order by sa.sold_on desc, sa.created_at desc)
      from public.stock_sales sa
      cross join lateral (select public._stock_tx_items('sale', sa.id) as items) i
      where sa.tenant_id = m.tenant_id and sa.party_id = t.id), '[]'::jsonb)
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
             pu.purchased_on, pu.source,
             case pu.source when 'line' then pu.customer_name when 'supplier' then pp.name end as source_name
      from public.stock_units u
      join public.stock_products p on p.id = u.product_id
      join public.stock_categories c on c.id = p.category_id
      left join public.stock_purchases pu on pu.id = u.last_purchase_id
      left join public.stock_parties pp on pp.id = pu.party_id
      where u.tenant_id = m.tenant_id and u.status = 'in_stock' and (p_category is null or c.id = p_category)
      union all
      select 'qty', null, p.id, c.id, c.name, c.sort, p.brand, p.model, p.search_norm, null, null, p.attrs, null,
             p.qty_on_hand, p.avg_cost, null, null, null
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
                 'attrs', i.attrs, 'cost', i.cost, 'qty', i.qty, 'avg_cost', i.avg_cost, 'purchased_on', i.purchased_on,
                 'source', i.source, 'source_name', i.source_name)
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
                                            'line_count', x.line_count,
                                            'items_summary', public._stock_items_summary(public._stock_tx_items(x.kind, x.id)))
                         order by x.d desc, x.created_at desc, x.id)
        from (select * from t order by d desc, created_at desc, id limit v_lim offset v_off) x), '[]'::jsonb)
    )
  );
end;
$$;

-- Yetkiler: RPC'ler anon kapalı, authenticated açık (iç kontrol yalnız yöneticiye izin verir); iç yardımcılar kapalı
revoke execute on function public.stock_party_history(uuid) from public, anon;
revoke execute on function public.stock_list_stock(uuid, int, int) from public, anon;
revoke execute on function public.stock_list_transactions(text, date, date, text, int, int) from public, anon;
grant execute on function public.stock_party_history(uuid) to authenticated;
grant execute on function public.stock_list_stock(uuid, int, int) to authenticated;
grant execute on function public.stock_list_transactions(text, date, date, text, int, int) to authenticated;
revoke execute on function public._stock_tx_items(text, uuid) from public, anon, authenticated;
revoke execute on function public._stock_items_summary(jsonb) from public, anon, authenticated;

commit;
