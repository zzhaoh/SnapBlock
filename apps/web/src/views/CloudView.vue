<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import QRCode from 'qrcode'
import { DEFAULT_MEASUREMENTS, type Project } from '@snapblock/core'
import { getPlatform } from '@snapblock/platform'
import { useProjectStore } from '@/stores/project'
import { generate } from '@/lib/pattern-engine'
import { cloudRequest as api, session, projectBase, rememberProjectBase, forgetProjectBase,
  type Catalog, type CloudProject, type CloudSession,
  type CloudUser, type Job, type Order, type Page, type Plan, type Spec } from '@/services/cloud'

const store = useProjectStore()
const router = useRouter()
const user = ref<CloudUser | null>(null)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const phone = ref('')
const code = ref('')
const catalog = ref<Catalog | null>(null)
const projects = ref<CloudProject[]>([])
const assets = ref<{ id: string; size: number; created_at: string }[]>([])
const jobs = ref<Job[]>([])
const orders = ref<Order[]>([])
const plans = ref<Plan[]>([])
const active = ref<Job | null>(null)
const specText = ref('')
const approved = ref(false)
const consent = ref(false)
const name = ref('图片试样初版')
const brief = ref('')
const measurements = ref({ ...(store.currentProject?.measurements ?? DEFAULT_MEASUREMENTS) })
const fabricId = ref('nylon-spandex-75')
const image = ref<File | null>(null)
const uploadedAsset = ref<string | null>(null)
const submitKey = ref(crypto.randomUUID())
const paymentChannel = ref('wechat')
const qr = ref('')
const paymentOrder = ref<string | null>(null)
const orderKeys = new Map<string, string>()
const desktop = getPlatform().env === 'desktop'
let timer: ReturnType<typeof setTimeout> | undefined
let stopped = false
const statusNames: Record<string, string> = { queued: '排队中', running: '生成中', awaiting_confirmation: '等待确认',
  succeeded: '已完成', failed: '失败', cancelled: '已取消', pending: '待支付', paid: '已支付', refunding: '退款中', refunded: '已退款' }
// localPattern validates and renders server JSON locally, including unconfirmed edits.
const localPattern = computed(() => {
  if (!active.value || !specText.value) return { result: null, error: '' }
  try { return { result: generate(JSON.parse(specText.value) as Spec), error: '' } }
  catch (e) { return { result: null, error: e instanceof Error ? e.message : '裁片数据无法检查' } }
})
const geometryFeedback = computed(() => localPattern.value.error ||
  (localPattern.value.result && !localPattern.value.result.valid ? `几何或配缝检查未通过：${JSON.stringify(localPattern.value.result.reports)}` : ''))
const preview = computed(() => {
  const svg = localPattern.value.result?.previewSvg ?? active.value?.result?.previewSvg
  return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : ''
})

