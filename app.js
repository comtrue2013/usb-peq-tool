'use strict'
const $=id=>document.getElementById(id)
let data=defaults(),mode=0,channel=null,table,busy=false
const message=s=>$('msg').textContent=s
const options=(id,list)=>$(id).replaceChildren(...list.map(x=>new Option(x,x)))
options('rate',rates)
$('rate').value=48000
options('count',[5,6,7,8,9,10])
function render(){
 $('count').value=data.modeCount
 options('mode',data.modeNames.slice(0,data.modeCount))
 $('mode').selectedIndex=mode
 $('name').value=data.modeNames[mode]
 $('bands').innerHTML='<div class="band"><span>BAND</span><span>Hz</span><span>+10<br><br><br>0<br><br><br>−10</span><span>dB</span><span>Q</span><span>濾波器</span></div>'
 data.modes[mode].forEach((p,i)=>{
 const el=document.createElement('div')
 el.className='band'
 el.innerHTML='<small>'+String(i+1).padStart(2,'0')+'</small><input type="number" step="1" min="1"><input type="range" min="-10" max="10" step="0.1"><output></output><input type="number" step="0.01" min="0.5" max="2.5"><select></select>'
 const [f,g,q,t]=el.querySelectorAll('input,select')
 types.forEach(x=>t.add(new Option(x)))
 f.value=p.frequency;g.value=p.gain;q.value=+p.q.toFixed(6);t.selectedIndex=p.type
 const show=()=>el.querySelector('output').value=(p.gain>0?'+':'')+p.gain.toFixed(1)
 show()
 for(const [control,key] of [[f,'frequency'],[q,'q'],[g,'gain'],[t,'type']]){
 control.setAttribute('aria-label',key+' '+(i+1))
 control.oninput=()=>{p[key]=control===t?t.selectedIndex:control.valueAsNumber;show();update()}
 }
 $('bands').append(el)
 })
 update()
}
function update(){
 try{table=calculate(data.modes[mode],+$('rate').value);$('stable').textContent='✓ 係數穩定'}
 catch(e){table=null;$('stable').textContent=e.message}
 $('stable').className=table?'':'bad'
 $('write').disabled=!channel||!table||channel.faulted
 $('read').disabled=!channel
 $('vid').disabled=$('pid').disabled=!!channel
 $('connect').textContent=channel?'中斷連線':'連接 USB'
 $('device').textContent=channel?channel.device.productName:'離線編輯'
 draw()
}
function draw(){
 const el=$('chart'),d=devicePixelRatio,w=el.clientWidth,h=el.clientHeight
 el.width=w*d;el.height=h*d
 const ctx=el.getContext('2d');ctx.scale(d,d)
 const W=w-56,H=h-36,y=db=>10+(12-db)*H/24
 ctx.font='12px Consolas';ctx.fillStyle='#91a2b9'
 function line(x,a,u,b,color='#2c3849'){ctx.beginPath();ctx.moveTo(x,a);ctx.lineTo(u,b);ctx.strokeStyle=color;ctx.stroke()}
 for(let db=-12;db<=12;db+=6){line(34,y(db),34+W,y(db),db?'#2c3849':'#52637a');ctx.fillText(db,4,y(db)+4)}
 ctx.textAlign='center'
 for(const f of (W<500?[20,100,1000,10000,20000]:[20,50,100,200,500,1000,2000,5000,10000,20000])){
 const x=34+W*Math.log10(f/20)/3
 line(x,10,x,H+10);ctx.fillText(f>=1000?f/1000+'k':f,x,h-5)
 }
 if(!table)return
 ctx.beginPath()
 for(let i=0;i<=W;i++){
 const a=2*Math.PI*20*1000**(i/W)/+$('rate').value,c=Math.cos(a),s=Math.sin(a)
 const mag=(u,v,z)=>Math.hypot((u+z)*c+v,(u-z)*s)
 const db=table.reduce((sum,[b,l,r,j,k])=>sum+20*Math.log10(mag(b,l,r)/mag(1,j,k)),0)
 ctx.lineTo(34+i,y(Math.max(-12,Math.min(12,db))))
 }
 ctx.strokeStyle='#60e0cd';ctx.lineWidth=2.5;ctx.stroke()
 ctx.lineTo(W+34,H+10);ctx.lineTo(34,H+10)
 const fill=ctx.createLinearGradient(0,0,0,h);fill.addColorStop(0,'#60e0cd55');fill.addColorStop(1,'#60e0cd02');ctx.fillStyle=fill;ctx.fill()
}
window.onresize=draw
let pendingRate=null
function canDetect(){
 return channel?.device.vendorId===0x2fc6 && channel.device.productId===0x7035
}
function rateMode(){
 $('auto').disabled=!canDetect()
 if(!canDetect())$('auto').checked=false
 $('source').textContent=$('auto').checked?'偵測中…':'手動'
 update()
}
async function syncRate(){
 const ch=channel
 if(!canDetect()||!$('auto').checked||ch.faulted)return false
 try{
  const hz=await playbackRate(ch)
  if(ch!==channel||!$('auto').checked)return false
  if(!hz){$('source').textContent='無有效時脈，請播放音訊或改手動';return false}
  $('source').textContent='USB 播放時脈'
  if(+$('rate').value!==hz){$('rate').value=hz;update()}
  return true
 }catch(e){
  if(ch===channel&&$('auto').checked){
   $('source').textContent='偵測失敗，請重新連線'
   message(e.message)
   if(ch.faulted||/恢復原 Bank/.test(e.message)){ch.faulted=true;update()}
  }
  return false
 }
}
function poll(){
 if(!busy&&!pendingRate&&!document.hidden&&$('auto').checked){
  pendingRate=syncRate().finally(()=>{pendingRate=null})
 }
}
setInterval(poll,2000)
document.addEventListener('visibilitychange',poll)
$('auto').onchange=()=>{rateMode();poll()}
$('rate').onchange=()=>{$('auto').checked=false;rateMode()}
$('mode').onchange=()=>{mode=$('mode').selectedIndex;render()}
$('count').onchange=()=>{data.modeCount=+$('count').value;mode=Math.min(mode,data.modeCount-1);render()}
$('name').oninput=()=>data.modeNames[mode]=$('mode').options[mode].text=$('name').value
function download(name,content){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content]));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
$('load').onclick=()=>$('file').click()
$('file').onchange=async()=>{
 const file=$('file').files[0];if(!file)return
 try{data=decode(JSON.parse((await file.text()).replace(/^\uFEFF/,'')));mode=0;render();message('已載入 '+file.name)}
 catch(e){message(e.message)}finally{$('file').value=''}
}
$('save').onclick=()=>{try{data.modes.forEach(validate);download('PEQ Setting.txt',JSON.stringify(data,null,2))}catch(e){message(e.message)}}
$('generate').onclick=()=>{try{download('PEQTable.h',header(data))}catch(e){message(e.message)}}
function action(id,fn){
 $(id).onclick=async()=>{
 if(busy)return
 busy=document.querySelector('main').inert=true
 try{if(pendingRate)await pendingRate;await fn()}catch(e){message((id==='write'?'寫入未確認，裝置可能僅收到部分資料。':'')+e.message)}
 finally{busy=document.querySelector('main').inert=false;update()}
 }
}
action('connect',async()=>{
 if(channel){await channel.close();channel=null;rateMode();message('已中斷連線');return}
 if(!navigator.hid)throw Error('此環境無法使用 WebHID，請以 Chrome 或 Edge 開啟')
 const [dev]=await navigator.hid.requestDevice({filters:[{vendorId:wordHex($('vid').value),productId:wordHex($('pid').value,'PID'),usagePage:0xff00}]})
 if(!dev){message('未選擇裝置');return}
 const ch=new RegisterChannel(dev,{locks:navigator.locks})
 await ch.open()
 try{const r=await ch.readCurrentBank();channel=ch;message('連線成功 · R00 = 0x'+hex(r.value))}
 catch(e){await ch.close();throw e}
 $('auto').checked=canDetect()
 rateMode()
 await syncRate()
})
action('read',async()=>message('目前 Bank · R00 = 0x'+hex((await channel.readCurrentBank()).value)))
action('write',async()=>{
 if(!channel||channel.faulted)return message('請重新連線')
 if($('auto').checked&&!await syncRate())return message('無法確認播放取樣率，已取消寫入')
 const ch=channel,fs=+$('rate').value,values=calculate(data.modes[mode],fs)
 if(!confirm('將 '+data.modeNames[mode]+' 寫入 '+ch.device.productName+'，覆蓋目前 PEQ。確認裝置輸入為 '+fs+' Hz，並已降低音量？'))return
 if($('auto').checked&&(!await syncRate()||fs!==+$('rate').value))return message('取樣率已改變或無法確認，請重新檢查後再寫入')
 message('正在寫入 15 個頻段，請勿拔除裝置…')
 const result=await program(ch,values)
 message('已傳送 '+fs+' Hz 係數 · Bank 06 R80 = 0x'+hex(result.control)+(result.control===142?'，控制值相符':'，與預期 0x8E 不同'))
})
navigator.hid?.addEventListener('disconnect',e=>{if(channel?.device===e.device){channel=null;message('USB 已拔除');rateMode()}})
render()
