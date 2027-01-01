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
  undoRestore: '放回',
  undoCreate: '带回',
  undoDelete: '删除',
  undoRename: '改回原名',
  redoRestore: '再次更改',
  redoCreate: '再次创建',
  redoDelete: '再次删除',
  redoRename: '再次重命名',
  staysWith: '保持不变：{reason}',
  omittedOne: '还有 1 个文件的更改未列出。它们保持不变。',
  omittedMany: '还有 {count} 个文件的更改未列出。它们保持不变。',
  undoOne: '撤销 1 个文件',
  undoMany: '撤销 {count} 个文件',
  redoOne: '重做 1 个文件',
  redoMany: '重做 {count} 个文件',
  againPlain: '在新会话中编辑消息',
  againUndo: '撤销并在新会话中编辑消息',
  attachmentsNote: '消息的附件不会一同复制。',
  putBackOne: 'Put back 1 file.',
  putBackMany: 'Put back {count} files.',
  changedOne: 'Changed 1 file again.',
  changedMany: 'Changed {count} files again.',
  changedNone: 'No file was changed.',
  leftAlone: 'Left alone: {files}.',
  notExecutable: 'Not executable any more: {files}.',
}

export const ja: Record<Key, string> = {
  buttonUndone: '変更を元に戻しました',
  buttonUndo: '変更を元に戻す',
  panelUndoAria: 'このターンの変更を元に戻す',
  panelRedoAria: 'このターンの変更をやり直す',
  comparing: 'ファイルを比較しています…',
  undoRestore: '戻す',
  undoCreate: '取り戻す',
  undoDelete: '削除',
  undoRename: '名前を戻す',
  redoRestore: 'もう一度変更する',
  redoCreate: 'もう一度作成する',
  redoDelete: 'もう一度削除する',
  redoRename: 'もう一度名前を変更する',
  staysWith: '変更なし：{reason}',
  omittedOne: 'さらに 1 つのファイルの変更が一覧にありません。それらはそのまま保たれます。',
  omittedMany: 'さらに {count} 個のファイルの変更が一覧にありません。それらはそのまま保たれます。',
  undoOne: '1 つのファイルを元に戻す',
  undoMany: '{count} 個のファイルを元に戻す',
  redoOne: '1 つのファイルをやり直す',
  redoMany: '{count} 個のファイルをやり直す',
  againPlain: '新しいセッションでメッセージを編集',
  againUndo: '元に戻して、新しいセッションでメッセージを編集',
  attachmentsNote: 'メッセージの添付ファイルは一緒にコピーされません。',
  putBackOne: 'Put back 1 file.',
  putBackMany: 'Put back {count} files.',
  changedOne: 'Changed 1 file again.',
  changedMany: 'Changed {count} files again.',
  changedNone: 'No file was changed.',
  leftAlone: 'Left alone: {files}.',
  notExecutable: 'Not executable any more: {files}.',
}

export const es: Record<Key, string> = {
  buttonUndone: 'Cambios deshechos',
  buttonUndo: 'Deshacer cambios',
  panelUndoAria: 'Deshacer los cambios de este turno',
  panelRedoAria: 'Rehacer los cambios de este turno',
  comparing: 'Comparando los archivos…',
  undoRestore: 'devolver',
  undoCreate: 'recuperar',
  undoDelete: 'borrar',
  undoRename: 'restaurar el nombre',
  redoRestore: 'cambiar de nuevo',
  redoCreate: 'crear de nuevo',
  redoDelete: 'borrar de nuevo',
  redoRename: 'renombrar de nuevo',
  staysWith: 'se queda: {reason}',
  omittedOne: '1 archivo más cambió de lo que el motor lista. Se quedan como están.',
  omittedMany: '{count} archivos más cambiaron de lo que el motor lista. Se quedan como están.',
  undoOne: 'Deshacer 1 archivo',
  undoMany: 'Deshacer {count} archivos',
  redoOne: 'Rehacer 1 archivo',
  redoMany: 'Rehacer {count} archivos',
  againPlain: 'Editar el mensaje en una sesión nueva',
  againUndo: 'Deshacer y editar el mensaje en una sesión nueva',
  attachmentsNote: 'Los adjuntos del mensaje no se copian.',
  putBackOne: 'Put back 1 file.',
  putBackMany: 'Put back {count} files.',
  changedOne: 'Changed 1 file again.',
  changedMany: 'Changed {count} files again.',
  changedNone: 'No file was changed.',
  leftAlone: 'Left alone: {files}.',
  notExecutable: 'Not executable any more: {files}.',
}

export const fr: Record<Key, string> = {
  buttonUndone: 'Changements annulés',
  buttonUndo: 'Annuler les changements',
  panelUndoAria: 'Annuler les changements de ce tour',
  panelRedoAria: 'Refaire les changements de ce tour',
  comparing: 'Comparaison des fichiers…',
  undoRestore: 'remettre',
  undoCreate: 'reprendre',
  undoDelete: 'supprimer',
  undoRename: 'renommer comme avant',
  redoRestore: 'modifier de nouveau',
  redoCreate: 'créer de nouveau',
  redoDelete: 'supprimer de nouveau',
  redoRename: 'renommer de nouveau',
  staysWith: 'reste tel quel : {reason}',
  omittedOne: 'Un fichier de plus a changé par rapport à ce que le moteur liste. Ils restent tels quels.',
  omittedMany: '{count} fichiers de plus ont changé par rapport à ce que le moteur liste. Ils restent tels quels.',
  undoOne: 'Annuler 1 fichier',
  undoMany: 'Annuler {count} fichiers',
  redoOne: 'Refaire 1 fichier',
  redoMany: 'Refaire {count} fichiers',
  againPlain: 'Modifier le message dans une nouvelle session',
  againUndo: 'Annuler et modifier le message dans une nouvelle session',
  attachmentsNote: 'Les pièces jointes du message ne sont pas copiées.',
  putBackOne: 'Put back 1 file.',
  putBackMany: 'Put back {count} files.',
  changedOne: 'Changed 1 file again.',
  changedMany: 'Changed {count} files again.',
  changedNone: 'No file was changed.',
  leftAlone: 'Left alone: {files}.',
  notExecutable: 'Not executable any more: {files}.',
}

