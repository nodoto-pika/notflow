'use strict';
// Anonymous aggregate categories only. At most one visit per tab per 30 minutes.
(function(){
  if(!client)return;
  $('adminNav').onclick=()=>window.open(new URL('./admin/',location.href).href,'_blank','noopener,noreferrer');
  async function record(){
    if(document.visibilityState!=='visible')return;
    try{const key='notflow-visit-v21',last=Number(sessionStorage.getItem(key)||0);if(Date.now()-last<30*60*1000)return;sessionStorage.setItem(key,String(Date.now()));}catch{return;}
    let source='direct';try{if(document.referrer){const host=new URL(document.referrer).hostname.toLowerCase();if(host===location.hostname)source='direct';else if(/(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.com)$/.test(host))source='search';else if(/(^|\.)(facebook\.com|instagram\.com|tiktok\.com|youtube\.com|youtu\.be|x\.com|twitter\.com|reddit\.com|zalo\.me)$/.test(host))source='social';else if(/(^|\.)github\.com$/.test(host))source='github';else source='other';}}catch{}
    const ua=navigator.userAgent||'';const device=/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)||(/Macintosh/i.test(ua)&&navigator.maxTouchPoints>1)?'tablet':/Mobi|iPhone|Android/i.test(ua)?'mobile':ua?'desktop':'other';
    let region='unknown';try{const tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';region=/^Asia\/(Ho_Chi_Minh|Saigon)$/.test(tz)?'vn':tz.startsWith('Asia/')?'asia':tz.startsWith('Europe/')?'europe':tz.startsWith('America/')?'america':/^(Australia|Pacific)\//.test(tz)?'oceania':tz.startsWith('Africa/')?'africa':'unknown';}catch{}
    try{const {error}=await client.rpc('notflow_record_visit',{p_source:source,p_device:device,p_region:region});if(error)sessionStorage.removeItem('notflow-visit-v21');}catch{try{sessionStorage.removeItem('notflow-visit-v21');}catch{}}
  }
  record();document.addEventListener('visibilitychange',record);
})();
