// Protocol reference: comtrue2013/wintools-ctxtool @ 6d27dbf, src/ctapi.cpp.
const SOURCE={repository:'comtrue2013/wintools-ctxtool',commit:'6d27dbf313d1245ae7bb7350d520a85ccdb6ed9a',transport:'WebHID / vendor 0xCE / Feature Report 1',parserVersion:'2026-11-17-native-offset-v3',bankGridVersion:'2026-11-17-grid1',reportLayoutVersion:'2026-11-18-collection-dedup-v2'};
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const hex=(n,width=2)=>n.toString(16).toUpperCase().padStart(width,'0');
function byteHex(text,label='數值'){const s=String(text).trim().replace(/^0x/i,'');if(!/^[0-9a-f]{1,2}$/i.test(s))throw Error(`${label} 請填 00–FF 十六進位值。`);return parseInt(s,16)}
function wordHex(text,label='VID'){const s=String(text).trim().replace(/^0x/i,'');if(!/^[0-9a-f]{1,4}$/i.test(s))throw Error(`${label} 請填最多 4 位十六進位值。`);return parseInt(s,16)}
function featureReports(device){
 const reports=new Map();
 function walk(collections){for(const c of collections||[]){
  for(const r of c.featureReports||[]){
   const bits=(r.items||[]).reduce((s,x)=>s+x.reportSize*x.reportCount,0);
   if(!Number.isSafeInteger(bits)||bits<0||bits%8!==0)throw Error('Feature Report 不是完整 byte 格式。');
   // Chromium propagates descendant report items to ancestors. These are
   // overlapping views of one report, not consecutive pieces to concatenate.
   // Retain the complete (largest) view for each ID, including platform padding.
   reports.set(r.reportId,Math.max(reports.get(r.reportId)||0,bits/8));
  }
  walk(c.children);
 }}
 walk(device.collections);return [...reports].map(([id,payload])=>({id,payload}));
}
function featureLayout(device){
 const reports=featureReports(device);let vendor=false;
 function walk(collections){for(const c of collections||[]){if(c.usagePage===0xFF00)vendor=true;walk(c.children)}}walk(device.collections);
 const bytes=reports.find(r=>r.id===1)?.payload;
 if(!vendor||!bytes||bytes<9||bytes>1024)throw Error('此 HID 介面未宣告可用的 Vendor 0xFF00 / Feature Report 1，請重新選取。');
 const max=Math.max(...reports.map(r=>r.payload));if(max>1024)throw Error('Feature Report 超出此工具支援長度。');
 return {report1Payload:bytes,maxPayload:max,reports};
}
// Includes Report ID for logging/native reference; WebHID receives ID separately.
function requireByte(value){if(!Number.isInteger(value)||value<0||value>255)throw Error('值必須介於 00–FF。')}
function buildFrame(type,command,dataLength,writeData=[],totalBytes=64,reportId=1){requireByte(dataLength);if(!command.length||command.length>255||!Number.isInteger(totalBytes)||totalBytes>1025)throw Error('封包參數不正確。');for(const x of [...command,...writeData])requireByte(x);if(![0xA0,0xA2,0xA8,0xAA,0xB8,0xBA].includes(type))throw Error('未支援的指令。');if(totalBytes<8+command.length+Math.max(dataLength,writeData.length))throw Error('Feature Report 長度不足。');const raw=new Uint8Array(totalBytes);raw.set([reportId,8,0xCE,type,command.length,dataLength,0,0]);raw.set(command,8);raw.set(writeData,8+command.length);return raw}
function parseResponse(view,type,command,dataLength,reportId=1){
 const bytes=view instanceof Uint8Array?view:new Uint8Array(view.buffer,view.byteOffset,view.byteLength);
 let offset;
 if(bytes.length>=8&&bytes[1]===8&&bytes[2]===0xCE){if(bytes[0]!==reportId)throw Error(`回應 Report ID 不符（預期 ${reportId}）。`);offset=0;}
 else if(bytes.length>=7&&bytes[0]===8&&bytes[1]===0xCE)offset=-1;
 else throw Error('回應 header 不符（08 CE），請查看 RX 封包。');
 const at=n=>bytes[n+offset];
 if((at(3)&0xFE)!==type||at(4)!==command.length||at(5)!==dataLength)
  throw Error('回應指令或長度不符，無法視為有效讀值。');
 const start=8+command.length+offset;
 if(bytes.length<start+dataLength)throw Error('回應資料不足。');
 // Match native ctapi.cpp: ct_reg_read returns buf[9], and SPI reads
 // use buf[8 + cmd_len + i]. Neither requires an echoed command/index.
 // Actual 7035 R00 replies contain E2 at byte 8 and 00 at byte 9.
 // Header/type/length checks remain; this protocol has no sequence ID.
 return bytes.slice(start,start+dataLength);
}
class RegisterChannel{
 constructor(device,{lengthMode='descriptor',timeoutMs=5000,settleMs=1,log=()=>{},locks=null,observe=()=>{}}={}){this.device=device;this.layout=featureLayout(device);this.lengthMode=lengthMode;this.payloadLength=lengthMode==='windows'?this.layout.maxPayload:this.layout.report1Payload;this.timeoutMs=timeoutMs;this.settleMs=settleMs;this.log=log;this.locks=locks;this.observe=observe;this.busy=false;this.faulted=false}
 emit(item){try{this.observe(item)}catch{/* Diagnostics must never change hardware behavior. */}}
 async open(){const started=performance.now();this.emit({event:'hid-open-start'});try{if(!this.device.opened)await this.device.open();this.emit({event:'hid-open-complete',durationMs:performance.now()-started})}catch(error){this.emit({event:'hid-open-error',error,durationMs:performance.now()-started});throw error}}
 async close(){this.emit({event:'hid-close-start'});try{await this.device.close();this.emit({event:'hid-close-complete'})}catch(error){this.emit({event:'hid-close-error',error});throw error}}
 async timed(promise,phase,detail={}){let timer;const started=performance.now();this.emit({event:'hid-transfer-start',phase,...detail});try{const result=await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>{this.faulted=true;reject(Error(`${phase} 逾時；結果未知，請斷線後重新連接。`))},this.timeoutMs)})]);this.emit({event:'hid-transfer-complete',phase,...detail,durationMs:performance.now()-started});return result}catch(error){this.emit({event:'hid-transfer-error',phase,...detail,durationMs:performance.now()-started,error,faulted:this.faulted});throw error}finally{clearTimeout(timer)}}
 async exchange(type,command,dataLength,writeData=[],receive=true,reportId=1){
  if(this.faulted)throw Error('傳輸狀態未知，請重新連線。');if(!this.device.opened)throw Error('HID 裝置未開啟。');
  const declared=this.layout.reports.find(r=>r.id===reportId)?.payload;if(!declared)throw Error(`缺少 Feature Report ${reportId}。`);
  const length=this.lengthMode==='windows'?this.layout.maxPayload:declared;
  const raw=buildFrame(type,command,dataLength,writeData,length+1,reportId),tx={direction:'TX',reportId,bytes:[...raw],webHidPayloadBytes:length};this.log(tx);this.emit({event:'hid-packet',...tx});
  await this.timed(this.device.sendFeatureReport(reportId,raw.subarray(1)),'SetFeature',{reportId,payloadBytes:length,commandType:type});if(this.settleMs)await delay(this.settleMs);if(!receive)return;
  const view=await this.timed(this.device.receiveFeatureReport(reportId),'GetFeature',{reportId,commandType:type});const bytes=new Uint8Array(view.buffer,view.byteOffset,view.byteLength),rx={direction:'RX',reportId,bytes:[...bytes]};this.log(rx);this.emit({event:'hid-packet',...rx});try{return parseResponse(view,type,command,dataLength,reportId)}catch(error){this.emit({event:'hid-response-error',reportId,commandType:type,receivedBytes:bytes.length,error});throw error}
 }
 async transaction(fn){if(this.busy)throw Error('上一個 HID 操作尚未結束。');if(this.faulted)throw Error('傳輸狀態未知，請重新連線。');this.busy=true;try{if(this.locks)return await this.locks.request(`usb-lab-hid-${this.device.vendorId}-${this.device.productId}`,{ifAvailable:true},async lock=>{if(!lock)throw Error('另一個分頁正在操作此 VID／PID，請稍後再試。');return fn()});return await fn()}finally{this.busy=false}}
 async rawRead(index){return (await this.exchange(0xA2,[index],1))[0]}
 async rawWrite(index,value){await this.exchange(0xA0,[index],1,[value],false)}
 async withBank(bank,fn){const previous=await this.rawRead(0);let selected=false,result,error,partialResult;try{if(previous!==bank){selected=true;await this.rawWrite(0,bank);if(await this.rawRead(0)!==bank)throw Error('Bank 選取讀回不符。')}result=await fn();}catch(e){error=e;partialResult=e.partialResult}finally{if(selected){if(this.faulted){const e=Error('傳輸狀態未知，無法確認原 Bank 已恢復。');error=error?Error(`${error.message}；${e.message}`):e}else try{await this.rawWrite(0,previous);if(await this.rawRead(0)!==previous)throw Error('原 Bank 恢復後讀回不符。')}catch(e){error=Error(`${error?error.message+'；':''}恢復原 Bank 失敗：${e.message}`)}}}if(error){if(partialResult)error.partialResult=partialResult;throw error}return {...result,originalBank:previous,bankRestored:true}}
 async readCurrentBank(){return this.transaction(async()=>({operation:'current-bank',value:await this.rawRead(0)}))}
}
