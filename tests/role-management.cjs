const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.join(__dirname,'..'),token='a'.repeat(64);
let calls=[],resultStage='owner',resultAction='transfer_owner';
const client={auth:{getSession:async()=>({data:{session:{access_token:'test-jwt',user:{id:'test-user'}}},error:null})}};
const window={NOTFLOW_CONFIG:{supabaseUrl:'https://test.supabase.co',supabasePublishableKey:'test-public'},supabase:{createClient:()=>client}};
const ctx=vm.createContext({window,fetch:async(url,opts)=>{
  const body=JSON.parse(opts.body);calls.push({body,headers:opts.headers});
  const result=body.step==='request'?{code:'sent'}:body.step==='preview'?{code:'ready',stage:resultStage,action:resultAction,ownerEmail:'owner@example.invalid',targetEmail:'new@example.invalid'}:{code:resultStage==='owner'&&resultAction!=='revoke_admin'?'recipient_sent':'completed'};
  return {ok:true,json:async()=>result};
}});
vm.runInContext(fs.readFileSync(path.join(root,'role-api.js'),'utf8'),ctx);
async function confirmation(stage,action){
 resultStage=stage;resultAction=action;
 const nodes=new Map(), element=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',hidden:true,disabled:true,checked:false,classList:{add(){},remove(){}}});return nodes.get(id);};
 const history={replaceState(_x,_y,clean){assert.equal(clean,'/notflow/role-confirm.html#access_token=mock')}};
 const context=vm.createContext({window,URL,location:{href:'https://example.test/notflow/role-confirm.html?confirmation='+token+'#access_token=mock'},history,document:{getElementById:element}});
 const start=calls.length;
 await vm.runInContext(fs.readFileSync(path.join(root,'role-confirm.js'),'utf8'),context);
 assert.equal(calls[start].body.step,'preview');
 assert.equal(element('roleDetails').hidden,false);
 assert.equal(element('roleTarget').textContent,'new@example.invalid');
 await element('roleConfirm').onclick();
 assert.equal(calls.length,start+1);
 element('roleConsent').checked=true;element('roleConsent').onchange();
 assert.equal(element('roleConfirm').disabled,false);
 await element('roleConfirm').onclick();
 assert.equal(calls[start+1].body.confirm,true);
 assert.equal(calls[start+1].body.step,'confirm');
 assert.equal(element('roleDetails').hidden,true);
 assert.match(element('roleStatus').textContent,stage==='owner'&&action!=='revoke_admin'?/Quyền hiện tại chưa thay đổi/:/Đã cập nhật quyền/);
}
(async()=>{
 const api=window.NoTFlowRoles;
 assert.equal((await api.call(client,'request',{action:'grant_admin',target:'target-id',expectedUserId:'other'})).code,'unauthorized');
 assert.equal(calls.length,0);
 assert.equal((await api.call(client,'request',{action:'grant_admin',target:'target-id',expectedUserId:'test-user'})).code,'sent');
 assert.deepEqual(calls[0].body,{step:'request',action:'grant_admin',target:'target-id'});
 assert.equal(calls[0].headers.Authorization,'Bearer test-jwt');
 await confirmation('owner','transfer_owner');
 await confirmation('recipient','transfer_owner');
 await confirmation('owner','revoke_admin');
 console.log('PASS: role request, actor binding, preview and explicit consent, two-stage transfer and revoke (mock API).');
})().catch(e=>{console.error(e);process.exitCode=1;});
