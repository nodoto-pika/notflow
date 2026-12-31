'use strict';
const $=id=>document.getElementById(id);
const cfg=window.NOTFLOW_CONFIG;
const api=cfg?.supabasePublishableKey?.startsWith('sb_publishable_')&&window.supabase?.createClient(cfg.supabaseUrl,cfg.supabasePublishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
let generation=0, sessionUser=null, authorized=false, currentRole='member', userOffset=0,auditOffset=0,search='',target=null,loading=false;

/* NoT App: single admin shell, independent app authorization. */
let teamOffset=0,teamBusy=false,teamView=false,teamEpoch=0,teamTotal=0;
const teamEndpoint='https://finuhkpfcloceiyzysyu.supabase.co/functions/v1/notteam-unified-admin';
const teamOwnerId='732bd047-70d6-4b93-bde9-2443dd5b88fa';
const teamAllowed=()=>currentRole==='owner'&&sessionUser===teamOwnerId;
const teamNames={block:'Cấm tài khoản',unblock:'Mở khóa',revoke_sessions:'Thu hồi phiên',delete:'Xóa tài khoản',grant:'Bổ nhiệm Admin',grant_owner:'Bổ nhiệm Owner',revoke:'Thu hồi Admin',revoke_owner:'Thu hồi Owner',transfer:'Chuyển Owner'};
function teamInstall(){
 const nav=document.querySelector('#dashboard aside nav');
 const tabs=node('div');tabs.id='appSelector';tabs.hidden=true;tabs.className='panel';tabs.style.padding='10px';tabs.style.margin='0';
 tabs.innerHTML='<p class="muted small">ỨNG DỤNG</p><div style="display:grid;gap:6px;margin-top:6px"><button id="appFlow" type="button" class="primary">NoTFlow</button><button id="appTeam" type="button">NoTTeam</button></div>';
 nav.before(tabs);
 const section=node('section');section.id='teamPanel';section.hidden=true;
 section.innerHTML='<div class="section-head"><div><h2>NoTTeam</h2><p class="muted small">Tài khoản, nhóm, lượt đăng nhập và hỗ trợ</p></div><a href="https://nodoto-pika.github.io/notteam/" target="_blank" rel="noopener noreferrer">Mở NoTTeam ↗</a></div><p id="teamStatus" class="status" role="status" aria-live="polite"></p><div class="metrics" id="teamMetrics"></div><article class="panel"><div class="section-head"><h3>Lượt đăng nhập · 7 ngày</h3><span class="muted small">GMT+7</span></div><div class="chart" id="teamChart"></div><p class="muted small">Lượt đăng nhập, không phải lượt xem trang hoặc số người duy nhất. Trực tuyến ước tính theo hoạt động trong 2 phút gần nhất.</p></article><div class="section-head"><h2>Tài khoản</h2><form id="teamSearch" class="search"><input id="teamQuery" maxlength="254" placeholder="ID, email, tên đăng nhập…" aria-label="Tìm tài khoản hoặc nhóm"><button>Tìm</button></form></div><article class="panel table-panel"><div class="scroll"><table><thead><tr><th>Tài khoản / ID</th><th>Hoạt động cuối</th><th>Nhóm / phiên</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody id="teamUsers"></tbody></table></div><div class="pagination"><span id="teamPage"></span><div><button id="teamPrev">Trước</button> <button id="teamNext">Sau</button></div></div></article><p class="muted small">Cấm và xóa chỉ áp dụng trong NoTTeam. Quyền Admin/Owner được quản lý trong trang quản trị riêng của mỗi ứng dụng. Xóa tài khoản NoTTeam có thể xóa cả nhóm do tài khoản đó sở hữu; cần đăng nhập mới trong 15 phút.</p><div class="section-head"><h2>Nhóm</h2><span class="muted small">Tối đa 25 kết quả</span></div><article class="panel table-panel"><div class="scroll"><table><thead><tr><th>Tên nhóm</th><th>ID trưởng nhóm</th><th>Thành viên</th><th>Ngày tạo</th></tr></thead><tbody id="teamGroups"></tbody></table></div></article><div class="section-head"><h2>Email thông báo</h2><button id="teamQuota">Kiểm tra hạn mức Gmail</button></div><p class="muted small" id="teamQuotaStatus"></p><article class="panel table-panel"><div class="scroll"><table><thead><tr><th>Email / Tiêu đề</th><th>Trạng thái</th><th>Số lần thử</th><th>Thao tác</th></tr></thead><tbody id="teamMail"></tbody></table></div></article><div class="section-head"><h2>Nhật ký quản trị</h2></div><article class="panel table-panel"><div class="scroll"><table><thead><tr><th>Thời gian</th><th>Thao tác</th><th>Người thực hiện</th><th>Tài khoản</th></tr></thead><tbody id="teamAudit"></tbody></table></div></article>';
 document.querySelector('#dashboard main footer').before(section);
 $('appFlow').onclick=()=>teamSwitch(false);$('appTeam').onclick=()=>teamSwitch(true);
 $('teamSearch').onsubmit=e=>{e.preventDefault();if(!teamBusy){teamOffset=0;teamReload();}};
 $('teamPrev').onclick=()=>{if(!teamBusy){teamOffset=Math.max(0,teamOffset-25);teamReload();}};
 $('teamNext').onclick=()=>{if(!teamBusy&&teamOffset+25<teamTotal){teamOffset+=25;teamReload();}};
 $('teamQuota').onclick=async()=>{const run=teamEpoch;$('teamQuota').disabled=true;$('teamQuotaStatus').textContent='Đang kiểm tra…';try{const d=await teamCall({op:'quota'});if(run===teamEpoch)$('teamQuotaStatus').textContent=d.ok?'Còn '+fmt(d.remaining)+' người nhận trong hạn mức Gmail hiện tại.':'Chưa kiểm tra được hạn mức.';}catch{if(run===teamEpoch)$('teamQuotaStatus').textContent='Không kiểm tra được hạn mức.';}finally{if(run===teamEpoch)$('teamQuota').disabled=false;}};
 document.title='NoT App — Quản trị ứng dụng';
}
function teamClear(){teamEpoch++;teamBusy=false;teamOffset=0;teamTotal=0;for(const id of ['teamMetrics','teamChart','teamUsers','teamGroups','teamAudit','teamMail'])$(id)?.replaceChildren();for(const id of ['teamStatus','teamPage','teamQuotaStatus'])if($(id))$(id).textContent='';if($('teamQuery'))$('teamQuery').value='';if($('teamQuota'))$('teamQuota').disabled=false;}
function teamRoleSync(){
 $('appSelector').hidden=!teamAllowed();
 if(!teamAllowed()&&teamView)teamSwitch(false);
}
function teamSwitch(next){
 if(next&&(!authorized||!teamAllowed()))return;
 if(!next)teamClear();teamView=next;
 $('teamPanel').hidden=!next;
 for(const id of ['overview','accounts','audit'])$(id).hidden=next;
 document.querySelector('#dashboard aside nav').hidden=next;
 document.querySelector('#dashboard main header h1').textContent=next?'Quản trị NoTTeam':'Quản trị NoTFlow';
 $('appFlow').classList.toggle('primary',!next);$('appTeam').classList.toggle('primary',next);
 if(next)teamReload();else if(authorized)refresh();
}
function teamGate(){teamClear();teamView=false;$('teamPanel').hidden=true;$('appSelector').hidden=true;for(const id of ['overview','accounts','audit'])$(id).hidden=false;document.querySelector('#dashboard aside nav').hidden=false;document.querySelector('#dashboard main header h1').textContent='Quản trị NoTFlow';$('appFlow').classList.add('primary');$('appTeam').classList.remove('primary');}
async function teamCall(body){
 if(!authorized||!teamAllowed())throw Error('forbidden');
 const {data,error}=await api.auth.getSession();if(error||!data.session||data.session.user.id!==teamOwnerId)throw Error('auth');
 const r=await fetch(teamEndpoint,{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(35000)});
 const result=await r.json();if(!r.ok)throw Error(result.code||'unavailable');return result;
}
function teamMsg(s,error=false){$('teamStatus').textContent=s;$('teamStatus').classList.toggle('error',error);}
function teamButton(parent,label,handler,danger=false){const b=node('button',label,danger?'danger':'');b.type='button';b.onclick=handler;parent.append(b);}
function teamRender(d){
 const metric=$('teamMetrics');metric.replaceChildren();
 for(const [key,label,sub] of [['users','Tổng tài khoản','NoTTeam'],['groups','Nhóm','Không gian nhóm'],['online','Đang hoạt động','Ước tính'],['blocked','Bị cấm','Tài khoản NoTTeam'],['today','Đăng nhập hôm nay','GMT+7'],['week','Đăng nhập 7 ngày','Không phải lượt xem trang'],['legacy','Tài khoản nhóm cấp','Chưa liên kết'],['mail_pending','Email chưa gửi','Đang chờ / lỗi']]){
  const a=node('article');a.append(node('span',label),node('strong',fmt(d.stats[key])),node('small',sub));metric.append(a);
 }
 const chart=$('teamChart');chart.replaceChildren();const max=Math.max(1,...d.series.map(x=>Number(x.count)||0));
 for(const x of d.series){const bar=node('div',undefined,'bar'+(Number(x.count)?'':' zero'));bar.style.height=Math.max(2,100*Number(x.count)/max)+'%';bar.title=x.day+': '+fmt(x.count);chart.append(bar);}
 chart.setAttribute('aria-label',d.series.map(x=>x.day+': '+fmt(x.count)).join('; '));
 const users=$('teamUsers');users.replaceChildren();teamTotal=Number(d.total)||0;
 $('teamPage').textContent=teamTotal?fmt(teamOffset+1)+'–'+fmt(Math.min(teamOffset+25,teamTotal))+' / '+fmt(teamTotal):'0 tài khoản';
 $('teamPrev').disabled=teamOffset===0;$('teamNext').disabled=teamOffset+25>=teamTotal;
 if(!d.items.length)empty(users,5,'Không có tài khoản phù hợp.');
 for(const x of d.items){const row=node('tr'),who=cell(row);who.append(node('strong',x.display_name||x.username||x.public_id),node('small',x.public_id+' · '+(x.username||'—')),node('small',x.email||'—'));cell(row,date(x.last_seen));cell(row,fmt(x.group_count)+' nhóm / '+fmt(x.active_sessions)+' phiên');const sc=cell(row);sc.append(node('span',x.role==='owner'?'Owner':x.role==='admin'?'Admin':x.blocked_at?'Bị cấm':'Hoạt động','tag '+(x.role|| (x.blocked_at?'blocked':''))));const a=cell(row);a.className='role-actions';if(!x.role){teamButton(a,x.blocked_at?'Mở khóa':'Cấm',()=>teamAction(x,x.blocked_at?'unblock':'block'),!x.blocked_at);teamButton(a,'Thu hồi phiên',()=>teamAction(x,'revoke_sessions'));teamButton(a,'Xóa',()=>teamAction(x,'delete'),true);}else a.append(node('small','Được bảo vệ','muted'));users.append(row);}
 const groups=$('teamGroups');groups.replaceChildren();for(const x of d.groups){const row=node('tr');cell(row,x.name||'Chưa đặt tên');cell(row,x.owner_id);cell(row,fmt(x.account_count));cell(row,date(x.created_at));groups.append(row);}if(!d.groups.length)empty(groups,4,'Chưa có nhóm phù hợp.');
 const logs=$('teamAudit');logs.replaceChildren();for(const x of d.logs){const row=node('tr');cell(row,date(x.happened_at));cell(row,teamNames[x.action]||x.action);cell(row,x.actor_public_id);cell(row,x.target_public_id||'—');logs.append(row);}if(!d.logs.length)empty(logs,4,'Chưa có nhật ký.');
 const mail=$('teamMail');mail.replaceChildren();for(const x of d.mail){const row=node('tr'),who=cell(row);who.append(node('strong',x.email),node('small',x.subject));cell(row,({sent:'Đã gửi',failed:'Lỗi',pending:'Đang chờ',sending:'Đang gửi'})[x.status]||x.status);cell(row,fmt(x.attempts));const a=cell(row);if(x.status!=='sent')teamButton(a,'Thử gửi lại',()=>teamRetry(x.id));else a.textContent=date(x.sent_at);mail.append(row);}if(!d.mail.length)empty(mail,4,'Không có thông báo email.');
}
async function teamReload(){
 if(!teamView||!teamAllowed()||!authorized||teamBusy)return;const run=teamEpoch;teamBusy=true;teamMsg('Đang tải NoTTeam…');
 try{const d=await teamCall({op:'overview',search:$('teamQuery').value.trim(),offset:teamOffset});if(run!==teamEpoch||!teamView)return;if(!d.ok)throw Error('forbidden');teamRender(d);teamMsg('Cập nhật lúc '+date(new Date()));}catch(e){if(run===teamEpoch){for(const id of ['teamMetrics','teamChart','teamUsers','teamGroups','teamAudit','teamMail'])$(id).replaceChildren();teamMsg('Không tải được NoTTeam. Kiểm tra quyền chủ tại cả hai ứng dụng hoặc thử lại.',true);}}finally{if(run===teamEpoch)teamBusy=false;}
}
async function teamAction(x,action){
 if(teamBusy||!teamView||!teamAllowed())return;
 const detail=action==='delete'?'Xóa vĩnh viễn tài khoản và các nhóm do tài khoản này sở hữu trong NoTTeam. Không thể hoàn tác.':action==='block'?'Cấm truy cập NoTTeam, giữ nguyên dữ liệu.':action==='revoke_sessions'?'Đăng xuất tất cả phiên NoTTeam hiện tại.':'Cho phép truy cập NoTTeam trở lại.';
 const confirmId=window.prompt(detail+'\nNhập '+x.public_id+' để xác nhận:','');
 if(confirmId!==x.public_id)return;const run=teamEpoch;teamBusy=true;teamMsg('Đang thực hiện…');
 let msg='Không thực hiện được.',err=true;
 try{const d=await teamCall({op:'action',id:x.public_id,action,confirm:confirmId});if(d.ok){err=false;msg='Đã cập nhật NoTTeam.'+(d.mail_id?(d.mail?.ok?' Email thông báo đã gửi.':' Email đang chờ/ gửi lỗi; có thể thử lại.'):'');}else if(d.code==='reauth')msg='Hãy đăng xuất và đăng nhập lại NoTFlow, sau đó thử xóa trong vòng 15 phút.';else msg='Thao tác bị từ chối.';}catch{msg='Không xác nhận được kết quả. Làm mới dữ liệu trước khi thử lại.';}
 finally{if(run===teamEpoch){teamBusy=false;await teamReload();if(run===teamEpoch)teamMsg(msg,err);}}
}
async function teamRetry(id){if(teamBusy||!teamView||!teamAllowed())return;const run=teamEpoch;teamBusy=true;let ok=false;try{const d=await teamCall({op:'mail',id:Number(id)});ok=d.ok===true;}catch{}finally{if(run===teamEpoch){teamBusy=false;await teamReload();if(run===teamEpoch)teamMsg(ok?'Đã gửi lại email.':'Chưa gửi được email. Kiểm tra hạn mức hoặc đợi 30 giây trước khi thử lại.',!ok);}}}
teamInstall();

const fmt=n=>Number(n||0).toLocaleString('vi-VN');
const date=x=>x?new Date(x).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'—';
function status(s,error=false){$('status').textContent=s;$('status').classList.toggle('error',error);}
function gate(s,signed=false){teamGate();sessionUser=null;authorized=false;currentRole='member';generation++;loading=false;target=null;if($('confirmDialog').open)$('confirmDialog').close();$('dashboard').hidden=true;$('gate').hidden=false;$('gateMessage').textContent=s;$('loginForm').hidden=signed;$('switchAccount').hidden=!signed;$('password').value='';$('ownerEmail').textContent='';$('roleBadge').textContent='';$('roleHelp').textContent='';for(const id of ['userRows','auditRows','daily','sources','devices','regions'])$(id).replaceChildren();for(const id of ['total','verified','newAccounts','visits','todayVisits','blocked','userPage','auditPage','chartCaption','status','confirmText','confirmEmail'])$(id).textContent='—';$('confirmEmail').value='';$('search').value='';}
async function rpc(name,args){const {data,error}=await api.rpc(name,args);if(error)throw error;return data;}
async function check(session){
 if(!session?.user){gate('Đăng nhập bằng tài khoản quản trị.');return;}
 if(sessionUser===session.user.id)return;sessionUser=session.user.id;
 const run=++generation;authorized=false;loading=false;$('dashboard').hidden=true;$('gate').hidden=false;$('loginForm').hidden=true;$('gateMessage').textContent='Đang xác minh quyền quản trị…';
 try{
  const [role,enabled]=await Promise.all([rpc('notflow_admin_role'),rpc('notflow_is_enabled')]);
  if(run!==generation)return;
  if(!['owner','admin'].includes(role)||enabled!==true){gate('Tài khoản này không có quyền quản trị hoặc đang bị khóa.',true);return;}
  $('gateMessage').textContent='Đang xác minh bảo mật…';
  if(!await NoTSecurity.ensure(api)){if(run===generation)gate('Chưa hoàn thành xác minh hai bước. Đăng nhập lại để thử.',true);return;}
  if(run!==generation)return;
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
function setRoleUI(){teamRoleSync();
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
$('refresh').onclick=()=>teamView?teamReload():refresh();$('period').onchange=refresh;$('searchForm').onsubmit=e=>{e.preventDefault();if(loading)return;search=$('search').value.trim();userOffset=0;refresh();};
$('userPrev').onclick=()=>{if(!loading){userOffset=Math.max(0,userOffset-50);refresh();}};$('userNext').onclick=()=>{if(!loading){userOffset+=50;refresh();}};$('auditPrev').onclick=()=>{if(!loading){auditOffset=Math.max(0,auditOffset-50);refresh();}};$('auditNext').onclick=()=>{if(!loading){auditOffset+=50;refresh();}};
async function logout(){gate('Đang đăng xuất…',true);const {error}=await api.auth.signOut({scope:'local'});if(error)gate('Không đăng xuất được. Thử lại.',true);else gate('Đã đăng xuất.');}
$('logout').onclick=logout;$('switchAccount').onclick=logout;
$('loginForm').onsubmit=async e=>{e.preventDefault();if(!api)return;const btn=$('loginBtn');btn.disabled=true;$('gateMessage').textContent='Đang đăng nhập…';try{const {data,error}=await api.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;$('password').value='';await check(data.session);}catch{$('gateMessage').textContent='Đăng nhập thất bại. Kiểm tra email, mật khẩu hoặc xác minh email.';}finally{btn.disabled=false;}};
if(!api){gate('Không tải được kết nối Supabase. Hãy thử lại.');$('loginBtn').disabled=true;}else{api.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||event==='INITIAL_SESSION'||event==='SIGNED_IN')setTimeout(()=>{if(event==='SIGNED_OUT')gate('Đã đăng xuất.');else if(session?.user?.id!==sessionUser)check(session);},0);});}

// Recheck privileges on return from an email confirmation. RPCs also enforce authorization server-side.
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&authorized&&!$('confirmDialog').open){if(teamView)teamReload();else refresh();}});
