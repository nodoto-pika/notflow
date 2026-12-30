'use strict';
const $=id=>document.getElementById(id);
const cfg=window.NOTFLOW_CONFIG;
const api=cfg?.supabasePublishableKey?.startsWith('sb_publishable_')&&window.supabase?.createClient(cfg.supabaseUrl,cfg.supabasePublishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
let generation=0, sessionUser=null, authorized=false, currentRole='member', userOffset=0,auditOffset=0,search='',target=null,loading=false;
const fmt=n=>Number(n||0).toLocaleString('vi-VN');
const date=x=>x?new Date(x).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'—';
function status(s,error=false){$('status').textContent=s;$('status').classList.toggle('error',error);}
function gate(s,signed=false){sessionUser=null;authorized=false;currentRole='member';generation++;loading=false;target=null;if($('confirmDialog').open)$('confirmDialog').close();$('dashboard').hidden=true;$('gate').hidden=false;$('gateMessage').textContent=s;$('loginForm').hidden=signed;$('switchAccount').hidden=!signed;$('password').value='';$('ownerEmail').textContent='';$('roleBadge').textContent='';$('roleHelp').textContent='';for(const id of ['userRows','auditRows','daily','sources','devices','regions'])$(id).replaceChildren();for(const id of ['total','verified','newAccounts','visits','todayVisits','blocked','userPage','auditPage','chartCaption','status','confirmText','confirmEmail'])$(id).textContent='—';$('confirmEmail').value='';$('search').value='';}
async function rpc(name,args){const {data,error}=await api.rpc(name,args);if(error)throw error;return data;}
async function check(session){
 if(!session?.user){gate('Đăng nhập bằng tài khoản quản trị.');return;}
 if(sessionUser===session.user.id)return;sessionUser=session.user.id;
 const run=++generation;authorized=false;loading=false;$('dashboard').hidden=true;$('gate').hidden=false;$('loginForm').hidden=true;$('gateMessage').textContent='Đang xác minh quyền quản trị…';
 try{
  const [role,enabled]=await Promise.all([rpc('notflow_admin_role'),rpc('notflow_is_enabled')]);
  if(run!==generation)return;
  if(!['owner','admin'].includes(role)||enabled!==true){gate('Tài khoản này không có quyền quản trị hoặc đang bị khóa.',true);return;}
  currentRole=role;setRoleUI();
  authorized=true;userOffset=0;auditOffset=0;search='';$('search').value='';$('ownerEmail').textContent=session.user.email||'Quản trị';$('gate').hidden=true;$('dashboard').hidden=false;await refresh();
 }catch{if(run===generation)gate('Không xác minh được quyền. Kiểm tra kết nối và đăng nhập lại.',true);}
}
function node(tag,txt,cls){const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e;}
function cell(row,txt){const e=node('td',txt);row.append(e);return e;}
function empty(tbody,cols,msg){const r=node('tr'),c=node('td',msg,'muted');c.colSpan=cols;r.append(c);tbody.append(r);}
const labels={sources:{direct:'Trực tiếp / không rõ',search:'Tìm kiếm',social:'Mạng xã hội',github:'GitHub',other:'Website khác'},devices:{desktop:'Máy tính',mobile:'Điện thoại',tablet:'Máy tính bảng',other:'Khác'},regions:{vn:'Việt Nam (ước tính)',asia:'Châu Á khác',europe:'Châu Âu',america:'Châu Mỹ',oceania:'Châu Đại Dương',africa:'Châu Phi',unknown:'Không rõ'}};
function breakdown(id,values){const box=$(id);box.replaceChildren();const entries=Object.entries(labels[id]),total=entries.reduce((s,[k])=>s+Number(values?.[k]||0),0);if(!total){box.append(node('p','Chưa có dữ liệu','muted small'));return;}for(const [k,label] of entries.sort((a,b)=>(values?.[b[0]]||0)-(values?.[a[0]]||0))){const n=Number(values?.[k]||0),line=node('div',undefined,'stat-line'),track=node('div',undefined,'track'),fill=node('span');line.append(node('span',label),node('strong',fmt(n)));fill.style.width=(n/total*100)+'%';track.append(fill);box.append(line,track);}}
function draw(d){$('total').textContent=fmt(d.accounts);$('verified').textContent=fmt(d.verified)+' đã xác minh';$('newAccounts').textContent=fmt(d.new_accounts);$('visits').textContent=fmt(d.visits);$('todayVisits').textContent=fmt(d.today)+' hôm nay';$('blocked').textContent=fmt(d.blocked);$('daily').replaceChildren();const days=d.daily||[],max=Math.max(1,...days.map(x=>Number(x.visits)));for(const x of days){const bar=node('div',undefined,'bar'+(Number(x.visits)?'':' zero'));bar.style.height=Math.max(2,Number(x.visits)/max*100)+'%';bar.title=x.day+' · '+fmt(x.visits)+' lượt';bar.setAttribute('aria-label',bar.title);$('daily').append(bar);}$('chartCaption').textContent=days.length?days[0].day+' — '+days.at(-1).day+' · '+fmt(d.visits)+' lượt':'Chưa có dữ liệu';for(const id of Object.keys(labels))breakdown(id,d[id]);}
function pagination(id,offset,total){$(id+'Page').textContent=total?fmt(offset+1)+'–'+fmt(Math.min(offset+50,total))+' / '+fmt(total):'0 kết quả';$(id+'Prev').disabled=offset===0;$(id+'Next').disabled=offset+50>=total;}
const roleActions=['grant_admin','revoke_admin','transfer_owner'];
function setRoleUI(){
 $('roleBadge').textContent=currentRole==='owner'?'Chủ sở hữu (Owner)':'Quản trị viên (Admin)';
 $('roleHelp').textContent=currentRole==='owner'?'Chọn tài khoản đã xác minh để bổ nhiệm, thu hồi quyền hoặc chuyển Chủ sở hữu. Cấp quyền và chuyển Owner yêu cầu cả hai bên xác nhận qua email.':'Bạn quản lý người dùng thường. Không thể sửa quyền, cấm hoặc xóa Chủ sở hữu / quản trị viên.';
}
function users(d){
 const body=$('userRows');body.replaceChildren();pagination('user',userOffset,d.total);
 if(!d.rows.length)empty(body,5,'Không có tài khoản phù hợp.');
 for(const x of d.rows){
   const row=node('tr'),who=cell(row);
   who.append(node('strong',x.display_name||'Chưa đặt tên'),node('small',x.email||'—'));
   cell(row,date(x.registered_at));cell(row,date(x.last_sign_in_at));
   const state=cell(row);
   state.append(node('span',x.owner?'Owner':x.admin?'Admin':x.blocked?'Bị cấm':!x.verified?'Chưa xác minh':'Hoạt động','tag '+(x.owner?'owner':x.admin?'admin':x.blocked?'blocked':!x.verified?'pending':'')));
   const act=cell(row);act.className='role-actions';
   const add=(action,label,css='')=>{const b=node('button',label,css);b.disabled=action==='delete'&&!x.email;b.onclick=()=>ask(x,action);act.append(b);};
   if(x.owner){act.textContent='Được bảo vệ';}
   else if(x.admin){
     if(currentRole==='owner'&&x.verified&&!x.blocked){add('revoke_admin','Thu hồi Admin','danger');add('transfer_owner','Chuyển Owner','role-transfer');}
     else act.textContent='Được bảo vệ';
   }else{
     add(x.blocked?'unblock':'block',x.blocked?'Mở khóa':'Cấm',x.blocked?'':'danger');if(!x.former_owner)add('delete','Xóa','danger');else act.append(node('small','Cựu Owner: tự xóa qua email','muted'));
     if(currentRole==='owner'&&x.verified&&!x.blocked&&x.email){add('grant_admin','Bổ nhiệm Admin','role-grant');add('transfer_owner','Chuyển Owner','role-transfer');}
   }
   body.append(row);
 }
}
function audit(d){const body=$('auditRows');body.replaceChildren();pagination('audit',auditOffset,d.total);if(!d.rows.length)empty(body,4,'Chưa có thao tác quản trị.');for(const x of d.rows){const row=node('tr');cell(row,date(x.at));cell(row,({block:'Cấm',unblock:'Mở khóa',delete:'Xóa',grant_admin:'Bổ nhiệm Admin',revoke_admin:'Thu hồi Admin',transfer_owner:'Chuyển Owner'})[x.action]||x.action);cell(row,x.actor_email||x.actor_id);cell(row,x.target_email||x.target_id);body.append(row);}}
async function refresh(){if(!authorized||loading)return;const run=generation;loading=true;status('Đang tải dữ liệu…');for(const id of ['refresh','period','search','userPrev','userNext','auditPrev','auditNext'])$(id).disabled=true;try{const role=await rpc('notflow_admin_role');if(run!==generation)return;if(!['owner','admin'].includes(role)){gate('Quyền truy cập không còn hiệu lực.',true);return;}currentRole=role;setRoleUI();const [d,u,l]=await Promise.all([rpc('notflow_dashboard',{p_days:Number($('period').value)}),rpc('notflow_admin_users',{p_search:search,p_offset:userOffset}),rpc('notflow_admin_log',{p_offset:auditOffset})]);if(run!==generation)return;draw(d);users(u);audit(l);status('Cập nhật lúc '+date(new Date()));}catch(e){if(run===generation){if(e?.code==='42501'||e?.code==='PGRST301')gate('Quyền truy cập không còn hiệu lực.',true);else status('Không tải được dữ liệu. Thử làm mới.',true);}}finally{if(run===generation){loading=false;for(const id of ['refresh','period','search'])$(id).disabled=false;}}}
function ask(x,action){
 if(!authorized||loading||x.owner)return;
 const roleChange=roleActions.includes(action);
 if(roleChange&&(currentRole!=='owner'||!x.verified||x.blocked||!x.email))return;
 if(!roleChange&&(x.admin||(action==='delete'&&x.former_owner)))return;
 target={x,action};
 const deleting=action==='delete';
 $('confirmTitle').textContent=roleChange?window.NoTFlowRoles.label(action):deleting?'Xóa vĩnh viễn tài khoản':action==='block'?'Cấm tài khoản':'Mở khóa tài khoản';
 const roleCopy={
   grant_admin:' — Bổ nhiệm quản trị viên có quyền quản lý người dùng thường. Phải xác nhận email của Owner và người được bổ nhiệm.',
   revoke_admin:' — Thu hồi quyền quản trị, không xóa tài khoản hoặc dữ liệu. Cần xác nhận email Owner.',
   transfer_owner:' — Sau khi cả hai bên xác nhận email, tài khoản này trở thành Owner và tài khoản Owner hiện tại trở thành người dùng thường. Không tự xóa dữ liệu hay chuyển lịch giữa hai tài khoản.'
 };
 $('confirmText').textContent=(x.email||x.user_id)+(roleChange?roleCopy[action]:deleting?' — Toàn bộ lịch và mục tiêu đồng bộ của tài khoản này sẽ bị xóa, không thể hoàn tác.':action==='block'?' — Tài khoản sẽ bị chặn khỏi không gian NoTFlow, dữ liệu vẫn được giữ.':' — Cho phép tài khoản truy cập lại.');
 $('confirmLabel').hidden=!(deleting||roleChange);$('confirmEmail').required=deleting||roleChange;$('confirmEmail').value='';
 $('confirmBtn').textContent=roleChange?'Gửi email xác nhận':'Xác nhận';
 $('confirmDialog').showModal();
}
$('confirmForm').onsubmit=async e=>{
 e.preventDefault();if(!target||!authorized)return;
 const {x,action}=target,run=generation,roleChange=roleActions.includes(action);
 if(roleChange&&currentRole!=='owner')return;
 if((action==='delete'||roleChange)&&$('confirmEmail').value!==x.email){$('confirmEmail').setCustomValidity('Email không khớp');$('confirmEmail').reportValidity();return;}
 const b=$('confirmBtn');if(b.disabled)return;b.disabled=true;
 try{
   if(roleChange){
     const result=await window.NoTFlowRoles.call(api,'request',{action,target:x.user_id,expectedUserId:sessionUser});
     if(run!==generation)return;
     $('confirmDialog').close();target=null;
     status(result.code==='sent'?'Đã yêu cầu gửi email cho Owner. Chưa thay đổi quyền; hãy mở thư để xác nhận.':window.NoTFlowRoles.message(result.code),result.code!=='sent');
     return;
   }
   if(action==='delete')await rpc('notflow_admin_delete',{target_id:x.user_id,confirm_email:$('confirmEmail').value});
   else await rpc('notflow_admin_set_block',{target_id:x.user_id,should_block:action==='block'});
   if(run!==generation)return;$('confirmDialog').close();target=null;userOffset=0;auditOffset=0;await refresh();
   if(run===generation&&authorized)status('Đã cập nhật tài khoản và nhật ký.');
 }catch(e){
   if(run===generation){$('confirmDialog').close();target=null;if(e?.code==='42501')gate('Không có quyền thao tác.',true);else status('Không thực hiện được. Không thay đổi nếu yêu cầu bị từ chối.',true);}
 }finally{b.disabled=false;}
};
$('confirmEmail').oninput=()=> $('confirmEmail').setCustomValidity('');$('cancel').onclick=()=>{$('confirmDialog').close();target=null;};$('confirmDialog').onclose=()=>{$('confirmEmail').setCustomValidity('');target=null;};
$('refresh').onclick=refresh;$('period').onchange=refresh;$('searchForm').onsubmit=e=>{e.preventDefault();if(loading)return;search=$('search').value.trim();userOffset=0;refresh();};
$('userPrev').onclick=()=>{if(!loading){userOffset=Math.max(0,userOffset-50);refresh();}};$('userNext').onclick=()=>{if(!loading){userOffset+=50;refresh();}};$('auditPrev').onclick=()=>{if(!loading){auditOffset=Math.max(0,auditOffset-50);refresh();}};$('auditNext').onclick=()=>{if(!loading){auditOffset+=50;refresh();}};
async function logout(){gate('Đang đăng xuất…',true);const {error}=await api.auth.signOut({scope:'local'});if(error)gate('Không đăng xuất được. Thử lại.',true);else gate('Đã đăng xuất.');}
$('logout').onclick=logout;$('switchAccount').onclick=logout;
$('loginForm').onsubmit=async e=>{e.preventDefault();if(!api)return;const btn=$('loginBtn');btn.disabled=true;$('gateMessage').textContent='Đang đăng nhập…';try{const {data,error}=await api.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;$('password').value='';await check(data.session);}catch{$('gateMessage').textContent='Đăng nhập thất bại. Kiểm tra email, mật khẩu hoặc xác minh email.';}finally{btn.disabled=false;}};
if(!api){gate('Không tải được kết nối Supabase. Hãy thử lại.');$('loginBtn').disabled=true;}else{api.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||event==='INITIAL_SESSION'||event==='SIGNED_IN')setTimeout(()=>{if(event==='SIGNED_OUT')gate('Đã đăng xuất.');else if(session?.user?.id!==sessionUser)check(session);},0);});}

// Recheck privileges on return from an email confirmation. RPCs also enforce authorization server-side.
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&authorized&&!$('confirmDialog').open)refresh();});
