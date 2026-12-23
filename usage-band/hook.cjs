'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex')
const home = process.env.CODEX_HOME || path.join(require('node:os').homedir(), '.codex')
const dir = path.join(home, 'judy-mods', 'usage-band')
function read(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file,'utf8')) }
  catch(e) { if(e.code === 'ENOENT') return fallback; throw e }
}
function save(file, value) {
  const tmp = file + '.' + randomUUID()
  fs.writeFileSync(tmp, JSON.stringify(value), {mode:0o600})
  fs.renameSync(tmp, file)
}
function files(e) {
  const patch = e.tool_input.command ?? e.tool_input.patch ?? e.tool_input.input
  const names = [...patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)]
  if (!names.length) throw Error('無法辨識 patch 路徑')
  return [...new Set(names.map(m => {
    const file = path.resolve(e.cwd, m[1].trim())
    let parent = path.dirname(file)
    while(!fs.existsSync(parent) && parent !== path.dirname(parent)) parent = path.dirname(parent)
    const real = path.join(fs.realpathSync.native(parent), path.relative(parent,file))
    return process.platform === 'win32' ? real.toLowerCase() : real
  }))]
}
function failed(r) {
  return r?.success === false || r?.is_error || r?.error || r?.exit_code > 0 ||
    /^(?:failed|error|apply_patch verification failed)/i.test(r?.output ?? r)
}
function main(run) {
  let e
  try {
    e = JSON.parse(fs.readFileSync(0,'utf8'))
    if (!e.session_id) throw Error('缺少 session_id')
    fs.mkdirSync(dir,{recursive:true,mode:0o700})
    const result = run(e, hash(e.session_id))
    if(result) console.log(JSON.stringify(result))
  } catch(err) {
    console.error('usage-band: '+err.message)
    process.exitCode = e?.hook_event_name === 'PreToolUse' ? 2 : 1
  }
}

// Only examine the tail. Never copy messages or tool arguments to the report.
function report(e) {
  let info, limits, time
  if(e.transcript_path && fs.existsSync(e.transcript_path)){
    const fd = fs.openSync(e.transcript_path,'r')
    try {
      const size = fs.fstatSync(fd).size
      const buf = Buffer.alloc(Math.min(size,4194304))
      fs.readSync(fd,buf,0,buf.length,size-buf.length)
      for(const line of buf.toString().split('\n').reverse()){
        if(!line.includes('token_count')) continue
        let row
        try { row=JSON.parse(line) } catch { continue }
        if(row.type!=='event_msg'||row.payload?.type!=='token_count') continue
        info ??= row.payload.info
        if(!limits && (row.payload.rate_limits?.primary || row.payload.rate_limits?.secondary)){
          limits=row.payload.rate_limits
          time=row.timestamp
        }
        if(info && limits) break
      }
    } finally {fs.closeSync(fd)}
  }
  const last=info?.last_token_usage
  const used=info?.model_context_window>0 ? 100*last?.total_tokens/info.model_context_window : NaN
  function bar(n){
    if(!Number.isFinite(n)) return '—'
    const percent=Math.round(Math.max(0,Math.min(n,100)))
    const count=Math.round(percent*.08)
    return '█'.repeat(count)+'░'.repeat(8-count)+' 用 '+percent+'% 餘 '+(100-percent)+'%'+(n>=85?' ⚠':n>=60?' △':'')
  }
  function quota(q,label){
    const mins=q?.window_minutes
    const title=mins===300?'5 小時':mins===10080?'本週':mins?mins+' 分鐘':label
    return title+' '+bar(q?.used_percent)+(q?.resets_at?'（台灣 '+new Date(q.resets_at*1000).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})+' 重置）':'')
  }
  const available=Number.isFinite(used)||Number.isFinite(limits?.primary?.used_percent)||Number.isFinite(limits?.secondary?.used_percent)
  const band=[(e.model||'Codex')+' · /model','上下文估計 '+bar(used),
    quota(limits?.primary,'主要額度'),quota(limits?.secondary,'次要額度'),
    used>=85?'建議 /compact 或使用 $handoff':used>=70?'可使用 $handoff 交接':''].filter(Boolean).join('\n')
  return {used,available,band,summary:band+'\n快取命中 '+(last?.cached_input_tokens??'—')+' tokens'+(time?' · 額度取樣 '+time:'')}
}
if(process.argv[2]==='show'){
  if(!process.env.CODEX_THREAD_ID) throw Error('請在 Codex CLI 對話中執行')
  const state=read(path.join(dir,hash(process.env.CODEX_THREAD_ID)+'.json'),{})
  console.log(state.summary||'尚無上一輪資料，請用 /status')
  console.log(JSON.stringify(state.files||[],null,2))
} else main((e,id)=>{
  const file=path.join(dir,id+'.json')
  const state=read(file,{files:[]})
  if(e.hook_event_name==='PostToolUse'){
    if(e.tool_name==='apply_patch' && !failed(e.tool_response)){
      state.files=[...new Set([...state.files,...files(e)])]
      save(file,state)
    }
    return
  }
  const {used,summary,band,available}=report(e)
  const level=used>=85?2:used>=70?1:0
  const key=e.turn_id||null
  save(file,{...state,summary,level,turn:key})
  if(key && state.turn===key) return
  if(!available) {
    if(!state.summary) return {systemMessage:'usage-band 尚無用量資料。請用 /status 查看額度，/model 選擇模型。'}
    return
  }
  if(process.env.JUDY_BAND_MODE!=='alerts' || level>(state.level||0)) return {systemMessage:band}
})
