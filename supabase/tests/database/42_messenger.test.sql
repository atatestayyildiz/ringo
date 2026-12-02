-- Messenger (migration 20261202000300_messenger): bayrak, kiracı ayrımı, doğrudan yazma reddi, 24 saat,
-- idempotent ingest, echo, okunmamış, gönderim akışı, müşteri ekle + randevu, bağla, hazır cevap yetkisi.
begin;
create extension if not exists pgtap with schema extensions;
select plan(92);

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000a1', 'authenticated', 'authenticated', 'ms-mgr@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000a2', 'authenticated', 'authenticated', 'ms-a1@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000a3', 'authenticated', 'authenticated', 'ms-a2@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000a4', 'authenticated', 'authenticated', 'ms-ax@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000a5', 'authenticated', 'authenticated', 'ms-mgr2@test.test');

insert into public.tenants (id, name) values
  ('10000000-0000-4000-8000-0000000000a1', 'Test Kiracı MS'),
  ('10000000-0000-4000-8000-0000000000a2', 'Test Kiracı MS2');

insert into public.members (id, tenant_id, user_id, full_name, role, is_active) values
  ('30000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a1', '20000000-0000-4000-8000-0000000000a1', 'Yönetici MS', 'manager', true),
  ('30000000-0000-4000-8000-0000000000a2', '10000000-0000-4000-8000-0000000000a1', '20000000-0000-4000-8000-0000000000a2', 'Ajan Bir MS', 'agent', true),
  ('30000000-0000-4000-8000-0000000000a3', '10000000-0000-4000-8000-0000000000a1', '20000000-0000-4000-8000-0000000000a3', 'Ajan İki MS', 'agent', true),
  ('30000000-0000-4000-8000-0000000000a4', '10000000-0000-4000-8000-0000000000a1', '20000000-0000-4000-8000-0000000000a4', 'Ajan Pasif MS', 'agent', false),
  ('30000000-0000-4000-8000-0000000000a5', '10000000-0000-4000-8000-0000000000a2', '20000000-0000-4000-8000-0000000000a5', 'Yönetici MS2', 'manager', true);

insert into public.meta_connections (tenant_id, page_id) values
  ('10000000-0000-4000-8000-0000000000a1', 'kurgu-sayfa-1'),
  ('10000000-0000-4000-8000-0000000000a2', 'kurgu-sayfa-2');

insert into public.customers (id, tenant_id, full_name, phone) values
  ('40000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a1', 'Kurgu Kayıtlı', '05329990001');

-- ---------------------------------------------------------------------------
-- Yetkiler
-- ---------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.has_feature(text)', 'EXECUTE')
          and has_function_privilege('authenticated', 'public.has_feature(text)', 'EXECUTE'),
          'has_feature: anon kapalı, authenticated açık');
select ok(not has_function_privilege('authenticated', 'public._messenger_ingest(text, text, text, text, text, timestamptz, text, text[], uuid, boolean)', 'EXECUTE')
          and not has_function_privilege('anon', 'public._messenger_ingest(text, text, text, text, text, timestamptz, text, text[], uuid, boolean)', 'EXECUTE')
          and has_function_privilege('service_role', 'public._messenger_ingest(text, text, text, text, text, timestamptz, text, text[], uuid, boolean)', 'EXECUTE'),
          '_messenger_ingest yalnız service_role');
select ok(not has_function_privilege('authenticated', 'public._messenger_add_attachment(uuid, int, text, text)', 'EXECUTE')
          and has_function_privilege('service_role', 'public._messenger_add_attachment(uuid, int, text, text)', 'EXECUTE'),
          '_messenger_add_attachment yalnız service_role');
select ok(not has_function_privilege('authenticated', 'public._messenger_push_targets(uuid)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public._feature_allows(uuid, uuid, text)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public._messenger_member()', 'EXECUTE'),
          'iç fonksiyonlar authenticated için kapalı');
