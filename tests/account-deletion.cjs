const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.join(__dirname,'..');
const token='a'.repeat(64);
const session={access_token:'test-jwt',user:{id:'test-user'}};
const authClient={auth:{getSession:async()=>({data:{session},error:null}),signOut:async()=>{signouts++}}};
let requests=[],signouts=0;
const window={NOTFLOW_CONFIG:{supabaseUrl:'https://test.supabase.co',supabasePublishableKey:'test-public'},supabase:{createClient:()=>authClient}};
let context=vm.createContext({window,fetch:async(url,options)=>{
 requests.push({url,body:JSON.parse(options.body),headers:options.headers});
 const action=requests.at(-1).body.action;
 return {ok:true,json:async()=>action==='preview'?{code:'ready',email:'test@example.invalid'}:{code:action==='confirm'?'deleted':'sent'}};
}});
vm.runInContext(fs.readFileSync(path.join(root,'delete-api.js'),'utf8'),context);
(async()=>{
 const api=window.NoTFlowDeletion;
 assert.equal((await api.call(authClient,'request',{expectedUserId:'other'})).code,'unauthorized');
 assert.equal(requests.length,0);
 assert.equal((await api.call(authClient,'request',{expectedUserId:'test-user'})).code,'sent');
 assert.equal(JSON.stringify(requests[0].body),'{"action":"request"}');
 assert.equal(requests[0].headers.Authorization,'Bearer test-jwt');
 const nodes=new Map();function element(id){if(!nodes.has(id))nodes.set(id,{textContent:'',hidden:true,disabled:true,checked:false,classList:{add(){},remove(){}}});return nodes.get(id)}
 const history={replaceState(_x,_y,clean){assert.equal(clean,'/notflow/delete-account.html#access_token=mock')}};
 const ctx=vm.createContext({window,URL,location:{href:'https://example.test/notflow/delete-account.html?confirmation='+token+'#access_token=mock'},history,document:{getElementById:element}});
 await vm.runInContext(fs.readFileSync(path.join(root,'delete-account.js'),'utf8'),ctx);
 assert.equal(requests[1].body.action,'preview');assert.equal(requests[1].body.token,token);
 assert.equal(element('deleteDetails').hidden,false);
 await element('deleteConfirm').onclick();
 assert.equal(requests.length,2);
 element('deleteConsent').checked=true;element('deleteConsent').onchange();
 assert.equal(element('deleteConfirm').disabled,false);
 await element('deleteConfirm').onclick();
 assert.equal(requests[2].body.action,'confirm');assert.equal(requests[2].body.confirm,true);
 assert.equal(element('deleteDetails').hidden,true);
 assert.equal(signouts,1);
 console.log('PASS: request is self-only; email link preview; explicit final confirmation; URL cleaning and local sign-out (mock API).');
})().catch(e=>{console.error(e);process.exitCode=1;});
