'use strict';
(()=>{
 const n=(tag,txt,cls)=>{const el=document.createElement(tag);if(txt!==undefined)el.textContent=txt;if(cls)el.className=cls;return el;};
 const panel=n('section');panel.id='opsCenter';panel.hidden=true;
 panel.innerHTML='<div class="section-head"><div><h2>Trung tâm hệ thống</h2><p class="muted">Bảo mật, bảo trì, bản sao và yêu cầu hỗ trợ</p></div><a href="../home/">Trang chủ NoT App ↗</a></div><article class="panel"><div class="section-head"><div><h3>Bảo mật chủ ứng dụng</h3><p id="opsMfaState" class="muted small">Kiểm tra xác thực hai bước…</p></div><button id="opsEnableMfa" class="primary">Thiết lập / xác minh 2FA</button></div><p class="muted small">Dùng mã TOTP từ Authenticator. Giữ thiết bị và phương án khôi phục tài khoản an toàn. Trung tâm hệ thống cần phiên xác minh 2FA; tài khoản thường không có quyền.</p></article><div class="actions" style="justify-content:flex-start;margin-bottom:12px"><button id="opsFlow" class="primary">NoTFlow</button><button id="opsTeam">NoTTeam</button><button id="opsRefresh">Làm mới trạng thái</button></div><p id="opsStatus" class="status" role="status" aria-live="polite"></p><div id="opsContent"></div>';
 const footer=document.querySelector('#dashboard main footer');footer.before(panel);
 const link=n('a','Trung tâm hệ thống');link.href='#opsCenter';link.className='back';link.style.marginTop='0';link.hidden=true;document.querySelector('#dashboard aside').append(link);
 const el=id=>document.getElementById(id);let app='flow',busy=false,run=0,seen='';
 const labels={bug:'Báo lỗi',account:'Tài khoản',suggestion:'Góp ý',other:'Khác'},states={new:'Mới',working:'Đang xử lý',closed:'Đã đóng'};
 function message(v,error=false){el('opsStatus').textContent=v;el('opsStatus').classList.toggle('error',error);}
 function button(text,fn,danger=false){const b=n('button',text,danger?'danger':'');b.type='button';b.onclick=fn;return b;}
 function allowed(){return authorized&&currentRole==='owner'&&!!sessionUser;}
 async function call(op,args={}){
  if(!allowed())throw Error('forbidden');
  if(app==='team'){if(!teamAllowed())throw Error('forbidden');return teamCall({op:'ops',action:op,...args});}
  const p={p_op:op};if(op==='maintenance'){p.p_enabled=args.enabled;p.p_message=args.message;}if(op==='ticket'){p.p_ticket=args.ticket;p.p_status=args.status;}
  return rpc('nf_ops_admin',p);
 }
 async function refresh(){
  if(!allowed()||busy)return;const token=++run;busy=true;const content=el('opsContent');content.replaceChildren();message('Đang tải…');
  try{const factors=await NoTSecurity.factorList(api);if(token!==run||!allowed())return;
   el('opsMfaState').textContent=factors.length?'Đã đăng ký Authenticator.':'Chưa thiết lập Authenticator.';
   const verified=await rpc('nf_ops_mfa_ok',{p_required:true});
   if(token!==run||!allowed())return;
   if(!verified){message('Thiết lập hoặc xác minh 2FA để mở trung tâm hệ thống.');return;}
   el('opsMfaState').textContent='Phiên hiện tại đã xác minh hai bước.';
   const data=await call('overview');if(token!==run||!allowed())return;if(!data?.ok)throw Error('forbidden');render(data);message('Cập nhật lúc '+new Date().toLocaleString('vi-VN'));
  }catch{if(token===run&&allowed())message('Không tải được dữ liệu. Kiểm tra quyền, kết nối hoặc xác minh 2FA.',true);}
  finally{if(token===run)busy=false;}
 }
 async function mutate(op,args){if(busy||!allowed())return;busy=true;const token=++run;message('Đang lưu…');try{const d=await call(op,args);if(token!==run||!allowed())return;if(!d.ok)throw Error();render(d);message('Đã cập nhật.');}catch{if(token===run)message('Không xác nhận được thay đổi. Làm mới trước khi thử lại.',true);}finally{if(token===run)busy=false;}}
 function render(d){
  const root=el('opsContent');root.replaceChildren();const metrics=n('div',undefined,'metrics');
  const errors=d.errors||[],tickets=d.tickets||[];
  for(const [label,value,caption] of [['Cơ sở dữ liệu','Có phản hồi','Kiểm tra tại thời điểm tải'],['Bản sao 7 ngày',d.backups,'Dữ liệu lịch / nhóm'],['Lỗi ghi nhận',errors.reduce((a,x)=>a+Number(x.count),0),'Nhóm lỗi trong 7 ngày'],['Yêu cầu mở',tickets.filter(x=>x.status!=='closed').length,'Trong 60 yêu cầu gần nhất']]){
   const a=n('article');a.append(n('span',label),n('strong',String(value)),n('small',caption));metrics.append(a);
  }root.append(metrics);
  const maint=n('article',undefined,'panel');maint.append(n('h3','Chế độ bảo trì'),n('p',d.config.maintenance?'Đang bật — người dùng thấy thông báo và các ghi lịch chính bị từ chối.':'Đang tắt — người dùng có thể sử dụng ứng dụng bình thường.','muted'));
  const input=n('input');input.maxLength=300;input.placeholder='Thông báo bảo trì (tối đa 300 ký tự)';input.value=d.config.message||'';input.style.width='100%';input.style.margin='12px 0';
  maint.append(input,button(d.config.maintenance?'Tắt bảo trì':'Bật bảo trì',()=>{const next=!d.config.maintenance;if(confirm((next?'Bật':'Tắt')+' bảo trì '+(app==='flow'?'NoTFlow':'NoTTeam')+'?'))mutate('maintenance',{enabled:next,message:input.value.trim()});},!d.config.maintenance));root.append(maint);
  const err=n('article',undefined,'panel');err.append(n('h3','Lỗi ghi nhận · 7 ngày'),n('p','Chỉ lưu loại lỗi và thời điểm theo khoảng 10 phút, không lưu nội dung lịch, mật khẩu hoặc stack trace.','muted small'));
  if(!errors.length)err.append(n('p','Chưa ghi nhận lỗi.', 'muted'));else for(const x of errors){const row=n('div',undefined,'stat-line');row.append(n('span',x.day+' · '+({js_error:'Lỗi JavaScript',promise_error:'Lỗi tác vụ',sync_error:'Lỗi đồng bộ'})[x.code]),n('strong',String(x.count)));err.append(row);}root.append(err);
  const support=n('article',undefined,'panel');support.append(n('h3','Yêu cầu hỗ trợ'),n('p','Chỉ chủ ứng dụng xem nội dung. Có thể phản hồi qua email nếu người gửi cung cấp.','muted small'));
  if(!tickets.length)support.append(n('p','Chưa có yêu cầu.','muted'));for(const x of tickets){const card=n('div',undefined,'panel');card.style.margin='12px 0';card.append(n('strong',labels[x.category]||x.category),n('p',new Date(x.created_at).toLocaleString('vi-VN')+' · '+(states[x.status]||x.status),'muted small'),n('p',x.body),n('p',x.contact||'Không cung cấp địa chỉ email','muted small'));card.style.overflowWrap='anywhere';const bar=n('div',undefined,'actions');for(const opt of Object.keys(states))if(opt!==x.status)bar.append(button(states[opt],()=>mutate('ticket',{ticket:x.id,status:opt})));if(x.contact&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.contact)){const a=n('a','Phản hồi email');a.href='mailto:'+encodeURIComponent(x.contact)+'?subject='+encodeURIComponent('NoT App · Phản hồi hỗ trợ');bar.append(a);}card.append(bar);support.append(card);}root.append(support);
  const audit=n('article',undefined,'panel');audit.append(n('h3','Nhật ký vận hành'));for(const x of d.audit||[])audit.append(n('p',new Date(x.at).toLocaleString('vi-VN')+' · '+x.action,'muted small'));if(!d.audit?.length)audit.append(n('p','Chưa có thao tác.','muted'));root.append(audit);
 }
 el('opsEnableMfa').onclick=async()=>{if(!allowed()||busy)return;busy=true;el('opsEnableMfa').disabled=true;message('Đang chuẩn bị 2FA…');try{const ok=await NoTSecurity.setup(api);message(ok?'Đã xác minh 2FA.':'Chưa hoàn thành thiết lập.');}catch{message('Không thiết lập được Authenticator. Kiểm tra cấu hình MFA trong Supabase.',true);}finally{busy=false;el('opsEnableMfa').disabled=false;refresh();}};
 function switchApp(next){if(busy||!allowed())return;app=next;el('opsFlow').classList.toggle('primary',app==='flow');el('opsTeam').classList.toggle('primary',app==='team');refresh();}
 el('opsFlow').onclick=()=>switchApp('flow');el('opsTeam').onclick=()=>switchApp('team');el('opsRefresh').onclick=refresh;link.onclick=()=>refresh();
 function sync(){const key=allowed()?sessionUser:'';panel.hidden=!key;link.hidden=!key;el('opsTeam').hidden=!teamAllowed();if(key!==seen){seen=key;++run;busy=false;el('opsContent').replaceChildren();message('');app='flow';if(key)refresh();}}
 setInterval(sync,500);sync();
})();
