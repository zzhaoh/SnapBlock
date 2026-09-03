import { getPlatform, normalizeProjectFilename } from '@snapblock/platform'

export async function exportProjectViaPlatform(projectName: string, json: string) {
  const platform = getPlatform()
  await platform.exportProjectFile(normalizeProjectFilename(projectName), json)
}

export async function importProjectViaPlatform(): Promise<string | null> {
  const platform = getPlatform()
  return platform.importProjectFile()
}
