import type { SheetData } from "write-excel-file/browser"
import type { CampaignRoiRow, CampaignWebinarReportRow, DashboardFilters } from "@/lib/dashboard-types"

const money = ["Receita Front", "Receita Upsell", "Receita Upsell 02", "Receita Webinário", "Estornos", "Receita Total", "Não Atribuída"]
const counts = ["Vendas Front", "Vendas Upsell", "Vendas Upsell 02", "Vendas Webinário"]

type NumericField = Exclude<keyof CampaignRoiRow, "traffic_source_id" | "utm_source" | "utm_campaign" | "utm_medium">

// Mesma ordem dos cabeçalhos em `counts` e `money`.
const countFields: NumericField[] = ["front_orders", "upsell_orders", "upsell02_orders", "webinar_orders"]
const moneyFields: NumericField[] = [
  "front_revenue_cents",
  "upsell_revenue_cents",
  "upsell02_revenue_cents",
  "webinar_revenue_cents",
  "reversed_revenue_cents",
  "total_revenue_cents",
  "unmatched_revenue_cents",
]

const header = (titles: string[]) => titles.map((value) => ({ value, fontWeight: "bold" as const }))

function numericCells(rows: CampaignRoiRow[]) {
  const total = (field: NumericField) => rows.reduce((acc, row) => acc + Number(row[field] ?? 0), 0)
  return [
    ...countFields.map((field) => ({ value: total(field), type: Number, format: "#,##0" })),
    ...moneyFields.map((field) => ({ value: total(field) / 100, type: Number, format: "#,##0.00" })),
  ]
}

const webinarTitles = ["Vendas (qtd)", "Vendas brutas", "Estornos (qtd)", "Estornos (valor)", "Líquido"]

function webinarCells(rows: CampaignWebinarReportRow[]) {
  const total = (field: "sales_count" | "sales_cents" | "reversal_count" | "reversal_cents") =>
    rows.reduce((acc, row) => acc + Number(row[field] ?? 0), 0)
  const count = (value: number) => ({ value, type: Number, format: "#,##0" })
  const amount = (cents: number) => ({ value: cents / 100, type: Number, format: "#,##0.00" })
  return [
    count(total("sales_count")),
    amount(total("sales_cents")),
    count(total("reversal_count")),
    amount(total("reversal_cents")),
    amount(total("sales_cents") - total("reversal_cents")),
  ]
}

// Aba de fechamento do webinário: quantidades e valores brutos, sem o piso em zero da tela.
function buildWebinarSheet(rows: CampaignWebinarReportRow[], labelSource: (id: string) => string) {
  const text = (value: string | null) => ({ value: value ?? "", type: String })
  const label = (row: CampaignWebinarReportRow) => labelSource(row.traffic_source_id ?? "unknown")
  const bold = (value: string) => ({ value, fontWeight: "bold" as const })

  const byProduct = new Map<string, CampaignWebinarReportRow[]>()
  for (const row of rows) {
    const key = JSON.stringify([label(row), row.product_name ?? ""])
    byProduct.set(key, [...(byProduct.get(key) ?? []), row])
  }

  const data: SheetData = [
    [bold("Total por fonte e produto")],
    header(["Fonte", "Produto", "", ...webinarTitles]),
    ...[...byProduct.keys()].sort().map((key) => {
      const [source, product] = JSON.parse(key) as [string, string]
      return [source, text(product), null, ...webinarCells(byProduct.get(key)!)]
    }),
    [bold("Total"), null, null, ...webinarCells(rows)],
    [],
    [bold("Por campanha")],
    header(["Fonte", "Produto", "Campanha / Mídia", ...webinarTitles]),
    ...[...rows]
      .sort((a, b) => label(a).localeCompare(label(b)) || Number(b.sales_cents) - Number(a.sales_cents))
      .map((row) => [
        label(row),
        text(row.product_name),
        text([row.utm_campaign, row.utm_medium].filter(Boolean).join(" / ")),
        ...webinarCells([row]),
      ]),
  ]

  return {
    sheet: "Webinário",
    data,
    columns: [{ width: 24 }, { width: 46 }, { width: 70 }, ...webinarTitles.map(() => ({ width: 18 }))],
  }
}

export function buildCampaignRoiSheets(
  rows: CampaignRoiRow[],
  webinarRows: CampaignWebinarReportRow[],
  filters: DashboardFilters,
  labelSource: (id: string) => string
) {
  const bySource = new Map<string, CampaignRoiRow[]>()
  for (const row of rows) {
    const source = row.traffic_source_id ?? "unknown"
    bySource.set(source, [...(bySource.get(source) ?? []), row])
  }
  const sources = [...bySource.keys()].sort((a, b) => labelSource(a).localeCompare(labelSource(b)))

  const summary: SheetData = [
    ["Período", `${filters.dateFrom} a ${filters.dateTo}`],
    ["Fonte de tráfego", filters.trafficSourceId ? labelSource(filters.trafficSourceId) : "Todas"],
    ["Produto", filters.product ?? "Todos"],
    ["Funil", filters.funnelId ?? "Todos"],
    ["Variante", filters.funnelVariant ?? "Todas"],
    ["País", filters.country ?? "Todos"],
    [],
    header(["Fonte", ...counts, ...money]),
    ...sources.map((source) => [labelSource(source), ...numericCells(bySource.get(source)!)]),
    [{ value: "Total", fontWeight: "bold" as const }, ...numericCells(rows)],
  ]

  const campaigns: SheetData = [
    header(["Fonte", "UTM Source", "Campanha", "Mídia", ...counts, ...money]),
    ...sources.flatMap((source) =>
      [...bySource.get(source)!]
        .sort((a, b) => Number(b.total_revenue_cents) - Number(a.total_revenue_cents))
        .map((row) => [
          labelSource(source),
          // type String: nomes de campanha que começam com "=" ou "$" ficam como texto.
          { value: row.utm_source ?? "", type: String },
          { value: row.utm_campaign ?? "", type: String },
          { value: row.utm_medium ?? "", type: String },
          ...numericCells([row]),
        ])
    ),
  ]

  const numberColumns = [...counts, ...money].map(() => ({ width: 18 }))
  return [
    { sheet: "Resumo", data: summary, columns: [{ width: 24 }, ...numberColumns] },
    buildWebinarSheet(webinarRows, labelSource),
    {
      sheet: "Campanhas",
      data: campaigns,
      columns: [{ width: 20 }, { width: 14 }, { width: 60 }, { width: 36 }, ...numberColumns],
      stickyRowsCount: 1,
    },
  ]
}

export async function downloadCampaignRoiXlsx(
  rows: CampaignRoiRow[],
  webinarRows: CampaignWebinarReportRow[],
  filters: DashboardFilters,
  labelSource: (id: string) => string
) {
  // Carregada só no clique, para não pesar o carregamento do dashboard.
  const { default: writeXlsxFile } = await import("write-excel-file/browser")
  const source = filters.trafficSourceId ?? "todas-fontes"
  await writeXlsxFile(buildCampaignRoiSheets(rows, webinarRows, filters, labelSource)).toFile(
    `roi-campanhas_${source}_${filters.dateFrom}_a_${filters.dateTo}.xlsx`
  )
}