/** 串行执行界面操作，并统一显示错误与忙碌状态。 */
async function perform(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true; error.value = ''; notice.value = ''
  try { await fn() } catch (e) { error.value = e instanceof Error ? e.message : '操作失败' }
  finally { busy.value = false }
}
/** 切换账号时清除所有私人数据和未提交的输入。 */
function clearAccountState() {
  active.value = null; projects.value = []; assets.value = []; jobs.value = []; orders.value = []; plans.value = []
  qr.value = ''; paymentOrder.value = null; orderKeys.clear()
  image.value = null; uploadedAsset.value = null; submitKey.value = crypto.randomUUID()
  specText.value = ''; approved.value = false; consent.value = false; code.value = ''
  name.value = '图片试样初版'; brief.value = ''; measurements.value = { ...DEFAULT_MEASUREMENTS }
}
/** 读取当前账号的云资源，并同步选中任务的进度。 */
async function refresh() {
  const s = await session()
  if (user.value?.id !== s.user?.id) clearAccountState()
  user.value = s.user
  if (!s.user) return
  const [p, j, o, pl, a] = await Promise.all([
    api<Page<CloudProject>>('projects/'), api<Page<Job>>('jobs/'), api<Page<Order>>('orders/'), api<Page<Plan>>('plans/'),
    api<Page<(typeof assets.value)[number]>>('assets/'),
  ])
  projects.value = p.results; jobs.value = j.results; orders.value = o.results; plans.value = pl.results
  assets.value = a.results
  if (!catalog.value) catalog.value = await api<Catalog>('catalog/')
  if (active.value) {
    active.value = await api<Job>(`jobs/${active.value.id}/`)
    if (!specText.value && active.value.specification) specText.value = JSON.stringify(active.value.specification, null, 2)
  }
  const paid = orders.value.find(o => o.id === paymentOrder.value && o.status !== 'pending')
  if (paid) { qr.value = ''; notice.value = `订单${statusNames[paid.status] ?? paid.status}` }
}
/** 仅在有活跃任务或付款等待时轮询云端状态。 */
async function poll() {
  if (stopped) return
  if (!busy.value && user.value && (jobs.value.some(j => ['queued', 'running'].includes(j.status)) || qr.value)) {
    await perform(refresh)
  }
  timer = setTimeout(poll, 3000)
}
onMounted(async () => {
  if (!desktop) { await perform(refresh); void poll() }
})
onUnmounted(() => { stopped = true; clearTimeout(timer) })
/** 请求向当前手机号发送一次登录验证码。 */
async function sendCode() {
  await api('auth/sms/', 'POST', { phone: phone.value }); notice.value = '验证码已发送，3 分钟内有效，60 秒后可重新发送'
}
/** 通过验证码建立会话并加载云工作台。 */
async function signIn() {
  const s = await api<CloudSession>('auth/login/', 'POST', { phone: phone.value, code: code.value })
  user.value = s.user; code.value = ''; await refresh()
}
/** 结束会话并清除页面中的账户数据。 */
async function signOut() {
  await api('auth/logout/', 'POST'); await session()
  user.value = null; phone.value = ''; clearAccountState()
}
/** 选择新的参考图，同时重置上传状态和请求幂等键。 */
function chooseImage(event: Event) {
  image.value = (event.target as HTMLInputElement).files?.[0] ?? null
  uploadedAsset.value = null; submitKey.value = crypto.randomUUID()
}
/** 上传获授权的参考图，并提交具备幂等保护的 AI 打版任务。 */
async function submit() {
  if (!image.value || !consent.value) throw new Error('请选择图片，并确认授权与试样用途')
  if (!uploadedAsset.value) {
    const form = new FormData(); form.append('file', image.value); form.append('consent', 'true')
    uploadedAsset.value = (await api<{ id: string }>('assets/', 'POST', form)).id
  }
  const job = await api<Job>('jobs/', 'POST', { asset_id: uploadedAsset.value, client_key: submitKey.value,
    name: name.value, brief: brief.value, measurements: measurements.value, fabricId: fabricId.value, consent: true })
  active.value = job; specText.value = ''; approved.value = false
  submitKey.value = crypto.randomUUID(); await refresh()
}
/** 读取任务详情并载入可在本地检查的打版 JSON。 */
async function selectJob(job: Job) {
  active.value = await api<Job>(`jobs/${job.id}/`)
  specText.value = active.value.specification ? JSON.stringify(active.value.specification, null, 2) : ''
  approved.value = false
}
/** 重新验证当前 JSON 的几何，并将用户确认的原始方案提交给后端保存。 */
async function confirmJob() {
  if (!approved.value || !active.value) throw new Error('请先核对尺寸、面料、款式与推断事项')
  const spec = JSON.parse(specText.value) as Spec
  const checked = generate(spec)
  if (!checked.valid) throw new Error('裁片尚未通过本地几何或配缝检查，请修改数据或让 AI 修正')
  active.value = await api<Job>(`jobs/${active.value.id}/confirm/`, 'POST', spec)
  await refresh()
}
// reviseJob sends bounded client findings over HTTP for another budgeted AI attempt.
async function reviseJob() {
  if (!active.value || !geometryFeedback.value) return
  active.value = await api<Job>(`jobs/${active.value.id}/revise/`, 'POST', { feedback: geometryFeedback.value.slice(0, 6000) })
  specText.value = ''; approved.value = false; await refresh()
}
/** 取消未完成的任务，让后端释放预占额度。 */
async function cancelJob() {
  if (!active.value) return
  active.value = await api<Job>(`jobs/${active.value.id}/cancel/`, 'POST', {})
  await refresh()
}
/** 确认删除参考图后刷新资源列表及当前任务状态。 */
async function deleteImage(assetId = active.value?.asset_id) {
  if (!assetId || !window.confirm('删除此参考图？未完成任务会取消，生成日志中的图片相关数据将异步清理。已保存项目需单独删除。')) return
  await api(`assets/${assetId}/`, 'DELETE')
  if (uploadedAsset.value === assetId) { uploadedAsset.value = null; image.value = null }
  if (active.value?.asset_id === assetId) active.value = null
  await refresh(); notice.value = '图片已禁止访问，后台将清理相关私有文件'
}
/** 将云端打版 JSON 在客户端转换为可编辑项目，并记录云版本。 */
async function openProject(projectId: string) {
  const p = await api<CloudProject>(`projects/${projectId}/`)
  if (!p.document) throw new Error('云端项目缺少文档')
  if (store.projects.some(local => local.id === p.id) && !window.confirm('云端版本将替换本地同名编号的项目，是否继续？')) return
  const document = 'protocolVersion' in p.document ? generate(p.document).project : p.document
  store.importProject(JSON.stringify(document))
  rememberProjectBase(user.value!.id, p.id, p)
  await router.push(`/project/${p.id}`)
}
/** 按已知版本保存本地项目，防止覆盖其他客户端的修改。 */
async function saveCurrent() {
  if (!store.currentProject || !user.value) throw new Error('当前没有本地项目或尚未登录')
  const document = JSON.parse(store.exportCurrentProject()) as Project
  const base = projectBase(user.value.id, document.id)
  if (!base && projects.value.some(p => p.id === document.id)) {
    throw new Error('此页面没有已加载的版本基线，请重新打开云端项目，或上传为云端副本以保留本地修改')
  }
  const result = base
    ? await api<CloudProject>(`projects/${base.id}/`, 'PUT', { document, expected_revision: base.revision })
    : await api<CloudProject>('projects/', 'POST', { document })
  rememberProjectBase(user.value.id, document.id, result)
  await refresh(); notice.value = `已保存云端项目：${result.name} · v${result.revision}`
}
/** 将当前文档上传为新的云端副本，保留原项目的版本。 */
async function saveCopy() {
  if (!store.currentProject) throw new Error('当前没有本地项目')
  await api('projects/', 'POST', { document: JSON.parse(store.exportCurrentProject()) })
  await refresh(); notice.value = '已保存云端副本'
}
/** 删除用户确认的云项目并清除本地版本基线。 */
async function deleteProject(project: CloudProject) {
  if (!window.confirm(`删除云端项目“${project.name}”及历史版本？本地副本不受影响。`)) return
  await api(`projects/${project.id}/`, 'DELETE'); forgetProjectBase(project.id); await refresh()
}
/** 创建或复用套餐支付订单，并显示支付二维码。 */
async function buy(plan: Plan) {
  const productKey = `${plan.id}:${paymentChannel.value}`
  const key = orderKeys.get(productKey) ?? crypto.randomUUID(); orderKeys.set(productKey, key)
  const order = await api<Order>('orders/', 'POST', { plan_id: plan.id, channel: paymentChannel.value, client_key: key })
  paymentOrder.value = order.id
  if (order.status === 'pending' && order.checkout.qr_code) {
    qr.value = await QRCode.toDataURL(order.checkout.qr_code, { width: 240, margin: 2 })
  } else { notice.value = '此订单已支付，请查看套餐有效期'; orderKeys.delete(productKey) }
  await refresh()
}
/** 主动查询支付状态并刷新当前订单及权益。 */
async function checkPayment() {
  if (paymentOrder.value) await api(`orders/${paymentOrder.value}/reconcile/`, 'POST', {})
  await refresh()
}
</script>

