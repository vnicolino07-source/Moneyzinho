-- Assinaturas do Moneyzinho
create table if not exists public.subscriptions (
  email text primary key,
  status text not null default 'active',
  paid_until timestamptz,
  lifetime boolean not null default false,
  last_event text,
  note text,
  updated_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;

create table if not exists public.cakto_events (
  id text primary key,
  event text not null,
  email text,
  payload jsonb,
  received_at timestamptz not null default now()
);
alter table public.cakto_events enable row level security;

-- administrador com acesso para sempre
insert into public.subscriptions(email,status,lifetime,note)
values ('vnicolino07@gmail.com','active',true,'administrador')
on conflict (email) do update set lifetime=true, status='active';

-- chave do endereço do webhook
insert into public.app_keys(id,value) values ('cakto_hook_key','<CHAVE-SECRETA>')
on conflict (id) do update set value=excluded.value;

create or replace function public.has_access()
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.subscriptions s
    where s.email = lower(coalesce(auth.jwt()->>'email',''))
      and (s.lifetime or s.paid_until > now()));
$$;
revoke all on function public.has_access() from public, anon;
grant execute on function public.has_access() to authenticated;

create or replace function public.my_access()
returns json language sql stable security definer set search_path='' as $$
  select json_build_object(
    'active', coalesce((select s.lifetime or s.paid_until > now() from public.subscriptions s where s.email = lower(coalesce(auth.jwt()->>'email',''))), false),
    'lifetime', coalesce((select s.lifetime from public.subscriptions s where s.email = lower(coalesce(auth.jwt()->>'email',''))), false),
    'paid_until', (select s.paid_until from public.subscriptions s where s.email = lower(coalesce(auth.jwt()->>'email',''))),
    'status', (select s.status from public.subscriptions s where s.email = lower(coalesce(auth.jwt()->>'email',''))));
$$;
revoke all on function public.my_access() from public, anon;
grant execute on function public.my_access() to authenticated;

create or replace function public.active_user_ids()
returns setof uuid language sql stable security definer set search_path='' as $$
  select u.id from auth.users u join public.subscriptions s on s.email = lower(u.email)
  where s.lifetime or s.paid_until > now();
$$;
revoke all on function public.active_user_ids() from public, anon, authenticated;
grant execute on function public.active_user_ids() to service_role;

-- os dados só abrem para quem tem assinatura ativa
drop policy if exists "ver os proprios dados" on public.docs;
drop policy if exists "criar os proprios dados" on public.docs;
drop policy if exists "alterar os proprios dados" on public.docs;
drop policy if exists "apagar os proprios dados" on public.docs;
create policy "ver os proprios dados" on public.docs for select to authenticated using ((select auth.uid()) = user_id and (select public.has_access()));
create policy "criar os proprios dados" on public.docs for insert to authenticated with check ((select auth.uid()) = user_id and (select public.has_access()));
create policy "alterar os proprios dados" on public.docs for update to authenticated using ((select auth.uid()) = user_id and (select public.has_access())) with check ((select auth.uid()) = user_id and (select public.has_access()));
create policy "apagar os proprios dados" on public.docs for delete to authenticated using ((select auth.uid()) = user_id and (select public.has_access()));
drop policy if exists "inscrever o proprio aparelho" on public.push_subs;
drop policy if exists "atualizar o proprio aparelho" on public.push_subs;
create policy "inscrever o proprio aparelho" on public.push_subs for insert to authenticated with check ((select auth.uid()) = user_id and (select public.has_access()));
create policy "atualizar o proprio aparelho" on public.push_subs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id and (select public.has_access()));
