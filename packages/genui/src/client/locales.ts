/**
 * UI copy for `@bundsh/genui`: zh first, en typed to its keys, then ja, es,
 * fr, de, ru and pt with the same keys. The client apply registers them all
 * into the host's locale service (`ctx.locale`), so the Language setting
 * switches the card chrome live. Without the service — the page tests,
 * standalone compositions — `t()` reads the browser language, English by
 * default. A key a language lacks falls back to English, like the host's own
 * chain. What a card shows inside its views — titles, labels, series names,
 * cell values — was written by the model, so it is data here, not copy.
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
  busyMessageBox: '输入框正被占用。等它空闲后再试。',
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
  yes: '是',
  no: '否',
  showData: '显示数据',
  hideData: '隐藏数据',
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
  yes: 'Yes',
  no: 'No',
  showData: 'Show data',
  hideData: 'Hide data',
}

export const ja: Record<Key, string> = {
  cardLabel: 'モデルが作成したカード',
  source: 'ソース',
  hideSource: 'ソースを非表示',
  drawing: 'カードを描画中…',
  notDrawn: 'このカードは描画できませんでした。',
  partsMissing: 'このカードの一部が欠けています。',
  askRepair: '修復を依頼',
  busyMessageBox: 'メッセージの入力欄が使用中です。空いてからもう一度お試しください。',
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
  yes: 'はい',
  no: 'いいえ',
  showData: 'データを表示',
  hideData: 'データを隠す',
}

export const es: Record<Key, string> = {
  cardLabel: 'Tarjeta creada por el modelo',
  source: 'Fuente',
  hideSource: 'Ocultar la fuente',
  drawing: 'Dibujando una tarjeta…',
  notDrawn: 'No se pudo dibujar esta tarjeta.',
  partsMissing: 'Faltan partes de esta tarjeta.',
  askRepair: 'Pedir una reparación',
  busyMessageBox: 'El cuadro de mensaje está ocupado. Inténtalo de nuevo cuando esté libre.',
  valueLabel: 'Valor',
  choose: 'Elegir…',
  moreRows: 'Filas que no se muestran: {count}.',
  chartEmpty: 'Este gráfico no tiene datos.',
  cutRows: 'Filas que no se muestran: {count}.',
  cutSeries: 'Series que no se muestran: {count}.',
  cutBoth: 'No se muestran todas las filas ni series. Faltan filas: {rows}; series: {series}.',
  barChartAria: 'Gráfico de barras de {series} por {x}',
  scatterChartAria: 'Gráfico de dispersión de {series} por {x}',
  areaChartAria: 'Gráfico de área de {series} por {x}',
  lineChartAria: 'Gráfico de líneas de {series} por {x}',
  donutChartAria: 'Gráfico de dona de {series} por {x}',
  pieChartAria: 'Gráfico circular de {series} por {x}',
  otherSlices: 'Otros ({count})',
  yes: 'Sí',
  no: 'No',
  showData: 'Mostrar datos',
  hideData: 'Ocultar datos',
}

export const fr: Record<Key, string> = {
  cardLabel: 'Carte créée par le modèle',
  source: 'Source',
  hideSource: 'Masquer la source',
  drawing: 'Dessin de la carte…',
  notDrawn: 'Cette carte n’a pas pu être dessinée.',
  partsMissing: 'Des parties de cette carte manquent.',
  askRepair: 'Demander une réparation',
  busyMessageBox: 'La zone de saisie est occupée. Réessayez quand elle sera libre.',
  valueLabel: 'Valeur',
  choose: 'Choisir…',
  moreRows: 'Lignes non affichées : {count}.',
  chartEmpty: 'Ce graphique n’a pas de données.',
  cutRows: 'Lignes non affichées : {count}.',
  cutSeries: 'Séries non affichées : {count}.',
  cutBoth: 'Non affichées : lignes {rows}, séries {series}.',
  barChartAria: 'Graphique en barres de {series} par {x}',
  scatterChartAria: 'Nuage de points de {series} par {x}',
  areaChartAria: 'Graphique en aires de {series} par {x}',
  lineChartAria: 'Graphique en courbes de {series} par {x}',
  donutChartAria: 'Graphique en anneau de {series} par {x}',
  pieChartAria: 'Graphique circulaire de {series} par {x}',
  otherSlices: 'Autres ({count})',
  yes: 'Oui',
  no: 'Non',
  showData: 'Afficher les données',
  hideData: 'Masquer les données',
}

export const de: Record<Key, string> = {
  cardLabel: 'Karte vom Modell erstellt',
  source: 'Quelle',
  hideSource: 'Quelle ausblenden',
  drawing: 'Karte wird gezeichnet…',
  notDrawn: 'Diese Karte ließ sich nicht zeichnen.',
  partsMissing: 'Teile dieser Karte fehlen.',
  askRepair: 'Reparatur anfordern',
  busyMessageBox: 'Das Nachrichtenfeld ist belegt. Versuche es erneut, wenn es frei ist.',
  valueLabel: 'Wert',
  choose: 'Auswählen…',
  moreRows: '{count} weitere Zeilen werden nicht angezeigt.',
  chartEmpty: 'Dieses Diagramm hat keine Daten.',
  cutRows: '{count} weitere Zeilen werden nicht angezeigt.',
  cutSeries: '{count} weitere Datenreihen werden nicht angezeigt.',
  cutBoth: '{rows} weitere Zeilen und {series} weitere Datenreihen werden nicht angezeigt.',
  barChartAria: 'Balkendiagramm von {series} nach {x}',
  scatterChartAria: 'Streudiagramm von {series} nach {x}',
  areaChartAria: 'Flächendiagramm von {series} nach {x}',
  lineChartAria: 'Liniendiagramm von {series} nach {x}',
  donutChartAria: 'Donutdiagramm von {series} nach {x}',
  pieChartAria: 'Kreisdiagramm von {series} nach {x}',
  otherSlices: 'Sonstige ({count})',
  yes: 'Ja',
  no: 'Nein',
  showData: 'Daten anzeigen',
  hideData: 'Daten ausblenden',
}

export const ru: Record<Key, string> = {
  cardLabel: 'Карточка, созданная моделью',
  source: 'Исходный код',
  hideSource: 'Скрыть исходный код',
  drawing: 'Карточка рисуется…',
  notDrawn: 'Эту карточку не удалось нарисовать.',
  partsMissing: 'Части этой карточки отсутствуют.',
  askRepair: 'Попросить исправить',
  busyMessageBox: 'Поле сообщения занято. Повторите попытку, когда оно освободится.',
  valueLabel: 'Значение',
  choose: 'Выберите…',
  moreRows: 'Не показано строк: {count}.',
  chartEmpty: 'У этого графика нет данных.',
  cutRows: 'Не показано строк: {count}.',
  cutSeries: 'Не показано рядов данных: {count}.',
  cutBoth: 'Не показано строк: {rows}, рядов данных: {series}.',
  barChartAria: 'Столбчатый график: {series} по {x}',
  scatterChartAria: 'Точечный график: {series} по {x}',
  areaChartAria: 'График с областями: {series} по {x}',
  lineChartAria: 'Линейный график: {series} по {x}',
  donutChartAria: 'Кольцевой график: {series} по {x}',
  pieChartAria: 'Круговой график: {series} по {x}',
  otherSlices: 'Другие ({count})',
  yes: 'Да',
  no: 'Нет',
  showData: 'Показать данные',
  hideData: 'Скрыть данные',
}

export const pt: Record<Key, string> = {
  cardLabel: 'Cartão criado pelo modelo',
  source: 'Fonte',
  hideSource: 'Ocultar a fonte',
  drawing: 'Desenhando um cartão…',
  notDrawn: 'Não foi possível desenhar este cartão.',
  partsMissing: 'Faltam partes deste cartão.',
  askRepair: 'Pedir um reparo',
  busyMessageBox: 'A caixa de mensagem está ocupada. Tente novamente quando estiver livre.',
  valueLabel: 'Valor',
  choose: 'Escolher…',
  moreRows: 'Linhas não mostradas: {count}.',
  chartEmpty: 'Este gráfico não tem dados.',
  cutRows: 'Linhas não mostradas: {count}.',
  cutSeries: 'Séries não mostradas: {count}.',
  cutBoth: 'Linhas não mostradas: {rows}. Séries não mostradas: {series}.',
  barChartAria: 'Gráfico de barras de {series} por {x}',
  scatterChartAria: 'Gráfico de dispersão de {series} por {x}',
  areaChartAria: 'Gráfico de área de {series} por {x}',
  lineChartAria: 'Gráfico de linhas de {series} por {x}',
  donutChartAria: 'Gráfico de rosca de {series} por {x}',
  pieChartAria: 'Gráfico de pizza de {series} por {x}',
  otherSlices: 'Outros ({count})',
  yes: 'Sim',
  no: 'Não',
  showData: 'Mostrar dados',
  hideData: 'Ocultar dados',
}

interface LocaleService {
  register(ns: string, dicts: Record<string, Record<string, string>>): () => void
  bind(ns: string): (key: string, params?: Record<string, string | number>) => string
}

/** `{name}` placeholders, in one pass, so that a value which looks like one stays as it is. */
function fill(text: string, params: Record<string, string | number> = {}): string {
  return text.replace(/\{(\w+)\}/gu, (whole, name: string) => Object.hasOwn(params, name) ? String(params[name]) : whole)
}

/** English by default, or the browser's language when we ship it. */
function activeLanguage(): string {
  const language = typeof navigator !== 'undefined' ? navigator.language : undefined
  return (language ?? 'en').toLowerCase()
}

const DICTS: Record<string, Record<Key, string>> = { zh, ja, es, fr, de, ru, pt, en }

function fallback(key: Key, params?: Record<string, string | number>): string {
  const id = activeLanguage()
  const base = id.split('-')[0] ?? 'en'
  return fill((DICTS[base] ?? en)[key] ?? key, params)
}

let active: typeof fallback = fallback
/** For text outside the components, which get `t` from their slot. */
export const say: typeof fallback = (key, params) => active(key, params)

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
  ctx.effect?.(() => service.register(NS, DICTS), `${NS}: locale`)
  // The service fills the placeholders.
  active = service.bind(NS)
  return active
}
