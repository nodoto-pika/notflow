'use strict';
(async()=>{
  const $=id=>document.getElementById(id),cfg=window.NOTFLOW_CONFIG||{};
  const url=new URL(location.href);
  let token=url.searchParams.get('confirmation')||'';
  // The secret is held only in memory, not persisted or sent to analytics.
  url.searchParams.delete('confirmation');
  history.replaceState(null,'',url.pathname+url.search+url.hash);
  const status=$('deleteStatus'),details=$('deleteDetails'),btn=$('deleteConfirm'),check=$('deleteConsent');
  const showError=code=>{status.textContent=window.NoTFlowDeletion.message(code);status.classList.add('error');details.hidden=true;btn.disabled=true;};
  if(!/^[0-9a-f]{64}$/.test(token)){showError('invalid');return;}
  if(!window.supabase||!cfg.supabaseUrl||!cfg.supabasePublishableKey){showError('unavailable');return;}
  const authClient=window.supabase.createClient(cfg.supabaseUrl,cfg.supabasePublishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  try {
    const {data:{session},error}=await authClient.auth.getSession();
    if(error||!session?.user?.id){showError('unauthorized');return;}
    const expectedUserId=session.user.id;
    const result=await window.NoTFlowDeletion.call(authClient,'preview',{token,expectedUserId});
    if(result.code!=='ready'){showError(result.code);return;}
    $('deleteEmail').textContent=result.email;
    status.textContent='Liên kết hợp lệ. Tài khoản chưa bị xóa.';
    details.hidden=false;
    let busy=false;
    check.onchange=()=>{btn.disabled=!check.checked||busy;};
    btn.onclick=async()=>{
      if(busy||!check.checked)return;
      busy=true;btn.disabled=true;check.disabled=true;status.classList.remove('error');status.textContent='Đang xóa tài khoản…';
      const r=await window.NoTFlowDeletion.call(authClient,'confirm',{token,expectedUserId,confirm:true});
      if(r.code==='deleted'){
        token='';details.hidden=true;$('deleteTitle').textContent='Tài khoản đã được xóa';
        status.textContent='Tài khoản NoTFlow và dữ liệu cá nhân của bạn đã được xóa. Bạn có thể đóng trang này.';
        try{await authClient.auth.signOut({scope:'local'});}catch{}
        return;
      }
      if(['unauthorized','forbidden','invalid'].includes(r.code)){showError(r.code);return;}
      status.textContent=window.NoTFlowDeletion.message(r.code);status.classList.add('error');
      busy=false;check.disabled=false;btn.disabled=!check.checked;
    };
  } catch {showError('unavailable');}
})();
