-- Avviso su Telegram a ogni nuova iscrizione, con un contatore che parte da questa migrazione.
-- Il messaggio contiene solo il numero: nessun nome e nessuna email escono dal database.
-- Token del bot: Vault, segreto "telegram_bot_token". Chat che riceve gli avvisi: signup_alerts.chat_id.
-- Spegnere gli avvisi:  update public.signup_alerts set chat_id = null;   (il contatore continua)
create extension if not exists pg_net with schema extensions;

create table if not exists public.signup_alerts (
  id boolean primary key default true check (id),
  signups integer not null default 0 check (signups >= 0),
  starts_at timestamptz not null default now(),
  chat_id bigint
);

alter table public.signup_alerts enable row level security;
revoke all on public.signup_alerts from anon, authenticated;
grant all on public.signup_alerts to service_role;

insert into public.signup_alerts default values on conflict (id) do nothing;

create or replace function public.notify_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
  chat bigint;
  token text;
begin
  update public.signup_alerts set signups = signups + 1 returning signups, chat_id into n, chat;
  if chat is null then
    return null;
  end if;
  select decrypted_secret into token from vault.decrypted_secrets where name = 'telegram_bot_token';
  if token is not null then
    -- pg_net spedisce dopo la registrazione, in sottofondo: chi si iscrive non aspetta Telegram.
    perform net.http_post(
      url := 'https://api.telegram.org/bot' || pg_catalog.btrim(token) || '/sendMessage',
      body := pg_catalog.jsonb_build_object('chat_id', chat, 'text', '🎉 Nuovo iscritto a FITDAY: n. ' || n)
    );
  end if;
  return null;
exception when others then
  -- Un avviso non riuscito non deve mai impedire un'iscrizione. Il testo dell'errore non si registra: potrebbe contenere il token.
  raise warning 'notify_signup: avviso non inviato (%)', sqlstate;
  return null;
end;
$$;

revoke all on function public.notify_signup() from public, anon, authenticated;

drop trigger if exists notify_signup on auth.users;
create trigger notify_signup
after insert on auth.users
for each row execute function public.notify_signup();
