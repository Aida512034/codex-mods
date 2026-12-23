'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex')
const home = process.env.CODEX_HOME || path.join(require('node:os').homedir(), '.codex')
const dir = path.join(home, 'judy-mods', 'edit-guard')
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
    console.error('edit-guard: '+err.message)
    process.exitCode = e?.hook_event_name === 'PreToolUse' ? 2 : 1
  }
}

const ttl = 30*60*1000
const clock = new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
main((e,id)=>{
  const now = Date.now()
  const grant = path.join(dir,id+'.grant')
  if(e.hook_event_name === 'UserPromptSubmit'){
    const g = read(grant,null)
    if(!g) return
    if(e.prompt.trim() === '確認修改 '+g.code && now < g.expires){
      save(grant,{...g,turn:e.turn_id})
      return {hookSpecificOutput:{hookEventName:e.hook_event_name,additionalContext:'使用者同意重試剛才受阻的檔案。請先重讀檔案，保留其他工作階段的變更。'}}
    }
    fs.rmSync(grant,{force:true})
    return
  }
  if(e.tool_name !== 'apply_patch') return
  const post = e.hook_event_name === 'PostToolUse'
  if(post && failed(e.tool_response)) return
  const targets = files(e).sort()
  // Serialize ledger updates across CLI processes, including parallel tools.
  const lock = path.join(dir,'lock')
  for(let i=0;;i++){
    try { fs.mkdirSync(lock); break }
    catch(err){
      if(err.code !== 'EEXIST' || i>=100) throw err
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,20)
    }
  }
  try {
    const ledger = path.join(dir,'recent.json')
    const rows = read(ledger,[]).filter(r=>now-r.time < ttl)
    const hits = rows.filter(r=>targets.includes(r.file) && r.id!==id)
    if(post){
      const next = rows.filter(r=>!targets.includes(r.file))
      save(ledger,next.concat(targets.map(file=>({file,id,time:now}))))
      return
    }
    save(ledger,rows)
    if(!hits.length) return
    const fingerprint = hash([targets,hits])
    const g = read(grant,null)
    if(g?.turn && g.turn===e.turn_id && now<g.expires && g.fingerprint===fingerprint){
      fs.rmSync(grant,{force:true})
      return
    }
    const code = randomUUID().slice(0,8)
    save(grant,{code,fingerprint,expires:now+300000})
    const reason = hits.map(r=>'對話 '+r.id.slice(0,6)+' 在台灣時間 '+clock.format(r.time)+' 修改了 '+JSON.stringify(r.file)).join('\n')+
      '\n已攔下。請停止編輯並詢問使用者。若同意請在五分鐘內單獨輸入「確認修改 '+code+'」。請勿改用 shell 繞過。'
    return {systemMessage:reason,hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'deny',permissionDecisionReason:reason}}
  } finally { fs.rmdirSync(lock) }
})
