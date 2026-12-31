'use strict';
window.NoTSecurity=(()=>{
 const make=(tag,text,attrs={})=>{const el=document.createElement(tag);if(text!==null)el.textContent=text;for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el;};
 let openDialog=null;
 async function factorList(api){const {data,error}=await api.auth.mfa.listFactors();if(error)throw error;return (data?.totp||[]).filter(x=>x.status==='verified');}
 function promptCode(api,factor,details=null){
  if(openDialog)return Promise.resolve(false);
  return new Promise(resolve=>{
   const dialog=make('dialog',null,{'aria-labelledby':'notMfaHeading'});openDialog=dialog;
   dialog.style.maxWidth='min(440px,94vw)';dialog.style.width='100%';
   const form=make('form',null);form.append(make('h2',details?'Thiết lập xác thực hai bước':'Xác minh bảo mật',{id:'notMfaHeading'}),make('p',details?'Quét mã bằng ứng dụng Authenticator hoặc nhập khóa bên dưới. Không chia sẻ mã QR hoặc khóa này.':'Nhập mã 6 chữ số từ ứng dụng Authenticator của bạn.'));
   if(details){
    const img=make('img',null,{alt:'Mã QR để thiết lập Authenticator',width:'180',height:'180'});
    if(typeof details.qr_code==='string'&&details.qr_code.startsWith('data:image/')){img.src=details.qr_code;form.append(img);}
    const secret=make('code',String(details.secret||''));secret.style.overflowWrap='anywhere';form.append(make('p','Khóa cài đặt thủ công:'),secret);
   }
   const label=make('label','Mã xác minh');const input=make('input',null,{inputmode:'numeric',autocomplete:'one-time-code',pattern:'[0-9]{6}',required:'',maxlength:'6'});label.append(input);
   const msg=make('p','',{'role':'status','aria-live':'polite'});const actions=make('div',null,{class:'actions'});
   const cancel=make('button','Hủy',{type:'button'}),verify=make('button','Xác minh',{type:'submit',class:'primary'});actions.append(cancel,verify);form.append(label,msg,actions);dialog.append(form);document.body.append(dialog);
   let done=false;function finish(ok){if(done)return;done=true;input.value='';dialog.close();dialog.remove();openDialog=null;resolve(ok);}
   cancel.onclick=()=>finish(false);dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
   form.onsubmit=async e=>{e.preventDefault();if(!/^\d{6}$/.test(input.value))return;verify.disabled=true;cancel.disabled=true;msg.textContent='Đang xác minh…';try{
    const {error}=await api.auth.mfa.challengeAndVerify({factorId:factor,code:input.value});input.value='';if(error)throw error;finish(true);
   }catch{msg.textContent='Mã không hợp lệ hoặc đã hết hạn. Thử lại với mã mới.';input.focus();}finally{verify.disabled=false;cancel.disabled=false;}};
   dialog.showModal();input.focus();
  });
 }
 async function ensure(api){
  const {data,error}=await api.auth.mfa.getAuthenticatorAssuranceLevel();if(error)throw error;
  if(data?.currentLevel==='aal2'||data?.nextLevel!=='aal2')return true;
  const factors=await factorList(api);if(!factors.length)return false;
  return promptCode(api,factors[0].id);
 }
 async function setup(api){
  const factors=await factorList(api);if(factors.length)return ensure(api);
  const {data,error}=await api.auth.mfa.enroll({factorType:'totp',friendlyName:'NoT Admin '+new Date().toISOString().slice(0,10)});if(error||!data?.id||!data.totp)throw Error('enrollment');
  const ok=await promptCode(api,data.id,data.totp);
  if(!ok)await api.auth.mfa.unenroll({factorId:data.id}).catch(()=>{});
  return ok;
 }
 return {ensure,setup,factorList};
})();
