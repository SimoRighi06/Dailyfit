-- Avatar per utente: configurazione (pelle, capelli, corporatura) e, opzionalmente, un modello GLB personale
-- (es. creato da selfie con Avaturn) salvato in un bucket privato.

create table if not exists public.avatar_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  model_path text,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.avatar_profiles enable row level security;

drop policy if exists "avatar_select_own" on public.avatar_profiles;
create policy "avatar_select_own" on public.avatar_profiles for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "avatar_insert_own" on public.avatar_profiles;
create policy "avatar_insert_own" on public.avatar_profiles for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "avatar_update_own" on public.avatar_profiles;
create policy "avatar_update_own" on public.avatar_profiles for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "avatar_delete_own" on public.avatar_profiles;
create policy "avatar_delete_own" on public.avatar_profiles for delete to authenticated using (user_id = (select auth.uid()));

-- Bucket privato per i modelli 3D (contengono la faccia dell'utente: dato personale, mai pubblico).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 15728640, array['model/gltf-binary', 'application/octet-stream'])
on conflict (id) do update set public = false, file_size_limit = 15728640,
  allowed_mime_types = array['model/gltf-binary', 'application/octet-stream'];

drop policy if exists "avatars_owner_read" on storage.objects;
create policy "avatars_owner_read" on storage.objects for select to authenticated
using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "avatars_owner_insert" on storage.objects;
create policy "avatars_owner_insert" on storage.objects for insert to authenticated
with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "avatars_owner_update" on storage.objects;
create policy "avatars_owner_update" on storage.objects for update to authenticated
using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "avatars_owner_delete" on storage.objects;
create policy "avatars_owner_delete" on storage.objects for delete to authenticated
using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
