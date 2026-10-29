/** 运行环境 */
export type RuntimeEnv = 'browser' | 'desktop'

/** Workspace 持久化快照（平台层只存 JSON，领域校验在 core / store） */
export interface WorkspaceState {
  version: 1
  projects: unknown[]
  currentProjectId: string | null
  activeGarmentId: string | null
}

export const WORKSPACE_VERSION = 1 as const

export function createEmptyWorkspaceState(): WorkspaceState {
  return {
    version: WORKSPACE_VERSION,
    projects: [],
    currentProjectId: null,
    activeGarmentId: null,
  }
}

/** 平台能力（浏览器 / 桌面安装包共用接口） */
export interface PlatformAPI {
  readonly env: RuntimeEnv
  readonly displayName: string
  /** 是否支持原生文件对话框 */
  readonly supportsNativeFiles: boolean

  /** 读取 workspace（项目列表 + 当前选中状态） */
  loadWorkspace(): Promise<WorkspaceState | null>

  /** 保存 workspace */
  saveWorkspace(state: WorkspaceState): Promise<void>

  /** 导出项目文件（浏览器：下载；桌面：保存对话框） */
  exportProjectFile(filename: string, content: string): Promise<void>

  /** 导出 DXF 文件（浏览器：下载；桌面：保存对话框） */
  exportDxfFile(filename: string, content: string): Promise<void>

  /** 导入项目文件（浏览器：file input；桌面：打开对话框） */
  importProjectFile(): Promise<string | null>
}

export const SNAPBLOCK_FILE_EXTENSION = '.snapblock.json'
export const SNAPBLOCK_MIME = 'application/json'

/** 规范化导出文件名 */
export function normalizeProjectFilename(name: string): string {
  const base = name.trim() || 'project'
  return base.endsWith('.snapblock.json') || base.endsWith('.json')
    ? base
    : `${base}${SNAPBLOCK_FILE_EXTENSION}`
}

export const DXF_MIME = 'image/vnd.dxf'

/** DXF 文件名始终为单个安全文件名，不把项目名中的分隔符解释为路径。 */
export function normalizeDxfFilename(name: string): string {
  let base = name.trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/[.\s]+$/, '')
    .replace(/\.dxf$/i, '')
    .replace(/[.\s]+$/, '') || 'project'

  // Windows 设备名即使带扩展名也不可作为普通文件保存。
  if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(base)) {
    base = `_${base}`
  }
  return `${base}.dxf`
}
