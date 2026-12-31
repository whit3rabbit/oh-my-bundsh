/** Makes the folder for work without a project, unless it is there, and says where it is. */
export const NO_PROJECT_ROUTE = '/api/bundsh-project-picker/no-project'
export interface NoProject { readonly path: string }

/** The engine shows a project under the name of its folder, so this is what the user reads. */
export const NO_PROJECT_FOLDER = 'No project'

/**
 * The folder that the engine makes for a new user, as it names it (`DEFAULT_WORKSPACE_DIRECTORY`). It is no project
 * either, so whoever has it does not need a second one.
 */
export const DEFAULT_WORKSPACE = 'default-workspace'

interface Project { readonly title: string }
export const isNoProject = ({ title }: Project): boolean => title === NO_PROJECT_FOLDER || title === DEFAULT_WORKSPACE
/** The one to open: ours if there is one, because its name says what it is. */
export function noProjectOf<T extends Project>(projects: readonly T[]): T | undefined {
  return projects.find(({ title }) => title === NO_PROJECT_FOLDER) ?? projects.find(isNoProject)
}
