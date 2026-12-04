-- REGISTRO de correção de dados aplicada em produção em 2026-12-04 (migration
-- webinar_backfill_payt_refunds_and_attribution). Cópia das linhas anteriores em
-- backup.funnel_events_webinar_20261204.
-- 1) Estornos Payt de webinário gravados com R$ 0 herdaram o valor da venda do mesmo pedido
--    (metadata.price_inherited_from_sale = true).
-- 2) Webinário Lastlink de TikTok e Google que ficou sem origem recebeu a atribuição do main-dash.
-- Dados específicos de produção: não há o que reexecutar em um banco novo.
select 1;
