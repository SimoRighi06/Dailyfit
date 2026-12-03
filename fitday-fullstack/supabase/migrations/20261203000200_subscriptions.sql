-- FITDAY Pro: stato dell'abbonamento Stripe per utente.
-- Gli utenti possono solo LEGGERE la propria riga. Scrive solo il webhook Stripe con la service role key,
-- così nessuno può attivarsi Pro da solo.

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  status text not null default 'inactive',
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  price_id text,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;
drop policy if exists "subscriptions_select_own" on public.subscriptions;
create policy "subscriptions_select_own" on public.subscriptions for select to authenticated
using (user_id = (select auth.uid()));

revoke insert, update, delete on public.subscriptions from anon, authenticated;
