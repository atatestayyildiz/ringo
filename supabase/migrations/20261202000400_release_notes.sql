-- Ringo'da yenilikler: kişi bazında "Okudum" kaydı.
-- * release_note_reads: kişi başına not başına tek satır. Yazma yalnız mark_release_note_read RPC'si ile.
-- * select: yalnız kendi satırı.
begin;
set local lock_timeout = '5s';

create table public.release_note_reads (
  tenant_id uuid not null references public.tenants on delete cascade,
  member_id uuid not null,
  note_id text not null check (note_id ~ '^[a-z0-9-]{1,40}$'),
  read_at timestamptz not null default now(),
  primary key (tenant_id, member_id, note_id),
  foreign key (tenant_id, member_id) references public.members (tenant_id, id) on delete cascade
);

alter table public.release_note_reads enable row level security;

create policy release_note_reads_select on public.release_note_reads
  for select to authenticated
  using (
    tenant_id = (select public.auth_tenant_id())
    and (select public.auth_unlocked())
    and member_id = (select public.auth_member_id())
  );

revoke all on table public.release_note_reads from public, anon, authenticated;
grant select on table public.release_note_reads to authenticated;

create or replace function public.mark_release_note_read(p_note text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members;
begin
  if not public.auth_unlocked() then
    raise exception 'Panel kilitli.' using errcode = '42501';
  end if;
  m := public.current_member();
  if p_note is null or p_note !~ '^[a-z0-9-]{1,40}$' then
    raise exception 'Geçersiz not kimliği.' using errcode = '22023';
  end if;
  insert into public.release_note_reads (tenant_id, member_id, note_id)
  values (m.tenant_id, m.id, p_note)
  on conflict (tenant_id, member_id, note_id) do nothing;
end;
$$;

revoke execute on function public.mark_release_note_read(text) from public, anon;
grant execute on function public.mark_release_note_read(text) to authenticated;

commit;
