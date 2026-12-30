// Mock browser + API flow: verifies wiring and conflict behavior, not SQL permissions.
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict'), path=require('node:path');
const root=path.join(__dirname,'..'), html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],elem()]));
function elem(){const classes=new Set();return {hidden:false,value:'',textContent:'',innerHTML:'',disabled:false,classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c),toggle:(c,v)=>v?classes.add(c):classes.delete(c)},addEventListener(){},replaceChildren(){this.innerHTML='';this.textContent=''},focus(){}};}
nodes.get('workspace').hidden=true;
const rows=new Map(), callbacks=[];
let caller=null,googleAvailable=false,oauthError=null,oauthRequests=[];
function query(){let op='select',id,base,body;return {
select(){return this},eq(k,v){if(k==='user_id')id=v;else if(k==='revision')base=v;return this},
insert(v){op='insert';body=v;id=v.user_id;return this},update(v){op='update';body=v;return this},
maybeSingle(){if(id!==caller)return Promise.resolve({data:null,error:null});
if(op==='insert'){if(rows.has(id))return Promise.resolve({error:{code:'23505'}});rows.set(id,{payload:structuredClone(body.payload),revision:1});}
if(op==='update'){const row=rows.get(id);if(!row||row.revision!==base)return Promise.resolve({data:null,error:null});rows.set(id,{payload:structuredClone(body.payload),revision:row.revision+1});}
return Promise.resolve({data:structuredClone(rows.get(id)||null),error:null});},
single(){return this.maybeSingle()}
};}
const fake={from:()=>query(),rpc:async name=>({data:name==='notflow_admin_role'?'member':name==='notflow_is_enabled',error:null}),auth:{onAuthStateChange:fn=>callbacks.push(fn),signOut:async()=>({error:null}),signInWithOAuth:async opts=>{oauthRequests.push(opts);return {error:oauthError}}}};
const doc={getElementById:id=>nodes.get(id)||elem(),addEventListener(){},querySelectorAll:()=>[],visibilityState:'visible'};
const context=vm.createContext({console,document:doc,window:{NOTFLOW_CONFIG:{supabaseUrl:'https://abc.supabase.co',supabasePublishableKey:'sb_publishable_TEST_1234567890'},supabase:{createClient:()=>fake},addEventListener(){}},URL,location:{href:'https://example.github.io/notflow/'},Blob,Date,Intl,Math,JSON,structuredClone,setTimeout,clearTimeout,setInterval:()=>0,confirm:()=>false,fetch:async()=>({ok:true,json:async()=>({external:{google:googleAvailable}})})});
for(const file of ['app.js','cloud.js'])vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),context,{filename:file});
(async()=>{
assert.equal(callbacks.length,1);
await vm.runInContext('loadGoogleAvailability()',context);
assert.equal(nodes.get('googleAuth').hidden,true);
await vm.runInContext('googleSignIn()',context);
assert.equal(oauthRequests.length,0);
googleAvailable=true;
await vm.runInContext('loadGoogleAvailability()',context);
assert.equal(nodes.get('googleAuth').hidden,false);
for(const mode of ['forgot','reset','signup','login']){
  vm.runInContext('authUI('+JSON.stringify(mode)+')',context);
  assert.equal(nodes.get('googleAuth').hidden,mode==='forgot'||mode==='reset');
}
oauthError=new Error('Mock failure');
await vm.runInContext('googleSignIn()',context);
assert.equal(oauthRequests.length,1);
assert.equal(oauthRequests[0].provider,'google');
assert.equal(oauthRequests[0].options.redirectTo,'https://example.github.io/notflow/');
assert.equal(oauthRequests[0].options.queryParams.prompt,'select_account');
assert.equal(oauthRequests[0].options.scopes,undefined);
assert.equal(nodes.get('googleSignIn').disabled,false);
assert.match(nodes.get('authMessage').textContent,/Chưa kết nối/);
oauthError=null;
await vm.runInContext('googleSignIn()',context);
assert.equal(nodes.get('googleSignIn').disabled,true);
await vm.runInContext('googleSignIn()',context);
assert.equal(oauthRequests.length,2);
vm.runInContext('googleBusy=false;updateGoogleUI()',context);
console.log('PASS: Google provider gating, login/signup visibility, OAuth routing and error retry (mock API).');
caller='a';await vm.runInContext("openAccount({id:'a',email:'a@example.test'})",context);
assert.equal(nodes.get('workspace').hidden,false);
assert.equal(rows.get('a').revision,1);
vm.runInContext("state.name='A';cloudPersist();clearTimeout(retryTimer);",context);
await vm.runInContext("flushChanges()",context);
assert.equal(rows.get('a').payload.name,'A');assert.equal(rows.get('a').revision,2);
rows.set('a',{payload:{...rows.get('a').payload,name:'Other device'},revision:3});
vm.runInContext("state.name='Local edit';cloudPersist();clearTimeout(retryTimer);",context);
await vm.runInContext("flushChanges()",context);
assert.equal(vm.runInContext('conflict',context),true);assert.equal(rows.get('a').payload.name,'Other device');
await vm.runInContext("pullChanges(true)",context);
assert.equal(vm.runInContext('state.name',context),'Other device');
await vm.runInContext("leaveAccount()",context);
assert.equal(nodes.get('workspace').hidden,true);
assert.equal(nodes.get('app').innerHTML,'');
caller='b';await vm.runInContext("openAccount({id:'b',email:'b@example.test'})",context);
assert.equal(vm.runInContext('state.name',context),'Bạn');
assert.equal(rows.get('b').revision,1);
console.log('PASS: first login, save, conflict, reload, logout cleanup, new account workspace (mock API).');
})().catch(e=>{console.error(e);process.exitCode=1;});
