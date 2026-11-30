-- Moneyzinho: tabela onde ficam os dados de cada conta.
-- Cole tudo isto no SQL Editor do Supabase e clique em Run.
create table if not exists public.docs (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.docs enable row level security;

-- cada pessoa só acessa os próprios dados
create policy "ver os proprios dados" on public.docs for select to authenticated using ((select auth.uid()) = user_id);
create policy "criar os proprios dados" on public.docs for insert with check ((select auth.uid()) = user_id);
create policy "alterar os proprios dados" on public.docs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "apagar os proprios dados" on public.docs for delete to authenticated using ((select auth.uid()) = user_id);
