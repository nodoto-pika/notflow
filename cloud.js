'use strict';
// The browser uses only the public key plus the account's signed-in JWT.
let client=null, activeUser=null, isOwner=false, canAdmin=false, revision=null, epoch=0;
let dirty=false, saving=false, conflict=false, pulling=false, blocked=false, authMode='login', recovery=false;
let googleEnabled=false, googleBusy=false;
let changeCounter=0, adminRows=[], adminLoading=false, adminError='', retryTimer=null;
const cfg=window.NOTFLOW_CONFIG||{};
const redirectUrl=new URL('./',location.href).href;
const validConfig=()=>{
  try {const u=new URL(cfg.supabaseUrl);const key=cfg.supabasePublishableKey; if(typeof key!=='string')return false; if(!key.startsWith('sb_publishable_')){try{const claim=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(claim.role!=='anon')return false;}catch{return false;}}return u.protocol==='https:'&&u.hostname.endsWith('.supabase.co')&&!cfg.supabaseUrl.includes('YOUR_')&&typeof cfg.supabasePublishableKey==='string'&&!cfg.supabasePublishableKey.includes('YOUR_')&&!cfg.supabasePublishableKey.startsWith('sb_secret_')&&cfg.supabasePublishableKey.length>20;}
  catch{return false;}
};
function authMessage(message,error=false){$('authMessage').textContent=message;$('authMessage').classList.toggle('error',error);}
function syncStatus(message,error=false){$('syncStatus').textContent=message;$('syncStatus').classList.toggle('error',error);}
function updateGoogleUI(){
  const show=googleEnabled&&(authMode==='login'||authMode==='signup')&&!recovery;
  $('googleAuth').hidden=!show;
  $('googleSignIn').disabled=!show||!client||googleBusy;
}
async function loadGoogleAvailability(){
  try{
    const response=await fetch(cfg.supabaseUrl.replace(/\/$/,'')+'/auth/v1/settings',{
      headers:{apikey:cfg.supabasePublishableKey},credentials:'omit',cache:'no-store'
    });
    if(!response.ok)throw new Error('Provider settings unavailable');
    const settings=await response.json();
    googleEnabled=settings?.external?.google===true;
  }catch{googleEnabled=false;}
  updateGoogleUI();
}
async function googleSignIn(){
  if(!client||!googleEnabled||googleBusy||activeUser||recovery||!['login','signup'].includes(authMode))return;
  googleBusy=true;updateGoogleUI();authMessage('Đang chuyển tới Google…');
  try{
    const {error}=await client.auth.signInWithOAuth({
      provider:'google',options:{redirectTo:redirectUrl,queryParams:{prompt:'select_account'}}
    });
    if(error)throw error;
  }catch{
    googleBusy=false;updateGoogleUI();
    authMessage('Chưa kết nối được với Google. Hãy thử lại hoặc đăng nhập bằng email.',true);
  }
}
function authUI(mode){
  authMode=mode;
  const signup=mode==='signup', forgot=mode==='forgot', reset=mode==='reset';
  $('authTitle').textContent=signup?'Tạo tài khoản':forgot?'Quên mật khẩu':reset?'Đặt mật khẩu mới':'Đăng nhập';
  $('authSub').textContent=signup?'Tạo không gian riêng để sử dụng trên nhiều thiết bị.':forgot?'Nhập email để nhận liên kết đặt lại mật khẩu.':reset?'Chọn mật khẩu mới có ít nhất 8 ký tự.':'Lịch và mục tiêu riêng tư của bạn, trên mọi thiết bị.';
  $('emailLabel').hidden=reset;$('authEmail').required=!reset;
  $('passwordLabel').hidden=forgot;$('authPassword').required=!forgot;
  $('authPassword').autocomplete=signup||reset?'new-password':'current-password';
  $('authPassword').value='';$('authSubmit').textContent=signup?'Đăng ký':forgot?'Gửi email':reset?'Lưu mật khẩu':'Đăng nhập';
  $('toggleAuth').hidden=forgot||reset;$('toggleAuth').textContent=signup?'Đã có tài khoản?':'Tạo tài khoản';
  $('forgotPassword').hidden=signup||forgot||reset;$('cancelRecovery').hidden=!forgot&&!reset;
  updateGoogleUI();
}
function clearWorkspace(){
  window.NoTFlowExcel?.close();
  if($('deleteRequestDialog').open)$('deleteRequestDialog').close();
  if($('changeEmailDialog').open)$('changeEmailDialog').close();
  ++epoch;clearTimeout(retryTimer);retryTimer=null;
  activeUser=null;isOwner=false;canAdmin=false;revision=null;dirty=false;saving=false;conflict=false;pulling=false;blocked=false;
  adminRows=[];adminLoading=false;adminError='';state=defaults();view='today';selected=today();
  closeEditor();$('taskName').value='';$('importFile').value='';app.replaceChildren();
  $('adminNav').hidden=true;$('workspace').hidden=true;$('authScreen').hidden=false;
}
function exportSnapshot(){
  const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='NoTFlow-'+dateKey(today())+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
async function leaveAccount(message='Đã đăng xuất.'){
  if(!client)return;
  clearWorkspace();recovery=false;authUI('login');
  $('authEmail').value='';$('authPassword').value='';authMessage(message);
  const {error}=await client.auth.signOut({scope:'local'});
  if(error)authMessage('Không thể hoàn tất đăng xuất. Hãy thử lại hoặc xóa phiên đăng nhập trên thiết bị này.',true);
}
async function openAccount(user){
  if(!user?.id)return;
  if(activeUser?.id===user.id){const changed=activeUser.email!==user.email;activeUser=user;if(changed&&view==='settings'&&!$('workspace').hidden)render();return;}
  clearWorkspace();
  const myEpoch=epoch;
  activeUser=user;
  authMessage('Đang tải không gian cá nhân…');
  try {
    const en=await client.rpc('notflow_is_enabled');
    if(myEpoch!==epoch)return;
    if(en.error)throw en.error;
    if(en.data!==true){await leaveAccount('Tài khoản chưa xác minh email hoặc đang tạm ngừng. Kiểm tra email hoặc liên hệ quản trị.');return;}
    const owner=await client.rpc('notflow_admin_role');
    if(myEpoch!==epoch)return;
    if(owner.error)throw owner.error;
    isOwner=owner.data==='owner';canAdmin=isOwner||owner.data==='admin';
    let {data,error}=await client.from('notflow_workspaces').select('payload,revision').eq('user_id',user.id).maybeSingle();
    if(myEpoch!==epoch)return;
    if(error)throw error;
    if(!data){
      const created=await client.from('notflow_workspaces').insert({user_id:user.id,payload:defaults()}).select('payload,revision').single();
      if(myEpoch!==epoch)return;
      if(created.error?.code==='23505'){
        const existing=await client.from('notflow_workspaces').select('payload,revision').eq('user_id',user.id).single();
        if(myEpoch!==epoch)return;
        if(existing.error)throw existing.error;
        data=existing.data;
      }else{if(created.error)throw created.error;data=created.data;}
    }
    if(!valid(data.payload)||!Number.isSafeInteger(data.revision))throw new Error('Invalid workspace');
    state=data.payload;revision=data.revision;
    $('adminNav').hidden=!canAdmin;$('authScreen').hidden=true;$('workspace').hidden=false;
    syncStatus('Đã đồng bộ');render();
  }catch(e){
    if(myEpoch!==epoch)return;
    clearWorkspace();authMessage('Chưa tải được dữ liệu. Kiểm tra kết nối hoặc cấu hình cơ sở dữ liệu rồi đăng nhập lại.',true);
  }
}
function cloudPersist(){
  if(!activeUser||$('workspace').hidden||blocked)return;
  dirty=true;changeCounter++;
  if(conflict){syncStatus('Xung đột đồng bộ — giữ bản đang sửa',true);return;}
  syncStatus('Đang chờ lưu…');
  clearTimeout(retryTimer);
  retryTimer=setTimeout(()=>flushChanges(),300);
}
async function checkAccount(epochAtStart){
  const result=await client.rpc('notflow_is_enabled');
  if(epochAtStart!==epoch)return false;
  if(result.error)throw result.error;
  if(result.data!==true){
    blocked=true;
    await leaveAccount('Tài khoản chưa xác minh email hoặc đang tạm ngừng. Kiểm tra email hoặc liên hệ quản trị.');
    return false;
  }
  const role=await client.rpc('notflow_admin_role');
  if(epochAtStart!==epoch)return false;
  if(role.error)throw role.error;
  const wasOwner=isOwner;isOwner=role.data==='owner';canAdmin=isOwner||role.data==='admin';
  $('adminNav').hidden=!canAdmin;
  if(wasOwner!==isOwner&&view==='settings')render();
  return true;
}
async function flushChanges(){
  if(!activeUser||!dirty||saving||conflict||blocked||$('workspace').hidden)return;
  const myEpoch=epoch, myId=activeUser.id, base=revision, payload=structuredClone(state);
  if(!valid(payload)||new Blob([JSON.stringify(payload)]).size>4700000){syncStatus('Dữ liệu không hợp lệ hoặc quá lớn — chưa lưu',true);return;}
  saving=true;dirty=false;syncStatus('Đang lưu…');
  try{
    const {data,error}=await client.from('notflow_workspaces').update({payload}).eq('user_id',myId).eq('revision',base).select('revision').maybeSingle();
    if(myEpoch!==epoch)return;
    if(error)throw error;
    if(!data){
      if(!await checkAccount(myEpoch)||myEpoch!==epoch)return;
      dirty=true;conflict=true;syncStatus('Xung đột: thiết bị khác đã thay đổi dữ liệu',true);return;
    }
    revision=data.revision;
    if(!dirty)syncStatus('Đã đồng bộ');
  }catch(e){
    if(myEpoch!==epoch)return;
    if(e?.code!=='55000')window.NoTOpsReport?.('sync_error');
    dirty=true;syncStatus('Chưa lưu — nhấn Đồng bộ để thử lại',true);
  }finally{
    if(myEpoch===epoch){
      saving=false;
      if(dirty&&!conflict&&$('syncStatus').textContent==='Đang chờ lưu…')setTimeout(flushChanges,0);
    }
  }
}
async function pullChanges(force=false){
  if(!activeUser||pulling||saving||(!force&&dirty)||blocked||$('workspace').hidden||(!force&&$('editor').classList.contains('open')))return;
  const myEpoch=epoch,myId=activeUser.id,startRevision=revision,startChange=changeCounter;
  pulling=true;
  try{
    if(!await checkAccount(myEpoch)||myEpoch!==epoch)return;
    const {data,error}=await client.from('notflow_workspaces').select('payload,revision').eq('user_id',myId).single();
    if(myEpoch!==epoch)return;
    if(error||!valid(data?.payload)||!Number.isSafeInteger(data?.revision))throw error||new Error('Invalid data');
    if(saving||revision!==startRevision||changeCounter!==startChange||(!force&&dirty))return;
    if(force||data.revision!==revision){
      state=data.payload;revision=data.revision;dirty=false;conflict=false;closeEditor();render();
    }
    syncStatus('Đã đồng bộ');
  }catch(e){if(myEpoch===epoch){window.NoTOpsReport?.('sync_error');syncStatus('Không thể tải dữ liệu mới — thử lại',true);}}
  finally{if(myEpoch===epoch)pulling=false;}
}
async function manualSync(){
  if(conflict){
    if(confirm('Thiết bị khác đã thay đổi dữ liệu. Xuất bản sao của bản đang sửa, rồi tải phiên bản trên máy chủ?')){exportSnapshot();await pullChanges(true);}
    return;
  }
  if(dirty)await flushChanges();else await pullChanges();
}
$('syncNow').onclick=manualSync;
$('signOut').onclick=async()=>{
  if(dirty||saving){
    if(!confirm('Có thay đổi chưa xác nhận đã lưu. Xuất bản sao trước khi đăng xuất?'))return;
    exportSnapshot();
  }
  await leaveAccount();
};
window.addEventListener('beforeunload',e=>{if(dirty||saving){e.preventDefault();e.returnValue='';}});
window.addEventListener('online',()=>{if(dirty&&!conflict)flushChanges();else pullChanges();});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){if(dirty&&!conflict)flushChanges();else pullChanges();}});
setInterval(()=>{if(document.visibilityState==='visible'){if(dirty&&!conflict)flushChanges();else if(!conflict)pullChanges();}},15000);

