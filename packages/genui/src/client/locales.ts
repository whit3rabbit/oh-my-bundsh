/**
 * UI copy for `@bundsh/genui`: zh first, en typed to its keys, then ja and es
 * with the same keys. The client apply registers all four into the host's
 * locale service (`ctx.locale`), so the Language setting switches the card
 * chrome live. Without the service — the page tests, standalone compositions
 * — `t()` reads the browser language, English by default. A key a language
 * lacks falls back to English, like the host's own chain. What a card shows
 * inside its views — titles, labels, series names, cell values — was written
 * by the model, so it is data here, not copy.
 */

export const NS = 'bundsh-genui'

export const zh = {
  cardLabel: '模型生成的卡片',
  source: '源码',
  hideSource: '隐藏源码',
  drawing: '正在绘制卡片…',
  notDrawn: '此卡片无法绘制。',
  partsMissing: '此卡片有部分内容缺失。',
  askRepair: '请求修复',
  busyMessageBox: '消息框正被占用。等它空闲后再试。',
  valueLabel: '数值',
  choose: '请选择…',
  moreRows: '还有 {count} 行未显示。',
  chartEmpty: '此图表没有数据。',
  cutRows: '还有 {count} 行未显示。',
  cutSeries: '还有 {count} 个系列未显示。',
  cutBoth: '还有 {rows} 行、{series} 个系列未显示。',
  barChartAria: '条形图：{series}，按 {x}',
  scatterChartAria: '散点图：{series}，按 {x}',
  areaChartAria: '面积图：{series}，按 {x}',
  lineChartAria: '折线图：{series}，按 {x}',
  donutChartAria: '环形图：{series}，按 {x}',
  pieChartAria: '饼图：{series}，按 {x}',
  otherSlices: '其他（{count}）',
}

export type Key = keyof typeof zh

export const en: Record<Key, string> = {
  cardLabel: 'Card made by the model',
  source: 'Source',
  hideSource: 'Hide source',
  drawing: 'Drawing a card…',
  notDrawn: 'This card could not be drawn.',
  partsMissing: 'Parts of this card are missing.',
  askRepair: 'Ask for a repair',
  busyMessageBox: 'The message box is busy. Try again when it is free.',
  valueLabel: 'Value',
  choose: 'Choose…',
  moreRows: '{count} more rows are not shown.',
  chartEmpty: 'This chart has no data.',
  cutRows: '{count} more rows are not shown.',
  cutSeries: '{count} more series are not shown.',
  cutBoth: '{rows} more rows and {series} more series are not shown.',
  barChartAria: 'Bar chart of {series} by {x}',
  scatterChartAria: 'Scatter chart of {series} by {x}',
  areaChartAria: 'Area chart of {series} by {x}',
  lineChartAria: 'Line chart of {series} by {x}',
  donutChartAria: 'Donut chart of {series} by {x}',
  pieChartAria: 'Pie chart of {series} by {x}',
  otherSlices: 'Other ({count})',
}

export const ja: Record<Key, string> = {
  cardLabel: 'モデルが作成したカード',
  source: 'ソース',
  hideSource: 'ソースを非表示',
  drawing: 'カードを描画中…',
  notDrawn: 'このカードは描画できませんでした。',
  partsMissing: 'このカードの一部が欠けています。',
  askRepair: '修復を依頼',
  busyMessageBox: 'メッセージボックスが使用中です。空いてからもう一度お試しください。',
  valueLabel: '値',
  choose: '選択してください…',
  moreRows: '他 {count} 行が表示されていません。',
  chartEmpty: 'このグラフにはデータがありません。',
  cutRows: '他 {count} 行が表示されていません。',
  cutSeries: '他 {count} 個の系列が表示されていません。',
  cutBoth: '他 {rows} 行、{series} 個の系列が表示されていません。',
  barChartAria: '{x} ごとの {series} の棒グラフ',
  scatterChartAria: '{x} ごとの {series} の散布図',
  areaChartAria: '{x} ごとの {series} の面グラフ',
  lineChartAria: '{x} ごとの {series} の折れ線グラフ',
  donutChartAria: '{x} ごとの {series} のドーナツグラフ',
  pieChartAria: '{x} ごとの {series} の円グラフ',
  otherSlices: 'その他（{count}）',
}

export const es: Record<Key, string> = {
  cardLabel: 'Tarjeta creada por el modelo',
  source: 'Fuente',
  hideSource: 'Ocultar la fuente',
  drawing: 'Dibujando una tarjeta…',
  notDrawn: 'No se pudo dibujar esta tarjeta.',
  partsMissing: 'Faltan partes de esta tarjeta.',
  askRepair: 'Pedir una reparación',
  busyMessageBox: 'El cuadro de mensajes está ocupado. Inténtalo de nuevo cuando esté libre.',
  valueLabel: 'Valor',
  choose: 'Elegir…',
  moreRows: '{count} filas más no se muestran.',
  chartEmpty: 'Este gráfico no tiene datos.',
  cutRows: '{count} filas más no se muestran.',
  cutSeries: '{count} series más no se muestran.',
  cutBoth: '{rows} filas más y {series} series más no se muestran.',
  barChartAria: 'Gráfico de barras de {series} por {x}',
  scatterChartAria: 'Gráfico de dispersión de {series} por {x}',
  areaChartAria: 'Gráfico de área de {series} por {x}',
  lineChartAria: 'Gráfico de líneas de {series} por {x}',
  donutChartAria: 'Gráfico de dona de {series} por {x}',
  pieChartAria: 'Gráfico circular de {series} por {x}',
  otherSlices: 'Otros ({count})',
}

interface LocaleService {
  register(ns: string, dicts: Record<string, Record<string, string>>): () => void
  bind(ns: string): (key: string, params?: Record<string, string | number>) => string
}

/** `{name}` placeholders, without expanding `$&` and friends in a value. */
function fill(text: string, params?: Record<string, string | number>): string {
  if (params === undefined) return text
  let out = text
  for (const [name, value] of Object.entries(params)) out = out.replaceAll(`{${name}}`, () => String(value))
  return out
}

/** English by default, or the browser's language when we ship it. */
function activeLanguage(): string {
  const language = typeof navigator !== 'undefined' ? navigator.language : undefined
  return (language ?? 'en').toLowerCase()
}

function fallback(key: Key, params?: Record<string, string | number>): string {
  const id = activeLanguage()
  const dict = id.startsWith('zh') ? zh : id.startsWith('ja') ? ja : id.startsWith('es') ? es : en
  return fill(dict[key] ?? key, params)
}

/**
 * Register the dictionaries and return `t()`. With the host's locale service,
 * `t` is its bound function, so the Language setting switches the page live.
 * Without it, `t` reads the browser language.
 */
export function localeOf(ctx: {
  locale?: LocaleService
  /** The host effect takes a task that returns the disposer of `register`. */
  effect?: (task: () => (() => void), name: string) => unknown
}): (key: Key, params?: Record<string, string | number>) => string {
  const service = ctx.locale
  if (service === undefined) return fallback
  ctx.effect?.(() => service.register(NS, { zh, en, ja, es }), `${NS}: locale`)
  const host = service.bind(NS)
  return (key, params) => fill(host(key, params), params)
}
