-- PROPOSTA, NON APPLICATA. Questo file è fuori da supabase/migrations, quindi `supabase db push` lo ignora.
-- Va letto, provato su un branch o su un progetto di test e, se va bene, spostato in migrations.
--
-- Perché serve: la chiave publishable di Supabase è pubblica (sta nel browser). Un utente loggato può
-- usare il proprio token per scrivere direttamente nelle tabelle, senza passare dalle API di Next.js.
-- La RLS impedisce di toccare i dati degli altri, ma non applica le regole commerciali.
-- Queste regole le portano nel database, dove nessuno può aggirarle.

-- 1) Limite di capi per categoria del piano gratuito (oggi solo nelle API) ------------------------
create or replace function public.enforce_garment_category_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_pro boolean;
  used integer;
begin
  -- Il service role (webhook, console admin) non è soggetto al limite.
  if auth.role() = 'service_role' then return new; end if;
  if tg_op = 'UPDATE' and new.category = old.category then return new; end if;

  select exists (
    select 1 from public.subscriptions s
    where s.user_id = new.user_id and s.plan = 'pro'
      and s.status in ('active', 'trialing', 'past_due')
      and (s.current_period_end is null or s.current_period_end > now())
  ) or exists (
    select 1 from public.admin_plan_grants g
    where g.user_id = new.user_id and (g.expires_at is null or g.expires_at > now())
  ) into is_pro;
  if is_pro then return new; end if;

  -- Serializza gli inserimenti dello stesso utente: niente superamento del limite con richieste parallele.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  select count(*) into used from public.garments
  where user_id = new.user_id and category = new.category and id <> new.id;
  if used >= 10 then -- tenere allineato a PLAN_LIMITS.free.maxGarmentsPerCategory in src/lib/plans.ts
    raise exception 'Il piano gratuito consente fino a 10 capi per categoria. Passa a FITDAY Pro per un guardaroba illimitato.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists garments_category_limit on public.garments;
create trigger garments_category_limit
before insert or update of category on public.garments
for each row execute function public.enforce_garment_category_limit();

-- 2) Valori che finiscono negli stili e nei percorsi dello storage ----------------------------------
-- NOT VALID: non controlla le righe già presenti (nessun rischio di fallire su dati vecchi),
-- ma blocca da subito i nuovi inserimenti e le modifiche. Dopo una verifica: VALIDATE CONSTRAINT.
alter table public.garments drop constraint if exists garments_color_hex_format;
alter table public.garments add constraint garments_color_hex_format
  check (color_hex is null or color_hex ~* '^#[0-9a-f]{6}$') not valid;

alter table public.garments drop constraint if exists garments_image_path_owner;
alter table public.garments add constraint garments_image_path_owner
  check (image_path is null or image_path ~* ('^' || user_id::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$')) not valid;

alter table public.garments drop constraint if exists garments_text_lengths;
alter table public.garments add constraint garments_text_lengths
  check (char_length(name) <= 200 and char_length(color) <= 200
         and char_length(coalesce(brand, '')) <= 200 and char_length(coalesce(notes, '')) <= 500) not valid;

alter table public.outfits drop constraint if exists outfits_text_lengths;
alter table public.outfits add constraint outfits_text_lengths
  check (char_length(title) <= 120 and char_length(coalesce(rationale, '')) <= 1000
         and char_length(coalesce(occasion, '')) <= 60) not valid;