function showAdmin(){
  if(!isOwner)return '<section class="panel">Không có quyền quản trị.</section>';
  let h=header('Quản trị hệ thống','Quản lý tài khoản, không xem nội dung cá nhân.','<button class="secondary" id="adminRefresh">Làm mới</button>');
  h+='<section class="panel"><h3>Người dùng</h3><p class="muted">Hiển thị tối đa 1.000 tài khoản mới nhất. Khóa quyền truy cập dữ liệu NoTFlow, không xóa hồ sơ.</p>';
  if(adminLoading)return h+'<p>Đang tải…</p></section>';
  if(adminError)return h+'<p>'+esc(adminError)+'</p></section>';
  if(!adminRows.length)return h+'<p>Chưa có tài khoản hoặc chưa tải danh sách.</p></section>';
  h+='<div class="admin-list"><table><thead><tr><th>Email</th><th>Tham gia</th><th>Xác minh</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>';
  for(const r of adminRows){
    const dt=r.registered_at?new Date(r.registered_at).toLocaleDateString('vi-VN'):'—';
    h+='<tr><td>'+esc(r.email||'—')+'</td><td>'+esc(dt)+'</td><td>'+(r.verified?'Đã xác minh':'Chưa xác minh')+'</td><td>'+(r.owner?'Chủ sở hữu':r.blocked?'Tạm khóa':'Hoạt động')+'</td><td>'+(r.owner?'—':'<button class="'+(r.blocked?'secondary':'danger')+'" data-block-user="'+esc(r.user_id)+'">'+(r.blocked?'Mở khóa':'Tạm khóa')+'</button>')+'</td></tr>';
  }
  return h+'</tbody></table></div></section>';
}
async function loadAdmin(){
  if(!isOwner||!activeUser||adminLoading)return;
  const myEpoch=epoch;adminLoading=true;adminError='';if(view==='admin')render();
  try{
    const {data,error}=await client.rpc('notflow_admin_list');
    if(myEpoch!==epoch)return;
    if(error)throw error;adminRows=Array.isArray(data)?data:[];
  }catch{if(myEpoch===epoch)adminError='Không tải được danh sách. Kiểm tra quyền chủ sở hữu.';}
  finally{if(myEpoch===epoch){adminLoading=false;if(view==='admin')render();}}
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b||!activeUser||$('workspace').hidden)return;
  if(b.id==='changeEmail'){
    $('oldEmail').textContent=activeUser.email||'—';
    $('newEmail').value='';$('changeEmailStatus').textContent='';
    $('changeEmailStatus').classList.remove('error');$('changeEmailSend').disabled=false;
    $('changeEmailDialog').showModal();return;
  }
  if(b.id==='deleteAccount'){
    if(isOwner||!activeUser.email)return;
    $('deleteRequestEmail').textContent=activeUser.email;
    $('deleteRequestStatus').textContent='';
    $('deleteRequestStatus').classList.remove('error');
    $('deleteRequestSend').disabled=false;
    $('deleteRequestSend').textContent='Gửi email xác nhận';
    $('deleteRequestDialog').showModal();return;
  }
  if(b.id==='requestReset'){
    if(!confirm('Gửi liên kết đổi mật khẩu tới email đăng nhập?'))return;
    const {error}=await client.auth.resetPasswordForEmail(activeUser.email,{redirectTo:redirectUrl});
    toast(error?'Chưa gửi được liên kết. Thử lại sau.':'Hãy kiểm tra email để đổi mật khẩu.');return;
  }
  if(!isOwner)return;
  if(b.id==='adminRefresh'){loadAdmin();return;}
  const target=adminRows.find(x=>x.user_id===b.dataset.blockUser);
  if(!target||target.owner)return;
  if(!confirm((target.blocked?'Mở khóa ':'Tạm khóa ')+target.email+'?'))return;
  b.disabled=true;
  const {error}=await client.rpc('notflow_admin_set_block',{target_id:target.user_id,should_block:!target.blocked});
  toast(error?'Không thực hiện được.':'Đã cập nhật tài khoản.');loadAdmin();
});

