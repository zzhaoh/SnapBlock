import {
  DEFAULT_FABRICS,
  CUSTOM_PATTERN_BLOCK_ID,
  DEFAULT_MEASUREMENTS,
  SWIM_COLLECTION_BLOCK_BY_LABEL,
  SWIM_COLLECTION_GARMENT_LABELS,
  normalizeMeasurements,
  type BlockParams,
  type GarmentItem,
  type Project,
} from './types.js'

export function createId(prefix = 'id'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function expectedBlockForGarmentLabel(label: string): string | null {
  return SWIM_COLLECTION_BLOCK_BY_LABEL[label as keyof typeof SWIM_COLLECTION_BLOCK_BY_LABEL] ?? null
}

/** 修正泳装系列服装与版型块的错配，并清除因错配产生的编辑缓存 */
export function normalizeGarment(garment: GarmentItem): GarmentItem {
  if (garment.blockId === CUSTOM_PATTERN_BLOCK_ID) return garment
  const expected = expectedBlockForGarmentLabel(garment.label)
  if (!expected || garment.blockId === expected) return garment
  return {
    ...garment,
    blockId: expected,
    params: {},
    editablePieces: null,
    draftEntities: null,
    isUserEdited: false,
    historyPast: [],
    historyFuture: [],
  }
}

export function normalizeProject(project: Project): Project {
  const measurements = normalizeMeasurements(project.measurements)
  const garments = project.garments.map(normalizeGarment)
  const raw = project.measurements as Partial<typeof measurements> | undefined
  const measurementsChanged = MEASUREMENT_KEYS.some((k) => measurements[k] !== raw?.[k])
  const garmentsChanged = garments.some((g, i) => g !== project.garments[i])
  if (!measurementsChanged && !garmentsChanged) return project
  return touchProject({ ...project, measurements, garments })
}

const MEASUREMENT_KEYS = Object.keys(DEFAULT_MEASUREMENTS) as (keyof typeof DEFAULT_MEASUREMENTS)[]

export function createGarment(
  label: string,
  blockId: string,
  params: BlockParams = {},
  fabricId = DEFAULT_FABRICS[0]!.id,
): GarmentItem {
  return {
    id: createId('garment'),
    label,
    blockId,
    params: { ...params },
    fabricId,
    editablePieces: null,
    isUserEdited: false,
    historyPast: [],
    historyFuture: [],
  }
}

export function createProject(
  name: string,
  garments: GarmentItem[],
): Project {
  const now = new Date().toISOString()
  return {
    id: createId('project'),
    name,
    measurements: { ...DEFAULT_MEASUREMENTS },
    garments,
    createdAt: now,
    updatedAt: now,
  }
}

export function createSwimCollectionProject(name: string): Project {
  const garments = SWIM_COLLECTION_GARMENT_LABELS.map((label) =>
    createGarment(label, SWIM_COLLECTION_BLOCK_BY_LABEL[label]),
  )
  return createProject(name, garments)
}

export function createEmptyProject(name: string): Project {
  return createProject(name, [createGarment('服装 1', 'swim-bikini-bottom')])
}

export function touchProject(project: Project): Project {
  return { ...project, updatedAt: new Date().toISOString() }
}

export function serializeProject(project: Project): string {
  return JSON.stringify(project, null, 2)
}

export function parseProject(json: string): Project {
  const data = JSON.parse(json) as Project
  if (!data.id || !data.name || !Array.isArray(data.garments)) {
    throw new Error('无效的项目文件')
  }
  return normalizeProject(data)
}
