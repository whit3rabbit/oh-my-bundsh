/** The words of `terminal-access.ts`. `ghostty` and `sidebar` have this same file too. */
export type Key = keyof typeof en

export const en = {
  leave: 'Leave the terminal',
  reader: 'Terminal: screen reader mode',
  leaveWith: 'Leave with {keys}',
  readerWith: 'Screen reader mode: {keys}',
  readerOn: 'Screen reader mode on',
  readerOff: 'Screen reader mode off',
  period: 'Period',
  comma: 'Comma',
}

export const zh: Record<Key, string> = {
  leave: '离开终端',
  reader: '终端：屏幕阅读器模式',
  leaveWith: '按 {keys} 离开',
  readerWith: '屏幕阅读器模式：{keys}',
  readerOn: '屏幕阅读器模式已开启',
  readerOff: '屏幕阅读器模式已关闭',
  period: '句号',
  comma: '逗号',
}

export const ja: Record<Key, string> = {
  leave: 'ターミナルから出る',
  reader: 'ターミナル：スクリーンリーダーモード',
  leaveWith: '{keys} で出る',
  readerWith: 'スクリーンリーダーモード：{keys}',
  readerOn: 'スクリーンリーダーモードはオンです',
  readerOff: 'スクリーンリーダーモードはオフです',
  period: 'ピリオド',
  comma: 'カンマ',
}

export const es: Record<Key, string> = {
  leave: 'Salir del terminal',
  reader: 'Terminal: modo para lector de pantalla',
  leaveWith: 'Sal con {keys}',
  readerWith: 'Modo para lector de pantalla: {keys}',
  readerOn: 'Modo para lector de pantalla activado',
  readerOff: 'Modo para lector de pantalla desactivado',
  period: 'Punto',
  comma: 'Coma',
}

export const fr: Record<Key, string> = {
  leave: 'Quitter le terminal',
  reader: 'Terminal : mode lecteur d’écran',
  leaveWith: 'Quitter avec {keys}',
  readerWith: 'Mode lecteur d’écran : {keys}',
  readerOn: 'Mode lecteur d’écran activé',
  readerOff: 'Mode lecteur d’écran désactivé',
  period: 'Point',
  comma: 'Virgule',
}

export const de: Record<Key, string> = {
  leave: 'Terminal verlassen',
  reader: 'Terminal: Screenreader-Modus',
  leaveWith: 'Verlassen mit {keys}',
  readerWith: 'Screenreader-Modus: {keys}',
  readerOn: 'Screenreader-Modus ein',
  readerOff: 'Screenreader-Modus aus',
  period: 'Punkt',
  comma: 'Komma',
}

export const ru: Record<Key, string> = {
  leave: 'Выйти из терминала',
  reader: 'Терминал: режим программы чтения с экрана',
  leaveWith: 'Выход: {keys}',
  readerWith: 'Режим программы чтения с экрана: {keys}',
  readerOn: 'Режим программы чтения с экрана включён',
  readerOff: 'Режим программы чтения с экрана выключен',
  period: 'Точка',
  comma: 'Запятая',
}

export const pt: Record<Key, string> = {
  leave: 'Sair do terminal',
  reader: 'Terminal: modo para leitor de tela',
  leaveWith: 'Saia com {keys}',
  readerWith: 'Modo para leitor de tela: {keys}',
  readerOn: 'Modo para leitor de tela ativado',
  readerOff: 'Modo para leitor de tela desativado',
  period: 'Ponto',
  comma: 'Vírgula',
}

const all: Record<string, Record<Key, string>> = { en, zh, ja, es, fr, de, ru, pt }

/** In the language that the engine set for the page. */
export const word = (key: Key): string => (all[document.documentElement.lang.toLowerCase().split('-')[0]!] ?? en)[key]
