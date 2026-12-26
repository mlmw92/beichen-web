// 北辰双场景原型。仅使用内存中的演示快照，不请求业务接口或写入浏览器存储。
const $ = id => document.getElementById(id)
const nodes = [
  {id:'hub',name:'全域节点',desc:'按资源角色聚合 3 个地域的主机，连接线表示分组，不代表物理网络链路。',online:35,total:36},
  {id:'db',name:'数据库',desc:'上海 · mysql-02 离线，最近一次心跳在 18 分钟前。',online:5,total:6,tone:'danger'},
  {id:'cache',name:'缓存服务',desc:'上海 · redis-03 内存占用超过预警线。',online:5,total:5,tone:'warn'},
  {id:'queue',name:'消息队列',desc:'上海、首尔 · 消息队列主机均在线。',online:3,total:3},
  {id:'gateway',name:'接入网关',desc:'杭州 · edge-01 CPU 使用率持续超过 80%。',online:4,total:4,tone:'warn'},
  {id:'app',name:'应用服务',desc:'上海、杭州、首尔 · 业务应用主机均在线。',online:12,total:12},
  {id:'container',name:'容器集群',desc:'上海、杭州 · 集群工作节点均在线。',online:6,total:6},
]
const regions=[['上海',17,18,'sh'],['杭州',10,10,'hz'],['首尔',8,8,'kr']]
const cities=[
  {id:'sh',name:'上海 · 入口',lon:121.47,lat:31.23,side:1,labelY:-44,desc:'模拟流量汇入点 · 近 1 小时收到 804 万次请求。'},
  {id:'kr',name:'首尔',lon:126.98,lat:37.57,side:1,labelY:-127,requests:218},
  {id:'jp',name:'东京',lon:139.69,lat:35.69,side:1,labelY:47,requests:186},
  {id:'sg',name:'新加坡',lon:103.82,lat:1.35,side:-1,labelY:86,requests:125},
  {id:'hz',name:'杭州',lon:120.15,lat:30.27,side:-1,labelY:-42,requests:163},
  {id:'de',name:'法兰克福',lon:8.68,lat:50.11,side:-1,labelY:-125,requests:62},
  {id:'au',name:'悉尼',lon:151.21,lat:-33.87,side:1,labelY:136,requests:50},
]
for(const c of cities.slice(1))c.desc=`最近 1 小时 · ${c.name} → 上海 ${c.requests} 万次请求。`
const middleware=[
  ['MySQL','mysql',7,8,'db'],['Redis','redis',11,12,'cache'],['Nginx','nginx',6,6,'gateway'],
  ['PostgreSQL','postgresql',4,4,'db'],['Kafka','Kafka',5,5,'queue'],['Docker','docker',27,27,'container'],['Kubernetes','kubernetes',3,3,'container'],
]
const incidents=[
  ['db','紧急','数据库主机离线','mysql-02','18 分钟','心跳中断 18 分钟，关联 1 个 MySQL 实例离线。','检查网络连通性和 Agent 进程，确认从库同步状态。'],
  ['cache','警告','缓存内存占用过高','redis-03','12 分钟','内存使用率 92.6%，超过 85% 预警线；另有 1 个 Redis 实例离线。','核查大键、内存淘汰策略及离线实例连接。'],
  ['gateway','警告','网关 CPU 持续高负载','edge-01','6 分钟','CPU 使用率 87.2%，持续 6 分钟。','查看高消耗进程和入口请求量，确认是否需要扩容。'],
]
const ranks=[
  [['edge-01',87.2,'gateway'],['app-07',73.4,'app'],['worker-04',68.7,'container'],['db-01',56.5,'db'],['app-03',48.3,'app']],
  [['redis-03',92.6,'cache'],['app-01',77.2,'app'],['worker-02',70.3,'container'],['edge-02',62.4,'gateway'],['db-03',51.1,'db']],
  [['db-04',78.6,'db'],['worker-01',76.7,'container'],['kafka-03',74.4,'queue'],['app-11',61.2,'app'],['edge-04',56.4,'gateway']],
]
const layouts={overview:'全局态势',focus:'沉浸展示',duty:'值班追踪'}
const url=new URL(location.href)
let layout=Object.hasOwn(layouts,url.searchParams.get('variant'))?url.searchParams.get('variant'):'overview'
let isEarth=url.searchParams.get('scene')==='earth',auto=false,deadline=0
const stage=createStage(nodes,cities,showNode)
const alarmFor=id=>incidents.find(a=>a[0]===id)
const status=n=>n.tone==='danger'?'紧急':n.tone==='warn'?'警告':'正常'
const stamp=new Date()
const shortTime=d=>d.toTimeString().slice(0,5)
const before=m=>shortTime(new Date(stamp-m*60000))
const counts=(a,b)=>`<span class="numbers">${a} <small>/ ${b}</small></span>`
const row=(a,b)=>`<div class="line"><small>${a}</small><span>${b}</span></div>`
const action=(id,text)=>`<button data-node="${id}">${text} ↗</button>`
function view(title,body){
  setPlay(false)
  $('detailTitle').textContent=title
  $('info').innerHTML=body+'<p><small>设计稿 · 模拟数据，仅用于体验交互</small></p>'
  if(!$('detail').open)$('detail').showModal()
  $('detail').scrollTop=0
}
function showNode(id){
  const item=nodes.find(n=>n.id===id)||cities.find(c=>c.id===id)
  if(!item)return
  const incident=alarmFor(id)
  let html=`<p>${item.desc}</p>`
  if(item.total){
    changeScene(false,id)
    html+=row('主机在线',`${item.online} / ${item.total}`)
    for(const m of middleware.filter(m=>m[4]===id))html+=row(m[0]+' 在线',`${m[2]} / ${m[3]}`)
    if(incident)html+=row('活跃告警',`<b class="${item.tone}">${incident[1]} · ${incident[2]}</b>`)+row('对象',incident[3])+`<p>${incident[5]}</p><p>排查建议：${incident[6]}</p>`
    if(id==='hub')html+=nodes.slice(1).map(n=>row(n.name,action(n.id,`${n.online}/${n.total} 在线`))).join('')
  }else{
    changeScene(true)
    const region=regions.find(r=>r[3]===id)
    if(region)html+=row('区域主机在线',`${region[1]} / ${region[2]}`)
    if(id==='sh')html+=row('待处理告警',action('db','mysql-02 离线'))+row('待处理告警',action('cache','redis-03 内存预警'))
    if(id==='hz')html+=row('待处理告警',action('gateway','edge-01 高负载'))
    if(item.requests)html+=row('访问占比',(item.requests/804*100).toFixed(1)+'%')
  }
  view(item.name,html)
}
$('locations').innerHTML=regions.map(([name,on,total,id])=>`<button class="location" data-node="${id}" title="${name}：在线 ${on}，离线 ${total-on}"><span class="location-top"><span>${name}　<small class="${on===total?'':'danger'}">${on===total?'全部在线':(total-on)+' 离线'}</small></span>${counts(on,total)}</span><span class="slots" aria-hidden="true">${Array.from({length:20},(_,i)=>`<i class="${i<on?'on':i<total?'down':''}"></i>`).join('')}</span></button>`).join('')
$('middleware').innerHTML=middleware.map(([name,icon,on,total,id])=>`<button class="row" data-node="${id}" title="${name}：${on} 个实例在线，${total-on} 个实例离线"><img alt="" src="../../src/assets/img/${icon}.svg">${name}${on<total?'<span class="danger badge">离线 '+(total-on)+'</span>':''}${counts(on,total)}</button>`).join('')
$('alarmRows').innerHTML=incidents.map(([id,level,title,host,duration])=>`<button class="alarm" data-node="${id}"><span class="alarm-head"><span class="badge ${id==='db'?'danger':'warn'}">${level}</span><b>${title}</b></span><small><span>${host}</span><span>已持续 ${duration}　↗</span></small></button>`).join('')
$('log').innerHTML=[[6,'edge-01','CPU 高负载','gateway'],[12,'redis-03','内存预警','cache'],[18,'mysql-02','主机离线','db'],[27,'app-09','负载恢复','app'],[38,'worker-04','节点上线','container'],[43,'kafka-03','积压恢复','queue']].map(([m,n,s,id])=>`<button class="log-item" data-node="${id}"><small>${before(m)}</small><span>${n}</span><span>${s}</span></button>`).join('')
function filter(index){
  const buttons=[...$('filters').children]
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',i===index))
  $('ranking').innerHTML=ranks[index].map(([name,value,id])=>`<button class="risk" data-host="${name}" data-group="${id}" title="${name} ${buttons[index].textContent} ${value}%"><span class="risk-head"><span>${name}</span><span>${value}%</span></span><span class="bar"><i class="${value>=80?'high':''}" style="width:${value}%"></i></span></button>`).join('')
}
for(const [i,b] of [...$('filters').children].entries())b.onclick=()=>filter(i)
filter(0)
document.addEventListener('click',e=>{
  const btn=e.target.closest('button')
  if(!btn)return
  if(btn.dataset.node)showNode(btn.dataset.node)
  if(btn.dataset.host){
    const {host,group}=btn.dataset,metric=$('filters').querySelector('[aria-pressed=true]').textContent
    view(host,row(metric+' 使用率',btn.querySelector('.risk-head span:last-child').textContent)+row('所属分组',action(group,nodes.find(n=>n.id===group).name)))
  }
})
$('close').onclick=()=>$('detail').close()
$('detail').onclick=e=>{
  if(e.target!==$('detail'))return
  const box=$('detail').getBoundingClientRect()
  if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)$('detail').close()
}
$('list').onclick=()=>isEarth?view('访问来源 · 近 1 小时',cities.slice(1).map(c=>row(c.name,action(c.id,c.requests+' 万次'))).join('')):view('资源分组 · 主机在线',nodes.slice(1).map(n=>row(n.name,action(n.id,`${n.online}/${n.total} · ${status(n)}`))).join(''))
function syncUrl(){
  url.searchParams.set('variant',layout);url.searchParams.set('scene',isEarth?'earth':'topo')
  if(location.protocol!=='file:')history.replaceState(null,'',url)
}
function changeScene(earth,id){
  isEarth=earth
  $('topo').setAttribute('aria-pressed',!earth);$('earth').setAttribute('aria-pressed',earth)
  $('hint').textContent=earth?'近 1 小时 · 请求来源 → 上海入口　/　拖动旋转':'逻辑分组 · 拖动旋转　/　点击节点查看详情'
  $('ticker').textContent=earth?'上海入口　近一小时收到 804 万次请求':`采样时间 ${shortTime(stamp)}　·　3 个地域，6 个资源组`
  stage.change(earth,id);syncUrl()
  if(auto)deadline=Date.now()+30000
}
function choose(inc){
  const keys=Object.keys(layouts)
  layout=keys[(keys.indexOf(layout)+inc+keys.length)%keys.length]
  document.body.dataset.layout=layout
  $('layoutName').textContent=`${keys.indexOf(layout)+1} / 3　${layouts[layout]}`
  syncUrl()
}
$('prev').onclick=()=>choose(-1);$('next').onclick=()=>choose(1)
document.addEventListener('keydown',e=>{
  if($('detail').open||e.target.closest('input,textarea,[contenteditable],#plot'))return
  if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();choose(e.key==='ArrowRight'?1:-1)}
})
$('topo').onclick=()=>changeScene(false);$('earth').onclick=()=>changeScene(true);$('reset').onclick=stage.reset
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
document.onfullscreenchange=()=>{$('full').title=document.fullscreenElement?'退出全屏':'全屏展示'}
function setPlay(active){
  auto=active;deadline=Date.now()+30000
  $('play').setAttribute('aria-pressed',auto);$('play').textContent=auto?'Ⅱ 暂停':'▷ 轮播'
  update()
}
function update(){
  const now=new Date()
  if(auto&&now>=deadline&&!document.hidden)changeScene(!isEarth)
  $('state').textContent=auto?`●　${Math.ceil((deadline-now)/1000)} 秒后切换`:'●　模拟快照'
  $('clock').textContent=now.toTimeString().slice(0,8)
}
$('play').onclick=()=>setPlay(!auto)
choose(0);changeScene(isEarth);update();setInterval(update,1000)

