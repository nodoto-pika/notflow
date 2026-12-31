// Public install support and connection feedback.
if('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('./sw.js').catch(()=>{});
function flowConnectionNotice(){
 const message=document.getElementById('offlineNotice');
 if(message)message.hidden=navigator.onLine;
}
window.addEventListener('online',flowConnectionNotice);
window.addEventListener('offline',flowConnectionNotice);
flowConnectionNotice();