export const de: Record<Key, string> = {
  buttonUndone: 'Änderungen zurückgenommen',
  buttonUndo: 'Änderungen rückgängig',
  panelUndoAria: 'Die Änderungen dieses Zugs rückgängig machen',
  panelRedoAria: 'Die Änderungen dieses Zugs wiederholen',
  comparing: 'Dateien werden verglichen…',
  undoRestore: 'zurückgeben',
  undoCreate: 'zurückholen',
  undoDelete: 'löschen',
  undoRename: 'zurückbenennen',
  redoRestore: 'erneut ändern',
  redoCreate: 'erneut erstellen',
  redoDelete: 'erneut löschen',
  redoRename: 'erneut umbenennen',
  staysWith: 'bleibt: {reason}',
  omittedOne: '1 Datei mehr hat sich geändert, als der Motor auflistet. Sie bleiben, wie sie sind.',
  omittedMany: '{count} Dateien mehr haben sich geändert, als der Motor auflistet. Sie bleiben, wie sie sind.',
  undoOne: '1 Datei rückgängig machen',
  undoMany: '{count} Dateien rückgängig machen',
  redoOne: '1 Datei wiederholen',
  redoMany: '{count} Dateien wiederholen',
  againPlain: 'Nachricht in einer neuen Sitzung bearbeiten',
  againUndo: 'Rückgängig machen und Nachricht in einer neuen Sitzung bearbeiten',
  attachmentsNote: 'Anhänge der Nachricht werden nicht mitkopiert.',
  putBackOne: 'Put back 1 file.',
  putBackMany: 'Put back {count} files.',
  changedOne: 'Changed 1 file again.',
  changedMany: 'Changed {count} files again.',
  changedNone: 'No file was changed.',
  leftAlone: 'Left alone: {files}.',
  notExecutable: 'Not executable any more: {files}.',
}

export const ru: Record<Key, string> = {
  buttonUndone: 'Изменения отменены',
  buttonUndo: 'Отменить изменения',
  panelUndoAria: 'Отменить изменения этого хода',
  panelRedoAria: 'Повторить изменения этого хода',
  comparing: 'Сравнение файлов…',
  undoRestore: 'вернуть',
  undoCreate: 'убрать',
  undoDelete: 'удалить',
  undoRename: 'вернуть имя',
  redoRestore: 'изменить снова',
  redoCreate: 'создать снова',
  redoDelete: 'удалить снова',
  redoRename: 'переименовать снова',
  staysWith: 'остаётся: {reason}',
  omittedOne: 'Изменился ещё 1 файл помимо перечисленных мотором. Он остаётся как есть.',
  omittedMany: 'Изменилось ещё {count} файлов помимо перечисленных мотором. Они остаются как есть.',
  undoOne: 'Отменить 1 файл',
  undoMany: 'Отменить {count} файлов',
  redoOne: 'Повторить 1 файл',
  redoMany: 'Повторить {count} файлов',
  againPlain: 'Изменить сообщение в новой сессии',
  againUndo: 'Отменить и изменить сообщение в новой сессии',
  attachmentsNote: 'Вложения сообщения не копируются.',
  putBackOne: 'Put back 1 file.',
  putBackMany: 'Put back {count} files.',
  changedOne: 'Changed 1 file again.',
  changedMany: 'Changed {count} files again.',
  changedNone: 'No file was changed.',
  leftAlone: 'Left alone: {files}.',
  notExecutable: 'Not executable any more: {files}.',
}

export const pt: Record<Key, string> = {
  buttonUndone: 'Mudanças desfeitas',
  buttonUndo: 'Desfazer mudanças',
  panelUndoAria: 'Desfazer as mudanças deste turno',
  panelRedoAria: 'Refazer as mudanças deste turno',
  comparing: 'Comparando os arquivos…',
  undoRestore: 'devolver',
  undoCreate: 'recuperar',
  undoDelete: 'apagar',
  undoRename: 'restaurar o nome',
  redoRestore: 'mudar de novo',
  redoCreate: 'criar de novo',
  redoDelete: 'apagar de novo',
  redoRename: 'renomear de novo',
  staysWith: 'permanece: {reason}',
  omittedOne: '1 arquivo a mais mudou além do que o motor lista. Eles permanecem como estão.',
  omittedMany: '{count} arquivos a mais mudaram além do que o motor lista. Eles permanecem como estão.',
  undoOne: 'Desfazer 1 arquivo',
  undoMany: 'Desfazer {count} arquivos',
  redoOne: 'Refazer 1 arquivo',
  redoMany: 'Refazer {count} arquivos',
  againPlain: 'Editar a mensagem em uma nova sessão',
  againUndo: 'Desfazer e editar a mensagem em uma nova sessão',
  attachmentsNote: 'Os anexos da mensagem não são copiados.',
  putBackOne: 'Put back 1 file.',
  putBackMany: 'Put back {count} files.',
  changedOne: 'Changed 1 file again.',
  changedMany: 'Changed {count} files again.',
  changedNone: 'No file was changed.',
  leftAlone: 'Left alone: {files}.',
  notExecutable: 'Not executable any more: {files}.',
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
