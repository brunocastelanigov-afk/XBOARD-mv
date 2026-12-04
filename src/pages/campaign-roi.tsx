import { useState } from "react"
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Download, ListTree } from "lucide-react"
import { Button } from "@/components/atoms/button"
import { CampaignWebinarDetailsDialog } from "@/components/composites/campaign-webinar-details-dialog"
import { MetricCard } from "@/components/composites/metric-card"
import { FilterBar } from "@/components/composites/filter-bar"
import { DataGrid } from "@/components/composites/data-grid"
import { Skeleton } from "@/components/atoms/skeleton"
import { useDashboardFilters } from "@/contexts/dashboard-filters-context"
import { useDashboardQuery } from "@/hooks/use-dashboard-query"
import { downloadCampaignRoiXlsx } from "@/lib/campaign-roi-export"
import { fetchCampaignRoi, fetchCampaignWebinarReport } from "@/lib/dashboard-queries"
import type { CampaignRoiRow } from "@/lib/dashboard-types"
import { formatCurrency, formatNumber } from "@/lib/format"

function sum(rows: CampaignRoiRow[], field: keyof CampaignRoiRow) {
  return rows.reduce((total, row) => total + Number(row[field] ?? 0), 0)
}

const trafficSourceLabels: Record<string, string> = {
  facebook: "Facebook / Meta",
  tiktok: "TikTok",
  youtube: "YouTube",
  google: "Google",
  organic: "Orgânico",
  unknown: "Outras fontes",
  meta_leo: "Meta — Leo ($3/$5)",
}

function getTrafficSourceId(row: CampaignRoiRow) {
  return row.traffic_source_id ?? "unknown"
}

function labelTrafficSource(value: string) {
  return trafficSourceLabels[value] ?? value
}

function groupRowsByTrafficSource(rows: CampaignRoiRow[]) {
  return rows.reduce<Record<string, CampaignRoiRow[]>>((groups, row) => {
    const source = getTrafficSourceId(row)
    groups[source] = groups[source] ?? []
    groups[source].push(row)
    return groups
  }, {})
}

const columns = [
  "Campanha",
  "Mídia",
  "Vendas Front",
  "Vendas Upsell",
  "Vendas Upsell 02",
  "Vendas Webinário",
  "Receita Front",
  "Receita Upsell",
  "Receita Upsell 02",
  "Receita Webinário",
  "Estornos",
  "Receita Total",
  "Detalhes",
]

type SortDirection = "desc" | "asc"