select ok(not has_function_privilege('anon', 'public.messenger_prepare_send(uuid, text)', 'EXECUTE')
          and has_function_privilege('authenticated', 'public.messenger_prepare_send(uuid, text)', 'EXECUTE'),
          'messenger_prepare_send: anon kapalı');
select ok(not has_table_privilege('authenticated', 'public.messenger_threads', 'INSERT')
          and not has_table_privilege('authenticated', 'public.messenger_threads', 'UPDATE')
          and not has_table_privilege('authenticated', 'public.messenger_messages', 'INSERT')
          and not has_table_privilege('authenticated', 'public.messenger_messages', 'DELETE')
          and not has_table_privilege('authenticated', 'public.messenger_attachments', 'INSERT')
          and not has_table_privilege('authenticated', 'public.quick_replies', 'INSERT')
          and not has_table_privilege('authenticated', 'public.quick_replies', 'UPDATE')
          and not has_table_privilege('authenticated', 'public.feature_flags', 'INSERT')
          and not has_table_privilege('authenticated', 'public.feature_flags', 'UPDATE'),
          'tablolara doğrudan yazma yetkisi yok');
select ok(not has_table_privilege('anon', 'public.messenger_threads', 'SELECT')
          and not has_table_privilege('anon', 'public.feature_flags', 'SELECT'),
          'anon tabloları okuyamaz');
select ok((select relrowsecurity from pg_class where oid = 'public.messenger_threads'::regclass)
          and (select relrowsecurity from pg_class where oid = 'public.messenger_messages'::regclass)
          and (select relrowsecurity from pg_class where oid = 'public.messenger_attachments'::regclass)
          and (select relrowsecurity from pg_class where oid = 'public.quick_replies'::regclass)
          and (select relrowsecurity from pg_class where oid = 'public.feature_flags'::regclass),
          'RLS tüm yeni tablolarda açık');
select is((select count(*)::int from pg_publication_tables
           where pubname = 'supabase_realtime' and schemaname = 'public'
             and tablename in ('messenger_threads', 'messenger_messages')),
          2, 'konuşma ve mesaj tabloları realtime yayınında');

-- ---------------------------------------------------------------------------
-- Ingest (servis)
-- ---------------------------------------------------------------------------
select is(public._messenger_ingest('kurgu-sayfa-1', 'psid-1', 'mid-in-1', 'in', 'Merhaba, fiyat?', now() - interval '2 hours', 'Kurgu Mesajcı')->>'result',
          'inserted', 'gelen mesaj kaydedilir');
select set_config('t.th1', (select id::text from public.messenger_threads where psid = 'psid-1'), true);
select is(public._messenger_ingest('kurgu-sayfa-1', 'psid-1', 'mid-in-1', 'in', 'Merhaba, fiyat?', now() - interval '2 hours', 'Kurgu Mesajcı')->>'result',
          'duplicate', 'aynı mid ikinci kez: duplicate');
select is((select count(*)::int from public.messenger_messages where mid = 'mid-in-1'), 1, 'aynı mid tek satır');
select is((select unread_count from public.messenger_threads where psid = 'psid-1'), 1, 'duplicate okunmamışı artırmaz');
select is((select full_name from public.messenger_threads where psid = 'psid-1'), 'Kurgu Mesajcı', 'konuşma adı yazılır');

select is((public._messenger_ingest('kurgu-sayfa-1', 'psid-1', 'mid-in-2', 'in', 'Orada mısınız', now() - interval '1 hour')->>'notify')::boolean,
          false, 'bir dakika içinde ikinci bildirim yok (birleştirme)');
select is((select unread_count from public.messenger_threads where psid = 'psid-1'), 2, 'gelen mesaj okunmamışı artırır');
select is((select last_inbound_at from public.messenger_threads where psid = 'psid-1'),
          (select created_at from public.messenger_messages where mid = 'mid-in-2'), 'last_inbound_at gelen mesaj zamanı');

