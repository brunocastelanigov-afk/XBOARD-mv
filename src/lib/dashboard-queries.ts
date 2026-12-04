import { supabase } from "@/lib/supabase"
import type {
  OcFunnelConfigRow,
  OcFunnelSummaryRow,
  AuditStatusFilters,
  AbTestConfigRow,
  AbTestSummaryRow,
  CampaignPerformanceRow,
  CampaignRoiRow,
  CampaignWebinarReportRow,
  DashboardFilterOption,
  DashboardFilters,
  DevicePerformanceRow,
  LeadAuditRow,
  LeadAuditSummaryRow,
  LeadResponseRow,
  PerformanceRow,
  StepResultRow,
  WebinarProductRow,
} from "@/lib/dashboard-types"

function scopeParams(filters: DashboardFilters) {
  return {
    p_funnel_id: filters.funnelId,
    p_country: filters.country,
    p_funnel_variant: filters.funnelVariant,
    p_date_from: filters.dateFrom,
    p_date_to: filters.dateTo,
  }
}

async function readRows<T>(query: any, signal?: AbortSignal) {
  const { data, error } = await (signal ? query.abortSignal(signal) : query)

  if (error) throw error

  return (data ?? []) as T[]
}

export async function fetchFilterOptions(signal?: AbortSignal) {
  return readRows<DashboardFilterOption>(
    supabase.rpc("rpc_dashboard_filter_options"),
    signal
  )
}

export interface LeadResponsesPage {
  rows: LeadResponseRow[]
  hasMore: boolean
  total: number
}

export async function fetchLeadResponses(
  filters: DashboardFilters,
  search: string,
  page: number,
  pageSize = 100,
  signal?: AbortSignal
): Promise<LeadResponsesPage> {
  const searchParam = search.trim() || null

  const [rows, total] = await Promise.all([
    readRows<LeadResponseRow>(
      supabase.rpc("rpc_lead_responses_fast", {
        ...scopeParams(filters),
        p_search: searchParam,
        p_limit: pageSize + 1,
        p_offset: page * pageSize,
      }),
      signal
    ),
    fetchLeadResponsesCount(filters, searchParam, signal),
  ])

  return {
    rows: rows.slice(0, pageSize),
    hasMore: rows.length > pageSize,
    total,
  }
}

async function fetchLeadResponsesCount(
  filters: DashboardFilters,
  search: string | null,
  signal?: AbortSignal
) {
  const query = signal
    ? supabase
        .rpc("rpc_lead_responses_count_fast", { ...scopeParams(filters), p_search: search })
        .abortSignal(signal)
    : supabase.rpc("rpc_lead_responses_count_fast", { ...scopeParams(filters), p_search: search })

  const { data, error } = await query
  if (error) throw error
  return (data ?? 0) as number
}

export async function fetchStepResults(filters: DashboardFilters, signal?: AbortSignal) {
  return readRows<StepResultRow>(
    supabase.rpc("rpc_step_results_fast", scopeParams(filters)),
    signal
  )
}

export async function fetchPerformance(filters: DashboardFilters, signal?: AbortSignal) {
  return readRows<PerformanceRow>(
    supabase.rpc("rpc_performance_fast", scopeParams(filters)),
    signal
  )
}

export async function fetchCampaignPerformance(filters: DashboardFilters, signal?: AbortSignal) {
  return readRows<CampaignPerformanceRow>(
    supabase.rpc("rpc_campaign_performance_fast", scopeParams(filters)),
    signal
  )
}

export async function fetchDevicePerformance(filters: DashboardFilters, signal?: AbortSignal) {
  return readRows<DevicePerformanceRow>(
    supabase.rpc("rpc_device_performance_fast", scopeParams(filters)),
    signal
  )
}

// Best-effort: forces the performance rollup tables up to date on-demand,
// same mechanism pg_cron uses every 5 min. Failure here should never block
// the actual data refetch that follows it.
export async function triggerPerformanceRollupRefresh() {
  await supabase.rpc("refresh_funnel_performance_rollups")
}

// A API devolve no máximo 1.000 linhas por chamada e um mês com todas as fontes passa de 4.000:
// sem paginar, a tela (e o relatório) cortava campanhas em silêncio e somava errado.
const CAMPAIGN_ROI_PAGE = 1000

export async function fetchCampaignRoi(filters: DashboardFilters, signal?: AbortSignal) {
  const rows: CampaignRoiRow[] = []
  for (let from = 0; ; from += CAMPAIGN_ROI_PAGE) {
    const page = await readRows<CampaignRoiRow>(
      supabase
        .rpc("rpc_campaign_roi", {
          ...scopeParams(filters),
          p_traffic_source_id: filters.trafficSourceId,
          p_product: filters.product,
        })
        // ordem total e estável entre as páginas
        .order("total_revenue_cents", { ascending: false })
        .order("traffic_source_id")
        .order("utm_source")
        .order("utm_campaign")
        .order("utm_medium")
        .range(from, from + CAMPAIGN_ROI_PAGE - 1),
      signal
    )
    rows.push(...page)
    if (page.length < CAMPAIGN_ROI_PAGE) return rows
  }
}

export async function fetchCampaignWebinarReport(filters: DashboardFilters) {
  const rows: CampaignWebinarReportRow[] = []
  for (let from = 0; ; from += CAMPAIGN_ROI_PAGE) {
    const page = await readRows<CampaignWebinarReportRow>(
      supabase
        .rpc("rpc_campaign_webinar_report", {
          ...scopeParams(filters),
          p_traffic_source_id: filters.trafficSourceId,
          p_product: filters.product,
        })
        .order("traffic_source_id")
        .order("product_name")
        .order("utm_campaign")
        .order("utm_medium")
        .range(from, from + CAMPAIGN_ROI_PAGE - 1)
    )
    rows.push(...page)
    if (page.length < CAMPAIGN_ROI_PAGE) return rows
  }
}

