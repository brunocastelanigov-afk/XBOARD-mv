-- 1) Filtro de Produto contava zero webinário: as vendas copiadas do main-dash não têm buyer_email, então não há
--    venda front para herdar o produto. Quando a herança falha, o produto vem do nome do protocolo.
create or replace function public.campaign_webinar_slug(p_name text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select case
    when p_name ~* '(\mMSF\M|morell)' then 'treino-trinca-pink'
    when p_name ~* '(trinca force|tf ?1000)' then 'treino-trinca'
  end;
$$;

do $do$
declare
  def text;
  old_core text := E'orig.slug,\n        front.slug\n      ) as product_slug';
  new_core text := E'orig.slug,\n        front.slug,\n        case when e.event_type like ''purchase_webinario%'' then public.campaign_webinar_slug(e.metadata->>''product_name'') end\n      ) as product_slug';
  old_web text := 'where p_product is null or wo.slug = p_product';
  new_web text := 'where p_product is null or coalesce(wo.slug, public.campaign_webinar_slug(w.metadata->>''product_name'')) = p_product';
begin
  def := pg_get_functiondef('public.rpc_campaign_roi_core(text,text,text,date,date,text,text)'::regprocedure);
  if position(old_core in def) = 0 then raise exception 'trecho nao encontrado em rpc_campaign_roi_core'; end if;
  execute replace(def, old_core, new_core);

  def := pg_get_functiondef('public.rpc_webinar_products_for_campaign(text,text,text,text,text,text,date,date,text,text)'::regprocedure);
  if position(old_web in def) = 0 then raise exception 'trecho nao encontrado em rpc_webinar_products_for_campaign'; end if;
  execute replace(def, old_web, new_web);
end
$do$;
