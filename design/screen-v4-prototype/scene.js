// 设计稿专用正交投影。拓扑节点表示逻辑分组，不推断真实部署或业务依赖。
function createStage(nodes, cities, openDetail) {
  const viewport = document.querySelector('#viewport')
  const canvas = viewport.querySelector('canvas')
  const ctx = canvas.getContext('2d')
  const labels = viewport.querySelector('#marks')
  const TAU = 2 * Math.PI, rad = Math.PI / 180
  const { sin, cos, max, min } = Math
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let w, h, scale, cx, cy, dpr, angle = 0, globe = false, drag, selected, time = 0
  let hit = [], buttons = [], dirty = true
  const colors = { danger: '#ff777f', warn: '#ffbe66', normal: '#67c7ff' }
  const land = []
  for (let i = 0; i < 45000; i++) {
    if (landMask.charCodeAt(i >> 3) & (1 << (i % 8))) {
      const lat = (89.4 - Math.floor(i / 300) * 1.2) * rad
      if (lat > -1.2) land.push([((i % 300) * 1.2 - 179.4) * rad, cos(lat), sin(lat)])
    }
  }
  // 屏幕坐标和场景坐标分开，文字始终按屏幕像素绘制。
  function resize() {
    w = viewport.clientWidth; h = viewport.clientHeight
    dpr = min(devicePixelRatio, 2)
    canvas.width = w * dpr; canvas.height = h * dpr
    cx = w / 2; cy = h * .53
    scale = min(w / 820, (h - 56) / 447)
    dirty = true
  }
  function mark(item, x, y, hidden = false) {
    const btn = buttons[item.id]
    btn.hidden = hidden
    if (hidden) return
    const left = max(btn.offsetWidth / 2 + 4, min(w - btn.offsetWidth / 2 - 4, cx + x * scale))
    const top = max(16, min(h - 15, cy + y * scale))
    btn.style.left = `${left}px`; btn.style.top = `${top}px`
  }
  function path(pts, stroke, width = 1, fill) {
    ctx.beginPath()
    for (const [x, y] of pts) ctx.lineTo(x, y)
    if (fill) { ctx.closePath(); ctx.fillStyle = fill; ctx.fill() }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke() }
  }
  function ring(x, y, rx, ry, color, width = 1, fill) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU)
    if (fill) { ctx.fillStyle = fill; ctx.fill() }
    if (color) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke() }
  }
  function glow(x, y, r, color, flat = 1) {
    ctx.save(); ctx.translate(x, y); ctx.scale(1, flat)
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
    g.addColorStop(0, color); g.addColorStop(1, color.slice(0, 7) + '00')
    ctx.fillStyle = g; ctx.fillRect(-r, -r, 2*r, 2*r); ctx.restore()
  }
  function pulse(x,y,color,offset) {
    const phase = ((time / 2.6 + offset) % 1)
    ctx.save();ctx.globalAlpha = 1 - phase
    ring(x, y, 7 + phase * 19, 7 + phase * 19, color, 1.7);ctx.restore()
    glow(x,y,16,color+'aa');ring(x,y,4,4,'#f4faff',1.5,color)
  }
  // 正交机柜：分开画两块立面、面板散热槽、指示灯和顶板。
  function box(x, y, r, height, color, panel = false) {
    const d = r * .46, t = y - height
    const sides = [[-1,'#112b44','#2a5376'],[1,'#071725','#183451']]
    for (const [s, bottom, top] of sides) {
      const g = ctx.createLinearGradient(x,t,x,y+d)
      g.addColorStop(0,top);g.addColorStop(1,bottom)
      path([[x,y+d],[x+s*r,y],[x+s*r,t],[x,t+d]],color+'99',.95,g)
      if (panel) {
        for (let j=5;j<height-1;j+=6) {
          path([[x+s*3,t+d+j-1.4],[x+s*(r-3),t+j+1.4]],'#030d1dde',3)
          path([[x+s*4,t+d+j-1.8],[x+s*(j%3+7),t+d+j-3.6]],color,1.7)
        }
      }
    }
    path([[x-r,t],[x,t-d],[x+r,t],[x,t+d]],color,1.2,panel?'#315b7a':'#143657')
    path([[x-r,t],[x,t+d],[x+r,t]],color,1.5)
  }
  function machine(n) {
    const {x,y,id}=n, color=colors[n.tone || 'normal'], center=id==='hub'
    const size=center?84:59
    glow(x,y,size*1.84,color+'54',.49)
    if (id===selected||id==='db') {
      ctx.setLineDash([7,5]);ring(x,y,size*1.32,size*.62,color,1.4);ctx.setLineDash([])
    }
    box(x,y+6,size,9,color);box(x,y-6,size*.86,6,color)
    if (center) {
      for (let i=0;i<4;i++) box(x,y-15-i*12,46,8,color)
      for (let i=0;i<2;i++) box(x,y-65-i*10,32-i*5,7,'#81ddff')
      glow(x,y-93,48,'#36baff99')
      path([[x-10,y-84],[x-5,y-89],[x,y-136],[x+6,y-89],[x+10,y-84]],null,1,'#69dbff58')
      path([[x,y-87],[x,y-136]],'#c1faff',2)
      pulse(x,y-128,'#84eeff',0)
    } else if (id==='db'||id==='cache') {
      for (let i=0;i<3;i++) {
        const top=y-30-i*15
        const grad=ctx.createLinearGradient(x-25,top,x+25,top)
        grad.addColorStop(0,'#102036');grad.addColorStop(.36,color+'bb');grad.addColorStop(.8,'#162539');grad.addColorStop(1,'#24354a')
        ring(x,top+11,25,10,color,1,'#16273b');ctx.fillStyle=grad;ctx.fillRect(x-25,top,50,11)
        ring(x,top,25,10,color,1.5,'#25394c');ring(x,top,18,6,color+'92')
      }
    } else {
      const blocks=id==='queue'?[[0,0,29,40]]:[[-20,0,18,34],[0,-10,18,50],[20,0,18,39],[0,10,18,30]]
      for (const [a,b,r,hh] of blocks) box(x+a,y-14+b,r,hh,color,true)
    }
    if(n.tone) pulse(x,y-88,color,id==='db'?0:.5)
    hit.push({x,y:y-25,r:size*.88,item:n})
    mark(n,x,y+(center?69:52))
  }
  function link(a,b,color,phase,arch=0) {
    const points=[]
    for(let i=0;i<=52;i++){
      const t=i/52
      points.push([a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t-sin(t*Math.PI)*arch])
    }
    path(points,color+'26',5);path(points,color+'a0',1.4)
    const j=Math.floor(((time*.29+phase)%1)*52)
    path(points.slice(max(0,j-4),j+1),color,2.1)
    const [x,y]=points[j];glow(x,y,11,color+'cc');ring(x,y,2.4,2.4,null,0,'#e0f7ff')
  }
  function topology() {
    // 地平面采用稀疏网格，连接线只表达分组关系，不表示网络访问量。
    for(let i=-13;i<=13;i++) for(const s of [-1,1]){
      path([[-440,i*39-s*207],[440,i*39+s*207]],'#477caa21',1)
    }
    for(const r of [120,152,289,330,352])ring(0,0,r,r*.47,'#4e97c842',1)
    for(let i=0;i<96;i++){
      const t=TAU*i/96, r=i%4===0?366:359
      path([[352*cos(t),165*sin(t)],[r*cos(t),r*.47*sin(t)]],'#5281a5a0',1.3)
    }
    const hub={...nodes[0],x:0,y:0}
    const items=nodes.slice(1).map((n,i)=>{
      const a=angle+i*TAU/6
      return {...n,x:306*cos(a),y:144*sin(a)}
    })
    for(const [i,n] of items.entries())link(n,hub,colors[n.tone||'normal'],i*.31,19)
    ;[hub,...items].sort((a,b)=>a.y-b.y).forEach(machine)
  }
  // 球面经纬投影，按深度剔除背面。弧线起终点为模拟的访问来源与入口，不是物理链路。
  function earth(){
    const radius=193,lon0=106*rad+angle,lat0=24*rad
    function project(lon,lat){
      const c=cos(lon-lon0)*cos(lat)
      return {x:radius*sin(lon-lon0)*cos(lat),y:radius*(sin(lat0)*c-cos(lat0)*sin(lat)),z:sin(lat0)*sin(lat)+cos(lat0)*c}
    }
    glow(0,0,271,'#2797ff65')
    const g=ctx.createRadialGradient(-45,-58,0,0,0,radius)
    g.addColorStop(0,'#164a73');g.addColorStop(.84,'#0a223c');g.addColorStop(.98,'#155182');g.addColorStop(1,'#5ab8f0')
    ring(0,0,radius,radius,'#84d6ff',1.4,g)
    for(const r of [199,209])ring(0,0,r,r,'#468ecc66')
    for(let a=-180;a<180;a+=15)for(const lat of [true,false]){
      if(lat&&Math.abs(a)>=90)continue
      const pts=[]
      for(let t=lat?-180:-90;t<=(lat?180:90);t+=3){
        const p=project((lat?t:a)*rad,(lat?a:t)*rad)
        if(p.z>0)pts.push([p.x,p.y]);else if(pts.length){path(pts,'#76bdff22');pts.length=0}
      }
      if(pts.length)path(pts,'#76bdff22')
    }
    const ct=cos(lat0),st=sin(lat0)
    for(const [lon,c,s] of land){
      const l=lon-lon0,d=cos(l)*c,z=st*s+ct*d
      if(z<=0)continue
      const x=radius*sin(l)*c,y=radius*(st*d-ct*s)
      const sz=1.2+1.24*z
      ctx.fillStyle=z>.72?'#6db2dd':z>.38?'#4a92c0':'#34739f'
      ctx.fillRect(x-sz/2,y-sz/2,sz,sz)
    }
    const pts=cities.map(n=>({...n,...project(n.lon*rad,n.lat*rad)}))
    const target=pts[0]
    for(const [i,n] of pts.entries()){
      if(i&&n.z>0&&target.z>0)link(n,target,'#68d7ff',i*.21,35+i*6)
      if(n.z<=0){mark(n,0,0,true);continue}
      const endX=(n.side||Math.sign(n.x))*302,endY=n.labelY
      path([[n.x,n.y],[endX*.84,endY],[endX,endY]],'#78bdedb0',1.2)
      pulse(n.x,n.y,i?'#73c6ff':'#ffbd63',.22*i)
      mark(n,endX,endY);hit.push({...n,r:15,item:n})
    }
  }
  function render(){
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h)
    ctx.translate(cx,cy);ctx.scale(scale,scale);ctx.lineJoin='round';hit=[]
    if(globe)earth();else topology()
  }
  function change(isGlobe, target){
    globe=isGlobe;angle=0;selected=target;dirty=true;labels.replaceChildren();buttons={}
    for(const item of globe?cities:nodes){
      const btn=document.createElement('button');btn.className='marker '+(item.tone||'')
      const led=document.createElement('i');led.className='led'
      // 中心是汇总入口，不能用绿色状态灯表示全域正常。
      if(!globe && item.id!=='hub')btn.append(led)
      btn.append(item.name);btn.title=item.desc;btn.setAttribute('aria-label',item.name+'，'+item.desc)
      btn.onclick=()=>openDetail(item.id)
      buttons[item.id]=btn;labels.append(btn)
    }
    render()
  }
  function pick(e){
    const b=canvas.getBoundingClientRect(),x=(e.clientX-b.left-cx)/scale,y=(e.clientY-b.top-cy)/scale
    return hit.find(n=>Math.hypot(x-n.x,y-n.y)<n.r)
  }
  canvas.onpointerdown=e=>{drag={start:e.clientX,angle};canvas.setPointerCapture(e.pointerId)}
  canvas.onpointermove=e=>{
    if(!drag){canvas.style.cursor=pick(e)?'pointer':'grab';return}
    angle=drag.angle+(globe?-1:1)*(e.clientX-drag.start)*5/w;dirty=true
  }
  canvas.onpointerup=e=>{if(drag&&Math.abs(e.clientX-drag.start)<4){const n=pick(e);if(n)openDetail(n.item.id)}drag=null}
  canvas.onpointercancel=()=>drag=null
  let last=0
  function tick(now){
    if(!document.hidden && (dirty||(!reduced.matches && now-last>48))){
      if(!reduced.matches)time=now/1000
      render();last=now;dirty=false
    }
    requestAnimationFrame(tick)
  }
  resize();new ResizeObserver(resize).observe(viewport);requestAnimationFrame(tick)
  return {change,reset(){angle=0;selected=null;dirty=true}}
}
