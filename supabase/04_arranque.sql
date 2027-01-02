-- Dados da oficina enviados pelo cliente logo depois de pagar (obrigado.html).
-- Entram como um pedido novo no painel do dono. Não provam o pagamento: o dono confirma na Stripe antes de criar a garagem.
alter table public.pedidos_contacto add column if not exists arranque jsonb check (arranque is null or pg_column_size(arranque) < 4000);
create or replace function public.enviar_dados_oficina(p jsonb) returns text
language plpgsql security definer set search_path to '' as $f$
declare
  tel text := regexp_replace(coalesce(p->>'telefone',''), '[^0-9+]', '', 'g');
  nm text := btrim(coalesce(p->>'nome','')); ofi text := btrim(coalesce(p->>'oficina','')); em text := lower(btrim(coalesce(p->>'email','')));
  a1 text := btrim(coalesce(p->>'morada','')); a2 text := btrim(coalesce(p->>'localidade',''));
  h jsonb := '{}'::jsonb; k text; d jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object' or char_length(nm) not between 2 and 80 or char_length(ofi) not between 2 and 100 or tel !~ '^\+?[0-9]{9,15}$'
     or char_length(em) > 120 or em !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$'
     or (nm||ofi||a1||a2) ~ '[<>]'
     or char_length(a1) not between 3 and 120 or char_length(a2) not between 3 and 80 then return 'invalido'; end if;
  foreach k in array array['open','close','satOpen','satClose'] loop
    if coalesce(p->>k,'') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then h := h || jsonb_build_object(k, p->>k); end if;
  end loop;
  if (h->>'open') is null or (h->>'close') is null or (h->>'open') >= (h->>'close') then return 'invalido'; end if;
  h := h || jsonb_build_object('sat', coalesce(p->>'sat','') = 'true');
  if (h->>'sat') = 'true' and ((h->>'satOpen') is null or (h->>'satClose') is null or (h->>'satOpen') >= (h->>'satClose')) then return 'invalido'; end if;
  d := jsonb_build_object('tel', tel, 'email', em, 'addr1', a1, 'addr2', a2, 'hours', h);
  perform pg_advisory_xact_lock(hashtext('pedir_contacto'));
  -- o mesmo cliente a enviar outra vez no mesmo dia: corrige os dados em vez de criar outro pedido
  update public.pedidos_contacto set arranque = d, oficina = ofi, nome = nm
   where id = (select id from public.pedidos_contacto where email = em and telefone = tel and arranque is not null and fase = 'novo' and criado_em > now() - interval '1 day' order by id desc limit 1);
  if found then return 'ok'; end if;
  if (select count(*) from public.pedidos_contacto where criado_em > now() - interval '1 hour') >= 20 then return 'cheio'; end if;
  insert into public.pedidos_contacto (nome, oficina, telefone, email, plano, lingua, arranque)
  values (nm, ofi, tel, em, case when p->>'plano' in ('Essencial','Profissional') then p->>'plano' end, case when p->>'lingua' = 'en' then 'en' else 'pt' end, d);
  return 'ok';
end $f$;
revoke all on function public.enviar_dados_oficina(jsonb) from public;
grant execute on function public.enviar_dados_oficina(jsonb) to anon, authenticated;