select set_config('t.inbound', (select last_inbound_at::text from public.messenger_threads where psid = 'psid-1'), true);
select is(public._messenger_ingest('kurgu-sayfa-1', 'psid-1', 'mid-echo-1', 'out', 'Business Suite cevabı', now() - interval '30 minutes')->>'result',
          'inserted', 'echo kaydedilir');
select is((select last_inbound_at::text from public.messenger_threads where psid = 'psid-1'),
          current_setting('t.inbound'), 'echo last_inbound_at değiştirmez');
select is((select unread_count from public.messenger_threads where psid = 'psid-1'), 2, 'echo okunmamışı artırmaz');
select is((select source from public.messenger_messages where mid = 'mid-echo-1'), 'business_suite', 'echo kaynağı Business Suite');
select is((select last_snippet || '|' || last_direction from public.messenger_threads where psid = 'psid-1'),
          'Business Suite cevabı|out', 'son mesaj özeti ve yönü güncellenir');

-- eski (sırası karışık) mesaj özeti ezmez
select public._messenger_ingest('kurgu-sayfa-1', 'psid-1', 'mid-in-old', 'in', 'Eski mesaj', now() - interval '3 hours', null, '{}', null, false);
select is((select last_snippet from public.messenger_threads where psid = 'psid-1'), 'Business Suite cevabı', 'eski tarihli mesaj özeti ezmez');
select is((select unread_count from public.messenger_threads where psid = 'psid-1'), 2, 'geri doldurma okunmamışı artırmaz');

select is(public._messenger_ingest('bilinmeyen-sayfa', 'psid-x', 'mid-x', 'in', 'x', now())->>'result',
          'unknown_page', 'bağlı olmayan sayfa: unknown_page');
select throws_ok($$select public._messenger_ingest('kurgu-sayfa-1', 'psid-1', 'mid-bad', 'yan', 'x', now())$$,
          '22023', 'Geçersiz mesaj yönü.', 'geçersiz yön reddedilir');

-- 25 saat önce yazan kişi (pencere kapalı), ikinci kiracıda bir konuşma, ek
select public._messenger_ingest('kurgu-sayfa-1', 'psid-old', 'mid-old-1', 'in', 'Dün yazdım', now() - interval '25 hours', 'Kurgu Eski');
select set_config('t.th_old', (select id::text from public.messenger_threads where psid = 'psid-old'), true);
select public._messenger_ingest('kurgu-sayfa-2', 'psid-t2', 'mid-t2-1', 'in', 'Diğer mağaza', now(), 'Kurgu Öteki');
select public._messenger_ingest('kurgu-sayfa-1', 'psid-1', 'mid-img-1', 'in', null, now() - interval '20 minutes', null, array['image']);
select ok(public._messenger_add_attachment((select id from public.messenger_messages where mid = 'mid-img-1'), 0, 'image',
            '10000000-0000-4000-8000-0000000000a1/' || current_setting('t.th1') || '/a.jpg') is not null,
          'ek kaydedilir');
select public._messenger_add_attachment((select id from public.messenger_messages where mid = 'mid-img-1'), 0, 'image', null);
select is((select count(*)::int || ':' || coalesce(max(storage_path), '-') from public.messenger_attachments
           where message_id = (select id from public.messenger_messages where mid = 'mid-img-1')),
          '1:10000000-0000-4000-8000-0000000000a1/' || current_setting('t.th1') || '/a.jpg',
          'ek tekrar kaydı idempotent, yol korunur');
select is((select last_snippet from public.messenger_threads where psid = 'psid-1'), 'Fotoğraf', 'yalnız fotoğraf mesajında özet Fotoğraf');
select throws_ok($$select public._messenger_add_attachment((select id from public.messenger_messages where mid = 'mid-img-1'), 1, 'image', 'baska-kiraci/x.jpg')$$,
          '22023', 'Ek yolu kiracı önekiyle başlamalı.', 'başka önekli ek yolu reddedilir');

