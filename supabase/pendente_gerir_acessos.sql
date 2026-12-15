create or replace function public.definir_acessos(o text, lista jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare item jsonb; uid uuid;
begin
  if not (public.sou_membro(o, array['admin']) or public.sou_plataforma()) then raise exception 'sem permissão'; end if;
  delete from public.convites c where c.oficina_id = o and c.papel in ('admin','rec','mec')
    and not exists (select 1 from jsonb_array_elements(lista) x where lower(x->>'email') = lower(c.email) and x->>'papel' = c.papel);
  delete from public.membros m where m.oficina_id = o and m.user_id <> auth.uid()
    and not exists (select 1 from jsonb_array_elements(lista) x join auth.users u on lower(u.email) = lower(x->>'email') where u.id = m.user_id and x->>'papel' = m.papel);
  for item in select * from jsonb_array_elements(lista) loop
    if item->>'papel' not in ('admin','rec','mec') then continue; end if;
    insert into public.convites (email, oficina_id, papel) values (lower(item->>'email'), o, item->>'papel')
      on conflict (email, papel) do update set oficina_id = excluded.oficina_id;
    select id into uid from auth.users where lower(email) = lower(item->>'email');
    if uid is not null then
      delete from public.membros where user_id = uid and oficina_id = o and papel <> item->>'papel';
      insert into public.membros (user_id, oficina_id, papel) values (uid, o, item->>'papel') on conflict do nothing;
    end if;
  end loop;
end $$;
grant execute on function public.definir_acessos(text, jsonb) to authenticated;

create or replace function public.definir_conta(o text, novo_estado text, novo_plano text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.sou_plataforma() then raise exception 'sem permissão'; end if;
  update public.oficinas set estado = coalesce(novo_estado, estado), plano = coalesce(novo_plano, plano) where id = o;
  insert into public.auditoria (oficina_id, acao, detalhe) values (o, 'conta', jsonb_build_object('estado', novo_estado, 'plano', novo_plano));
end $$;
grant execute on function public.definir_conta(text, text, text) to authenticated;
