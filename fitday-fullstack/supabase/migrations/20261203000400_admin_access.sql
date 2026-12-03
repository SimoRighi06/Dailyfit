-- Grants Pro amministrativi separati dagli abbonamenti Stripe.
create table if not exists public.admin_plan_grants (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.admin_plan_grants enable row level security;
drop policy if exists "admin_plan_grants_select_own" on public.admin_plan_grants;
create policy "admin_plan_grants_select_own" on public.admin_plan_grants for select to authenticated
using (user_id = (select auth.uid()));
revoke all on public.admin_plan_grants from anon, authenticated;
grant select on public.admin_plan_grants to authenticated;
grant all on public.admin_plan_grants to service_role;

-- Cross-user mutations are performed by server routes and logged without storing edited content.
create table if not exists public.admin_audit_log (
  id bigint generated always as identity primary key,
  admin_user_id uuid references auth.users(id) on delete set null,
  target_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  resource text not null,
  resource_id text,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_log_created_at_idx on public.admin_audit_log (created_at desc);
create index if not exists admin_audit_log_target_created_idx on public.admin_audit_log (target_user_id, created_at desc);
alter table public.admin_audit_log enable row level security;
revoke all on public.admin_audit_log from anon, authenticated;
grant all on public.admin_audit_log to service_role;
revoke all on sequence public.admin_audit_log_id_seq from anon, authenticated;
grant usage, select on sequence public.admin_audit_log_id_seq to service_role;

-- Replacing an outfit's garments is atomic and restricted to the server's service role.
create or replace function public.admin_replace_outfit_items(
  p_outfit_id uuid,
  p_user_id uuid,
  p_garment_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.outfits
    where id = p_outfit_id and user_id = p_user_id
  ) then
    raise exception 'Look non trovato.';
  end if;

  if coalesce(cardinality(p_garment_ids), 0) > 10 then
    raise exception 'Troppi capi nel look.';
  end if;

  if exists (
    select 1
    from unnest(coalesce(p_garment_ids, array[]::uuid[])) as selected(id)
    left join public.garments g on g.id = selected.id and g.user_id = p_user_id
    where g.id is null
  ) then
    raise exception 'Un capo selezionato non appartiene a questo utente.';
  end if;

  delete from public.outfit_items where outfit_id = p_outfit_id;

  insert into public.outfit_items (outfit_id, garment_id, position)
  select p_outfit_id, selected.id, (selected.ordinality - 1)::smallint
  from unnest(coalesce(p_garment_ids, array[]::uuid[])) with ordinality as selected(id, ordinality);
end;
$$;

revoke all on function public.admin_replace_outfit_items(uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.admin_replace_outfit_items(uuid, uuid, uuid[]) to service_role;