-- ---------------------------------------------------------------------------
-- Bayrak kapalı (satır yok = off)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select is(public.has_feature('messenger'), false, 'bayrak yokken has_feature false');
select is((select count(*)::int from public.messenger_threads), 0, 'bayrak kapalıyken yönetici de konuşma okuyamaz');
select throws_ok($$select public.messenger_mark_read(current_setting('t.th1')::uuid)$$,
          '42501', 'Mesajlar bu hesap için açık değil.', 'bayrak kapalıyken RPC reddedilir');
select is((public.set_feature_flag('messenger', 'members',
            array['30000000-0000-4000-8000-0000000000a1', '30000000-0000-4000-8000-0000000000a2']::uuid[])).audience,
          'members', 'yönetici bayrağı belirli üyelere açar');
select throws_ok($$select public.set_feature_flag('messenger', 'members', array['30000000-0000-4000-8000-0000000000a5']::uuid[])$$,
          '22023', 'Seçilen kişilerden biri bu mağazada aktif değil.', 'başka kiracının üyesi listeye eklenemez');
select throws_ok($$select public.set_feature_flag('messenger', 'members', array['30000000-0000-4000-8000-0000000000a4']::uuid[])$$,
          '22023', 'Seçilen kişilerden biri bu mağazada aktif değil.', 'pasif üye listeye eklenemez');
select throws_ok($$select public.set_feature_flag('messenger', 'bazen', '{}')$$,
          '22023', 'Geçersiz erişim seçimi.', 'geçersiz kitle reddedilir');
select is((select count(*)::int from public.messenger_threads), 2, 'listedeki yönetici kendi kiracısının konuşmalarını okur');
reset role;

-- Ajan Bir (listede)
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
select is(public.has_feature('messenger'), true, 'listedeki üye için has_feature true');
select is((select count(*)::int from public.messenger_messages), 6, 'listedeki üye mesajları okur (yalnız kendi kiracısı)');
select throws_ok($$select public.set_feature_flag('messenger', 'all', '{}')$$,
          '42501', 'Bu ayarı yalnız yönetici değiştirebilir.', 'çalışan bayrağı değiştiremez');
select throws_ok($$insert into public.messenger_threads (tenant_id, page_id, psid) values ('10000000-0000-4000-8000-0000000000a1', 'kurgu-sayfa-1', 'psid-z')$$,
          '42501', null, 'konuşma doğrudan eklenemez');
select throws_ok($$update public.messenger_threads set unread_count = 0$$,
          '42501', null, 'konuşma doğrudan güncellenemez');
reset role;

-- Ajan İki (listede değil)
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a3","role":"authenticated"}', true);
set local role authenticated;
select is(public.has_feature('messenger'), false, 'listede olmayan üye için has_feature false');
select is((select count(*)::int from public.messenger_threads), 0, 'listede olmayan üye konuşma okuyamaz');
select is((select count(*)::int from public.messenger_messages), 0, 'listede olmayan üye mesaj okuyamaz');
select throws_ok($$select public.messenger_prepare_send(current_setting('t.th1')::uuid, 'deneme')$$,
          '42501', 'Mesajlar bu hesap için açık değil.', 'listede olmayan üye gönderemez');
reset role;

-- ---------------------------------------------------------------------------
-- Gönderim (Ajan Bir)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select public.messenger_prepare_send(current_setting('t.th_old')::uuid, 'Merhaba')$$,
          '22023', 'Müşterinin son mesajının üzerinden 24 saat geçti. Bu konuşmaya cevap yazılamaz.', '24 saat sonra gönderilemez');
select throws_ok($$select public.messenger_prepare_send(current_setting('t.th1')::uuid, '   ')$$,
          '22023', 'Mesaj boş olamaz.', 'boş mesaj reddedilir');
select throws_ok($$select public.messenger_prepare_send(current_setting('t.th1')::uuid, repeat('a', 2001))$$,
          '22023', 'Mesaj en fazla 2000 karakter olabilir.', '2000 karakterden uzun mesaj reddedilir');
