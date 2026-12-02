-- Stok düzeltme (migration 20261203000600): bağımsız güvenlik incelemesi bulguları.
-- 1. stock_cancel_purchase (adetli ürün): "sonra başka hareket var" kontrolü yalnız iptal edilmemiş sonraki alış ve
--    satışları sayar; iptal edilmiş işlemlerin hareketleri engellemez. avg_cost, prev_avg_cost yerine bu alıştan önceki
--    aktif hareketler stock_movements sırasıyla yeniden oynatılarak hesaplanır: alışta ağırlıklı ortalama
--    round((q*avg + n*maliyet)/(q+n), 2), satışta ortalama değişmez, iptal edilmiş işlemler hiç olmamış sayılır.
-- 2. stock_create_purchase / stock_create_sale: toplam numeric(14,2) sınırını aşarsa 22003 yerine 22023 Türkçe mesaj
--    (_stock_sum yardımcısı, toplama sırasında kontrol eder).
-- 3. Stok tablolarının sequence'lerinde public, anon ve authenticated yetkisi kaldırılır.

create or replace function public._stock_sum(p_a numeric, p_b numeric)
returns numeric
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v numeric := p_a + p_b;
begin
  if v > 999999999999.99 then
    raise exception 'Toplam tutar çok büyük.' using errcode = '22023';
  end if;
  return v;
end;
$$;
revoke execute on function public._stock_sum(numeric, numeric) from public, anon, authenticated;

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
      v_total := public._stock_sum(v_total, v_cost);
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
      v_total := public._stock_sum(v_total, v_qty * v_cost);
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
      v_total := public._stock_sum(v_total, v_price);
      v_cost_total := public._stock_sum(v_cost_total, u.cost);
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
      v_total := public._stock_sum(v_total, v_qty * v_price);
      v_cost_total := public._stock_sum(v_cost_total, v_qty * pr.avg_cost);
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
  v_mine bigint;
  v_later boolean;
  v_q int := 0;
  v_avg numeric(12,2) := 0;
  rp record;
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
      select max(id) into v_mine from public.stock_movements
      where product_id = pr.id and ref_id = pu.id and kind = 'purchase';
      -- yalnız bu alıştan sonra gelen, iptal edilmemiş alış ve satışlar engeller
      select exists (
        select 1 from public.stock_movements mv
        where mv.product_id = pr.id and mv.id > v_mine
          and ((mv.kind = 'purchase' and exists (select 1 from public.stock_purchases x where x.id = mv.ref_id and x.status = 'active'))
            or (mv.kind = 'sale' and exists (select 1 from public.stock_sales x where x.id = mv.ref_id and x.status = 'active')))
      ) into v_later;
      if v_later or pr.qty_on_hand < ln.qty then
        raise exception '"% %" ürününde bu alıştan sonra başka işlem var. Önce sonraki işlemleri iptal edin.',
          pr.brand, pr.model using errcode = '22023';
      end if;
      -- ortalama: bu alıştan önceki aktif alış/satışlar sırayla yeniden oynatılır (alışta ağırlıklı ortalama,
      -- satışta ortalama değişmez); iptal edilmiş işlemler hiç olmamış sayılır
      v_q := 0;
      v_avg := 0;
      for rp in
        select x.kind, x.qty_delta, x.ref_id from public.stock_movements x
        where x.product_id = pr.id and x.id < v_mine and x.kind in ('purchase', 'sale')
        order by x.id
      loop
        if rp.kind = 'purchase' then
          if exists (select 1 from public.stock_purchases x where x.id = rp.ref_id and x.status = 'active') then
            v_avg := round((v_q * v_avg + rp.qty_delta * (select l.unit_cost from public.stock_purchase_lines l
                            where l.purchase_id = rp.ref_id and l.product_id = pr.id)) / (v_q + rp.qty_delta), 2);
            v_q := v_q + rp.qty_delta;
          end if;
        elsif exists (select 1 from public.stock_sales x where x.id = rp.ref_id and x.status = 'active') then
          v_q := v_q + rp.qty_delta;
        end if;
      end loop;
      update public.stock_products
      set qty_on_hand = pr.qty_on_hand - ln.qty, avg_cost = v_avg, updated_at = now()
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

revoke execute on function public.stock_create_purchase(jsonb, jsonb) from public, anon;
grant execute on function public.stock_create_purchase(jsonb, jsonb) to authenticated;
revoke execute on function public.stock_create_sale(jsonb, jsonb) from public, anon;
grant execute on function public.stock_create_sale(jsonb, jsonb) to authenticated;
revoke execute on function public.stock_cancel_purchase(uuid, text) from public, anon;
grant execute on function public.stock_cancel_purchase(uuid, text) to authenticated;

do $$
declare r record;
begin
  for r in select c.relname from pg_class c
           where c.relkind = 'S' and c.relnamespace = 'public'::regnamespace and c.relname like 'stock\_%'
  loop
    execute format('revoke all on sequence public.%I from public, anon, authenticated', r.relname);
  end loop;
end $$;
