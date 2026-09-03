import { AAMA_LAYER } from './aama.js'
import type { CadLayer, LineStyle } from './types.js'
import { DEFAULT_LAYER_IDS } from './types.js'

let layerCounter = 0

export function createLayerId(): string {
  layerCounter += 1
  return `layer-${layerCounter}`
}

export function createLayer(
  name: string,
  overrides: Partial<Omit<CadLayer, 'name'>> = {},
): CadLayer {
  const id = overrides.id ?? createLayerId()
  const { id: _id, ...rest } = overrides
  return {
    id,
    name,
    visible: true,
    locked: false,
    color: '#333333',
    lineStyle: 'solid',
    lineWeight: 1,
    ...rest,
  }
}

/** 打版默认图层集（净样 / 缝份 / 构造 / 布纹 / 刀口 / 钻孔 / 标注） */
export function createDefaultPatternLayers(): CadLayer[] {
  return [
    createLayer('净样线', {
      id: DEFAULT_LAYER_IDS.net,
      color: '#1b4332',
      lineStyle: 'dashed',
      lineWeight: 1.5,
      aamaNumber: AAMA_LAYER.sewLine,
    }),
    createLayer('缝份', {
      id: DEFAULT_LAYER_IDS.seam,
      color: '#40916c',
      lineStyle: 'solid',
      lineWeight: 1,
      aamaNumber: AAMA_LAYER.boundary,
    }),
    createLayer('构造线', {
      id: DEFAULT_LAYER_IDS.construction,
      color: '#6c757d',
      lineStyle: 'construction',
      lineWeight: 0.75,
      aamaNumber: AAMA_LAYER.internalLine,
    }),
    createLayer('对称轴', {
      id: DEFAULT_LAYER_IDS.mirror,
      color: '#c9184a',
      lineStyle: 'dashed',
      lineWeight: 1,
      aamaNumber: AAMA_LAYER.mirrorLine,
    }),
    createLayer('布纹', {
      id: DEFAULT_LAYER_IDS.grain,
      color: '#e63946',
      lineStyle: 'solid',
      lineWeight: 1.5,
      aamaNumber: AAMA_LAYER.grainLine,
    }),
    createLayer('刀口', {
      id: DEFAULT_LAYER_IDS.notch,
      color: '#e76f51',
      lineStyle: 'solid',
      lineWeight: 1.2,
      aamaNumber: AAMA_LAYER.notches,
    }),
    createLayer('钻孔', {
      id: DEFAULT_LAYER_IDS.drill,
      color: '#6a040f',
      lineStyle: 'solid',
      lineWeight: 1,
      aamaNumber: AAMA_LAYER.drillHoles,
    }),
    createLayer('标注', {
      id: DEFAULT_LAYER_IDS.annotation,
      color: '#495057',
      lineStyle: 'solid',
      lineWeight: 1,
      aamaNumber: AAMA_LAYER.annotation,
    }),
  ]
}

export interface LayerList {
  layers: CadLayer[]
  activeLayerId: string
}

export function createLayerList(layers: CadLayer[] = createDefaultPatternLayers()): LayerList {
  return {
    layers,
    activeLayerId: layers[0]?.id ?? DEFAULT_LAYER_IDS.net,
  }
}

export function getLayer(list: LayerList, layerId: string): CadLayer | undefined {
  return list.layers.find((l) => l.id === layerId)
}

export function getActiveLayer(list: LayerList): CadLayer | undefined {
  return getLayer(list, list.activeLayerId)
}

export function setActiveLayer(list: LayerList, layerId: string): LayerList {
  if (!getLayer(list, layerId)) return list
  return { ...list, activeLayerId: layerId }
}

export function addLayer(list: LayerList, layer: CadLayer): LayerList {
  return { ...list, layers: [...list.layers, layer] }
}

export function updateLayer(
  list: LayerList,
  layerId: string,
  patch: Partial<Omit<CadLayer, 'id'>>,
): LayerList {
  return {
    ...list,
    layers: list.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)),
  }
}

export function isLayerVisible(list: LayerList, layerId: string): boolean {
  return getLayer(list, layerId)?.visible ?? false
}

export function isLayerLocked(list: LayerList, layerId: string): boolean {
  return getLayer(list, layerId)?.locked ?? true
}

export function isEntityEditable(list: LayerList, layerId: string, entityLocked?: boolean): boolean {
  if (entityLocked) return false
  return !isLayerLocked(list, layerId)
}

export function isEntityVisible(list: LayerList, layerId: string, entityVisible = true): boolean {
  if (!entityVisible) return false
  return isLayerVisible(list, layerId)
}

export function lineStyleToDash(style: LineStyle): number[] | undefined {
  switch (style) {
    case 'dashed':
      return [8, 4]
    case 'dotted':
      return [2, 3]
    case 'construction':
      return [12, 6, 2, 6]
    default:
      return undefined
  }
}
