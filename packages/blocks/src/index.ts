import type { BlockDefinition } from '@snapblock/core'
import { bikiniBottom } from './swim/bikini-bottom.js'
import { bikiniTop } from './swim/bikini-top.js'
import { swimCoverUp } from './swim/swim-cover-up.js'
import { swimSkirt } from './swim/swim-skirt.js'
import { highWaistLeggings } from './yoga/high-waist-leggings.js'

export { bikiniBottom, bikiniTop, swimSkirt, swimCoverUp, highWaistLeggings }
export type { BikiniBottomParams } from './swim/bikini-bottom.js'
export type { BikiniTopParams } from './swim/bikini-top.js'
export type { SwimSkirtParams } from './swim/swim-skirt.js'
export type { SwimCoverUpParams } from './swim/swim-cover-up.js'
export type { HighWaistLeggingsParams } from './yoga/high-waist-leggings.js'

export const ALL_BLOCKS: BlockDefinition[] = [
  highWaistLeggings,
  bikiniTop,
  bikiniBottom,
  swimSkirt,
  swimCoverUp,
]

export function getBlockById(id: string): BlockDefinition | undefined {
  return ALL_BLOCKS.find((b) => b.id === id)
}
