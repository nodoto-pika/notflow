const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.join(__dirname,'..'),nodes=new Map();
function element(tag='div'){
  return {tag,children:[],textContent:'',value:'',hidden:false,open:false,disabled:false,className:'',style:{},classList:{toggle(){}},append(...items){this.children.push(...items)},replaceChildren(){this.children=[]},setAttribute(){},showModal(){this.open=true},close(){this.open=false},setCustomValidity(){},reportValidity(){}};
}
function get(id){if(!nodes.has(id))nodes.set(id,element());return nodes.get(id)}
let requested=[],calls=[],role='owner';
const fixture={total:4,rows:[
 {user_id:'owner',email:'o@example.invalid',owner:true,verified:true},
 {user_id:'admin',email:'a@example.invalid',admin:true,verified:true},
 {user_id:'member',email:'m@example.invalid',verified:true},
 {user_id:'former',email:'f@example.invalid',former_owner:true,verified:true}
]};
const window={NOTFLOW_CONFIG:{supabaseUrl:'https://test.supabase.co',supabasePublishableKey:'sb_publishable_mock'},supabase:{createClient:()=>({
 auth:{onAuthStateChange(){},signOut:async()=>({error:null})},
 rpc:async(name,args)=>{calls.push([name,args]);const data=({notflow_admin_role:role,notflow_is_enabled:true,notflow_dashboard:{accounts:4,daily:[]},notflow_admin_users:fixture,notflow_admin_log:{total:0,rows:[]}})[name];return {data,error:null}}
})},NoTFlowRoles:{label:action=>action,call:async(_client,step,opts)=>{requested.push([step,opts]);return {code:'sent'}},message:()=>''}};
const context=vm.createContext({window,document:{getElementById:get,createElement:element,addEventListener(){}},Date,Number,Intl,Math,Promise,setTimeout});
vm.runInContext(fs.readFileSync(path.join(root,'admin/admin.js'),'utf8'),context);
function labels(row){return row.children.at(-1).children.filter(x=>x.tag==='button').map(x=>x.textContent);}
(async()=>{
 await vm.runInContext("check({user:{id:'owner',email:'o@example.invalid'}})",context);
 assert.equal(get('dashboard').hidden,false);
 let rows=get('userRows').children;
 assert.deepEqual(labels(rows[0]),[]);
 assert.deepEqual(labels(rows[1]),['Thu hồi Admin','Chuyển Owner']);
 assert.deepEqual(labels(rows[2]),['Cấm','Xóa','Bổ nhiệm Admin','Chuyển Owner']);
 assert(!labels(rows[3]).includes('Xóa'));
 rows[2].children.at(-1).children.find(x=>x.textContent==='Chuyển Owner').onclick();
 get('confirmEmail').value='m@example.invalid';
 await get('confirmForm').onsubmit({preventDefault(){}});
 assert.equal(requested.length,1);assert.equal(requested[0][1].action,'transfer_owner');assert.equal(requested[0][1].expectedUserId,'owner');
 role='admin';await vm.runInContext('refresh()',context);
 rows=get('userRows').children;
 assert.deepEqual(labels(rows[0]),[]);assert.deepEqual(labels(rows[1]),[]);
 assert.deepEqual(labels(rows[2]),['Cấm','Xóa']);assert(!labels(rows[3]).includes('Xóa'));
 role='member';await vm.runInContext('refresh()',context);assert.equal(get('dashboard').hidden,true);
 console.log('PASS: owner/admin/member dashboard, protected privileged accounts, transfer sends request only, former-owner protection (mock DOM).');
})().catch(e=>{console.error(e);process.exitCode=1;});