export function CampaignRoiPage() {
  const { filters } = useDashboardFilters()
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc")
  const [detailsFor, setDetailsFor] = useState<{
    utmSource: string
    utmCampaign: string
    utmMedium: string | null
  } | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportFailed, setExportFailed] = useState(false)
  const { data, error, loading, isRefetching, refetch } = useDashboardQuery(
    (signal) => fetchCampaignRoi(filters, signal),
    [filters]
  )
  const rows = data ?? []
  const groupedRows = groupRowsByTrafficSource(rows)
  const sourceOrder = Object.keys(groupedRows).sort((a, b) => {
    const aOrders = sum(groupedRows[a], "front_orders")
    const bOrders = sum(groupedRows[b], "front_orders")
    const delta = sortDirection === "desc" ? bOrders - aOrders : aOrders - bOrders
    return (
      delta ||
      sum(groupedRows[b], "total_revenue_cents") - sum(groupedRows[a], "total_revenue_cents") ||
      labelTrafficSource(a).localeCompare(labelTrafficSource(b))
    )
  })
  const visibleSourceOrder = filters.trafficSourceId
    ? sourceOrder.filter((source) => source === filters.trafficSourceId)
    : sourceOrder

  async function exportReport() {
    setExporting(true)
    setExportFailed(false)
    try {
      const webinarRows = await fetchCampaignWebinarReport(filters)
      await downloadCampaignRoiXlsx(rows, webinarRows, filters, labelTrafficSource)
    } catch (exportError) {
      console.error("Falha ao gerar o relatório XLSX:", exportError)
      setExportFailed(true)
    } finally {
      setExporting(false)
    }
  }

  function sortSourceRows(sourceRows: CampaignRoiRow[]) {
    return [...sourceRows].sort((a, b) => {
      const aVal = Number(a.front_orders ?? 0)
      const bVal = Number(b.front_orders ?? 0)
      if (sortDirection === "desc") {
        return bVal - aVal || (b.total_revenue_cents ?? 0) - (a.total_revenue_cents ?? 0)
      }
      return aVal - bVal || (a.total_revenue_cents ?? 0) - (b.total_revenue_cents ?? 0)
    })
  }

  function renderGrid(sourceRows: CampaignRoiRow[]) {
    return (
      <DataGrid
        columns={columns}
        data={sortSourceRows(sourceRows).map((row) => [
          [row.utm_source, row.utm_campaign].filter(Boolean).join(" / ") || "Sem UTM",
          row.utm_medium ?? "-",
          formatNumber(row.front_orders),
          formatNumber(row.upsell_orders),
          formatNumber(row.upsell02_orders),
          formatNumber(row.webinar_orders),
          formatCurrency(row.front_revenue_cents),
          formatCurrency(row.upsell_revenue_cents),
          formatCurrency(row.upsell02_revenue_cents),
          formatCurrency(row.webinar_revenue_cents),
          formatCurrency(row.reversed_revenue_cents),
          formatCurrency(row.total_revenue_cents),
          Number(row.webinar_orders ?? 0) > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setDetailsFor({
                  utmSource: row.utm_source ?? "Sem UTM",
                  utmCampaign: row.utm_campaign ?? "Sem campanha",
                  utmMedium: row.utm_medium,
                })
              }
            >
              <ListTree data-icon="inline-start" />
              Detalhes
            </Button>
          ) : (
            "-"
          ),
        ])}
      />
    )
  }

  return (
    <div className="flex h-full flex-col animate-in fade-in duration-500">
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-4 md:p-6">
        <FilterBar
          showSearch={false}
          showTrafficSource
          showProduct
          actions={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={exportReport}
                disabled={loading || isRefetching || exporting || Boolean(error) || rows.length === 0}
                className="h-8 gap-1.5 text-xs font-sans border-border/80 hover:border-primary/50"
                title="Baixar o relatório com os filtros atuais"
              >
                <Download className="size-3.5 text-primary" />
                <span>{exporting ? "Gerando..." : "Extrair relatório (XLSX)"}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSortDirection((prev) => (prev === "desc" ? "asc" : "desc"))}
                className="h-8 gap-1.5 text-xs font-sans border-border/80 hover:border-primary/50"
                title={
                  sortDirection === "desc"
                    ? "Ordenar: Menor volume de vendas front primeiro"
                    : "Ordenar: Maior volume de vendas front primeiro"
                }
              >
                {sortDirection === "desc" ? (
                  <>
                    <ArrowDownWideNarrow className="size-3.5 text-primary" />
                    <span>Vendas Front: Maior ↓</span>
                </>
              ) : (
                <>
                  <ArrowUpNarrowWide className="size-3.5 text-primary" />
                  <span>Vendas Front: Menor ↑</span>
                </>
              )}
            </Button>
            </>
          }
          onReload={refetch}
          isRefetching={isRefetching}
        />

        {exportFailed && (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            Não foi possível gerar o relatório. Tente novamente.
          </div>
        )}

        {error && (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            Não foi possível carregar ROI de campanhas.
          </div>
        )}

        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-7">
          <MetricCard
            title="Receita Total"
            hint="Receita líquida (front + upsell + upsell 02 + webinário, já descontando estornos)."
            value={loading ? <Skeleton className="h-7 w-16" /> : formatCurrency(sum(rows, "total_revenue_cents"))}
          />
          <MetricCard title="Receita Front" value={loading ? <Skeleton className="h-7 w-16" /> : formatCurrency(sum(rows, "front_revenue_cents"))} />
          <MetricCard title="Receita Upsell" value={loading ? <Skeleton className="h-7 w-16" /> : formatCurrency(sum(rows, "upsell_revenue_cents"))} />
          <MetricCard title="Receita Upsell 02" value={loading ? <Skeleton className="h-7 w-16" /> : formatCurrency(sum(rows, "upsell02_revenue_cents"))} />
          <MetricCard title="Receita Webinário" value={loading ? <Skeleton className="h-7 w-16" /> : formatCurrency(sum(rows, "webinar_revenue_cents"))} />
          <MetricCard
            title="Não Atribuída"
            hint="Vendas cujo lead_id/Vtid não bateu com nenhum evento de funil conhecido."
            value={loading ? <Skeleton className="h-7 w-16" /> : formatCurrency(sum(rows, "unmatched_revenue_cents"))}
          />
          <MetricCard
            title="Estornada"
            hint="Total de refunds e chargebacks no período."
            value={loading ? <Skeleton className="h-7 w-16" /> : formatCurrency(sum(rows, "reversed_revenue_cents"))}
          />
        </div>

        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }, (_, index) => (
              <Skeleton key={index} className="h-10 w-full" style={{ opacity: 1 - index * 0.15 }} />
            ))}
          </div>
        ) : (
          <div className="space-y-6">
            {visibleSourceOrder.length === 0 ? (
              renderGrid([])
            ) : (
              visibleSourceOrder.map((source) => (
                <section key={source} className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-sm font-medium text-foreground">
                      {labelTrafficSource(source)}
                    </h2>
                    <span className="text-sm text-muted-foreground">
                      {formatCurrency(sum(groupedRows[source], "total_revenue_cents"))}
                    </span>
                  </div>
                  {renderGrid(groupedRows[source])}
                </section>
              ))
            )}
          </div>
        )}
      </div>

      {detailsFor && (
        <CampaignWebinarDetailsDialog
          open={Boolean(detailsFor)}
          onOpenChange={(open) => {
            if (!open) setDetailsFor(null)
          }}
          utmSource={detailsFor.utmSource}
          utmCampaign={detailsFor.utmCampaign}
          utmMedium={detailsFor.utmMedium}
        />
      )}
    </div>
  )
}
