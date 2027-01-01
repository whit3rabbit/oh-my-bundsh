/**
 * UI copy for `@bundsh/commands` (the button below an answer): zh first, then
 * en typed to its keys, then ja, es, fr, de, ru and pt with the same keys. The
 * client apply registers all eight into the host's locale service
 * (`ctx.locale`), so the Language setting switches the panel live. Without the
 * service — the tests, standalone compositions — `t()` reads the browser
 * language, English by default. A key a language lacks falls back to English,
 * like the host's own chain.
 */

export const NS = 'bundsh-rewind'

export const zh = {
  buttonUndone: '已撤销更改',
  buttonUndo: '撤销更改',
  panelUndoAria: '撤销本轮的更改',
  panelRedoAria: '重做本轮的更改',
  comparing: '正在比较文件…',
  undoRestore: '恢复内容',
  undoCreate: '找回文件',
  undoDelete: '删除',
  undoRename: '改回原名',
  redoRestore: '再次更改',
  redoCreate: '再次创建',
  redoDelete: '再次删除',
  redoRename: '再次重命名',
  staysWith: '保持不变：{reason}',
  omittedOne: '另有 1 个更改过的文件不在引擎的列表中。它也保持不变。',
  omittedMany: '另有 {count} 个更改过的文件不在引擎的列表中。它们也保持不变。',
  undoOne: '撤销 1 个文件',
  undoMany: '撤销 {count} 个文件',
  redoOne: '重做 1 个文件',
  redoMany: '重做 {count} 个文件',
  againPlain: '在新会话中编辑消息',
  againUndo: '撤销并在新会话中编辑消息',
  attachmentsNote: '消息的附件不会一同复制。',
  putBackOne: '已恢复 1 个文件。',
  putBackMany: '已恢复 {count} 个文件。',
  changedOne: '已再次更改 1 个文件。',
  changedMany: '已再次更改 {count} 个文件。',
  changedNone: '没有更改任何文件。',
  leftAlone: '未改动：{files}。',
  notExecutable: '不再可执行：{files}。',
}

export const ja: Record<Key, string> = {
  buttonUndone: '変更を元に戻しました',
  buttonUndo: '変更を元に戻す',
  panelUndoAria: 'このターンの変更を元に戻す',
  panelRedoAria: 'このターンの変更をやり直す',
  comparing: 'ファイルを比較しています…',
  undoRestore: '戻す',
  undoCreate: '復元する',
  undoDelete: '削除',
  undoRename: '名前を戻す',
  redoRestore: 'もう一度変更する',
  redoCreate: 'もう一度作成する',
  redoDelete: 'もう一度削除する',
  redoRename: 'もう一度名前を変更する',
  staysWith: '変更なし：{reason}',
  omittedOne: 'エンジンの一覧にないファイルが、ほかに 1 個変更されています。そのファイルはそのまま残ります。',
  omittedMany: 'エンジンの一覧にないファイルが、ほかに {count} 個変更されています。それらはそのまま残ります。',
  undoOne: '1 個のファイルを元に戻す',
  undoMany: '{count} 個のファイルを元に戻す',
  redoOne: '1 個のファイルをやり直す',
  redoMany: '{count} 個のファイルをやり直す',
  againPlain: '新しいセッションでメッセージを編集',
  againUndo: '元に戻して、新しいセッションでメッセージを編集',
  attachmentsNote: 'メッセージの添付ファイルは一緒にコピーされません。',
  putBackOne: '1 個のファイルを元に戻しました。',
  putBackMany: '{count} 個のファイルを元に戻しました。',
  changedOne: '1 個のファイルをもう一度変更しました。',
  changedMany: '{count} 個のファイルをもう一度変更しました。',
  changedNone: 'ファイルは変更されませんでした。',
  leftAlone: '変更しなかったファイル：{files}。',
  notExecutable: '実行可能ではなくなったファイル：{files}。',
}

export const es: Record<Key, string> = {
  buttonUndone: 'Cambios deshechos',
  buttonUndo: 'Deshacer cambios',
  panelUndoAria: 'Deshacer los cambios de este turno',
  panelRedoAria: 'Rehacer los cambios de este turno',
  comparing: 'Comparando los archivos…',
  undoRestore: 'restaurar',
  undoCreate: 'recuperar',
  undoDelete: 'borrar',
  undoRename: 'restaurar el nombre',
  redoRestore: 'cambiar de nuevo',
  redoCreate: 'crear de nuevo',
  redoDelete: 'borrar de nuevo',
  redoRename: 'renombrar de nuevo',
  staysWith: 'se queda: {reason}',
  omittedOne: 'Ha cambiado 1 archivo más que no está en la lista del motor. Se queda como está.',
  omittedMany: 'Han cambiado {count} archivos más que no están en la lista del motor. Se quedan como están.',
  undoOne: 'Deshacer 1 archivo',
  undoMany: 'Deshacer {count} archivos',
  redoOne: 'Rehacer 1 archivo',
  redoMany: 'Rehacer {count} archivos',
  againPlain: 'Editar el mensaje en una sesión nueva',
  againUndo: 'Deshacer y editar el mensaje en una sesión nueva',
  attachmentsNote: 'Los adjuntos del mensaje no se copian.',
  putBackOne: 'Se restauró 1 archivo.',
  putBackMany: 'Se restauraron {count} archivos.',
  changedOne: 'Se volvió a cambiar 1 archivo.',
  changedMany: 'Se volvieron a cambiar {count} archivos.',
  changedNone: 'No se cambió ningún archivo.',
  leftAlone: 'Sin tocar: {files}.',
  notExecutable: 'Ya no son ejecutables: {files}.',
}

