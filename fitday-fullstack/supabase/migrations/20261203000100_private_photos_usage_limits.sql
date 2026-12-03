-- FITDAY: allinea il repo al database online e chiude i problemi emersi dalla revisione del 2026-12-03.
-- 1) Foto dei capi private: bucket "garments" non pubblico, lettura solo del proprietario (l'app usa URL firmati).
-- 2) Tabella usage_events per il limite giornaliero di generazioni outfit (costi AI).
-- 3) search_path fisso su update_updated_at (avviso di sicurezza Supabase).

-- 1. Storage --------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('garments', 'garments', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "garments_public_read" on storage.objects;
drop policy if exists "garments_owner_read" on storage.objects;
create policy "garments_owner_read" on storage.objects for select to authenticated
using (bucket_id = 'garments' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Le policy insert/update/delete del proprietario esistono già online; ricreate qui per avere il repo completo.
drop policy if exists "garments_owner_insert" on storage.objects;
create policy "garments_owner_insert" on storage.objects for insert to authenticated
with check (bucket_id = 'garments' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "garments_owner_update" on storage.objects;
create policy "garments_owner_update" on storage.objects for update to authenticated
using (bucket_id = 'garments' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'garments' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "garments_owner_delete" on storage.objects;
create policy "garments_owner_delete" on storage.objects for delete to authenticated
using (bucket_id = 'garments' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 2. Usage events ---------------------------------------------------------
create table if not exists public.usage_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  kind text not null check (kind in ('outfit_generate')),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists usage_events_user_kind_created_idx on public.usage_events (user_id, kind, created_at desc);

alter table public.usage_events enable row level security;
drop policy if exists "usage_select_own" on public.usage_events;
create policy "usage_select_own" on public.usage_events for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "usage_insert_own" on public.usage_events;
create policy "usage_insert_own" on public.usage_events for insert to authenticated with check (user_id = (select auth.uid()));
-- Nessuna policy update/delete: l'utente non può azzerare il proprio contatore.

-- 3. search_path ----------------------------------------------------------
create or replace function public.update_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
