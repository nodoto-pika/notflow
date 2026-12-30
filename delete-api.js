'use strict';
// Requests carry only a signed-in user's JWT. The server derives user ID/email.
window.NoTFlowDeletion = {
  async call(authClient, action, {token, expectedUserId, confirm}={}) {
    try {
      const {data:{session},error}=await authClient.auth.getSession();
      if(error||!session?.access_token||!session.user?.id||(expectedUserId&&session.user.id!==expectedUserId))return {code:'unauthorized'};
      const cfg=window.NOTFLOW_CONFIG;
      const response=await fetch(cfg.supabaseUrl.replace(/\/$/,'')+'/functions/v1/account-deletion',{
        method:'POST',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
        headers:{'Content-Type':'application/json',apikey:cfg.supabasePublishableKey,Authorization:'Bearer '+session.access_token},
        body:JSON.stringify({action,...(token?{token}:{}),...(confirm===true?{confirm:true}:{})})
      });
      const result=await response.json();
      if(!response.ok&&['sent','ready','deleted'].includes(result.code))return {code:'unavailable'};
      return result;
    }catch{return {code:'unavailable'};}
  },
  message(code){
    return ({
      unauthorized:'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.',
      forbidden:'Tài khoản này không thể tự xóa. Hãy liên hệ quản trị.',
      rate_limited:'Vui lòng đợi ít nhất 60 giây trước khi gửi lại.',
      email_failed:'Chưa gửi được email xác nhận. Hãy thử lại sau hoặc liên hệ quản trị để kiểm tra dịch vụ email.',
      invalid:'Liên kết không hợp lệ, đã dùng, hết hạn hoặc không thuộc tài khoản đang đăng nhập. Hãy yêu cầu liên kết mới.',
      unavailable:'Chưa kết nối được dịch vụ. Vui lòng thử lại sau.'
    })[code]||'Không thể hoàn tất yêu cầu. Vui lòng thử lại sau.';
  }
};
