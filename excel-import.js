'use strict';
(function(){
const core=window.NoTFlowExcelCore,dialog=$('excelDialog'),file=$('excelFile'),rowsEl=$('excelRows');let sheets=[],items=[],userEpoch=-1,userId=null,readRun=0,busy=false;
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const current=()=>!!activeUser&&!$('workspace').hidden&&epoch===userEpoch&&activeUser.id===userId;
function say(msg,error=false){$('excelStatus').textContent=msg;$('excelStatus').classList.toggle('excel-error',error);}
function clear(){readRun++;sheets=[];items=[];busy=false;file.value='';$('excelSheet').replaceChildren();rowsEl.replaceChildren();$('excelReview').hidden=true;$('excelNotes').textContent='';$('excelSummary').textContent='Chưa chọn file';$('excelApply').disabled=true;say('');userEpoch=-1;userId=null;}
function close(){if(dialog.open)dialog.close();clear();}
window.NoTFlowExcel={close};
dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
$('excelClose').onclick=close;$('excelCancel').onclick=close;
document.addEventListener('click',e=>{if(!e.target.closest('[data-excel]')||!activeUser||$('workspace').hidden)return;if(!core){toast('Không tải được bộ đọc Excel. Hãy tải lại trang.');return;}clear();userEpoch=epoch;userId=activeUser.id;dialog.showModal();});
function summarize(){
 const selected=items.filter(t=>t.selected),invalid=selected.filter(t=>!core.isValid(t)).length;let result;
 if(!invalid)try{result=core.merge(state.tasks,selected,()=> 'preview');}catch{}
 const n=result?.added.length??0,cap=state.tasks.length+n>1000;
 $('excelSummary').textContent=selected.length+' đã chọn · '+(invalid?invalid+' cần sửa':n+' lịch mới')+(result?.skipped?' · '+result.skipped+' ngày trùng bỏ qua':'')+(cap?' · Vượt giới hạn 1.000 lịch':'');
 $('excelApply').disabled=busy||!current()||!selected.length||!!invalid||!n||cap;
}
function label(txt,control){const l=el('label',undefined,'excel-field');l.append(el('span',txt),control);return l;}
function draw(){
 rowsEl.replaceChildren();const fragment=document.createDocumentFragment();
 for(let i=0;i<items.length;i++){
  const t=items[i],box=el('article',undefined,'excel-row'),top=el('div',undefined,'excel-row-head'),checked=el('input');checked.type='checkbox';checked.checked=t.selected;checked.setAttribute('aria-label','Chọn lịch '+(i+1));top.append(label('Nhập lịch '+(i+1),checked),el('span',t.source,'muted small'));box.append(top);
  const name=el('input');name.value=t.name;name.maxLength=100;name.placeholder='Tên hoạt động';name.setAttribute('aria-label','Tên hoạt động '+(i+1));box.append(label('Nội dung',name));
  const pair=el('div',undefined,'excel-pair'),start=el('input'),end=el('input');start.type=end.type='time';start.value=t.start;end.value=t.end;start.setAttribute('aria-label','Giờ bắt đầu');end.setAttribute('aria-label','Giờ kết thúc');pair.append(label('Bắt đầu',start),label('Kết thúc',end));box.append(pair);
  const cat=el('select');for(const [k,v] of Object.entries(cats)){const op=el('option',v[0]);op.value=k;cat.append(op);}cat.value=t.cat;box.append(label('Nhóm hoạt động',cat));
  const dayBox=el('div',undefined,'excel-days'),dayLabel=el('span','Lặp theo ngày','excel-day-label');box.append(dayLabel,dayBox);for(let d=0;d<7;d++){const b=el('button',short[d]);b.type='button';b.setAttribute('aria-label',days[d]);b.setAttribute('aria-pressed',String(t.days.includes(d)));b.classList.toggle('chosen',t.days.includes(d));b.onclick=()=>{t.days=t.days.includes(d)?t.days.filter(x=>x!==d):[...t.days,d].sort();b.setAttribute('aria-pressed',String(t.days.includes(d)));b.classList.toggle('chosen',t.days.includes(d));refresh();};dayBox.append(b);}
  const hint=el('p',undefined,'excel-row-hint');box.append(hint);
  function refresh(){const valid=core.isValid(t);hint.textContent=t.selected&&!valid?'Cần đủ tên, giờ khác nhau và ít nhất một ngày.':'';box.classList.toggle('needs-fix',t.selected&&!valid);box.classList.toggle('excluded',!t.selected);summarize();}
  checked.onchange=()=>{t.selected=checked.checked;refresh();};name.oninput=()=>{t.name=name.value;refresh();};start.oninput=()=>{t.start=start.value;refresh();};end.oninput=()=>{t.end=end.value;refresh();};cat.onchange=()=>{t.cat=cat.value;refresh();};
  if(t.selected&&!core.isValid(t)){box.classList.add('needs-fix');hint.textContent='Cần đủ tên, giờ khác nhau và ít nhất một ngày.';}if(!t.selected)box.classList.add('excluded');
  fragment.append(box);
 }
 rowsEl.append(fragment);summarize();
}
function chooseSheet(){
 const sel=$('excelSheet').value;const list=sel==='all'?sheets:sheets.filter((_,i)=>String(i)===sel);
 items=list.flatMap(s=>s.result.items.map(t=>({...t,days:t.days.slice()})));
 $('excelNotes').textContent=list.map(s=>s.name+': '+(s.result.kind==='list'?'bảng danh sách':s.result.kind==='matrix'?'bảng tuần':'chưa nhận diện')+' · '+s.result.items.length+' mục. '+s.result.notes.join(' ')).join(' ');
 $('excelReview').hidden=false;if(items.length>1000){items=[];say('Có hơn 1.000 lịch. Chọn từng trang tính để nhập.',true);}else say(items.length?'Đã nhận diện '+items.length+' mục. Xem trước và chỉnh sửa nếu cần.':'Không nhận diện được lịch trong trang tính này.',!items.length);draw();
}
$('excelSheet').onchange=()=>{if(!busy&&current())chooseSheet();};
$('excelSelectAll').onclick=()=>{items.forEach(t=>t.selected=true);draw();};$('excelSelectNone').onclick=()=>{items.forEach(t=>t.selected=false);draw();};
file.onchange=async()=>{
 const f=file.files?.[0];if(!f||!current())return;const run=++readRun;busy=true;sheets=[];items=[];rowsEl.replaceChildren();$('excelReview').hidden=true;$('excelApply').disabled=true;$('excelSummary').textContent='Đang đọc file…';say('Đang đọc và nhận diện '+f.name+'…');
 try{
  const read=await core.readFile(f);if(run!==readRun||!current()||!dialog.open)return;
  sheets=read.map(s=>({...s,result:core.recognize(s)}));const select=$('excelSheet');select.replaceChildren();
  for(let i=0;i<sheets.length;i++){const s=sheets[i],op=el('option',s.name+' ('+s.result.items.length+' mục)');op.value=String(i);select.append(op);}
  if(sheets.length>1){const op=el('option','Tất cả trang tính');op.value='all';select.append(op);}
  select.value=String(Math.max(0,sheets.findIndex(s=>s.result.items.length)));busy=false;chooseSheet();
 }catch(e){if(run===readRun&&current()){say(e?.message||'Không đọc được file. Kiểm tra định dạng.',true);$('excelSummary').textContent='Chưa có lịch để nhập';}}
 finally{if(run===readRun){busy=false;file.value='';summarize();}}
};
$('excelTemplate').onclick=()=>{
 const data='\uFEFFThứ,Bắt đầu,Kết thúc,Nội dung,Nhóm\r\nThứ 2,07:00,08:00,Học Toán,Tự học\r\n"Thứ 3; Thứ 5",14:00,15:30,Lập trình,Python / AI\r\nChủ nhật,16:00,17:00,Vận động,Vận động\r\n',url=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'})),a=el('a');a.href=url;a.download='NoTFlow-mau-nhap-lich.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('excelApply').onclick=()=>{
 if(!current()||busy)return;if(conflict){say('Đang có xung đột đồng bộ. Đóng bảng nhập, xử lý Đồng bộ rồi thử lại.',true);return;}
 const chosen=items.filter(t=>t.selected);if(!chosen.length||chosen.some(t=>!core.isValid(t)))return;
 try{
  const {added,skipped}=core.merge(state.tasks,chosen,uid);if(!added.length){say('Không còn lịch mới để nhập.',true);return;}
  const next={...state,tasks:[...state.tasks,...added]};if(!valid(next)||new Blob([JSON.stringify(next)]).size>4700000){say('Dữ liệu vượt giới hạn, hãy giảm số lịch nhập.',true);return;}
  if(!confirm('Thêm '+added.length+' lịch mới vào tài khoản hiện tại? Lịch cũ được giữ nguyên.'+(skipped?' Bỏ qua '+skipped+' ngày trùng.':'')))return;
  if(!current())return;state=next;persist();close();view='week';render();window.scrollTo(0,0);toast('Đã thêm '+added.length+' lịch. Đang đồng bộ.');
 }catch{say('Chưa thể nhập lịch. Kiểm tra dữ liệu và thử lại.',true);}
};
})();