function closeEmailChange(){if($('changeEmailDialog').open)$('changeEmailDialog').close();}
$('changeEmailClose').onclick=closeEmailChange;$('changeEmailCancel').onclick=closeEmailChange;
$('changeEmailForm').onsubmit=async e=>{
  e.preventDefault();
  if(!client||!activeUser||!$('changeEmailDialog').open||$('changeEmailSend').disabled)return;
  const address=$('newEmail').value.trim(),current=activeUser.email||'',id=activeUser.id,run=epoch;
  const status=$('changeEmailStatus'),btn=$('changeEmailSend');
  status.classList.remove('error');
  if(!address||address.toLowerCase()===current.toLowerCase()){status.textContent='Hãy nhập email mới khác email hiện tại.';status.classList.add('error');return;}
  btn.disabled=true;status.textContent='Đang gửi xác nhận…';
  try{
    const {data:{session},error:sessionError}=await client.auth.getSession();
    if(sessionError||session?.user?.id!==id||run!==epoch)throw new Error('Invalid session');
    const {error}=await client.auth.updateUser({email:address},{emailRedirectTo:redirectUrl});
    if(error)throw error;
    if(run!==epoch||!$('changeEmailDialog').open)return;
    status.textContent='Đã yêu cầu đổi email. Hãy mở liên kết xác nhận ở cả hộp thư cũ và mới. Sau khi xác minh xong, tải lại NoTFlow.';
  }catch{
    if(run!==epoch||!$('changeEmailDialog').open)return;
    status.textContent='Chưa gửi được yêu cầu. Kiểm tra email, phiên đăng nhập hoặc dịch vụ SMTP.';status.classList.add('error');btn.disabled=false;
  }
};
function closeDeleteRequest(){if($('deleteRequestDialog').open)$('deleteRequestDialog').close();}
$('deleteRequestClose').onclick=closeDeleteRequest;
$('deleteRequestCancel').onclick=closeDeleteRequest;
$('deleteRequestSend').onclick=async()=>{
  if(!activeUser||isOwner||!client||!$('deleteRequestDialog').open||$('deleteRequestSend').disabled)return;
  const id=activeUser.id,myEpoch=epoch;
  const btn=$('deleteRequestSend'),status=$('deleteRequestStatus');
  btn.disabled=true;status.classList.remove('error');status.textContent='Đang gửi email…';
  const result=await window.NoTFlowDeletion.call(client,'request',{expectedUserId:id});
  if(myEpoch!==epoch||!$('deleteRequestDialog').open)return;
  if(result.code==='sent'){
    status.textContent='Đã yêu cầu gửi email. Hãy mở thư từ NoTFlow/Supabase và nhấn liên kết đăng nhập/xác nhận. Kiểm tra cả thư rác. Tài khoản chưa bị xóa.';
    btn.textContent='Đã gửi yêu cầu';
  }else{
    status.textContent=window.NoTFlowDeletion.message(result.code);status.classList.add('error');btn.disabled=false;
  }
};
$('googleSignIn').onclick=googleSignIn;
window.addEventListener('pageshow',event=>{if(event.persisted){googleBusy=false;updateGoogleUI();if(!activeUser&&authMode!=='reset')authMessage('');}});
$('toggleAuth').onclick=()=>{authUI(authMode==='signup'?'login':'signup');authMessage('');};
$('forgotPassword').onclick=()=>{authUI('forgot');authMessage('');};
$('cancelRecovery').onclick=async()=>{if(recovery)await leaveAccount();else{authUI('login');authMessage('');}};
$('authForm').addEventListener('submit',async e=>{
  e.preventDefault();if(!client||googleBusy)return;
  const mode=authMode,email=$('authEmail').value.trim(),password=$('authPassword').value;
  const btn=$('authSubmit');btn.disabled=true;authMessage('Đang xử lý…');
  try{
    let r;
    if(mode==='signup'){
      r=await client.auth.signUp({email,password,options:{emailRedirectTo:redirectUrl}});
      if(r.error)throw r.error;
      if(!r.data.session){authUI('login');authMessage('Hãy kiểm tra email để xác minh tài khoản, sau đó đăng nhập.');}
    }else if(mode==='forgot'){
      r=await client.auth.resetPasswordForEmail(email,{redirectTo:redirectUrl});
      if(r.error)throw r.error;
      authUI('login');authMessage('Nếu email có tài khoản, bạn sẽ nhận được liên kết đặt lại mật khẩu.');
    }else if(mode==='reset'){
      r=await client.auth.updateUser({password});
      if(r.error)throw r.error;
      await leaveAccount('Đã đổi mật khẩu. Đăng nhập lại bằng mật khẩu mới.');
    }else{
      r=await client.auth.signInWithPassword({email,password});
      if(r.error)throw r.error;
    }
  }catch(e){authMessage('Không thể hoàn tất. Kiểm tra email, mật khẩu, xác minh email hoặc thử lại sau.',true);}
  finally{btn.disabled=false;}
});
authUI('login');
if(!validConfig()||!window.supabase?.createClient){
  authMessage('Chưa cấu hình Supabase hoặc thư viện xác thực không tải được. Chủ dự án cần thiết lập config.js theo README.',true);
  $('authSubmit').disabled=true;
}else{
  client=window.supabase.createClient(cfg.supabaseUrl,cfg.supabasePublishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  loadGoogleAvailability();
  client.auth.onAuthStateChange((event,session)=>{
    // Work outside the auth callback to avoid a client-auth lock.
    setTimeout(()=>{
      if(event==='PASSWORD_RECOVERY'){
        googleBusy=false;
        clearWorkspace();recovery=true;authUI('reset');authMessage('Nhập mật khẩu mới.');return;
      }
      if(event==='SIGNED_OUT'){
        googleBusy=false;
        const alreadySignedOut=!activeUser&&$('workspace').hidden;
        clearWorkspace();recovery=false;authUI('login');
        if(!alreadySignedOut)authMessage('Đã đăng xuất.');
        return;
      }
      if(recovery)return;
      if(session?.user){googleBusy=false;updateGoogleUI();openAccount(session.user);}
      else if(event==='INITIAL_SESSION'){clearWorkspace();authUI('login');authMessage('');}
    },0);
  });
}
