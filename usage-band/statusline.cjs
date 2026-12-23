'use strict'
// Codex CLI 0.179.0 statusline, UI extensions v1. No filesystem or network access.
const readline = require('node:readline')
const version = require('./.codex-plugin/plugin.json').version
const key = 'com.openai/codex-statusline-state'
const layouts = [
  {name:'usage_band',title:'Usage Band · 完整',uri:'ui://judy-usage/footer'},
  {name:'usage_band_compact',title:'Usage Band · 精簡',uri:'ui://judy-usage/compact'}
]
const tools = layouts.map(({name,title,uri})=>({
  name,title,description:'Codex CLI status line provider. Select in /statusline. No model call needed.',
  inputSchema:{type:'object',properties:{},additionalProperties:false},
  annotations:{readOnlyHint:true,openWorldHint:false},
  _meta:{'openai/ui':{entrypoints:[{type:'statusline',resourceUri:uri}]}}
}))

function text(s,color='primary',weight='normal'){
  return {type:'text',props:{color,weight},children:[s]}
}
function clean(value){
  return typeof value==='string'?value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,52):''
}
function remaining(seconds,now){
  if(!Number.isFinite(seconds)||seconds<=0) return ''
  const mins=Math.ceil((seconds-now)/60)
  if(mins<=0) return '待更新'
  if(mins>=1440) return Math.floor(mins/1440)+'天'+Math.floor(mins%1440/60)+'時'
  if(mins>=60) return Math.floor(mins/60)+'時'+mins%60+'分'
  return mins+'分'
}
function meter(label,value,note,compact){
  if(!Number.isFinite(value)) return text(label+' —','status-metadata')
  const used=Math.max(0,Math.min(100,value))
  const pct=Math.round(used*10)/10
  const color=used>=85?'red':used>=60?'yellow':'green'
  const n=compact?4:8
  const eighths=Math.round(used*n*8/100)
  const whole=Math.floor(eighths/8)
  const partial=' ▏▎▍▌▋▊▉'[eighths%8]
  const bar='█'.repeat(whole)+(partial===' '?'':partial)
  const left=Math.round((100-used)*10)/10
  const detail=compact?'餘'+left+'%':'用'+pct+'% 餘'+left+'%'
  const parts=[label+' ']
  if(bar) parts.push(text(bar,color))
  if(bar.length<n) parts.push(text('░'.repeat(n-bar.length),'status-metadata'))
  parts.push(text(' '+detail,color,'bold'))
  if(note&&!compact) parts.push(text(' '+note,'status-metadata'))
  return {type:'text',props:{preserveWhitespace:true},children:parts}
}
function render(state,compact=false,now=Date.now()/1000){
  const thread=state?.thread||{}
  const model=thread.model||{}
  const name=clean(model.display_name)||clean(model.id)||'Codex'
  const level=clean(model.reasoning_level)
  const ctx=thread.usage?.context||{}
  const used=Number.isFinite(ctx.used_percentage)?ctx.used_percentage:
    Number.isFinite(ctx.used_tokens)&&ctx.context_window_size>0?100*ctx.used_tokens/ctx.context_window_size:null
  const rate=state?.account?.rate_limits
  const quota=Array.isArray(rate)?rate.find(q=>q?.limit_id==='codex'):null
  const windows=[quota?.primary_limit,quota?.secondary_limit]
  function windowAt(i){
    const minutes=i===0?300:10080
    const q=windows.find(x=>x?.window_minutes===minutes)
    if(q) return meter(i===0?'5h':'本週',q.used_percent,remaining(q.resets_at,now),compact)
    const other=windows[i]
    if(other&&![300,10080].includes(other.window_minutes)){
      return meter(other.window_minutes>0?other.window_minutes+'分':i===0?'主額度':'次額度',
        other.used_percent,remaining(other.resets_at,now),compact)
    }
    return meter(i===0?'5h':'本週',null,'',compact)
  }
  const children=[
    {type:'badge',props:{color:'info'},children:[[name,level].filter(Boolean).join(' ')]},
    text('/model','cyan','bold'),
    meter(compact?'CTX':'上下文',used,ctx.context_window_size>0?Math.round(ctx.context_window_size/1000)+'K':'',compact),
    windowAt(0),windowAt(1)
  ]
  if(!compact){
    const cwd=clean(thread.workspace?.cwd?.split?.(/[\\/]/).filter(Boolean).pop())
    if(cwd) children.push(text(cwd,'status-path'))
    const run=clean(thread.agent?.state)
    if(run) children.push(text(run,'status-state'))
  }
  return {type:'row',props:{gap:compact?1:2,rowGap:0,wrap:'wrap'},children}
}

function respond({method,params={}}){
  switch(method){
    case 'initialize': return {protocolVersion:'2025-06-18',capabilities:{tools:{},resources:{}},
      serverInfo:{name:'judy-usage',version}}
    case 'ping': return {}
    case 'tools/list': return {tools}
    case 'tools/call':
      if(!layouts.some(l=>l.name===params.name)) throw Error('Unknown tool')
      return {content:[{type:'text',text:'Use /statusline to select Usage Band, /model to switch models.'}]}
    case 'resources/list': return {resources:layouts.map(({name,uri})=>({name,uri,mimeType:'application/json'}))}
    case 'resources/templates/list': return {resourceTemplates:[]}
    case 'resources/read': {
      const layout=layouts.find(l=>l.uri===params.uri)
      if(!layout) throw Error('Unknown resource')
      const tree=render(params._meta?.[key],layout===layouts[1])
      return {contents:[{uri:layout.uri,mimeType:'application/json',text:JSON.stringify(tree)}]}
    }
    default: return null
  }
}

if(require.main===module){
  readline.createInterface({input:process.stdin,crlfDelay:Infinity}).on('line',line=>{
    let msg
    const send=body=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:msg?.id??null,...body})+'\n')
    try{
      msg=JSON.parse(line)
      if(msg?.id===undefined) return
      const result=respond(msg)
      send(result?{result}:{error:{code:-32601,message:'Method not found'}})
    }catch{
      send({error:{code:msg?-32602:-32700,message:msg?'Invalid parameters':'Parse error'}})
    }
  })
}
module.exports={render,respond}
