-- Il messaggio Telegram contiene anche l'email di chi si iscrive: è un dato personale che esce verso Telegram,
-- quindi l'informativa privacy lo dichiara. Il resto della funzione è identico alla migrazione 20261229000100.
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
      body := pg_catalog.jsonb_build_object('chat_id', chat, 'text', '🎉 Nuovo iscritto a Daily Fit: n. ' || n || E'\n' || coalesce(new.email, 'senza email'))
    );
  end if;
  return null;
exception when others then
  -- Un avviso non riuscito non deve mai impedire un'iscrizione. Il testo dell'errore non si registra: potrebbe contenere il token.
  raise warning 'notify_signup: avviso non inviato (%)', sqlstate;
  return null;
end;
$$;