// 模拟一小时吞吐快照，共 31 个两分钟采样点。折线和数据表使用同一份数据。
const inbound=[128,145,132,138,154,163,151,182,189,175,190,172,158,163,149,142,168,194,221,204,188,182,162,185,177,163,152,169,198,177,186]
const outbound=[56,62,58,78,70,73,64,68,90,84,93,85,81,66,73,65,68,87,106,118,100,95,101,91,83,70,66,86,92,97,88]
const samples=inbound.map((v,i)=>[before(60-i*2),v,outbound[i]])
const plot=$('plot'),svg=$('lines'),tip=$('tooltip')
let left,step,base,topY,pos=30
function drawChart(){
  const w=plot.clientWidth,h=plot.clientHeight
  if(!w||!h)return
  const font=parseFloat(getComputedStyle(document.documentElement).fontSize)
  left=font*2.3;step=(w-left-font*1.5)/30;base=h-font*1.55;topY=font*.65
  const y=v=>base-v*(base-topY)/240
  const grid=[0,120,240].map(v=>`<path d="M${left},${y(v)}H${w-font}" stroke="#294155"/><text x="0" y="${y(v)+4}">${v}</text>`).join('')
  const labels=[0,10,20,30].map(i=>`<text text-anchor="middle" x="${left+i*step}" y="${h-3}">${samples[i][0]}</text>`).join('')
  const line=(values,key,dash)=>`<polyline points="${values.map((v,i)=>`${left+i*step},${y(v)}`).join(' ')}" fill="none" stroke="var(--${key})" stroke-dasharray="${dash}" stroke-linejoin="round" stroke-linecap="round" stroke-width="2"/><circle cx="${left+30*step}" cy="${y(values[30])}" r="4.5" fill="var(--${key})" stroke="var(--panel)" stroke-width="2"/>`
  svg.innerHTML=grid+labels+line(inbound,'in','none')+line(outbound,'out','5 4')+`<path id="cursor" d="M0 ${topY}V${base}" stroke="#d3e4fc" visibility="hidden"/>`
  tip.hidden=true
}
function inspect(i){
  pos=Math.min(30,Math.max(0,i));const x=left+pos*step,[t,a,b]=samples[pos]
  $('cursor').setAttribute('transform',`translate(${x} 0)`);$('cursor').setAttribute('visibility','visible')
  tip.hidden=false;tip.textContent=`${t} · Mbps\n入站 ${a}　出站 ${b}`
  tip.style.left=`${x>plot.clientWidth/2?x-tip.offsetWidth-10:x+10}px`
}
plot.onpointermove=e=>inspect(Math.round((e.clientX-plot.getBoundingClientRect().left-left)/step))
plot.onfocus=()=>inspect(pos)
plot.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();inspect(pos+(e.key==='ArrowLeft'?-1:1))}}
plot.onpointerleave=plot.onblur=()=>{tip.hidden=true;$('cursor')?.setAttribute('visibility','hidden')}
$('table').onclick=()=>view('网络吞吐 · Mbps','<table><thead><tr><th>采样时间</th><th>入站</th><th>出站</th></tr></thead><tbody>'+samples.map(r=>'<tr>'+r.map(v=>`<td>${v}</td>`).join('')+'</tr>').join('')+'</tbody></table>')
new ResizeObserver(drawChart).observe(plot)