select set_config('t.msg1', (public.messenger_prepare_send(current_setting('t.th1')::uuid, '  Fiyat 100 TL  ')->>'message_id'), true);
select is((select status || '|' || body || '|' || sender_member_id::text from public.messenger_messages where id = current_setting('t.msg1')::uuid),
          'pending|Fiyat 100 TL|30000000-0000-4000-8000-0000000000a2', 'pending satır gönderen üyeyle oluşur');
reset role;

-- Başka üye (yönetici) tamamlayamaz
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select public.messenger_complete_send(current_setting('t.msg1')::uuid, 'mid-out-1', true)$$,
          '42501', 'Mesaj bulunamadı.', 'başka üyenin mesajı tamamlanamaz');
reset role;

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
select is((public.messenger_complete_send(current_setting('t.msg1')::uuid, 'mid-out-1', true)).status, 'sent', 'gönderen tamamlar: sent');
select is((select mid from public.messenger_messages where id = current_setting('t.msg1')::uuid), 'mid-out-1', 'mid yazılır');
-- echo önce gelir: metadata ile eşleşir
select set_config('t.msg2', (public.messenger_prepare_send(current_setting('t.th1')::uuid, 'İkinci cevap')->>'message_id'), true);
reset role;
select is(public._messenger_ingest('kurgu-sayfa-1', 'psid-1', 'mid-out-1', 'out', 'Fiyat 100 TL', now(), null, '{}', current_setting('t.msg1')::uuid)->>'result',
          'duplicate', 'tamamlanmış gönderimin echo''su yeni satır açmaz');
select is(public._messenger_ingest('kurgu-sayfa-1', 'psid-1', 'mid-out-2', 'out', 'İkinci cevap', now(), null, '{}', current_setting('t.msg2')::uuid)->>'result',
          'matched', 'echo önce gelirse Ringo satırına eşlenir');
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
select is((public.messenger_complete_send(current_setting('t.msg2')::uuid, 'mid-out-2', true)).mid, 'mid-out-2', 'eşlenmiş mesajda tamamlama değişiklik yapmaz');
select is((select count(*)::int from public.messenger_messages where body = 'İkinci cevap'), 1, 'echo yarışında çift satır yok');
-- başarısız + yeniden dene
select set_config('t.msg3', (public.messenger_prepare_send(current_setting('t.th1')::uuid, 'Üçüncü')->>'message_id'), true);
select is((public.messenger_complete_send(current_setting('t.msg3')::uuid, null, false, 'Graph hata')).status, 'failed', 'başarısız gönderim failed');
select is(public.messenger_retry_send(current_setting('t.msg3')::uuid)->>'text', 'Üçüncü', 'yeniden dene pending yapar ve metni döner');
select throws_ok($$select public.messenger_retry_send(current_setting('t.msg3')::uuid)$$,
          '22023', 'Yalnız gönderilemeyen ya da takılı kalan mesaj yeniden denenebilir.', 'yeni pending yeniden denenemez');
reset role;
update public.messenger_messages set pending_since = now() - interval '3 minutes' where id = current_setting('t.msg3')::uuid;
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
select is(public.messenger_retry_send(current_setting('t.msg3')::uuid)->>'text', 'Üçüncü', '2 dakikadan eski pending yeniden denenebilir');
-- okundu
select is((select unread_count from public.messenger_threads where id = current_setting('t.th1')::uuid), 3, 'okunmadan önce sayaç');
select lives_ok($$select public.messenger_mark_read(current_setting('t.th1')::uuid)$$, 'okundu işaretlenir');
select is((select unread_count from public.messenger_threads where id = current_setting('t.th1')::uuid), 0, 'okununca sayaç sıfırlanır');
reset role;

