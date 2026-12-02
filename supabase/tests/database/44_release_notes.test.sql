-- Release notes (migration 20261202000400_release_notes): RLS, yalnız kendi satırı, kiracı ayrımı, idempotent okundu.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000b1', 'authenticated', 'authenticated', 'rn-mgr@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000b2', 'authenticated', 'authenticated', 'rn-a1@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000b3', 'authenticated', 'authenticated', 'rn-a2@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000b4', 'authenticated', 'authenticated', 'rn-pasif@test.test'),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-4000-8000-0000000000b5', 'authenticated', 'authenticated', 'rn-mgr2@test.test');

insert into public.tenants (id, name) values
  ('10000000-0000-4000-8000-0000000000b1', 'Test Kiracı RN'),
  ('10000000-0000-4000-8000-0000000000b2', 'Test Kiracı RN2');

insert into public.members (id, tenant_id, user_id, full_name, role, is_active) values
  ('30000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000b1', '20000000-0000-4000-8000-0000000000b1', 'Yönetici RN', 'manager', true),
  ('30000000-0000-4000-8000-0000000000b2', '10000000-0000-4000-8000-0000000000b1', '20000000-0000-4000-8000-0000000000b2', 'Ajan Bir RN', 'agent', true),
  ('30000000-0000-4000-8000-0000000000b3', '10000000-0000-4000-8000-0000000000b1', '20000000-0000-4000-8000-0000000000b3', 'Ajan İki RN', 'agent', true),
  ('30000000-0000-4000-8000-0000000000b4', '10000000-0000-4000-8000-0000000000b1', '20000000-0000-4000-8000-0000000000b4', 'Ajan Pasif RN', 'agent', false),
  ('30000000-0000-4000-8000-0000000000b5', '10000000-0000-4000-8000-0000000000b2', '20000000-0000-4000-8000-0000000000b5', 'Yönetici RN2', 'manager', true);

select ok(not has_function_privilege('anon', 'public.mark_release_note_read(text)', 'EXECUTE')
          and has_function_privilege('authenticated', 'public.mark_release_note_read(text)', 'EXECUTE'),
          'mark_release_note_read: anon kapalı, authenticated açık');
select ok(not has_table_privilege('authenticated', 'public.release_note_reads', 'INSERT')
          and not has_table_privilege('authenticated', 'public.release_note_reads', 'UPDATE')
          and not has_table_privilege('authenticated', 'public.release_note_reads', 'DELETE')
          and has_table_privilege('authenticated', 'public.release_note_reads', 'SELECT')
          and not has_table_privilege('anon', 'public.release_note_reads', 'SELECT'),
          'tabloya doğrudan yazma yok, anon okuyamaz');
select ok((select relrowsecurity from pg_class where oid = 'public.release_note_reads'::regclass), 'RLS açık');

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$select public.mark_release_note_read('2026-12-03')$$, 'çalışan okundu işaretler');
select lives_ok($$select public.mark_release_note_read('2026-12-03')$$, 'ikinci çağrı hata vermez (idempotent)');
select is((select count(*)::int from public.release_note_reads), 1, 'tek satır kalır');
select throws_ok($$select public.mark_release_note_read('Geçersiz Not!')$$, '22023', 'Geçersiz not kimliği.', 'biçimsiz not kimliği reddedilir');
select throws_ok($$insert into public.release_note_reads (tenant_id, member_id, note_id) values ('10000000-0000-4000-8000-0000000000b1', '30000000-0000-4000-8000-0000000000b2', 'x')$$,
          '42501', null, 'doğrudan insert reddedilir');

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000b3","role":"authenticated"}', true);
select is((select count(*)::int from public.release_note_reads), 0, 'çalışan başkasının kaydını görmez');
select lives_ok($$select public.mark_release_note_read('2026-12-03')$$, 'çalışan 2 okundu işaretler');
select is((select count(*)::int from public.release_note_reads), 1, 'çalışan 2 yalnız kendi satırını görür');

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000b4","role":"authenticated"}', true);
select throws_ok($$select public.mark_release_note_read('2026-12-03')$$, null, null, 'pasif üye işaretleyemez');

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
select is((select count(*)::int from public.release_note_reads), 0, 'yönetici de başkasının satırını görmez');

select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-0000000000b5","role":"authenticated"}', true);
select is((select count(*)::int from public.release_note_reads), 0, 'başka kiracı göremez');
select lives_ok($$select public.mark_release_note_read('2026-12-03')$$, 'başka kiracı kendi kaydını yazar');
select is((select count(*)::int from public.release_note_reads), 1, 'başka kiracı yalnız kendininkini görür');

reset role;
update public.members set locked_at = now() where id = '30000000-0000-4000-8000-0000000000b5';
set local role authenticated;
select is((select count(*)::int from public.release_note_reads), 0, 'kilitliyken satır görünmez');

select * from finish();
rollback;
