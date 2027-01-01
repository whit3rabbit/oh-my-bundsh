/** The questions that the engine half asks the user. The replies of the commands stay English, as those of the engine do. */

export const en = {
  clearHeader: 'Memory',
  clearProjectOne: 'Delete the note for this project? This cannot be undone.',
  clearProjectMany: 'Delete all {count} notes for this project? This cannot be undone.',
  clearGlobalOne: 'Delete the note for all projects? This cannot be undone.',
  clearGlobalMany: 'Delete all {count} notes for all projects? This cannot be undone.',
  deleteOne: 'Delete 1 note',
  deleteMany: 'Delete {count} notes',
  cancel: 'Cancel',
}

export type Key = keyof typeof en

export const zh: Record<Key, string> = {
  clearHeader: '记忆',
  clearProjectOne: '要删除此项目的这条笔记吗？此操作无法撤销。',
  clearProjectMany: '要删除此项目的全部 {count} 条笔记吗？此操作无法撤销。',
  clearGlobalOne: '要删除适用于所有项目的这条笔记吗？此操作无法撤销。',
  clearGlobalMany: '要删除适用于所有项目的全部 {count} 条笔记吗？此操作无法撤销。',
  deleteOne: '删除 1 条笔记',
  deleteMany: '删除 {count} 条笔记',
  cancel: '取消',
}

export const ja: Record<Key, string> = {
  clearHeader: 'メモリ',
  clearProjectOne: 'このプロジェクトのメモを削除しますか？この操作は元に戻せません。',
  clearProjectMany: 'このプロジェクトの {count} 件のメモをすべて削除しますか？この操作は元に戻せません。',
  clearGlobalOne: 'すべてのプロジェクト向けのメモを削除しますか？この操作は元に戻せません。',
  clearGlobalMany: 'すべてのプロジェクト向けの {count} 件のメモをすべて削除しますか？この操作は元に戻せません。',
  deleteOne: '1 件のメモを削除',
  deleteMany: '{count} 件のメモを削除',
  cancel: 'キャンセル',
}

export const es: Record<Key, string> = {
  clearHeader: 'Memoria',
  clearProjectOne: '¿Eliminar la nota de este proyecto? Esto no se puede deshacer.',
  clearProjectMany: '¿Eliminar las {count} notas de este proyecto? Esto no se puede deshacer.',
  clearGlobalOne: '¿Eliminar la nota de todos los proyectos? Esto no se puede deshacer.',
  clearGlobalMany: '¿Eliminar las {count} notas de todos los proyectos? Esto no se puede deshacer.',
  deleteOne: 'Eliminar 1 nota',
  deleteMany: 'Eliminar {count} notas',
  cancel: 'Cancelar',
}

export const fr: Record<Key, string> = {
  clearHeader: 'Mémoire',
  clearProjectOne: 'Supprimer la note de ce projet ? Cette action est irréversible.',
  clearProjectMany: 'Supprimer les {count} notes de ce projet ? Cette action est irréversible.',
  clearGlobalOne: 'Supprimer la note pour tous les projets ? Cette action est irréversible.',
  clearGlobalMany: 'Supprimer les {count} notes pour tous les projets ? Cette action est irréversible.',
  deleteOne: 'Supprimer 1 note',
  deleteMany: 'Supprimer {count} notes',
  cancel: 'Annuler',
}

export const de: Record<Key, string> = {
  clearHeader: 'Gedächtnis',
  clearProjectOne: 'Die Notiz für dieses Projekt löschen? Das lässt sich nicht rückgängig machen.',
  clearProjectMany: 'Alle {count} Notizen für dieses Projekt löschen? Das lässt sich nicht rückgängig machen.',
  clearGlobalOne: 'Die Notiz für alle Projekte löschen? Das lässt sich nicht rückgängig machen.',
  clearGlobalMany: 'Alle {count} Notizen für alle Projekte löschen? Das lässt sich nicht rückgängig machen.',
  deleteOne: '1 Notiz löschen',
  deleteMany: '{count} Notizen löschen',
  cancel: 'Abbrechen',
}

export const ru: Record<Key, string> = {
  clearHeader: 'Память',
  clearProjectOne: 'Удалить заметку для этого проекта? Это действие нельзя отменить.',
  clearProjectMany: 'Удалить все заметки ({count}) для этого проекта? Это действие нельзя отменить.',
  clearGlobalOne: 'Удалить заметку для всех проектов? Это действие нельзя отменить.',
  clearGlobalMany: 'Удалить все заметки ({count}) для всех проектов? Это действие нельзя отменить.',
  deleteOne: 'Удалить 1 заметку',
  deleteMany: 'Удалить заметки ({count})',
  cancel: 'Отмена',
}

export const pt: Record<Key, string> = {
  clearHeader: 'Memória',
  clearProjectOne: 'Excluir a nota deste projeto? Isso não pode ser desfeito.',
  clearProjectMany: 'Excluir todas as {count} notas deste projeto? Isso não pode ser desfeito.',
  clearGlobalOne: 'Excluir a nota de todos os projetos? Isso não pode ser desfeito.',
  clearGlobalMany: 'Excluir todas as {count} notas de todos os projetos? Isso não pode ser desfeito.',
  deleteOne: 'Excluir 1 nota',
  deleteMany: 'Excluir {count} notas',
  cancel: 'Cancelar',
}
