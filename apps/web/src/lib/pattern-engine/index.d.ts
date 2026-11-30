import type { Project } from '@snapblock/core'
import type { Spec } from '../../services/cloud'

/** Browser-local geometry result; the server stores specifications without trusting this report. */
export interface PatternResult {
  valid: boolean
  project: Project
  reports: unknown[]
  previewSvg: string
  metadata: { contractVersion: string; warnings: string[] }
}
/** Validate and render a v1/v2 pattern specification entirely in the client. */
export function generate(input: Spec): PatternResult
