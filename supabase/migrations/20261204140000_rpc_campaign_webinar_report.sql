-- Webinário em valores brutos para o relatório XLSX: rpc_campaign_roi só devolve o líquido (e a quantidade
-- com piso em zero por campanha), o que não serve para fechamento. Mesmos filtros, escopo por role e regra de
-- atribuição de rpc_campaign_roi_core / rpc_webinar_products_for_campaign.
create or replace function public.rpc_campaign_webinar_report(
  p_funnel_id text,
  p_country text,
  p_funnel_variant text,
  p_date_from date,
  p_date_to date,
  p_traffic_source_id text default null,
  p_product text default null
)
returns table (
  traffic_source_id text,
  product_name text,
  utm_campaign text,
  utm_medium text,
  sales_count bigint,
  sales_cents bigint,
  reversal_count bigint,
  reversal_cents bigint
)
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  with scope as (
    select
      public.dashboard_allowed_sources() as allowed,
      (
        'meta_leo' = any (coalesce(public.dashboard_allowed_sources(), '{}'::text[]))
        or p_traffic_source_id = 'meta_leo'
      ) as leo
  ),
  w as materialized (
    select
      case
        when (select leo from scope) and s.v in ('facebook', 'unknown') and public.leo_meta_campaign(e.metadata->>'utm_campaign')
        then 'meta_leo' else s.v
      end as sid,
      e.event_type,
      e.metadata,
      e.metadata->>'buyer_email' as buyer_email
    from public.funnel_events e
    cross join lateral (
      select coalesce(e.traffic_source_id, public.classify_traffic_source(
        e.metadata->>'utm_source', e.metadata->>'fbclid', e.metadata->>'ttclid',
        e.metadata->>'gclid', e.metadata->>'src', e.metadata->>'sck'
      ), 'unknown') as v
    ) s
    where e.event_type in ('purchase_webinario', 'purchase_webinario_refunded', 'purchase_webinario_chargeback')
      and (e.metadata->>'is_test') is distinct from 'true'
      and (e.metadata->>'attribution_status') is distinct from 'unmatched'
      and (p_funnel_id is null or e.funnel_id = p_funnel_id)
      and (p_country is null or e.country = p_country)
      and (p_funnel_variant is null or e.funnel_variant = p_funnel_variant)
      and e.event_timestamp >= (p_date_from::timestamp at time zone 'America/Sao_Paulo')
      and e.event_timestamp < ((p_date_to + 1)::timestamp at time zone 'America/Sao_Paulo')
  ),
  origin as materialized (
    select distinct on (o.metadata->>'buyer_email')
      o.metadata->>'buyer_email' as buyer_email,
      public.campaign_product_slug(o.metadata->>'product_id') as slug
    from public.funnel_events o
    where p_product is not null
      and o.event_type = 'purchase'
      and o.metadata->>'buyer_email' = any(array(select w.buyer_email from w))
    order by o.metadata->>'buyer_email', o.event_timestamp desc
  )
  select
    w.sid,
    coalesce(nullif(w.metadata->>'product_name', ''), 'Produto sem nome'),
    coalesce(w.metadata->>'utm_campaign', 'Sem campanha'),
    w.metadata->>'utm_medium',
    count(*) filter (where w.event_type = 'purchase_webinario'),
    coalesce(sum((w.metadata->>'price_cents')::bigint) filter (where w.event_type = 'purchase_webinario'), 0)::bigint,
    count(*) filter (where w.event_type <> 'purchase_webinario'),
    coalesce(sum((w.metadata->>'price_cents')::bigint) filter (where w.event_type <> 'purchase_webinario'), 0)::bigint
  from w
  left join origin on origin.buyer_email = w.buyer_email
  where (p_traffic_source_id is null or w.sid = p_traffic_source_id)
    and ((select allowed from scope) is null or w.sid = any (coalesce((select allowed from scope), array[]::text[])))
    and (p_product is null or coalesce(origin.slug, public.campaign_webinar_slug(w.metadata->>'product_name')) = p_product)
  group by 1, 2, 3, 4;
$$;

revoke all on function public.rpc_campaign_webinar_report(text, text, text, date, date, text, text) from public, anon;
grant execute on function public.rpc_campaign_webinar_report(text, text, text, date, date, text, text) to authenticated;