<template>
  <main class="cloud-page">
    <div class="page-title"><div><h1>AI 打版与云端工作台</h1><p>本地编辑始终可用。云端生成的是可编辑试样初版，量产前需要专业审核。</p></div>
      <button :disabled="busy || desktop" @click="perform(refresh)">刷新</button></div>
    <p v-if="desktop" class="message">桌面端云账户尚未启用，请在浏览器中使用本页；本地打版不受影响。</p>
    <p v-if="error" role="alert" class="message error">{{ error }}</p>
    <p v-if="notice" role="status" class="message">{{ notice }}</p>
    <form v-if="!user && !desktop" class="card login" @submit.prevent="perform(signIn)">
      <h2>手机号登录 / 注册</h2>
      <label>手机号<input v-model="phone" type="tel" autocomplete="tel" pattern="1[3-9][0-9]{9}" required /></label>
      <label>验证码<input v-model="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" required /></label>
      <div class="actions"><button type="button" :disabled="busy" @click="perform(sendCode)">发送验证码</button><button :disabled="busy">登录</button></div>
      <p>首次验证后自动注册。短信和云服务未配置时将显示明确错误。</p>
    </form>
    <template v-if="user">
      <section class="account card"><span>{{ user.phone }}</span><strong>可用 {{ user.entitlements.credits }} 次 · 预占 {{ user.entitlements.reserved }} 次</strong>
        <span>云项目上限 {{ user.entitlements.project_limit }} 个</span><button :disabled="busy" @click="perform(signOut)">退出登录</button></section>
      <div class="workspace">
        <section class="card">
          <h2>根据参考图生成试样</h2>
          <form @submit.prevent="perform(submit)">
            <label>项目名称<input v-model="name" maxlength="120" required /></label>
            <label>参考图<input type="file" accept="image/jpeg,image/png,image/webp" @change="chooseImage" /></label>
            <p>JPEG / PNG / WebP，最大 6MB。按参考款式生成可编辑裁片，无需选择固定版型；复杂结构需要补充尺寸和工艺说明。</p>
            <label>款式与工艺说明（选填）<textarea v-model="brief" rows="4" maxlength="4000" placeholder="描述背面、内里、开合方式、松量、抽褶和参考图看不到的细节；可补充下胸围、躯干长度等尺寸（cm）。" /></label>
            <label>面料<select v-model="fabricId"><option v-for="f in catalog?.fabrics" :key="f.id" :value="f.id">{{ f.name }}</option></select></label>
            <div class="measurements"><label v-for="f in catalog?.measurements" :key="f.key">{{ f.label }}（cm）
              <input v-model.number="measurements[f.key]" type="number" :min="f.min" :max="f.max" :step="f.step" required /></label></div>
            <label class="check"><input v-model="consent" type="checkbox" />我有图片使用权，同意将图片交给模型服务处理；已核对尺寸和面料，知晓结果需试样验证。</label>
            <button :disabled="busy || !consent || !image">提交生成（预占 1 次，成功后结算）</button>
          </form>
          <details><summary>参考图管理（最近 30 张）</summary>
            <div v-for="asset in assets" :key="asset.id" class="list-row">
              <span>{{ asset.id.slice(0, 8) }} · {{ Math.ceil(asset.size / 1024) }} KB</span>
              <button :disabled="busy" @click="perform(() => deleteImage(asset.id))">删除</button>
            </div><p v-if="!assets.length">暂无参考图</p>
          </details>
        </section>
        <section class="card">
          <h2>生成任务 <small>最近 30 条</small></h2>
          <div class="job-list"><button v-for="job in jobs" :key="job.id" :disabled="busy" :class="{ selected: active?.id === job.id }" @click="perform(() => selectJob(job))">
            {{ job.id.slice(0, 8) }} · {{ statusNames[job.status] ?? job.status }}</button><p v-if="!jobs.length">尚无生成任务</p></div>
          <template v-if="active">
            <h3>{{ statusNames[active.status] ?? active.status }}</h3><p v-if="active.error" class="error">{{ active.error }}</p>
            <p>{{ active.draft?.summary }}</p>
            <ul><li v-for="item in active.draft?.assumptions" :key="item">{{ item }}</li></ul>
            <img v-if="preview" class="preview" :src="preview" alt="生成裁片预览" />
            <p v-if="preview">本地根据裁片数据绘制的预览，修改数据会重新检查。请核对结构并制作试样。</p>
            <p v-if="geometryFeedback" role="alert" class="error">{{ geometryFeedback.slice(0, 1500) }}</p>
            <p v-for="warning in localPattern.result?.metadata.warnings" :key="warning">{{ warning }}</p>
            <template v-if="active.status === 'awaiting_confirmation'">
              <details><summary>高级：查看或修改裁片数据（单位 cm）</summary><label>裁片与工艺数据<textarea v-model="specText" rows="16" spellcheck="false" /></label></details>
              <label class="check"><input v-model="approved" type="checkbox" />我已确认款式、尺寸、面料及上述推断事项</label>
              <button v-if="geometryFeedback" :disabled="busy" @click="perform(reviseJob)">让 AI 根据检查结果修正</button>
              <button :disabled="busy || !approved || !localPattern.result?.valid" @click="perform(confirmJob)">确认并保存打版结果</button>
            </template>
            <p v-for="warning in active.result?.metadata?.warnings" :key="warning">{{ warning }}</p>
            <div class="actions"><button v-if="active.project" :disabled="busy" @click="perform(() => openProject(active!.project!))">在编辑器中打开</button>
              <button v-if="['queued', 'running', 'awaiting_confirmation'].includes(active.status)" :disabled="busy" @click="perform(cancelJob)">取消并释放额度</button>
              <button :disabled="busy" @click="perform(deleteImage)">删除参考图</button></div>
          </template>
        </section>
      </div>
      <section class="card">
        <h2>云端项目 <small>最近 30 条</small></h2>
        <div class="actions"><button :disabled="busy" @click="perform(saveCurrent)">保存当前项目到云端</button><button :disabled="busy" @click="perform(saveCopy)">上传为云端副本</button></div>
        <div v-for="p in projects" :key="p.id" class="list-row"><span>{{ p.name }} · v{{ p.revision }}</span><div class="actions">
          <button :disabled="busy" @click="perform(() => openProject(p.id))">打开</button><button :disabled="busy" @click="perform(() => deleteProject(p))">删除</button></div></div>
      </section>
      <section class="card">
        <h2>套餐与订单</h2><p>手动续费，不自动扣款；再次购买的有效期接续现有套餐，额度在对应周期生效。</p>
        <label>支付方式<select v-model="paymentChannel"><option value="wechat">微信支付</option><option value="alipay">支付宝</option></select></label>
        <div class="plans"><article v-for="plan in plans" :key="plan.id"><h3>{{ plan.name }}</h3><p>¥{{ (plan.price_fen / 100).toFixed(2) }} / {{ plan.duration_days }} 天</p>
          <p>{{ plan.credits }} 次 AI · {{ plan.project_limit }} 个云项目</p><button :disabled="busy" @click="perform(() => buy(plan))">购买套餐</button></article><p v-if="!plans.length">暂无已上架套餐，请联系运营人员。</p></div>
        <div v-if="qr" class="payment"><img :src="qr" alt="订单支付二维码" /><p>请使用所选支付应用扫码，权益以服务端确认收款为准。</p><button :disabled="busy" @click="perform(checkPayment)">我已支付，查询结果</button></div>
        <div v-for="order in orders" :key="order.id" class="list-row"><span>{{ order.snapshot.name }} · ¥{{ (order.price_fen / 100).toFixed(2) }}</span><span>{{ statusNames[order.status] ?? order.status }}</span></div>
      </section>
    </template>
  </main>
