// Optional visual/UI smoke test: requires Playwright and Chromium installed.
// All Supabase calls are mocked; no real account is contacted or changed.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const server=spawn('python',['-m','http.server','8765','--bind','127.0.0.1'],{cwd:require('node:path').join(__dirname,'..'),stdio:'ignore'});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:1366,height:900}}),errors=[];page.on('pageerror',e=>errors.push(String(e)));
 const fixture="window.supabase={createClient:()=>({auth:{onAuthStateChange(cb){window.authcb=cb;setTimeout(()=>cb('INITIAL_SESSION',null),0)},async signInWithPassword({email}){const session={user:{id:email,email}};window.mockUser=email;return {data:{session}}},async signOut(){window.authcb('SIGNED_OUT',null);return {error:null}}},rpc:async(n,a)=>{window.mockCalls.push([n,a]);let data;switch(n){case 'notflow_is_enabled':data=true;break;case 'notflow_admin_role':data=window.mockUser==='owner@example.invalid'?'owner':window.mockUser==='admin@example.invalid'?'admin':'member';break;case 'notflow_dashboard':data={accounts:2,verified:2,new_accounts:1,visits:8,today:2,blocked:0,daily:[{day:'2026-12-28',visits:6},{day:'2026-12-29',visits:2}],sources:{direct:5,social:3},devices:{mobile:4,desktop:4},regions:{vn:8}};break;case 'notflow_admin_users':data={total:2,rows:[{user_id:'owner',email:'owner@example.invalid',display_name:'Owner',owner:true,verified:true},{user_id:'member',email:'member@example.invalid',display_name:'<img src=x onerror=alert(1)>',verified:true,blocked:!!window.mockBlocked}]};break;case 'notflow_admin_log':data={total:0,rows:[]};break;case 'notflow_admin_set_block':window.mockBlocked=a.should_block;break;case 'notflow_admin_delete':break;}return {data,error:null}}})};window.mockCalls=[];";
 await page.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({contentType:'application/javascript',body:fixture}));
 await new Promise(r=>setTimeout(r,350));await page.goto('http://127.0.0.1:8765/admin/');
 await page.locator('#gateMessage').filter({hasText:'Đăng nhập'}).waitFor();
 await page.locator('#email').fill('member@example.invalid');await page.locator('#password').fill('fakePass123');await page.locator('#loginBtn').click();await page.getByText('Tài khoản này không có quyền quản trị').waitFor();assert.equal(await page.locator('#dashboard').isVisible(),false);
 await page.locator('#switchAccount').click();await page.locator('#email').fill('owner@example.invalid');await page.locator('#password').fill('fakePass123');await page.locator('#loginBtn').click();await page.locator('#total').filter({hasText:'2'}).waitFor();assert.equal(await page.locator('#dashboard').isVisible(),true);
 assert.equal(await page.locator('#userRows img').count(),0);
 await page.getByRole('button',{name:'Cấm',exact:true}).click();await page.locator('#confirmBtn').click();await page.getByRole('button',{name:'Mở khóa',exact:true}).waitFor();
 await page.getByRole('button',{name:'Xóa',exact:true}).click();await page.locator('#confirmEmail').fill('wrong@example.invalid');await page.locator('#confirmBtn').click();assert.equal(await page.evaluate(()=>window.mockCalls.filter(c=>c[0]==='notflow_admin_delete').length),0);
 await page.locator('#confirmEmail').fill('member@example.invalid');await page.locator('#confirmBtn').click();await page.locator('#confirmDialog').waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>window.mockCalls.filter(c=>c[0]==='notflow_admin_delete').length),1);
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 await page.locator('#logout').click();assert.equal(await page.locator('#dashboard').isVisible(),false);assert.deepEqual(errors,[]);
 console.log('PASS: browser mock anon/member denial, owner view, escaped name, block, delete confirmation, mobile width, logout');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.kill());
