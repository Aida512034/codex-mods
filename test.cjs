const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {spawnSync}=require('node:child_process')
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'judy-'))
const root=process.env.TEST_PLUGINS || __dirname
const patch='*** Begin Patch\n*** Update File: a b.txt\n*** Move to: 中文.txt\n*** End Patch'
function call(event,sid='a',cmd=patch,extra={},plugin='edit-guard'){
  const base=path.join(root,plugin,process.env.TEST_PLUGINS?'1.1.0':'')
  const hook=require(path.join(base,'hooks/hooks.json')).hooks[event]?.[0].hooks[0]
  const show=event==='show'
  const args=show?[path.join(base,'hook.cjs'),'show']:['-e',hook.command.split('"')[1]]
  const r=spawnSync(process.execPath,args,{encoding:'utf8',env:{...process.env,PLUGIN_ROOT:base,CODEX_HOME:tmp,CODEX_THREAD_ID:sid},
    input:JSON.stringify({hook_event_name:event,session_id:sid,cwd:tmp,turn_id:'t',tool_name:'apply_patch',tool_input:{command:cmd},...extra})})
  assert.equal(r.status,0,r.stderr)
  return show?r.stdout:r.stdout?JSON.parse(r.stdout):null
}
try {
  const pre='PreToolUse',post='PostToolUse'
  assert.equal(call(pre),null)
  call(post,'a',patch,{tool_response:{success:false}})
  assert.equal(call(pre,'b'),null)
  call(post)
  assert.equal(call(pre),null)
  const blocked=call(pre,'b')
  assert.equal(blocked.hookSpecificOutput.permissionDecision,'deny')
  assert.match(blocked.systemMessage,/中文.txt/)
  const approve=b=>call('UserPromptSubmit','b',patch,{prompt:b.systemMessage.match(/確認修改 [a-f0-9]{8}/)[0]})
  approve(blocked)
  assert.equal(call(pre,'b'),null)
  approve(call(pre,'b'))
  assert.ok(call(pre,'b','*** Delete File: a b.txt'))
  const ledger=path.join(tmp,'judy-mods/edit-guard/recent.json')
  fs.writeFileSync(ledger,JSON.stringify(require(ledger).map(r=>({...r,time:0}))))
  assert.equal(call(pre,'b'),null)
  const usage=(ev,extra)=>call(ev,'a',patch,extra,'usage-band')
  usage(post)
  usage('Stop')
  assert.match(usage('show'),/—/)
  const transcript_path=path.join(tmp,'log')
  fs.writeFileSync(transcript_path,JSON.stringify({type:'event_msg',payload:{type:'token_count',info:{model_context_window:100,last_token_usage:{total_tokens:87}},rate_limits:{primary:{window_minutes:300,used_percent:10}}}}))
  const banner=usage('Stop',{transcript_path,turn_id:'second'}).systemMessage
  assert.match(banner,/87% 餘 13%.*10% 餘 90%.*compact/s)
  assert.equal(usage('Stop',{transcript_path,turn_id:'second'}),null)
  assert.match(usage('Stop',{transcript_path,turn_id:'third'}).systemMessage,/\/model/)
  assert.match(usage('show'),/中文.txt/)
  console.log('PASS: conflict, failed patch, rename, one-use consent, scope, expiry, missing data, usage and alerts')
} finally {fs.rmSync(tmp,{recursive:true,force:true})}