export async function fetchUpsell2AbTestConfig(signal?: AbortSignal) {
  return readRows<AbTestConfigRow>(
    supabase.rpc("rpc_ab_test_upsell2_config"),
    signal
  )
}

export async function fetchUpsell2AbTestSummary(filters: DashboardFilters, signal?: AbortSignal) {
  return readRows<AbTestSummaryRow>(
    supabase.rpc("rpc_ab_test_upsell2_summary", {
      p_date_from: filters.dateFrom,
      p_date_to: filters.dateTo,
    }),
    signal
  )
}

export async function fetchOcFunnelConfig(signal?: AbortSignal) {
  return readRows<OcFunnelConfigRow>(supabase.rpc("rpc_oc_funnel_config"), signal)
}

export async function fetchOcFunnelSummary(filters: DashboardFilters, signal?: AbortSignal) {
  return readRows<OcFunnelSummaryRow>(
    supabase.rpc("rpc_oc_funnel_summary", {
      p_from: filters.dateFrom,
      p_to: filters.dateTo,
    }),
    signal
  )
}

// Percentual do braço one-click (0 = todo mundo no padrão). Só `dashboard_admin` consegue
// gravar (RLS); sem permissão o update não afeta nenhuma linha e avisamos em vez de fingir sucesso.
export async function updateOcFunnelPercent(percent: number) {
  const { data, error } = await supabase
    .from("oc_funnel_config")
    .update({ one_click_percent: percent, updated_at: new Date().toISOString() })
    .eq("test_key", "oc-one-click")
    .select("test_key")

  if (error) throw error
  if (!data?.length) throw new Error("Sem permissão para alterar o split (requer dashboard_admin).")
}

export async function fetchWebinarProductsForCampaign(
  params: {
    utmSource: string
    utmCampaign: string
    utmMedium: string | null
  },
  filters: DashboardFilters,
  signal?: AbortSignal
) {
  return readRows<WebinarProductRow>(
    supabase.rpc("rpc_webinar_products_for_campaign", {
      ...scopeParams(filters),
      p_utm_source: params.utmSource,
      p_utm_campaign: params.utmCampaign,
      p_utm_medium: params.utmMedium,
      p_traffic_source_id: filters.trafficSourceId,
      p_product: filters.product,
    }),
    signal
  )
}

export async function updateUpsell2AbTestVariant(row: Pick<AbTestConfigRow, "test_key" | "variant_key" | "checkout_url" | "split_percent">) {
  const { error } = await supabase
    .from("ab_test_variants")
    .update({
      checkout_url: row.checkout_url,
      split_percent: row.split_percent,
      updated_at: new Date().toISOString(),
    })
    .eq("test_key", row.test_key)
    .eq("variant_key", row.variant_key)

  if (error) throw error
}

export interface LeadAuditPage {
  rows: LeadAuditRow[]
  hasMore: boolean
  total: number
}

export async function fetchLeadAudit(
  filters: DashboardFilters,
  statusFilters: AuditStatusFilters,
  search: string,
  page: number,
  pageSize = 100,
  signal?: AbortSignal
): Promise<LeadAuditPage> {
  const statusParams = {
    p_purchase: statusFilters.purchase === "all" ? null : statusFilters.purchase === "yes",
    p_ic: statusFilters.ic === "all" ? null : statusFilters.ic === "yes",
    p_contact: statusFilters.contact === "all" ? null : statusFilters.contact === "yes",
    p_search: search.trim() || null,
  }

  const [rows, total] = await Promise.all([
    readRows<LeadAuditRow>(
      supabase.rpc("rpc_lead_audit_fast", {
        ...scopeParams(filters),
        ...statusParams,
        p_limit: pageSize + 1,
        p_offset: page * pageSize,
      }),
      signal
    ),
    fetchLeadAuditCount(filters, statusParams, signal),
  ])

  return {
    rows: rows.slice(0, pageSize),
    hasMore: rows.length > pageSize,
    total,
  }
}

async function fetchLeadAuditCount(
  filters: DashboardFilters,
  statusParams: { p_purchase: boolean | null; p_ic: boolean | null; p_contact: boolean | null; p_search: string | null },
  signal?: AbortSignal
) {
  const query = signal
    ? supabase
        .rpc("rpc_lead_audit_count_fast", { ...scopeParams(filters), ...statusParams })
        .abortSignal(signal)
    : supabase.rpc("rpc_lead_audit_count_fast", { ...scopeParams(filters), ...statusParams })

  const { data, error } = await query
  if (error) throw error
  return (data ?? 0) as number
}

export async function fetchLeadAuditSummary(filters: DashboardFilters, signal?: AbortSignal) {
  return readRows<LeadAuditSummaryRow>(
    supabase.rpc("rpc_lead_audit_summary_fast", scopeParams(filters)),
    signal
  )
}

export async function fetchLeadDetail(
  leadId: string,
  filters: Partial<DashboardFilters>,
  signal?: AbortSignal
) {
  const rows = await readRows<LeadAuditRow>(
    supabase.rpc("rpc_lead_detail", {
      p_lead_id: leadId,
      p_funnel_id: filters.funnelId ?? null,
      p_country: filters.country ?? null,
      p_funnel_variant: filters.funnelVariant ?? null,
    }),
    signal
  )
  return rows[0] ?? null
}
