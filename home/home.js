'use strict';
(async()=>{
 const specs=[['flowState',window.NOTFLOW_CONFIG?.supabaseUrl,window.NOTFLOW_CONFIG?.supabasePublishableKey,'nf_ops_status'],['teamState',window.NOTTEAM_CLOUD?.url,window.NOTTEAM_CLOUD?.key,'nt_ops_status']];
 for(const [id,url,key,method] of specs){const el=document.getElementById(id);try{if(!url||!key)throw Error();const r=await fetch(url.replace(/\/$/,'')+'/rest/v1/rpc/'+method,{method:'POST',headers:{apikey:key,'Content-Type':'application/json',...(!key.startsWith('sb_publishable_')?{Authorization:'Bearer '+key}:{})},body:'{}',cache:'no-store'});const d=await r.json();if(!r.ok||!d.ok)throw Error();el.textContent=d.maintenance?'Đang bảo trì':'Kết nối cơ sở dữ liệu hoạt động';el.dataset.state=d.maintenance?'maintenance':'ok';}catch{el.textContent='Chưa xác minh được kết nối';}}
})();
