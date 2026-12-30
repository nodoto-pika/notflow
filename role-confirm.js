'use strict';
(async()=>{
  const $=id=>document.getElementById(id),cfg=window.NOTFLOW_CONFIG||{};
  const url=new URL(location.href);
  let token=url.searchParams.get('confirmation')||'';
  url.searchParams.delete('confirmation');
  history.replaceState(null,'',url.pathname+url.search+url.hash);
  const roles=window.NoTFlowRoles,status=$('roleStatus'),details=$('roleDetails'),btn=$('roleConfirm'),check=$('roleConsent');
  function fail(code){status.textContent=roles.message(code);status.classList.add('error');details.hidden=true;btn.disabled=true;}
  if(!/^[0-9a-f]{64}$/.test(token)){fail('invalid');return;}
  if(!window.supabase||!cfg.supabaseUrl||!cfg.supabasePublishableKey){fail('unavailable');return;}
  const api=window.supabase.createClient(cfg.supabaseUrl,cfg.supabasePublishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  try{
    const {data:{session},error}=await api.auth.getSession();
    if(error||!session?.user?.id){fail('unauthorized');return;}
    const expectedUserId=session.user.id;
    const r=await roles.call(api,'preview',{token,expectedUserId});
    if(r.code!=='ready'){fail(r.code);return;}
    if(!['grant_admin','revoke_admin','transfer_owner'].includes(r.action)||!['owner','recipient'].includes(r.stage)){fail('invalid');return;}
    $('roleTitle').textContent=roles.label(r.action);
    $('roleOwner').textContent=r.ownerEmail;$('roleTarget').textContent=r.targetEmail;
    const explain={
      grant_admin:'Quản trị viên có thể xem thống kê, thông tin tài khoản và cấm, mở khóa hoặc xóa người dùng thường. Không được xem lịch riêng, cấp quyền hay chuyển Owner.',
      revoke_admin:'Tài khoản được chỉ định sẽ mất quyền truy cập trang quản trị; dữ liệu cá nhân vẫn giữ nguyên.',
      transfer_owner:'Tài khoản được chỉ định sẽ thay Chủ sở hữu hiện tại, có toàn quyền phân vai và quản trị NoTFlow. Tài khoản Chủ sở hữu cũ trở thành người dùng thường, không bị xóa tự động. Không chuyển dữ liệu cá nhân giữa hai tài khoản.'
    };
    $('roleExplanation').textContent=explain[r.action]+(r.stage==='owner'&&r.action!=='revoke_admin'?' Sau khi bạn xác nhận, hệ thống sẽ gửi email cho người được chỉ định. Quyền chỉ thay đổi sau khi người đó chấp nhận.':'');
    status.textContent=r.stage==='owner'?'Xác minh của Chủ sở hữu — kiểm tra kỹ trước khi xác nhận.':'Xác minh của người nhận — bạn có thể từ chối bằng cách không xác nhận.';
    btn.textContent=r.stage==='owner'&&r.action!=='revoke_admin'?'Xác nhận và gửi lời mời':'Xác nhận thay đổi quyền';
    details.hidden=false;
    let busy=false;
    check.onchange=()=>{btn.disabled=busy||!check.checked;};
    btn.onclick=async()=>{
      if(busy||!check.checked)return;
      busy=true;btn.disabled=true;check.disabled=true;status.classList.remove('error');status.textContent='Đang xử lý…';
      const result=await roles.call(api,'confirm',{token,expectedUserId,confirm:true});
      if(result.code==='recipient_sent'||result.code==='completed'){
        token='';details.hidden=true;
        status.textContent=result.code==='recipient_sent'?'Đã gửi yêu cầu cho người nhận. Quyền hiện tại chưa thay đổi.':'Đã cập nhật quyền thành công. Mở lại trang quản trị để xem vai trò mới.';
        return;
      }
      if(['invalid','forbidden','unauthorized','email_failed'].includes(result.code)){fail(result.code);return;}
      busy=false;check.disabled=false;btn.disabled=!check.checked;status.textContent=roles.message(result.code);status.classList.add('error');
    };
  }catch{fail('unavailable');}
})();
