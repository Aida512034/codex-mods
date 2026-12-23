const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {spawnSync}=require('node:child_process')
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'judy-'))
const root=process.env.TEST_PLUGINS || __dirname
const patch='*** Begin Patch\n*** Update File: a b.txt\n*** Move to: 中文.txt\n*** End Patch'
function call(event,sid='a',cmd=patch,extra={},plugin='edit-guard'){
  const base=path.join(root,plugin,process.env.TEST_PLUGINS?require('./'+plugin+'/.codex-plugin/plugin.json').version:'')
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
  assert.match(banner,/compact/)
  assert.match(usage('show'),/87% 餘 13%.*10% 餘 90%/s)
  assert.equal(usage('Stop',{transcript_path,turn_id:'second'}),null)
  assert.equal(usage('Stop',{transcript_path,turn_id:'third'}),null)
  const base=path.join(root,'usage-band',process.env.TEST_PLUGINS?'1.2.0':'')
  const mcp=require(path.join(base,'.mcp.json')).mcpServers['judy-usage']
  const snapshot={thread:{model:{display_name:'GPT-6.3-Astra',reasoning_level:'low'},
    workspace:{cwd:'/mnt/c/Users/Aida/Desktop/project/internal-portal'},agent:{state:'ready'},
    usage:{context:{context_window_size:258000,used_percentage:68}}},
    account:{rate_limits:[{limit_id:'codex',primary_limit:{window_minutes:300,used_percent:70},
      secondary_limit:{window_minutes:10080,used_percent:87}}]}}
  const read=(uri,state)=>({method:'resources/read',params:{uri,_meta:{'com.openai/codex-statusline-state':state}}})
  const uri='ui://judy-usage/footer'
  const requests=[{method:'initialize'},{method:'tools/list'},{method:'resources/list'},
    read(uri,snapshot),read('ui://judy-usage/compact',snapshot),read(uri,{}),read('ui://other',{}),
    read(uri,{thread:{model:{display_name:'Other'}}})]
  const input=requests.map((r,id)=>JSON.stringify({jsonrpc:'2.0',id,...r})).join('\n')+'\n'
  const child=spawnSync(mcp.command,mcp.args,{input,encoding:'utf8',cwd:path.resolve(base,mcp.cwd),timeout:5000})
  assert.equal(child.status,0,child.stderr)
  const output=child.stdout.trim().split('\n').map(line=>JSON.parse(line))
  assert.equal(output.length,requests.length)
  const tools=output[1].result.tools
  assert.equal(tools.length,2)
  for(const [i,t] of tools.entries()){
    const ad=t._meta['openai/ui'].entrypoints
    assert.deepEqual(ad,[{type:'statusline',resourceUri:output[2].result.resources[i].uri}])
    const contents=output[3+i].result.contents
    assert.equal(contents.length,1)
    assert.equal(contents[0].uri,ad[0].resourceUri)
    assert.equal(contents[0].mimeType,'application/json')
  }
  const tree=i=>JSON.parse(output[i].result.contents[0].text)
  const plain=t=>typeof t==='string'?t:t.children.map(plain).join('')
  assert.match(plain(tree(3)),/GPT-6.3-Astra low.*用68% 餘32%.*用70% 餘30%.*用87% 餘13%.*internal-portal/)
  assert.ok(!plain(tree(3)).includes('/mnt/'))
  assert.match(plain(tree(4)),/CTX.*餘32%.*餘30%.*餘13%/)
  assert.ok(!plain(tree(4)).includes('internal-portal'))
  assert.match(plain(tree(5)),/—/)
  assert.equal(output[6].error.code,-32602)
  assert.ok(!plain(tree(7)).includes('Astra'))
  const {render}=require(path.join(base,'statusline.cjs'))
  snapshot.account.rate_limits[0].primary_limit.resets_at=4600
  snapshot.account.rate_limits[0].secondary_limit.used_percent=104
  const preview=render(snapshot,false,1000)
  assert.match(plain(preview),/1時0分.*用100% 餘0%/)
  assert.match(JSON.stringify(preview),/"red"/)
  console.log('PASS: native usage-band MCP, both layouts, thread changes, reset, overflow and missing data')
  assert.match(usage('show'),/中文.txt/)
  console.log('PASS: conflict, failed patch, rename, one-use consent, scope, expiry, missing data, usage and alerts')
} finally {fs.rmSync(tmp,{recursive:true,force:true})}