</template>

<style scoped>
.cloud-page { overflow: auto; padding: 28px; gap: 20px; }
h1 { font-size: 24px; margin: 0 0 8px; } h2 { font-size: 18px; margin: 0 0 18px; } h3 { font-size: 15px; }
p, small { color: var(--text-muted); font-size: 13px; line-height: 1.7; } small { font-weight: normal; }
.page-title, .account, .list-row { display: flex; align-items: center; justify-content: space-between; gap: 18px; }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 24px; }
.login { max-width: 500px; } .workspace { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
label { display: grid; gap: 6px; margin-bottom: 14px; font-size: 13px; }
input:not([type=checkbox]), select, textarea { box-sizing: border-box; width: 100%; padding: 9px; border: 1px solid var(--border); border-radius: 6px; background: var(--bg); color: var(--text); }
textarea { font-family: monospace; resize: vertical; } .measurements { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.check { display: flex; align-items: flex-start; line-height: 1.7; } .check input { margin-top: 5px; }
button { border: 1px solid var(--border); background: var(--surface); color: var(--accent); border-radius: 6px; padding: 9px 13px; cursor: pointer; }
button:disabled { opacity: .5; cursor: default; } button.selected { background: var(--accent-light); }
.actions, .job-list, .plans { display: flex; gap: 10px; flex-wrap: wrap; } .job-list { max-height: 150px; overflow: auto; }
.list-row { border-bottom: 1px solid var(--border); padding: 12px 0; font-size: 14px; }
.message { padding: 12px 16px; background: var(--accent-light); border-radius: 8px; } .error { color: #b64040; }
.preview { width: 100%; max-height: 320px; background: white; border-radius: 8px; margin: 12px 0; }
.plans article { padding: 18px; border: 1px solid var(--border); border-radius: 8px; min-width: 180px; } .payment { margin-top: 20px; }
@media (max-width: 900px) { .workspace { grid-template-columns: 1fr; } .account, .page-title { flex-wrap: wrap; } .cloud-page { padding: 14px; } }
</style>
