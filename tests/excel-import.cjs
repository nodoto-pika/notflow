// Run: node tests/excel-import.cjs. XLSX fixture test additionally uses jszip and xml-js (dev only).
const assert=require('node:assert/strict'),core=require('../excel-core.js');
const csv='Thứ,Bắt đầu,Kết thúc,Nội dung,Nhóm\r\n"Thứ 2; Thứ 4",07:00,08:30,Học Toán,Tự học\r\nThứ 2,07:00,08:30,Học Toán,Tự học\r\nChủ nhật,16h,17h,Vận động,Vận động\r\n';
let result=core.recognize(core.readCSV(csv)[0]);
assert.equal(result.kind,'list');assert.equal(result.items.length,2);assert.deepEqual(result.items[0].days,[0,2]);assert.equal(result.items[0].cat,'study');assert.equal(result.items[1].start,'16:00');
assert.deepEqual(core.daysOf('Thứ 2 đến Thứ 6'),[0,1,2,3,4]);assert.deepEqual(core.range('06h30 đến 07h15'),['06:30','07:15']);
const matrix={name:'Lịch tuần',rows:[['Thời khóa biểu'],['Khung giờ','Thứ Hai','T3','T4','T5','T6','T7','CN'],['07:00 - 08:00','Học Toán','','Học Toán','','','',''],['08:00 – 09:00','','Lập trình','','','','','Chạy bộ'],['Chưa rõ','Ôn tập']]};
result=core.recognize(matrix);assert.equal(result.kind,'matrix');assert.equal(result.items.length,4);assert.deepEqual(result.items[0].days,[0,2]);assert.equal(result.items[3].start,'');assert.equal(core.isValid(result.items[3]),false);
const existing=[{id:'a',name:'Học Toán',start:'07:00',end:'08:00',cat:'study',days:[0]}];const merge=core.merge(existing,result.items.filter(core.isValid),()=> 'new');assert.equal(merge.skipped,1);assert.deepEqual(merge.added[0].days,[2]);assert.deepEqual(existing[0].days,[0]);
assert.equal(core.recognize({name:'Khác',rows:[['Không có tiêu đề'],['Mô tả']]}).kind,'unknown');
assert.equal(core.time(0.5),'12:00');
console.log('PASS: CSV, weekday matrix, Vietnamese time/day, invalid rows and no overwrite/duplicate days.');
// Adapt XML nodes for the browser DOM methods; actual browser uses DOMParser.
const xml=require('xml-js'),JSZip=require('jszip');
function node(x){
 const children=(x.elements||[]).filter(y=>y.type==='element').map(node);
 const own={name:x.name??'',getAttribute:k=>(x.attributes||{})[k]??null,getAttributeNS:(ns,k)=>(x.attributes||{})['r:'+k]??null,get textContent(){return (x.elements||[]).map(y=>y.type==='text'?y.text:y.type==='element'?node(y).textContent:'').join('')},getElementsByTagNameNS(ns,t){return children.flatMap(c=>[...(c.name.split(':').at(-1)===t?[c]:[]),...c.getElementsByTagNameNS(ns,t)]);},getElementsByTagName(t){return this.getElementsByTagNameNS('*',t);}};
 return own;
}
global.DOMParser=class{parseFromString(s){return node(xml.xml2js(s,{compact:false}));}};
(async()=>{
 const zip=new JSZip();
 zip.file('xl/workbook.xml','<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Lịch tuần" r:id="rId1"/></sheets></workbook>');
 zip.file('xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
 zip.file('xl/sharedStrings.xml','<sst><si><t>Khung giờ</t></si><si><t>Thứ 2</t></si><si><t>Thứ 3</t></si><si><t>Học Toán</t></si></sst>');
 zip.file('xl/worksheets/sheet1.xml','<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>07:00 - 08:00</t></is></c><c r="B2" t="s"><v>3</v></c></row></sheetData><mergeCells><mergeCell ref="B2:C2"/></mergeCells></worksheet>');
 const b=await zip.generateAsync({type:'arraybuffer',compression:'DEFLATE'});const sheets=await core.readXlsx(b);const r=core.recognize(sheets[0]);assert.equal(r.items.length,1);assert.deepEqual(r.items[0].days,[0,1]);assert.equal(r.items[0].name,'Học Toán');assert.equal(r.items[0].start,'07:00');
 console.log('PASS: actual deflated XLSX ZIP, shared strings, inline strings, merged cells.');
 if(process.argv[2]){const fs=require('node:fs'),f=fs.readFileSync(process.argv[2]),ab=f.buffer.slice(f.byteOffset,f.byteOffset+f.byteLength);const real=await core.readXlsx(ab);assert.equal(real.length,2);const r1=core.recognize(real[0]);assert.equal(r1.items[0].start,'07:00');assert.equal(r1.items[0].end,'08:30');assert.deepEqual(r1.items[0].days,[0,2]);const r2=core.recognize(real[1]);assert.equal(r2.items[0].name,'Học Tin');assert.deepEqual(r2.items[0].days,[0,1]);console.log('PASS: real openpyxl-generated workbook, Excel numeric times, 2 sheets.');}
})().catch(e=>{console.error(e);process.exitCode=1;});
