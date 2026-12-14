-- Auto Mecânica José P. Carreira — esquema Supabase
-- Executar no SQL Editor do Supabase (uma vez).

-- 1. Equipa da oficina (quem vê marcações e aprova avaliações)
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.admins enable row level security;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
grant execute on function public.is_admin() to anon, authenticated;

-- 2. Dados do site (marcações, horários ocupados, avaliações)
--    path = '<coleção>/<id>'  ex.: 'bookings/<user id>', 'slots/2026-12-15_0930', 'reviews/r123'
create table if not exists public.kv (
  path       text primary key,
  coll       text not null check (coll in ('bookings','slots','reviewsPending','reviews','bookingStatus')),
  data       jsonb not null,
  owner      uuid not null default auth.uid(),
  updated_at timestamptz not null default now()
);
create index if not exists kv_coll_idx on public.kv (coll);
alter table public.kv enable row level security;

-- Leitura: horários ocupados e avaliações aprovadas são públicos;
-- marcações e avaliações pendentes só pelo próprio cliente ou pela oficina.
create policy kv_select on public.kv for select to anon, authenticated using (
  coll in ('slots','reviews','bookingStatus') or owner = auth.uid() or public.is_admin()
);

-- Escrita:
--  • slots: qualquer visitante pode ocupar um horário livre (insert; nunca update → evita marcações duplas)
--  • bookings / reviewsPending: cada cliente só escreve o seu próprio documento
--  • reviews (aprovadas) e bookingStatus (estado das marcações): só a oficina
create policy kv_insert on public.kv for insert to anon, authenticated with check (
  (coll = 'slots' and owner = auth.uid())
  or (coll in ('bookings','reviewsPending') and path = coll || '/' || auth.uid()::text and owner = auth.uid())
  or (coll in ('reviews','bookingStatus') and public.is_admin())
  or (coll = 'slots' and public.is_admin())
);
create policy kv_update on public.kv for update to anon, authenticated using (
  (coll in ('bookings','reviewsPending') and owner = auth.uid()) or public.is_admin()
) with check (
  (coll in ('bookings','reviewsPending') and path = coll || '/' || auth.uid()::text) or public.is_admin()
);
create policy kv_delete on public.kv for delete to authenticated using (public.is_admin());

-- 3. Tempo real (o site atualiza horários e avaliações sem recarregar)
alter publication supabase_realtime add table public.kv;

-- 4. Depois de criar a conta da oficina no site, torná-la administradora:
-- insert into public.admins (user_id) select id from auth.users where email = 'josepcarreira@iol.pt';