export const fr: Record<Key, string> = {
  buttonUndone: 'Modifications annulées',
  buttonUndo: 'Annuler les modifications',
  panelUndoAria: 'Annuler les modifications de ce tour',
  panelRedoAria: 'Rétablir les modifications de ce tour',
  comparing: 'Comparaison des fichiers…',
  undoRestore: 'remettre comme avant',
  undoCreate: 'recréer',
  undoDelete: 'supprimer',
  undoRename: 'renommer comme avant',
  redoRestore: 'modifier de nouveau',
  redoCreate: 'créer de nouveau',
  redoDelete: 'supprimer de nouveau',
  redoRename: 'renommer de nouveau',
  staysWith: 'reste tel quel : {reason}',
  omittedOne: '1 autre fichier a changé, que le moteur ne liste pas. Il reste tel quel.',
  omittedMany: '{count} autres fichiers ont changé, que le moteur ne liste pas. Ils restent tels quels.',
  undoOne: 'Annuler les modifications (1 fichier)',
  undoMany: 'Annuler les modifications ({count} fichiers)',
  redoOne: 'Rétablir les modifications (1 fichier)',
  redoMany: 'Rétablir les modifications ({count} fichiers)',
  againPlain: 'Modifier le message dans une nouvelle session',
  againUndo: 'Annuler et modifier le message dans une nouvelle session',
  attachmentsNote: 'Les pièces jointes du message ne sont pas copiées.',
  putBackOne: '1 fichier remis comme avant.',
  putBackMany: '{count} fichiers remis comme avant.',
  changedOne: '1 fichier modifié de nouveau.',
  changedMany: '{count} fichiers modifiés de nouveau.',
  changedNone: 'Aucun fichier n’a été modifié.',
  leftAlone: 'Laissés tels quels : {files}.',
  notExecutable: 'Plus exécutables : {files}.',
}

export const de: Record<Key, string> = {
  buttonUndone: 'Änderungen zurückgenommen',
  buttonUndo: 'Änderungen rückgängig',
  panelUndoAria: 'Die Änderungen dieser Runde rückgängig machen',
  panelRedoAria: 'Die Änderungen dieser Runde wiederholen',
  comparing: 'Dateien werden verglichen…',
  undoRestore: 'zurücksetzen',
  undoCreate: 'zurückholen',
  undoDelete: 'löschen',
  undoRename: 'zurückbenennen',
  redoRestore: 'erneut ändern',
  redoCreate: 'erneut erstellen',
  redoDelete: 'erneut löschen',
  redoRename: 'erneut umbenennen',
  staysWith: 'bleibt: {reason}',
  omittedOne: 'Eine weitere Datei wurde geändert, die die Engine nicht auflistet. Sie bleibt, wie sie ist.',
  omittedMany: '{count} weitere Dateien wurden geändert, die die Engine nicht auflistet. Sie bleiben, wie sie sind.',
  undoOne: '1 Datei zurücksetzen',
  undoMany: '{count} Dateien zurücksetzen',
  redoOne: '1 Datei erneut ändern',
  redoMany: '{count} Dateien erneut ändern',
  againPlain: 'Nachricht in einer neuen Sitzung bearbeiten',
  againUndo: 'Rückgängig machen und Nachricht in einer neuen Sitzung bearbeiten',
  attachmentsNote: 'Anhänge der Nachricht werden nicht mitkopiert.',
  putBackOne: '1 Datei zurückgesetzt.',
  putBackMany: '{count} Dateien zurückgesetzt.',
  changedOne: '1 Datei erneut geändert.',
  changedMany: '{count} Dateien erneut geändert.',
  changedNone: 'Keine Datei wurde geändert.',
  leftAlone: 'Nicht angerührt: {files}.',
  notExecutable: 'Nicht mehr ausführbar: {files}.',
}

