<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { formatLength } from '@snapblock/core'
import { usePatternStore } from '@/stores/pattern'

const store = usePatternStore()
const {
  selectedPieceId,
  pieceMeasurementReports,
  pieceValidations,
} = storeToRefs(store)

const totalPerimeter = computed(() =>
  pieceMeasurementReports.value.reduce((sum, r) => sum + r.perimeterCm, 0),
)

const errorCount = computed(() =>
  pieceValidations.value.filter((v) => !v.valid).length,
)

const warningCount = computed(() =>
  pieceValidations.value.filter((v) =>
    v.valid && v.issues.some((i) => i.severity === 'warning'),
  ).length,
)

const selectedReport = computed(() =>
  pieceMeasurementReports.value.find((r) => r.pieceId === selectedPieceId.value) ?? null,
)

const selectedValidation = computed(() =>
  pieceValidations.value.find((v) => v.pieceId === selectedPieceId.value) ?? null,
)

function modeLabel(mode: string): string {
  const map: Record<string, string> = {
    line: '直线',
    quadratic: '二次',
    cubic: '三次',
    arc: '圆弧',
    spline: '样条',
  }
  return map[mode] ?? mode
}
</script>

<template>
  <div class="report-panel">
    <div class="summary-row">
      <span class="summary-label">裁片数</span>
      <span class="summary-value">{{ pieceMeasurementReports.length }}</span>
    </div>
    <div class="summary-row">
      <span class="summary-label">总周长</span>
      <span class="summary-value">{{ formatLength(totalPerimeter, 2) }}</span>
    </div>
    <div v-if="errorCount > 0" class="alert alert-error">
      {{ errorCount }} 个裁片存在几何错误
    </div>
    <div v-else-if="warningCount > 0" class="alert alert-warn">
      {{ warningCount }} 个裁片有缝份警告
    </div>
    <div v-else-if="pieceMeasurementReports.length > 0" class="alert alert-ok">
      全部裁片校验通过
    </div>

    <div class="piece-list">
      <div
        v-for="report in pieceMeasurementReports"
        :key="report.pieceId"
        class="piece-card"
        :class="{
          selected: report.pieceId === selectedPieceId,
          invalid: pieceValidations.find((v) => v.pieceId === report.pieceId && !v.valid),
        }"
        @click="store.selectPiece(report.pieceId)"
      >
        <div class="piece-name">{{ report.pieceName }}</div>
        <div class="piece-stats">
          <span>周长 {{ formatLength(report.perimeterCm, 2) }}</span>
          <span>面积 {{ report.netAreaCm2.toFixed(1) }} cm²</span>
        </div>
        <div class="piece-stats muted">
          包围盒 {{ report.bboxWidthCm.toFixed(1) }} × {{ report.bboxHeightCm.toFixed(1) }} cm
        </div>
        <ul
          v-if="pieceValidations.find((v) => v.pieceId === report.pieceId)?.issues.length"
          class="issue-list"
        >
          <li
            v-for="(issue, idx) in pieceValidations.find((v) => v.pieceId === report.pieceId)!.issues"
            :key="idx"
            :class="issue.severity"
          >
            {{ issue.message }}
          </li>
        </ul>
      </div>
    </div>

    <template v-if="selectedReport">
      <div class="section-label">选中裁片 · 逐边尺寸</div>
      <table class="edge-table">
        <thead>
          <tr>
            <th>边</th>
            <th>类型</th>
            <th>长度</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="edge in selectedReport.edges"
            :key="edge.edgeIndex"
            :class="{ highlight: selectedValidation?.issues.some((i) => i.edgeIndices?.includes(edge.edgeIndex)) }"
          >
            <td>{{ edge.edgeIndex + 1 }}</td>
            <td>{{ modeLabel(edge.mode) }}</td>
            <td>{{ formatLength(edge.lengthCm, 2) }}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td colspan="2">合计</td>
            <td>{{ formatLength(selectedReport.perimeterCm, 2) }}</td>
          </tr>
        </tfoot>
      </table>
    </template>
  </div>
</template>

<style scoped>
.summary-row {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  margin-bottom: 6px;
}

.summary-label {
  color: var(--text-muted);
}

.summary-value {
  font-weight: 600;
}

.alert {
  font-size: 12px;
  padding: 8px 10px;
  border-radius: 6px;
  margin: 10px 0;
}

.alert-error {
  background: #fee2e2;
  color: #b91c1c;
}

.alert-warn {
  background: #fef3c7;
  color: #b45309;
}

.alert-ok {
  background: #dcfce7;
  color: #15803d;
}

.piece-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 8px;
}

.piece-card {
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  cursor: pointer;
  transition: border-color 0.15s;
}

.piece-card:hover {
  border-color: var(--accent);
}

.piece-card.selected {
  border-color: var(--accent);
  background: var(--accent-light);
}

.piece-card.invalid {
  border-color: #ef4444;
}

.piece-name {
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 4px;
}

.piece-stats {
  display: flex;
  gap: 12px;
  font-size: 11px;
}

.piece-stats.muted {
  color: var(--text-muted);
  margin-top: 2px;
}

.issue-list {
  margin: 8px 0 0;
  padding-left: 16px;
  font-size: 11px;
}

.issue-list .error {
  color: #b91c1c;
}

.issue-list .warning {
  color: #b45309;
}

.section-label {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text-muted);
  margin: 16px 0 8px;
}

.edge-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.edge-table th,
.edge-table td {
  padding: 4px 6px;
  text-align: left;
  border-bottom: 1px solid var(--border);
}

.edge-table th {
  font-weight: 600;
  color: var(--text-muted);
  font-size: 11px;
}

.edge-table tfoot td {
  font-weight: 600;
}

.edge-table tr.highlight td {
  color: #b91c1c;
  font-weight: 600;
}
</style>
