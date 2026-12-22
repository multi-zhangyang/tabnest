import { test, after } from "node:test"
import assert from "node:assert/strict"
import { createServer } from "vite"
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" })
after(() => server.close())
const recovery = await server.ssrLoadModule("/src/lib/recovery-file.ts")
const theme = await server.ssrLoadModule("/src/lib/theme-storage.ts")
const client = await server.ssrLoadModule('/src/lib/compute-client.ts')
test("recovery preserves unknown documents while importing only validated sections", async () => {
  const values = { 'tabnest:settings': { schemaVersion: 999, data: {} }, 'tabnest:clicks': { schemaVersion: 1, revision: 3, data: { 'https://valid.test/': 45 } } }
  const tree = [{ id:'0', title:'', children:[{ id:'1', title:'书签栏', children:[{id:'2',title:'例子',url:'https://valid.test/'}] }] }]
  const file = { format:'tabnest-recovery', version:1, exportedAt:new Date().toISOString(), sections:{ bookmarks:{status:'ok',raw:tree},local:{status:'ok',raw:values},theme:{status:'ok',raw:'light'} } }
  const result = recovery.parseRecoveryFile(file)
  assert.equal(result.data.groups[0].items[0].title,'例子')
  assert.equal(result.preferences.settings,undefined)
  assert.equal(result.preferences.clicks['https://valid.test/'],45)
  assert.deepEqual(result.failures,['设置'])
  assert.equal(file.sections.local.raw['tabnest:settings'].schemaVersion,999)
})
test("theme reads fail safely and failed writes preserve storage", () => {
  globalThis.localStorage = { getItem(){throw Error('blocked')},setItem(){throw Error('quota')} }
  assert.equal(theme.readTheme(),'light')
  assert.throws(() => theme.saveTheme('light'),/主题保存失败/)
})
test('compute protocol rejects mismatched identities and ignores canceled late results',async()=>{
 const originalWorker=globalThis.Worker,originalTimeout=globalThis.setTimeout
 const workers=[]
 globalThis.Worker=class {
  messages=[]
  constructor(){workers.push(this)}
  postMessage(message){this.messages.push(message)}
  terminate(){this.terminated=true}
  reply(request,changes={}){this.onmessage({data:{...request,value:'accepted',...changes}})}
 }
 globalThis.setTimeout=(fn,ms,...args)=>originalTimeout(fn,ms===30000?1:ms,...args)
 try{
  const wrong=client.compute('search',{}, {session:1,dataRevision:2,requestRevision:3})
  const worker=workers[0]
  worker.reply(worker.messages[0],{session:99})
  await assert.rejects(wrong,/计算版本不兼容/)
  const abort=new AbortController()
  const canceled=client.compute('search',{}, {session:1,dataRevision:2,requestRevision:4,signal:abort.signal})
  const obsolete=worker.messages.at(-1)
  abort.abort()
  await assert.rejects(canceled,{name:'AbortError'})
  assert.equal(worker.messages.at(-1).task,'cancel')
  worker.reply(obsolete)
  const newest=client.compute('search',{}, {session:1,dataRevision:2,requestRevision:5})
  worker.reply(worker.messages.at(-1))
  assert.equal(await newest,'accepted')
  await new Promise(resolve=>originalTimeout(resolve,10))
  assert.equal(worker.terminated,true)
 }finally{globalThis.Worker=originalWorker;globalThis.setTimeout=originalTimeout}
})
test('emergency export keeps corrupt and unknown raw documents without storage writes',async()=>{
 const values={'tabnest:settings':'{broken','tabnest:clicks':JSON.stringify({schemaVersion:999,revision:1,data:{}}),'theme':'unknown'}
 let writes=0
 globalThis.localStorage={...values,getItem(key){if(key==='tabnest:demo-bookmarks:v2')throw Error('unreadable bookmarks');return values[key]??null},setItem(){writes++}}
 const file=await recovery.createRecoveryFile()
 assert.equal(file.sections.bookmarks.status,'error')
 assert.equal(file.sections.local.raw['tabnest:settings'],'{broken')
 assert.equal(file.sections.local.raw['tabnest:clicks'],values['tabnest:clicks'])
 assert.equal(file.sections.theme.raw,'unknown')
 assert.equal(writes,0)
})