export const ru: Record<Key, string> = {
  buttonUndone: 'Изменения отменены',
  buttonUndo: 'Отменить изменения',
  panelUndoAria: 'Отменить изменения этого хода',
  panelRedoAria: 'Повторить изменения этого хода',
  comparing: 'Сравнение файлов…',
  undoRestore: 'вернуть',
  undoCreate: 'вернуть удалённый',
  undoDelete: 'удалить',
  undoRename: 'вернуть имя',
  redoRestore: 'изменить снова',
  redoCreate: 'создать снова',
  redoDelete: 'удалить снова',
  redoRename: 'переименовать снова',
  staysWith: 'остаётся: {reason}',
  omittedOne: 'Изменён ещё 1 файл, которого нет в списке движка. Он остаётся как есть.',
  omittedMany: 'Изменены и другие файлы, которых нет в списке движка ({count}). Они остаются как есть.',
  undoOne: 'Отменить в 1 файле',
  undoMany: 'Отменить (файлов: {count})',
  redoOne: 'Повторить в 1 файле',
  redoMany: 'Повторить (файлов: {count})',
  againPlain: 'Изменить сообщение в новой сессии',
  againUndo: 'Отменить и изменить сообщение в новой сессии',
  attachmentsNote: 'Вложения сообщения не копируются.',
  putBackOne: 'Возвращён 1 файл.',
  putBackMany: 'Возвращено файлов: {count}.',
  changedOne: 'Снова изменён 1 файл.',
  changedMany: 'Снова изменено файлов: {count}.',
  changedNone: 'Ни один файл не изменён.',
  leftAlone: 'Не тронуты: {files}.',
  notExecutable: 'Больше не исполняемые: {files}.',
}

export const pt: Record<Key, string> = {
  buttonUndone: 'Mudanças desfeitas',
  buttonUndo: 'Desfazer mudanças',
  panelUndoAria: 'Desfazer as mudanças deste turno',
  panelRedoAria: 'Refazer as mudanças deste turno',
  comparing: 'Comparando os arquivos…',
  undoRestore: 'restaurar',
  undoCreate: 'recuperar',
  undoDelete: 'excluir',
  undoRename: 'restaurar o nome',
  redoRestore: 'mudar de novo',
  redoCreate: 'criar de novo',
  redoDelete: 'excluir de novo',
  redoRename: 'renomear de novo',
  staysWith: 'fica como está: {reason}',
  omittedOne: 'Mais 1 arquivo mudou, mas o motor não o lista. Ele fica como está.',
  omittedMany: 'Mais {count} arquivos mudaram, mas o motor não os lista. Eles ficam como estão.',
  undoOne: 'Desfazer 1 arquivo',
  undoMany: 'Desfazer {count} arquivos',
  redoOne: 'Refazer 1 arquivo',
  redoMany: 'Refazer {count} arquivos',
  againPlain: 'Editar a mensagem em uma nova sessão',
  againUndo: 'Desfazer e editar a mensagem em uma nova sessão',
  attachmentsNote: 'Os anexos da mensagem não são copiados.',
  putBackOne: '1 arquivo restaurado.',
  putBackMany: '{count} arquivos restaurados.',
  changedOne: '1 arquivo alterado de novo.',
  changedMany: '{count} arquivos alterados de novo.',
  changedNone: 'Nenhum arquivo foi alterado.',
  leftAlone: 'Ficaram como estavam: {files}.',
  notExecutable: 'Não são mais executáveis: {files}.',
}

export type Key = keyof typeof zh

export const en: Record<Key, string> = {
  buttonUndone: 'Changes undone',
  buttonUndo: 'Undo changes',
  panelUndoAria: 'Undo the changes of this turn',
  panelRedoAria: 'Redo the changes of this turn',
  comparing: 'Comparing the files…',
  undoRestore: 'put back',
  undoCreate: 'bring back',
  undoDelete: 'delete',
  undoRename: 'rename back',
  redoRestore: 'change again',
  redoCreate: 'create again',
  redoDelete: 'delete again',
  redoRename: 'rename again',
  staysWith: 'stays: {reason}',
  omittedOne: '1 file more changed than the engine lists. They stay as they are.',
  omittedMany: '{count} files more changed than the engine lists. They stay as they are.',
  undoOne: 'Undo 1 file',
  undoMany: 'Undo {count} files',
  redoOne: 'Redo 1 file',
  redoMany: 'Redo {count} files',
  againPlain: 'Edit message in a new session',
  againUndo: 'Undo and edit message in a new session',
  attachmentsNote: 'Attachments of the message are not copied.',
  putBackOne: 'Put back 1 file.',
  putBackMany: 'Put back {count} files.',
  changedOne: 'Changed 1 file again.',
  changedMany: 'Changed {count} files again.',
  changedNone: 'No file was changed.',
  leftAlone: 'Left alone: {files}.',
  notExecutable: 'Not executable any more: {files}.',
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

/**
 * Register the dictionaries and return `t()`. With the host's locale service,
 * `t` is its bound function, so the Language setting switches the panel live.
 * Without it, `t` reads the browser language.
 */
export function localeOf(ctx: {
  locale?: LocaleService
  effect?: (task: () => () => void, name: string) => unknown
}): (key: Key, params?: Record<string, string | number>) => string {
  const service = ctx.locale
  if (service === undefined) return fallback
  ctx.effect?.(() => service.register(NS, DICTS), `${NS}: locale`)
  // The service fills the placeholders.
  return service.bind(NS)
}