-- ---------------------------------------------------------------------------
-- Müşteri ekle + randevu (Ajan Bir)
-- ---------------------------------------------------------------------------
select public._messenger_ingest('kurgu-sayfa-1', 'psid-2', 'mid-p2', 'in', 'Selam', now(), 'Kurgu İki');
select public._messenger_ingest('kurgu-sayfa-1', 'psid-3', 'mid-p3', 'in', 'Selam', now(), 'Kurgu Üç');
select public._messenger_ingest('kurgu-sayfa-1', 'psid-4', 'mid-p4', 'in', 'Selam', now(), 'Kurgu Dört');
select set_config('t.th2', (select id::text from public.messenger_threads where psid = 'psid-2'), true);
select set_config('t.th3', (select id::text from public.messenger_threads where psid = 'psid-3'), true);
select set_config('t.th4', (select id::text from public.messenger_threads where psid = 'psid-4'), true);

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
select set_config('t.c1', (public.messenger_add_customer(current_setting('t.th1')::uuid, 'Kurgu Mesajcı', '0532 999 00 02',
                            public.tr_today() + 1, '14:00'::time)).id::text, true);
reset role;
select is((select pipeline_stage || '|' || call_status || '|' || source || '|' || source_detail || '|' || assigned_to::text
                  || '|' || appointment_day::text || '|' || appointment_time::text
           from public.customers where id = current_setting('t.c1')::uuid),
          'appointment|done|messenger|Messenger|30000000-0000-4000-8000-0000000000a2|' || (public.tr_today() + 1)::text || '|14:00:00',
          'yeni müşteri randevu aşamasında, kaynak Messenger, ekleyene atanır');
select is((select phone from public.customers where id = current_setting('t.c1')::uuid), '05329990002', 'telefon normalize edilir');
select is((select customer_id::text from public.messenger_threads where id = current_setting('t.th1')::uuid),
          current_setting('t.c1'), 'konuşma müşteriye bağlanır');
select is((select count(*)::int from public.pipeline_events where customer_id = current_setting('t.c1')::uuid and stage = 'appointment'),
          1, 'pipeline_events kaydı yazılır');

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
select is((public.messenger_add_customer(current_setting('t.th2')::uuid, 'Kurgu İki', '05329990003', null, null)).appointment_day,
          null, 'günü belli değil: gün boş kalır');
select throws_ok($$select public.messenger_add_customer(current_setting('t.th3')::uuid, 'Kurgu Üç', '05329990004', public.tr_today() - 1, null)$$,
          '22023', 'Randevu günü bugünden önce olamaz.', 'geçmiş gün reddedilir');
-- Telefon çakışması: görünmeyen müşteri için id verilmez (ajan, view_all_customers yok, müşteri atanmamış)
create function pg_temp.add_err(p_thread uuid) returns text language plpgsql as $f$
begin
  perform public.messenger_add_customer(p_thread, 'Kurgu Üç', '0532 999 00 01', null, null);
  return 'hata yok';
exception when others then
  declare v_hint text; v_detail text;
  begin
    get stacked diagnostics v_hint = pg_exception_hint, v_detail = pg_exception_detail;
    return sqlstate || '|' || coalesce(v_hint, '') || '|' || coalesce(v_detail, '');
  end;
end $f$;
select is(pg_temp.add_err(current_setting('t.th3')::uuid), '23505|messenger_customer_hidden|',
          'görünmeyen müşterinin telefonunda kimlik verilmez');
select throws_ok($$select public.messenger_link_customer(current_setting('t.th3')::uuid, '40000000-0000-4000-8000-0000000000a1')$$,
          '42501', 'Müşteri bulunamadı.', 'görünmeyen müşteriye bağlanamaz');
reset role;
update public.members set permissions = permissions || '{"view_all_customers": true}'::jsonb
where id = '30000000-0000-4000-8000-0000000000a2';
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
select is(pg_temp.add_err(current_setting('t.th3')::uuid), '23505|messenger_customer_exists|40000000-0000-4000-8000-0000000000a1',
          'görünen müşterinin telefonunda kimlik verilir');
select throws_ok($$select public.messenger_add_customer(current_setting('t.th3')::uuid, 'Kurgu Üç', '123', null, null)$$,
          '22023', 'Telefon numarası geçersiz.', 'geçersiz telefon reddedilir');
