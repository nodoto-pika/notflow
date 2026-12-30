'use strict';
window.NoTFlowRoles={
  async call(client,step,{action,target,token,confirm,expectedUserId}={}){
    try{
      const {data:{session},error}=await client.auth.getSession();
      if(error||!session?.access_token||!session.user?.id||(expectedUserId&&session.user.id!==expectedUserId))return {code:'unauthorized'};
      const cfg=window.NOTFLOW_CONFIG;
      const response=await fetch(cfg.supabaseUrl.replace(/\/$/,'')+'/functions/v1/role-management',{
        method:'POST',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
        headers:{'Content-Type':'application/json',apikey:cfg.supabasePublishableKey,Authorization:'Bearer '+session.access_token},
        body:JSON.stringify({step,...(step==='request'?{action,target}:{token}),...(confirm===true?{confirm:true}:{})})
      });
      const result=await response.json();
      if(!response.ok&&['sent','recipient_sent','ready','completed'].includes(result.code))return {code:'unavailable'};
      return result;
    }catch{return {code:'unavailable'};}
  },
  label(action){return ({grant_admin:'Bổ nhiệm quản trị viên',revoke_admin:'Thu hồi quyền quản trị',transfer_owner:'Chuyển quyền Chủ sở hữu'})[action]||'Thay đổi quyền';},
  message(code){
    return ({unauthorized:'Vui lòng đăng nhập lại.',forbidden:'Không có quyền hoặc tài khoản mục tiêu không còn đủ điều kiện.',rate_limited:'Hãy chờ ít nhất 60 giây trước khi yêu cầu lại.',email_failed:'Chưa gửi được email xác nhận. Chưa thay đổi quyền; hãy kiểm tra SMTP hoặc yêu cầu lại.',invalid:'Liên kết không hợp lệ, đã dùng, hết hạn hoặc không thuộc tài khoản đang đăng nhập.',unavailable:'Dịch vụ chưa phản hồi. Vui lòng thử lại.'})[code]||'Không thể hoàn tất yêu cầu.';
  }
};
