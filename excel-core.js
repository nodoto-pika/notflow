/* NoTFlow: bounded local XLSX/CSV reader and weekly timetable recognition. */
(function(root){
'use strict';
const MAX_FILE=8*1024*1024,MAX_XML=16*1024*1024,MAX_TOTAL=32*1024*1024,MAX_ROWS=2000,MAX_COLS=80;
const fail=s=>{throw new Error(s)};
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().trim().replace(/[\s\u00a0]+/g,' ');
const key=v=>norm(v).replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
const str=v=>String(v??'').trim();
function unzip(buffer){
 const a=new Uint8Array(buffer),d=new DataView(buffer),u16=p=>d.getUint16(p,true),u32=p=>d.getUint32(p,true);
 if(a.length>MAX_FILE||a.length<22)fail('File Excel quá lớn hoặc không hợp lệ (tối đa 8 MB).');
 let e=-1;for(let p=a.length-22;p>=Math.max(0,a.length-65557);p--)if(u32(p)===0x06054b50&&p+22+u16(p+20)===a.length){e=p;break;}
 if(e<0||u16(e+4)||u16(e+6)||u16(e+8)!==u16(e+10))fail('Không đọc được file .xlsx (có thể bị mã hóa).');
 const count=u16(e+10),size=u32(e+12),offset=u32(e+16),entries=new Map();let p=offset,total=0;
 if(count>1500||offset+size>e)fail('Cấu trúc file Excel không được hỗ trợ.');
 for(let i=0;i<count;i++){
  if(p+46>e||u32(p)!==0x02014b50)fail('File Excel bị lỗi.');
  const flag=u16(p+8),method=u16(p+10),packed=u32(p+20),raw=u32(p+24),nl=u16(p+28),xl=u16(p+30),cl=u16(p+32),loc=u32(p+42),next=p+46+nl+xl+cl;
  if(next>e||loc+30>a.length||flag&1)fail('File Excel bị lỗi hoặc có mật khẩu.');
  const name=new TextDecoder().decode(a.slice(p+46,p+46+nl));if(entries.has(name))fail('File Excel có mục trùng.');
  entries.set(name,{method,packed,raw,loc});p=next;
 }
 return async name=>{
  let x=entries.get(name);if(!x)return null;if(x.raw>MAX_XML||total+x.raw>MAX_TOTAL)fail('Dữ liệu Excel quá lớn. Hãy chia nhỏ file.');
  const l=x.loc;if(u32(l)!==0x04034b50)fail('File Excel bị lỗi.');
  const start=l+30+u16(l+26)+u16(l+28);if(start+x.packed>a.length)fail('File Excel bị lỗi.');
  const bytes=a.subarray(start,start+x.packed);let out;
  if(x.method===0)out=bytes;
  else if(x.method===8){
   let ds;try{ds=new DecompressionStream('deflate-raw')}catch{fail('Trình duyệt chưa hỗ trợ giải nén XLSX. Hãy cập nhật trình duyệt hoặc lưu file dưới dạng CSV UTF-8.');}
   const reader=new Blob([bytes]).stream().pipeThrough(ds).getReader(),chunks=[];let n=0;
   try{while(true){const r=await reader.read();if(r.done)break;n+=r.value.length;if(n>x.raw||n>MAX_XML){await reader.cancel();fail('Dữ liệu nén không hợp lệ.');}chunks.push(r.value);}}finally{reader.releaseLock();}
   out=new Uint8Array(n);let at=0;for(const c of chunks){out.set(c,at);at+=c.length;}
  }else fail('Định dạng nén Excel không được hỗ trợ.');
  if(out.length!==x.raw)fail('File Excel không đầy đủ.');total+=out.length;return new TextDecoder('utf-8',{fatal:true}).decode(out);
 };
}
const xml=s=>{if(!s||/<!DOCTYPE|<!ENTITY/i.test(s))fail('Không đọc được cấu trúc XML trong Excel.');const doc=new DOMParser().parseFromString(s,'application/xml');if(doc.getElementsByTagName('parsererror').length)fail('Cấu trúc Excel bị lỗi.');return doc};
const els=(n,t)=>Array.from(n.getElementsByTagNameNS('*',t)), first=(n,t)=>els(n,t)[0], textNode=(n,t)=>first(n,t)?.textContent??'';
function col(ref){const m=/^([A-Z]+)([1-9]\d*)$/i.exec(ref||'');if(!m)return null;let c=0;for(const l of m[1].toUpperCase())c=c*26+l.charCodeAt(0)-64;return [Number(m[2])-1,c-1]}
function relPath(s){if(!s||/[:\\?#]/.test(s))return null;const parts=(s.startsWith('/')?s.slice(1):'xl/'+s).split('/'),out=[];for(const p of parts){if(p==='..')out.pop();else if(p&&p!=='.')out.push(p);}const v=out.join('/');return v.startsWith('xl/')?v:null;}
async function readXlsx(buffer){
 const get=unzip(buffer),book=xml(await get('xl/workbook.xml')),rel=xml(await get('xl/_rels/workbook.xml.rels')),sharedText=await get('xl/sharedStrings.xml'),shared=sharedText?els(xml(sharedText),'si').map(si=>els(si,'t').map(t=>t.textContent).join('')):[];
 const refs=new Map(els(rel,'Relationship').filter(x=>x.getAttribute('TargetMode')!=='External'&&/\/worksheet$/.test(x.getAttribute('Type')||'')).map(x=>[x.getAttribute('Id'),relPath(x.getAttribute('Target'))]));const sheets=[];
 const items=els(book,'sheet');if(items.length>30)fail('File có quá nhiều trang tính (tối đa 30).');
 for(const s of items){const id=s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||s.getAttribute('r:id'),path=refs.get(id);if(!path)continue;
  const sheet=xml(await get(path)),rows=[];let cells=0;
  for(const c of els(sheet,'c')){
   const rc=col(c.getAttribute('r'));if(!rc)continue;const [r,k]=rc,t=c.getAttribute('t'),v=textNode(c,'v');let value;
   if(t==='s')value=shared[Number(v)]??'';else if(t==='inlineStr')value=els(c,'t').map(n=>n.textContent).join('');else if(t==='e'||t==='b')value='';else if(t==='str'||t==='d')value=v;else value=v===''?'':Number.isFinite(Number(v))?Number(v):v;
   if(value===''||value===null)continue;if(r>=MAX_ROWS||k>=MAX_COLS||++cells>50000)fail('Trang tính có quá nhiều dữ liệu (tối đa 2.000 dòng và 80 cột).');
   (rows[r]??=[])[k]=typeof value==='string'?value.slice(0,1000):value;
  }
  for(const m of els(sheet,'mergeCell')){const [a,b]=String(m.getAttribute('ref')||'').split(':').map(col);if(!a||!b||b[0]>=MAX_ROWS||b[1]>=MAX_COLS||(b[0]-a[0]+1)*(b[1]-a[1]+1)>1000)continue;
   const val=rows[a[0]]?.[a[1]];if(val===undefined)continue;
   for(let r=a[0];r<=b[0];r++)for(let k=a[1];k<=b[1];k++){(rows[r]??=[])[k]??=val;}
  }
  sheets.push({name:s.getAttribute('name')||'Trang tính '+(sheets.length+1),rows});
 }
 if(!sheets.length)fail('File không có trang tính đọc được.');return sheets;
}
function readCSV(text){
 text=text.replace(/^\uFEFF/,'');
 const choices=[',',';','\t'],parse=(sep,limit=MAX_ROWS)=>{let rows=[],row=[],v='',q=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(q&&text[i+1]==='"'){v+='"';i++;}else if(q||v==='')q=!q;else v+=c;}else if(!q&&c===sep){row.push(v);v='';}else if(!q&&(c==='\n'||c==='\r')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(v);if(row.some(str))rows.push(row);row=[];v='';if(rows.length>limit)return rows;}else v+=c;}if(q)fail('CSV có dấu ngoặc kép chưa đóng.');row.push(v);if(row.some(str))rows.push(row);return rows;};
 const score=sep=>{const r=parse(sep,30);const sizes=r.slice(0,30).map(x=>x.length);const m=Math.max(1,...sizes);return m===1?0:sizes.filter(x=>x===m).length*m;};
 const sep=choices.sort((a,b)=>score(b)-score(a))[0],rows=parse(sep);if(rows.length>MAX_ROWS||rows.some(r=>r.length>MAX_COLS))fail('CSV quá lớn.');return [{name:'CSV',rows}];
}
async function readFile(file){
 if(!file||file.size>MAX_FILE)fail('Chọn file Excel/CSV tối đa 8 MB.');
 const ext=file.name.toLowerCase().split('.').pop();const buffer=await file.arrayBuffer();
 if(ext==='xlsx')return readXlsx(buffer);
 if(ext==='csv'||ext==='tsv'){const a=new Uint8Array(buffer),encoding=a[0]===255&&a[1]===254?'utf-16le':a[0]===254&&a[1]===255?'utf-16be':'utf-8';return readCSV(new TextDecoder(encoding).decode(buffer));}
 fail('Hãy lưu file dạng .xlsx hoặc .csv UTF-8 (không hỗ trợ .xls cũ).');
}
function time(v,end=false){
 if(typeof v==='number'){if(!Number.isFinite(v)||v<0)return '';if(v<1){const m=Math.round(v*1440)%1440;return pad(m/60|0)+':'+pad(m%60);}if(Number.isInteger(v)&&v<=24)return v===24?(end?'00:00':''):pad(v)+':00';return '';}
 let s=norm(v),m=/^(\d{1,2})(?:\s*[:h.]\s*(\d{1,2})(?::\d{2})?|\s*h)?\s*(am|pm)?$/.exec(s);
 if(!m)return '';let h=+m[1],n=+(m[2]||0);if(m[3]){if(h<1||h>12)return '';h=h%12+(m[3]==='pm'?12:0);}if(h===24&&n===0&&end)return '00:00';if(h>23||n>59)return '';return pad(h)+':'+pad(n);
}
const pad=n=>String(n).padStart(2,'0');
function range(v){const a=norm(v).split(/\s*(?:[-–—~→]|\bđến\b|\bden\b|\bto\b)\s*/i);if(a.length!==2)return ['', ''];return [time(a[0]),time(a[1],true)]}
const dayMap={mon:0,monday:0,tue:1,tues:1,tuesday:1,wed:2,wednesday:2,thu:3,thurs:3,thursday:3,fri:4,friday:4,sat:5,saturday:5,sun:6,sunday:6,cn:6,'chu nhat':6,'thu hai':0,'thu ba':1,'thu tu':2,'thu nam':3,'thu sau':4,'thu bay':5};
function oneDay(v,allowNum=false){
 const s=key(v);if(Object.hasOwn(dayMap,s))return dayMap[s];const m=/^(?:thu\s*|t\s*)([2-7])$/.exec(s);if(m)return +m[1]-2;
 if(allowNum&&/^[2-7]$/.test(s))return +s-2;
 const da=/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(str(v)),iso=/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(str(v));let date;
 if(da)date=new Date(Date.UTC(+da[3],+da[2]-1,+da[1]));else if(iso)date=new Date(Date.UTC(+iso[1],+iso[2]-1,+iso[3]));else if(typeof v==='number'&&v>=20000&&v<100000)date=new Date(Date.UTC(1899,11,30)+Math.floor(v)*86400000);
 return date&&!isNaN(date)?(date.getUTCDay()+6)%7:null;
}
function daysOf(v){
 const s=norm(v);if(!s)return [];if(/^(hang ngay|moi ngay|tat ca|ca tuan|every day|daily|all)$/.test(s))return [0,1,2,3,4,5,6];
 if(/^(ngay thuong|weekday[s]?)$/.test(s))return [0,1,2,3,4];if(/^(cuoi tuan|weekend[s]?)$/.test(s))return [5,6];
 const single=oneDay(v,true);if(single!==null)return [single];
 const rg=s.split(/\s*(?:[-–—]|\s+den\s+|\s+to\s+)\s*/);if(rg.length===2){let a=oneDay(rg[0],true),b=oneDay(rg[1],true);if(a!==null&&b!==null&&a<=b)return Array.from({length:b-a+1},(_,i)=>i+a);}
 return [...new Set(s.split(/[,;\/&]|\s+va\s+|\s+and\s+/).map(x=>oneDay(x.trim(),true)).filter(x=>x!==null))].sort();
}
const names={school:['truong hoc','len lop','hoc tren lop','tiet hoc','school'],study:['tu hoc','hoc bai','on tap','lam bai','hoc toan','hoc van','study'],tech:['python','lap trinh','cntt','cong nghe','coding','ai'],health:['the duc','tap gym','chay bo','van dong','the thao','workout'],rest:['nghi ngoi','nghi trua','rest'],fun:['giai tri','choi game','xem phim','fun'],sleep:['ngu','sleep'],routine:['sinh hoat','an sang','an trua','an toi','tam','routine']};
function category(name,raw){
 const r=key(raw);if(Object.hasOwn(names,r))return r;for(const [k,arr] of Object.entries(names))if(arr.includes(r))return k;
 const s=' '+key(name)+' ';for(const [k,arr] of Object.entries(names))if(arr.some(a=>s.includes(' '+a+' ')))return k;return 'routine';
}
const fields={name:['noi dung','hoat dong','ten hoat dong','ten viec','cong viec','mon hoc','ten mon hoc','lich','task','activity','subject','title','name','event','description','ke hoach','noi dung cong viec','ten cong viec','mo ta','cong viec hoat dong'],day:['thu','ngay','ngay trong tuan','thu ngay','day','weekday','date','lap lai','ngay lap','days'],start:['bat dau','gio bat dau','tu gio','gio tu','start','start time','from','tu'],end:['ket thuc','gio ket thuc','den gio','gio den','end','end time','to','den'],range:['thoi gian','khung gio','gio','gio hoc','time','time slot','schedule','time range','khoang gio'],cat:['nhom','nhom hoat dong','phan loai','loai','category','type','chu de']};
function headField(v){const s=key(v);return Object.keys(fields).find(k=>fields[k].includes(s));}
function task(name,day,start,end,cat,source){const n=str(name);if(!n||/^(?:[-—–]+|x|none|n\/a)$/i.test(n))return null;return {name:n.slice(0,100),days:day,start,end,cat:category(n,cat),source,selected:true};}
function recognize(sheet){
 const out=[],notes=[],rows=sheet.rows;let header=-1,kind='',columns={},dayCols=[];
 for(let r=0;r<Math.min(40,rows.length);r++){
  const row=rows[r]||[],cols={},dc=[];row.forEach((v,c)=>{const f=headField(v);if(f&&cols[f]===undefined)cols[f]=c;const d=oneDay(v,false);if(d!==null)dc.push([c,d]);});
  if(dc.length>=2&&new Set(dc.map(x=>x[1])).size>=2){header=r;kind='matrix';columns=cols;dayCols=dc;break;}
  if(cols.name!==undefined&&(cols.start!==undefined||cols.range!==undefined||cols.end!==undefined)){header=r;kind='list';columns=cols;break;}
 }
 if(header<0)return {items:[],kind:'unknown',notes:['Không nhận diện được tiêu đề. Hãy dùng cột Thứ, Bắt đầu, Kết thúc, Nội dung hoặc bảng các thứ trong tuần.']};
 const push=t=>{if(t)out.push(t);if(out.length>1000)fail('Đã nhận diện hơn 1.000 hoạt động. Hãy chia nhỏ file.');};
 const sheetDay=daysOf(sheet.name);let previousDay=[];
 for(let r=header+1;r<rows.length;r++){
  const row=rows[r]||[],cell=k=>columns[k]===undefined?undefined:row[columns[k]];
  let [start,end]=range(cell('range'));start=time(cell('start'))||start;end=time(cell('end'),true)||end;
  if(kind==='list'){
   let ds=daysOf(cell('day'));if(ds.length)previousDay=ds;else if(!str(cell('day'))&&columns.day!==undefined)ds=previousDay;else if(columns.day===undefined)ds=sheetDay;
   push(task(cell('name'),ds,start,end,cell('cat'),sheet.name+' · dòng '+(r+1)));
  }else{
   if(!start||!end){const firstDay=Math.min(...dayCols.map(x=>x[0]));let times=[];for(let c=0;c<firstDay;c++){const [a,b]=range(row[c]);if(a&&b){start=a;end=b;break;}const t=time(row[c],times.length>0);if(t)times.push(t);}start=start||times[0]||'';end=end||times[1]||'';}
   for(const [c,d] of dayCols)push(task(row[c],[d],start,end,undefined,sheet.name+' · dòng '+(r+1)));
  }
 }
 // Consolidate identical name/time/category across days; incomplete entries remain separate.
 const merged=new Map(),items=[];
 for(const t of out){if(!t.start||!t.end||!t.days.length){items.push(t);continue;}const k=[norm(t.name),t.start,t.end,t.cat].join('\u0001'),old=merged.get(k);if(old)old.days=[...new Set([...old.days,...t.days])].sort();else{merged.set(k,t);items.push(t);}}
 if(!items.length)notes.push('Không tìm thấy hoạt động bên dưới tiêu đề.');
 if(columns.day!==undefined)notes.push('Các ngày cụ thể (nếu có) được chuyển sang lịch lặp hằng tuần theo thứ.');
 return {items,kind,notes};
}
function isValid(t){return !!(t.name.trim()&&t.name.length<=100&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t.start)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t.end)&&t.start!==t.end&&Object.hasOwn(names,t.cat)&&t.days.length&&t.days.every(d=>Number.isInteger(d)&&d>=0&&d<=6));}
function merge(existing,chosen,uid){
 const signature=(t,d)=>[norm(t.name),t.start,t.end,d].join('\u0001'),seen=new Set(existing.flatMap(t=>t.days.map(d=>signature(t,d)))),added=[];let skipped=0;
 for(const t of chosen){if(!isValid(t))fail('Có lịch chưa hợp lệ.');const days=t.days.filter(d=>{const k=signature(t,d);if(seen.has(k)){skipped++;return false;}seen.add(k);return true;});if(days.length)added.push({id:uid(),name:t.name.trim(),start:t.start,end:t.end,cat:t.cat,days});}
 return {added,skipped};
}
const api={readFile,readXlsx,readCSV,recognize,time,range,daysOf,isValid,merge};if(typeof module==='object'&&module.exports)module.exports=api;else root.NoTFlowExcelCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