select throws_ok($$select public.messenger_add_customer(current_setting('t.th1')::uuid, 'Kurgu Tekrar', '05329990005', null, null)$$,
          '22023', 'Bu konuşma zaten bir müşteriye bağlı.', 'bağlı konuşmaya ikinci müşteri eklenmez');
select is((public.messenger_link_customer(current_setting('t.th3')::uuid, '40000000-0000-4000-8000-0000000000a1')).customer_id,
          '40000000-0000-4000-8000-0000000000a1'::uuid, 'mevcut müşteriye bağlanır');
select is((public.messenger_unlink_customer(current_setting('t.th3')::uuid)).customer_id, null, 'bağlantı kaldırılır');
reset role;
update public.members set permissions = permissions - 'view_all_customers' where id = '30000000-0000-4000-8000-0000000000a2';
select is((select count(*)::int from public.customers where phone = '05329990004'), 0, 'reddedilen ekleme müşteri bırakmaz');

-- ---------------------------------------------------------------------------
-- Hazır cevaplar
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select public.quick_reply_upsert(null, 'Adres', 'Mağazamız çarşıda.')$$,
          '42501', 'Hazır cevapları yalnız yönetici düzenleyebilir.', 'çalışan hazır cevap ekleyemez');
reset role;

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select set_config('t.q1', (public.quick_reply_upsert(null, 'Adres', 'Mağazamız çarşıda.')).id::text, true);
select set_config('t.q2', (public.quick_reply_upsert(null, 'Saat', 'Her gün 09-19 arası açığız.')).id::text, true);
select lives_ok($$select public.quick_reply_reorder(array[current_setting('t.q2')::uuid, current_setting('t.q1')::uuid])$$, 'yönetici sıralar');
select throws_ok($$select public.quick_reply_reorder(array[current_setting('t.q2')::uuid])$$,
          '22023', 'Sıralama listesi güncel değil. Sayfayı yenileyin.', 'eksik sıralama listesi reddedilir');
reset role;

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
select is((select string_agg(title, ',' order by position) from public.quick_replies), 'Saat,Adres', 'bayrağı açık çalışan hazır cevapları sırayla okur');
select throws_ok($$select public.quick_reply_delete(current_setting('t.q1')::uuid)$$,
          '42501', 'Hazır cevapları yalnız yönetici düzenleyebilir.', 'çalışan hazır cevap silemez');
reset role;

-- ---------------------------------------------------------------------------
-- Herkese açık bayrak, kiracı ayrımı, pasif üye, push hedefleri
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$select public.set_feature_flag('messenger', 'all', '{}')$$, 'yönetici bayrağı herkese açar');
reset role;
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a3","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.messenger_threads), 5, 'herkese açıkken listede olmayan üye de okur');
reset role;

select is((select array_agg(member_id order by member_id) from public._messenger_push_targets('10000000-0000-4000-8000-0000000000a1')),
          array['30000000-0000-4000-8000-0000000000a1', '30000000-0000-4000-8000-0000000000a2', '30000000-0000-4000-8000-0000000000a3']::uuid[],
          'bildirim hedefleri: aktif ve bayrağı açık üyeler (pasif hariç)');

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a5","role":"authenticated"}', true);
set local role authenticated;
select is(public.has_feature('messenger'), false, 'başka kiracının bayrağı bu kiracıya geçmez');
select lives_ok($$select public.set_feature_flag('messenger', 'all', '{}')$$, 'ikinci kiracı kendi bayrağını açar');
select is((select string_agg(psid, ',') from public.messenger_threads), 'psid-t2', 'kiracı yalnız kendi konuşmalarını görür');
reset role;

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000a4","role":"authenticated"}', true);
set local role authenticated;
select is(public.has_feature('messenger'), false, 'pasif üye için has_feature false');
reset role;

-- Bağlı müşteri silinince konuşma kalır, bağlantı boşalır
delete from public.customers where id = current_setting('t.c1')::uuid;
select is((select customer_id from public.messenger_threads where id = current_setting('t.th1')::uuid), null,
          'müşteri silinince konuşma bağlantısı boşalır');

select * from finish();
rollback;
