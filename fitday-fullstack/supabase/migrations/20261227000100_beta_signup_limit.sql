-- Beta chiusa: al massimo 50 nuovi account, contati da quando si applica questa migrazione.
-- Gli account già esistenti non contano. Cambiare il limite:  update public.beta_settings set max_signups = 100;
-- Togliere il limite:                                        delete from public.beta_settings;
create table if not exists public.beta_settings (
  id boolean primary key default true check (id),
  max_signups integer not null check (max_signups >= 0),
  starts_at timestamptz not null default now()
);

alter table public.beta_settings enable row level security;
revoke all on public.beta_settings from anon, authenticated;
grant all on public.beta_settings to service_role;

insert into public.beta_settings (max_signups) values (50) on conflict (id) do nothing;

-- Il sito chiede solo se le iscrizioni sono aperte: nessun numero e nessun dato degli utenti.
create or replace function public.beta_signups_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select (select count(*) from auth.users u where u.created_at >= s.starts_at) < s.max_signups
     from public.beta_settings s),
    true
  );
$$;

revoke all on function public.beta_signups_open() from public;
grant execute on function public.beta_signups_open() to anon, authenticated, service_role;

create or replace function public.enforce_beta_signup_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Una registrazione alla volta: due richieste insieme non possono prendere entrambe l'ultimo posto.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('fitday_beta_signups'));
  if exists (
    select 1 from public.beta_settings s
    where (select count(*) from auth.users u where u.created_at >= s.starts_at) >= s.max_signups
  ) then
    raise exception 'BETA_CLOSED';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_beta_signup_limit() from public, anon, authenticated;

drop trigger if exists enforce_beta_signup_limit on auth.users;
create trigger enforce_beta_signup_limit
before insert on auth.users
for each row execute function public.enforce_beta_signup_limit();
