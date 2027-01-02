-- 1) um convite só conta depois de a pessoa confirmar o email; o convite de dono da plataforma que ficou sem conta é retirado
delete from public.convites c where papel='super' and not exists (select 1 from auth.users u where lower(u.email)=lower(c.email));
create or replace function public.aplicar_convites() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if new.email is null or new.email_confirmed_at is null then return new; end if;
  insert into public.admins_plataforma (user_id)
    select new.id from public.convites where lower(email) = lower(new.email) and papel = 'super' on conflict do nothing;
  insert into public.membros (user_id, oficina_id, papel)
    select new.id, oficina_id, papel from public.convites
    where lower(email) = lower(new.email) and papel in ('admin','rec','mec') and oficina_id is not null on conflict do nothing;
  return new;
end $f$;
drop trigger if exists aplicar_convites_conf on auth.users;
create trigger aplicar_convites_conf after update of email_confirmed_at on auth.users
  for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null) execute function public.aplicar_convites();
-- 2) dar acesso só a contas confirmadas; uma oficina não pode levar o convite de outra
do $d$ declare s text; n text; begin
  s := pg_get_functiondef('public.definir_acessos(text,jsonb)'::regprocedure);
  n := replace(s, 'do update set oficina_id = excluded.oficina_id;', 'do update set oficina_id = excluded.oficina_id where convites.oficina_id = excluded.oficina_id;');
  n := replace(n, 'where lower(email) = lower(item->>''email'');', 'where lower(email) = lower(item->>''email'') and email_confirmed_at is not null;');
  if n = s and s not like '%email_confirmed_at%' then raise exception 'definir_acessos mudou'; end if; execute n;
  s := pg_get_functiondef('public.criar_oficina(text,text,text,text)'::regprocedure);
  n := replace(s, 'where lower(email) = lower(trim(email_dono));', 'where lower(email) = lower(trim(email_dono)) and email_confirmed_at is not null;');
  if n = s and s not like '%email_confirmed_at%' then raise exception 'criar_oficina mudou'; end if; execute n;
end $d$;
-- 3) quem marca não pode gravar definições disfarçadas de hora marcada, nem encher a agenda
alter table public.kv drop constraint if exists kv_path_coll;
alter table public.kv add constraint kv_path_coll check (path like coll || '/%');
create or replace function public.limite_horas() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  if new.coll <> 'slots' or public.sou_membro(new.oficina_id) or public.sou_plataforma() or auth.uid() is null then return new; end if;
  if pg_column_size(new.data) > 2000 then raise exception 'dados a mais'; end if;
  if (select count(*) from public.kv where owner = new.owner and coll = 'slots' and updated_at > now() - interval '1 day') >= 10 then raise exception 'demasiadas marcações'; end if;
  return new;
end $f$;
revoke all on function public.limite_horas() from public, anon, authenticated;
drop trigger if exists kv_limite_horas on public.kv;
create trigger kv_limite_horas before insert on public.kv for each row execute function public.limite_horas();
-- 4) o registo de atividade só aceita a própria oficina
alter policy aud_inserir on public.auditoria with check (user_id = auth.uid() and (public.sou_plataforma() or public.sou_membro(oficina_id)));
