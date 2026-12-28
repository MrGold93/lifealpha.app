// The character and the star graph, drawn the same way on the Dashboard, on the Profile page and on the home page.
window.figures = (() => {
'use strict'
const uniforms = [
  ['Ocean flight','#286b8b','#e6b959','#183849'],
  ['Alpine rescue','#e57442','#f5eee2','#433d49'],
  ['Forest','#53735d','#cdd899','#213b39'],
  ['Desert','#ba9769','#f4ddb6','#614b35'],
  ['Navy','#213a5a','#dfbf78','#0c1a31'],
  ['Winter','#e5ebee','#9abcc9','#415468']
]
// The character's build and face. Lengths are in the character's own units: its head is about 100 high.
const characters = {
  male: { name: 'Male', chest: 62, shoulder: 62, joint: 23, arm: 1, neck: 19, face: [43, 51, 39], power: .92, ear: 42,
    eye: 1, brow: 2, lash: .9, tilt: .1, nose: [4.6, 6, 5], lips: [5, 1.5] },
  female: { name: 'Female', chest: 54, shoulder: 53, joint: 19, arm: .84, neck: 15, face: [39.5, 49, 37], power: 1, ear: 39,
    eye: 1.13, brow: 1.3, lash: 1.6, tilt: .01, nose: [3.6, 5, 4], lips: [7, 2.3] }
}
// Skin tones, each with matching shade, nose, eyes, lips (male, female), mouth line and three colours of hair.
const tones = {
  light: { name: 'Light', skin: '#f2c9a9', shade: '#d09a7c', nose: '#e6b493', eye: '#3f6f8f', lips: ['#a85b50', '#c4625f'], line: '#a05244', hair: ['#7a5232', '#946640', '#a5764b'] },
  medium: { name: 'Medium', skin: '#e3a276', shade: '#b87555', nose: '#d58b62', eye: '#285355', lips: ['#873f35', '#b4504f'], line: '#803e32', hair: ['#382620', '#49302a', '#55372d'] },
  golden: { name: 'Light, black hair', skin: '#eabc95', shade: '#bd8d6b', nose: '#dba880', eye: '#3d261a', lips: ['#9a5244', '#bd5a58'], line: '#8d4c3a', hair: ['#17161a', '#232228', '#2e2d34'] },
  tan: { name: 'Tan', skin: '#c48a5d', shade: '#96643f', nose: '#b3784c', eye: '#3a2417', lips: ['#7c3f33', '#a34a49'], line: '#6c382a', hair: ['#1c1614', '#29201d', '#352a26'] },
  brown: { name: 'Brown', skin: '#93603f', shade: '#6b432b', nose: '#835335', eye: '#2f1d14', lips: ['#6b372f', '#954448'], line: '#4f2a20', hair: ['#161213', '#211b1b', '#2b2423'], curls: true },
  deep: { name: 'Deep', skin: '#694430', shade: '#4a2e20', nose: '#5c3a28', eye: '#24160f', lips: ['#542c28', '#833c41'], line: '#371e17', hair: ['#110e10', '#1b1718', '#252021'], curls: true }
}

// Hairstyles from short to long. Everyone can choose any of them.
const hairstyles = {
  bald: { name: 'Bald' }, buzz: { name: 'Buzz cut' }, short: { name: 'Short' }, spiky: { name: 'Spiky' }, curls: { name: 'Curls' }, afro: { name: 'Afro' },
  bob: { name: 'Bob' }, shoulder: { name: 'Shoulder length' }, long: { name: 'Long' }, ponytail: { name: 'Ponytail' }, bun: { name: 'Bun' }, braids: { name: 'Braids' }
}
// Without a choice, the hair follows the sex and the skin tone.
const hairOf = ({ hair, sex, tone }) => hairstyles[hair] ? hair : tones[tone]?.curls ? (sex === 'female' ? 'afro' : 'curls') : sex === 'female' ? 'shoulder' : 'short'

// The patch on the arm shows the flag of a country. pictures/flags.webp holds all flags in this order, 16 in a row, each in the
// top left corner of 96 by 72 pixels, in its real proportions. They are from svg-country-flags 1.2.10 (public domain), and the newer
// flags of KG, MQ and SY and those of BL and WF from flag-icons 7.10.0, under the MIT licence in docs/flag-icons-license.txt.
const countries = 'ADAEAFAGAIALAMAOARASATAUAWAXAZBABBBDBEBFBGBHBIBJBLBMBNBOBQBRBSBTBWBYBZCACCCDCFCGCHCICKCLCMCNCOCRCUCVCWCXCYCZDEDJDKDMDODZECEEEGEHERESETFIFJFKFMFOFRGAGBGDGEGFGGGHGIGLGMGNGPGQGRGTGUGWGYHKHNHRHTHUIDIEILIMINIQIRISITJEJMJOJPKEKGKHKIKMKNKPKRKWKYKZLALBLCLILKLRLSLTLULVLYMAMCMDMEMFMGMHMKMLMMMNMOMPMQMRMSMTMUMVMWMXMYMZNANCNENFNGNINLNONPNRNUNZOMPAPEPFPGPHPKPLPMPNPRPSPTPWPYQARERORSRURWSASBSCSDSESGSHSISJSKSLSMSNSOSRSSSTSVSXSYSZTCTDTGTHTJTKTLTMTNTOTRTTTVTWTZUAUGUSUYUZVAVCVEVGVIVNVUWFWSXKYEYTZAZMZW'.match(/../g)
// Most are 96 by 64. The others by their height, or by their width if they are narrow.
const lower = { 38: 'QA', 48: 'AEAIAMASAUAZBABMBNBSBYCACCCKCUCXDMEHERETFJFKGBGIGWHNHRHUIEIMJMJOKIKPKWKYKZLCLKLVLYMDMEMKMNMPMSMYNCNFNGNRNUNZOMPHPNPSSBSCSDSHSISSSTTCTJTKTLTOTVUZVGWSZW', 50: 'FMLRMHUS', 52: 'GU', 53: 'PY', 54: 'SV', 55: 'IRMX', 56: 'CV', 58: 'BDBGBHBIBZCRDEGDGYHTJEKGKMLILTLUNITTVU', 59: 'FITG', 60: 'ARGTPLPWSE', 61: 'EEKH', 63: 'AX', 65: 'BO', 67: 'ADBR', 69: 'ALISXK', 70: 'FOILNOSJ', 72: 'CDGAPGSM' }
const narrow = { 59: 'NP', 72: 'CHVA', 83: 'BE', 84: 'NE', 90: 'MC', 95: 'DK' }
function flagSize(code) {
  const among = sizes => Number(Object.keys(sizes).find(size => sizes[size].match(/../g).includes(code))), width = among(narrow)
  return width ? [width, 72] : [96, among(lower) || 64]
}
let flags
function flagPicture() {
  if (!flags) { flags = new Image(); flags.src = 'pictures/flags.webp' }
  return flags
}
// Resolves as soon as the character can be drawn with its patch, or at once without one. A picture that fails only leaves the patch out.
const patchReady = look => countries.includes(look.country) ? flagPicture().decode().catch(() => {}) : Promise.resolve()
// The country of this device's time zone, or null. Countries of the browser's languages come first, because looking through all takes a moment.
function guessCountry() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const near = (navigator.languages ?? []).map(language => { try { return new Intl.Locale(language).maximize().region } catch { return null } })
  return [...near, ...countries].find(code => {
    if (!countries.includes(code)) return false
    try { const place = new Intl.Locale('und-' + code); return (place.getTimeZones?.() ?? place.timeZones ?? []).includes(zone) } catch { return false }
  }) ?? null
}

let yaw=-.16
// Shared depth buffer for smooth intersections between the face, clothing and limbs.
let portrait
function portraitRenderer(){
  const surface=document.createElement?.('canvas')
  const gl=surface?.getContext('webgl',{antialias:true,alpha:true})
  if(!gl)return null
  const program=gl.createProgram()
  function shader(type,src){
    const sh=gl.createShader(type)
    gl.shaderSource(sh,src)
    gl.compileShader(sh)
    gl.attachShader(program,sh)
  }
  shader(gl.VERTEX_SHADER,`
    attribute vec3 p;
    uniform vec3 center,radii;
    uniform float angle,shape,turn;
    varying mediump vec3 normal;
    mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
    void main(){
      vec3 v=sign(p)*pow(abs(p),vec3(shape))*radii;
      vec3 n=sign(p)*pow(abs(p),vec3(2.0-shape))/radii;
      v.xy=rot(angle)*v.xy;
      n.xy=rot(angle)*n.xy;
      v+=center;
      v.xz=rot(-turn)*v.xz;
      n.xz=rot(-turn)*n.xz;
      normal=normalize(n);
      float w=1.0-v.z/900.0;
      gl_Position=vec4(2.25*v.x/360.0,(22.0*w-2.25*v.y)/290.0,-v.z/400.0,w);
    }`)
  shader(gl.FRAGMENT_SHADER,`
    precision mediump float;
    uniform vec3 tint;
    varying mediump vec3 normal;
    void main(){
      vec3 n=normalize(normal);
      vec3 light=normalize(vec3(-0.45,-0.65,0.8));
      float diffuse=max(0.0,dot(n,light)*0.68+0.32);
      float shine=pow(max(0.0,dot(n,normalize(light+vec3(0,0,1)))),28.0);
      float edge=pow(1.0-clamp(n.z,0.0,1.0),3.0);
      gl_FragColor=vec4(tint*(0.51+0.55*diffuse)+0.085*shine+vec3(0.11,0.19,0.2)*edge,1);
    }`)
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null
  gl.useProgram(program)
  gl.enable(gl.DEPTH_TEST)
  const verts=[],indices=[]
  for(let j=0;j<=48;j++){
    const lat=(j/48-.5)*Math.PI
    for(let i=0;i<=80;i++){
      const a=i*Math.PI/40,k=verts.length/3
      verts.push(Math.cos(lat)*Math.sin(a),Math.sin(lat),Math.cos(lat)*Math.cos(a))
      if(i&&j)indices.push(k-82,k-81,k,k,k-1,k-82)
    }
  }
  for(const [type,values] of [[gl.ARRAY_BUFFER,new Float32Array(verts)],[gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices)]]){
    gl.bindBuffer(type,gl.createBuffer())
    gl.bufferData(type,values,gl.STATIC_DRAW)
  }
  const pos=gl.getAttribLocation(program,'p')
  gl.enableVertexAttribArray(pos)
  gl.vertexAttribPointer(pos,3,gl.FLOAT,false,0,0)
  const u={}
  for(const key of ['turn','center','radii','tint','angle','shape'])u[key]=gl.getUniformLocation(program,key)
  return {surface,begin(w,h,turn){
    if(gl.isContextLost())return false
    if(surface.width!==w){surface.width=w;surface.height=h}
    gl.viewport(0,0,w,h)
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    gl.uniform1f(u.turn,turn)
    return true
  },solid(x,y,z,rx,ry,rz,rgb,angle,power){
    gl.uniform3f(u.center,x,y,z)
    gl.uniform3f(u.radii,rx,ry,rz)
    gl.uniform3f(u.tint,...rgb.map(v=>v/255))
    gl.uniform1f(u.angle,angle)
    gl.uniform1f(u.shape,power)
    gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0)
  }}
}
// look: { uniform, sex, tone, hair, country, scale }, country a code of `countries` for the patch on the arm, scale only for a picture of its own size. All are read again at every drawing. pins: the medals on the chest, each { name, tier, icon }.
// Returns a function that draws the character again after look changes.
function mountCharacter(canvas,look,pins,arriving){
  const ctx=canvas.getContext('2d')
  canvas.title=pins.map(pin=>pin.name+(pin.tier?" · "+pin.tier:"")).join(", ")
  let animation
  // Project a lit mesh of elliptical cross sections. Each limb has its own local axis.
  function draw(pose){
    // Match the canvas to the pixels it covers on this screen.
    const scale=look.scale??Math.min(4,Math.max(1,(canvas.clientHeight||290)/580*(window.devicePixelRatio||1)*1.5))
    if(canvas.width!==Math.round(720*scale)){
      canvas.width=Math.round(720*scale)
      canvas.height=Math.round(580*scale)
      ctx.setTransform(scale,0,0,scale,0,0)
    }
    const [name,suit,trim,dark]=uniforms[look.uniform]
    const body=characters[look.sex],female=look.sex==='female'
    if(portrait===undefined)portrait=portraitRenderer()
    const smooth=portrait?.begin(canvas.width,canvas.height,yaw)
    const faces=[],solids=[]
    const cos=Math.cos(yaw),sin=Math.sin(yaw)
    function project(x,y,z){
      const depth=z*cos-x*sin
      const scale=2.25*900/(900-depth)
      return [360+scale*(x*cos+z*sin),268+scale*y,depth]
    }
    function solid(x,y,z,rx,ry,rz,color,rotation=0,power=1){
      solids.push([x,y,z,rx,ry,rz,rotation,power])
      const c=Math.cos(rotation),s=Math.sin(rotation)
      const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16))
      if(smooth)return portrait.solid(x,y,z,rx,ry,rz,rgb,rotation,power)
      // Share a smooth light field across the projected surface to avoid faceted shading.
      const [cx,cy]=project(x,y,z)
      const width=2.3*Math.hypot(rx*cos,rz*sin),height=2.3*ry
      const radius=Math.max(width,height)
      const fill=ctx.createRadialGradient(cx-width*.36,cy-height*.52,0,cx,cy,radius*1.08)
      for(const [offset,mul,add] of [[0,1.06,14],[.52,1,0],[.9,.76,0],[1,.59,0]]){
        fill.addColorStop(offset,'rgb('+rgb.map(k=>Math.round(k*mul+add)).join(',')+')')
      }
      const signed=v=>Math.sign(v)*Math.pow(Math.abs(v),power)
      let previous
      const rings=rx>=40?24:12
      const segments=rx>=40?48:24
      for(let j=0;j<=rings;j++){
        const latitude=(j/rings-.5)*Math.PI
        const ring=[]
        for(let i=0;i<=segments;i++){
          const a=i*2*Math.PI/segments
          const u=rx*signed(Math.cos(latitude)*Math.sin(a)),v=ry*signed(Math.sin(latitude))
          const w=rz*signed(Math.cos(latitude)*Math.cos(a))
          ring.push(project(x+u*c-v*s,y+u*s+v*c,z+w))
          if(!previous||!i)continue
          const points=[previous[i-1],previous[i],ring[i],ring[i-1]]
          const [p,q,r,t]=points
          if((q[0]-t[0])*(r[1]-p[1])<=(q[1]-t[1])*(r[0]-p[0]))continue
          faces.push({points,fill,depth:(p[2]+q[2]+r[2]+t[2])/4})
        }
        previous=ring
      }
    }
    function limb(x,y,a,b,z,r,color){
      solid((x+a)/2,(y+b)/2,z,r,Math.hypot(a-x,b-y)/2+r*.45,r,color,Math.atan2(x-a,b-y),.72)
    }
    solid(0,84,0,body.chest,69,32,suit,0,.62)
    solid(0,85,32,3,60,2,dark)
    const tone=tones[look.tone]??tones.medium,{skin,shade}=tone,[hair,hairLight,hairTop]=tone.hair
    solid(0,18,0,33,12,30,dark)
    for(const side of [-1,1]){
      solid(side*16,29,25,15,7,6,trim,-side*.5,.65)
      solid(side*27,86,31,20,13,2,suit,0,.32)
      solid(side*27,78,33,20,4,1.5,dark,0,.38)
      solid(side*27,79,35,1.7,1.7,1,'#e1c592')
    }
    solid(0,6,0,body.neck,23,body.neck-1,shade)
    const head=-44+pose*4,face=body.face[2]
    solid(0,head,0,...body.face,skin,0,body.power)
    const style=hairOf(look),wide=body.face[0]
    // Hair combed back close to the head: the start of the styles that are tied up.
    const combed=()=>{
      solid(0,head-26,-7,wide+2,30,37,hair)
      solid(-13,head-35,8,27,16,27,hairLight,-.26)
      solid(14,head-35,8,26,16,26,hair,.3)
    }
    // A row of rounds along a line, for braids.
    const strand=(x,y,z,dx,dy,dz,count,size)=>{for(let i=0;i<count;i++)solid(x+dx*i+(i%2?1.6:-1.6),y+dy*i,z+dz*i,size*(1-.03*i),size*.86,size*.8,i%2?hairLight:hair)}
    if(style==='curls'||style==='afro'){
      // Tight curls: small rounds all over a rounder shape.
      const [rx,ry,rz,middle,back,size,rings]=style==='afro'?[47,43,34,-15,-14,10,8]:[41,24,37,-30,-5,6.5,6]
      solid(0,head+middle,back,rx+2,ry+2,rz+2,hair)
      for(let ring=0;ring<rings;ring++){
        const tilt=ring*(style==='afro'?.31:.33),count=Math.max(1,Math.round(2*Math.PI*Math.sin(tilt)*rx/(size*1.35)))
        for(let i=0;i<count;i++){
          const a=(i+ring%2/2)*2*Math.PI/count,y=middle-ry*Math.cos(tilt),z=back+rz*Math.sin(tilt)*Math.cos(a)
          if(z>4&&y>-34)continue   // the face stays free
          solid(rx*Math.sin(tilt)*Math.sin(a),head+y,z,size,size,size,[hair,hairLight,hairTop][(i*2+ring)%3])
        }
      }
    }else if(style==='buzz'){
      // Shorter at the sides, where the skin shows through.
      const mix='#'+[1,3,5].map(i=>Math.round(parseInt(hair.slice(i,i+2),16)*.6+parseInt(skin.slice(i,i+2),16)*.4).toString(16).padStart(2,'0')).join('')
      solid(0,head-20,-4,wide+.8,30,body.face[2]+1,mix,0,body.power)
      solid(0,head-28,-3,wide,27,body.face[2]+1.6,hair,0,body.power)
    }else if(style==='spiky'){
      solid(0,head-29,-5,wide+1,25,38,hair)
      for(const [x,y,z,tilt,size] of [[-34,-37,4,-.75,14],[-22,-48,8,-.42,16],[-7,-52,12,-.12,17],[9,-52,12,.16,17],[23,-47,8,.46,16],[34,-36,4,.8,14],[-14,-44,24,-.3,14],[2,-46,27,.05,15],[17,-43,23,.34,14]])
        solid(x,head+y,z,8.5,size,9,z>20?hairTop:z>7?hairLight:hair,tilt,1.25)
    }else if(style==='shoulder'){
      // Parted on one side and tucked behind the ears.
      solid(0,head+16,-20,45,62,24,hair,0,.8)
      solid(0,head-27,-6,43,30,38,hair)
      solid(-15,head-37,12,30,17,28,hairLight,-.3)
      solid(-21,head-29,25,22,9,14,hairTop,-.62)
      solid(23,head-33,19,21,13,17,hair,.62)
      for(const side of [-1,1])solid(41*side,head+17,-7,9,50,17,side<0?hairLight:hair,-side*.06)
    }else if(style==='bob'){
      // A fringe, and straight sides to the chin.
      solid(0,head+4,-15,wide+6,49,30,hair,0,.75)
      solid(0,head-26,-4,wide+4.5,31,40,hair)
      for(const [i,x] of [-30,-18,-6,6,18,30].entries())solid(x,head-27+Math.abs(x)*.12,28-Math.abs(x)*.42,8.5,15,9,i%2?hairLight:hair,x*.006,.9)
      solid(-9,head-46,8,26,11,24,hairLight,-.12)
      for(const side of [-1,1]){
        solid((wide+1)*side,head+7,2,9,42,21,hair,side*.04,.7)
        solid((wide-1)*side,head+5,13,7.5,42,11,side<0?hairLight:hair,side*.07,.75)
      }
    }else if(style==='long'){
      // A middle parting, and hair over the shoulders down to the chest.
      solid(0,head+42,-26,51,92,20,hair,0,.7)
      solid(0,head-27,-6,wide+3,30,38,hair)
      for(const side of [-1,1]){
        solid(19*side,head-33,17,24,14,18,side<0?hairLight:hair,side*.58)
        solid((wide+1)*side,head+20,-2,9.5,54,17,side<0?hairLight:hair,-side*.05)
        // Over the shoulder in overlapping locks, so the hair runs on from the head to the chest.
        solid((wide+1)*side,head+44,8,10,40,15,hair,-side*.03,.9)
        solid(42*side,head+76,22,12,40,13,side<0?hairLight:hair,side*.06,.9)
        solid(40*side,head+100,32,10,34,9,hair,side*.12,.9)
        solid(35*side,head+82,33,4.5,38,7,hairTop,side*.1,.9)
      }
    }else if(style==='ponytail'){
      combed()
      solid(24,head-49,-20,13,12,12,hairLight)
      solid(27,head-48,-17,8,8,9,trim)
      solid(48,head-26,-22,13,32,13,hair,-.62,.85)
      solid(61,head+10,-20,11,34,12,hairLight,-.06,.85)
    }else if(style==='bun'){
      combed()
      solid(0,head-52,-7,14,5,14,trim)
      solid(0,head-60,-7,20,12,19,hair)
      solid(-6,head-63,1,12,7,12,hairLight,-.4)
    }else if(style==='braids'){
      combed()
      for(const side of [-1,1]){
        strand((wide+2)*side,head+16,9,-side*.8,11.5,3.4,9,10)
        solid(36*side,head+118,38,6.5,4.5,6.5,trim)
        solid(36*side,head+127,39,6,9,6,hair)
      }
    }else if(style==='short'){
      solid(0,head-31,-4,45,26,40,hair)
      solid(-12,head-39,14,34,17,30,hairLight,-.21)
      solid(-17,head-31,28,26,10,14,hairTop,-.35)
      solid(27,head-32,21,17,12,16,hair,.56)
    }
    for(const side of [-1,1]){
      solid(body.ear*side,head+3,0,6,11,7,skin)
      solid((body.ear+1)*side,head+4,5,3,6,3,shade)
      if(!female&&style!=='bald'&&style!=='buzz')solid(39*side,head-17,4,5,15,12,hair)
      solid(side*16,head-11,face-2,9,body.brow,2,hair,side*body.tilt)
      solid(side*16,head-1,face-3,7.6*body.eye,5.3*body.eye,4,'#fff6df')
      solid(side*15,head-1,face,4.4*body.eye,5*body.eye,2.4,tone.eye)
      solid(side*15,head-1,face+2,2.9*body.eye,3.8*body.eye,1.7,'#162226')
      solid(side*15-1,head-3,face+4,1.3,1.3,1,'#ffffff')
      solid(side*15,head-6*body.eye,face-1,7.2*body.eye,body.lash,1,hair,side*.05)
      solid(side*6,head+20,face-2,6,1.3,2,tone.line,-side*.32)
    }
    solid(0,head+7,face,...body.nose,tone.nose)
    solid(0,head+21,face-2,body.lips[0],body.lips[1],2,tone.lips[female?1:0])
    for(const side of [-1,1]){
      solid((body.shoulder-2)*side,46,0,body.joint,body.joint,body.joint+3,suit)
      solid((body.shoulder-3)*side,56-body.joint,7,body.joint-2,7,body.joint-3,trim,side*.26)
      const lift=side===-1?pose:0
      const shoulder=.3+1.79*lift
      const x=side*(body.shoulder+61*Math.sin(shoulder)),y=48+61*Math.cos(shoulder)
      limb(body.shoulder*side,48,x,y,0,18*body.arm,suit)
      solid(x,y,5,18*body.arm,18*body.arm,20*body.arm,dark)
      const bend=2.57*lift
      const depth=21+38*Math.sin(Math.PI*lift)
      const wristX=x-side*65*Math.sin(bend)*lift,wristY=y+65*Math.cos(bend)
      limb(x,y,wristX,wristY,depth,15*body.arm,suit)
      solid(wristX,wristY,depth+5,14*body.arm,10,14*body.arm,trim,lift*.65)
      limb(wristX,wristY,wristX+30*Math.sin(2.16*lift),wristY+30*Math.cos(2.16*lift),depth+10,9*body.arm,dark)
    }
    ctx.clearRect(0,0,720,580)
    if(smooth)ctx.drawImage(portrait.surface,0,0,720,580)
    ctx.lineWidth=1.1
    for(const {points,fill} of faces.sort((a,b)=>a.depth-b.depth)){
      ctx.beginPath()
      for(const [x,y] of points)ctx.lineTo(x,y)
      ctx.closePath()
      ctx.fillStyle=ctx.strokeStyle=fill
      ctx.fill()
      ctx.stroke()
    }
    drawPatch(body,project,solids)
    ctx.save()
    // Each chest panel holds up to nine of the same symbols used in Achievements.
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    ctx.font='23px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'
    const split=pins.length<=6?pins.length:Math.ceil(pins.length/2)
    for(const [side,group] of [[1,pins.slice(0,split)],[-1,pins.slice(split)]]){
      const rows=Math.ceil(group.length/3)
      group.forEach((pin,i)=>{
        const row=Math.floor(i/3),count=Math.min(3,group.length-row*3)
        const x=side*28+(i%3-(count-1)/2)*15
        const y=rows===3?50+row*15:rows===2?54+row*15:62
        const [px,py]=project(x,y,34-Math.pow(x/43,3)*Math.sign(x)*4)
        ctx.save()
        ctx.translate(px,py)
        ctx.scale(Math.max(.45,cos-side*.2*sin),1)
        ctx.beginPath()
        ctx.arc(0,0,15.8,0,2*Math.PI)
        ctx.fillStyle='#10231f'
        ctx.fill()
        ctx.lineWidth=1.8
        ctx.strokeStyle='#ffdc91'
        ctx.stroke()
        ctx.fillStyle='#fff'
        ctx.fillText(pin.icon,0,1)
        ctx.restore()
      })
    }
    ctx.restore()
  }
  // The flag lies around the upper arm that stays down: in narrow upright strips, each where the sleeve is.
  function drawPatch(body,project,solids){
    const at=countries.indexOf(look.country)
    if(at<0)return
    const sheet=flagPicture()
    if(!sheet.complete||!sheet.naturalWidth)return
    const cos=Math.cos(yaw),sin=Math.sin(yaw),lean=.3,r=18.5*body.arm,along=31
    const cx=body.shoulder+along*Math.sin(lean),cy=48+along*Math.cos(lean)
    const bend=(n,power)=>Math.sign(n)*Math.pow(Math.abs(n),power)
    const spot=(a,v)=>{
      const u=r*bend(Math.sin(a),.72)
      return [cx+u*Math.cos(lean)+v*Math.sin(lean),cy-u*Math.sin(lean)+v*Math.cos(lean),r*bend(Math.cos(a),.72)]
    }
    const place=(a,v)=>project(...spot(a,v))
    // The chest, the forearm or long hair can be in front of it: look from the sleeve towards the viewer. Only the parts that can be in that line count.
    const near=solids.filter(([x,y,z,rx,ry,rz])=>Math.abs((x-cx)*cos+z*sin)<Math.max(rx,rz)+30&&Math.abs(y-cy)<ry+rx+20)
    const covered=(a,v)=>{
      const [x,y,z]=spot(a,v)
      return near.some(([sx,sy,sz,rx,ry,rz,turn,power])=>{
        const c=Math.cos(turn),s=Math.sin(turn),dy=y-sy,n=2/power
        for(let t=3;t<110;t+=3){
          const dx=x-t*sin-sx,dz=z+t*cos-sz
          if(Math.abs(dz)<rz&&Math.pow(Math.abs(dx*c+dy*s)/rx,n)+Math.pow(Math.abs(dy*c-dx*s)/ry,n)+Math.pow(Math.abs(dz)/rz,n)<1)return true
        }
      })
    }
    // How far the sleeve faces the viewer there: 1 straight on, below 0 turned away.
    const facing=a=>{
      const u=bend(Math.sin(a),1.28),w=bend(Math.cos(a),1.28)
      return (w*cos-u*Math.cos(lean)*sin)/Math.hypot(u,w)
    }
    // Strips of the same width on the cloth, so that the flag is not stretched where the sleeve bends.
    // 96 pixels of the picture are 20 of the character's units.
    const [across,down]=flagSize(look.country),unit=20/96*body.arm,wide=across*unit,high=down*unit/2,edge=.8,points=[]
    const lengths=[0],steps=200,from=-.6,to=2.6,angle=i=>from+(to-from)*i/steps
    for(let i=1;i<=steps;i++)lengths.push(lengths[i-1]+r*Math.hypot(bend(Math.sin(angle(i)),.72)-bend(Math.sin(angle(i-1)),.72),bend(Math.cos(angle(i)),.72)-bend(Math.cos(angle(i-1)),.72)))
    const middle=lengths[Math.round((.8-from)/(to-from)*steps)]
    const angleAt=length=>angle(Math.max(0,lengths.findIndex(n=>n>=middle+length)))
    const count=24
    for(let i=0;i<=count;i++)points.push(angleAt((i/count-.5)*wide))
    ctx.save()
    // What can be seen of it, in small pieces: strip, row, and the two angles and two heights of each.
    const outer=[angleAt(-wide/2-edge),...points,angleAt(wide/2+edge)],rows=10,row=i=>(2*i/rows-1)*high,seen=[]
    for(let i=1;i<outer.length;i++)for(let j=0;j<rows;j++){
      const a=outer[i-1],b=outer[i],top=row(j),foot=row(j+1)
      if(facing((a+b)/2)>.04&&!covered((a+b)/2,(top+foot)/2))seen.push([i,j,a,b,top,foot])
    }
    const outline=pieces=>{
      ctx.beginPath()
      for(const [,,a,b,top,foot] of pieces){
        for(const [n,[x,y]] of [place(a,top),place(b,top),place(b,foot),place(a,foot)].entries())n?ctx.lineTo(x,y):ctx.moveTo(x,y)
        ctx.closePath()
      }
    }
    // The stitched edge, then the flag, then the light on the sleeve.
    outline(seen.map(([i,j,a,b,top,foot])=>[i,j,a,b,j?top:top-edge,j<rows-1?foot:foot+edge]))
    ctx.fillStyle=ctx.strokeStyle='#f3ead2';ctx.lineWidth=.6;ctx.fill();ctx.stroke()
    const flag=seen.filter(([i])=>i>1&&i<outer.length-1)
    for(const [i,j,a,b,top,foot] of flag){
      const [x,y]=place(a,top),[x2,y2]=place(b,top),[x3,y3]=place(a,foot),w=across/count,h=down/rows
      ctx.save()
      ctx.transform((x2-x)/w,(y2-y)/w,(x3-x)/h,(y3-y)/h,x,y)
      // A little wider than the piece, so that no line shows between two of them.
      const more=i<outer.length-2?1:0,below=j<rows-1?1:0
      ctx.drawImage(sheet,at%16*96+(i-2)*w,Math.floor(at/16)*72+j*h,w+more,h+below,0,0,w+more,h+below)
      ctx.restore()
    }
    const [left,right]=[place(points[0],0),place(points[count],0)],light=ctx.createLinearGradient(left[0],left[1],right[0],right[1]),long=(right[0]-left[0])**2+(right[1]-left[1])**2
    for(const a of points){
      const [x,y]=place(a,0),part=((x-left[0])*(right[0]-left[0])+(y-left[1])*(right[1]-left[1]))/(long||1)
      light.addColorStop(Math.min(1,Math.max(0,part)),`rgba(8,20,24,${(.06+.5*Math.pow(1-Math.max(0,facing(a)),1.6)).toFixed(3)})`)
    }
    outline(flag);ctx.fillStyle=light;ctx.fill()
    ctx.restore()
  }
  function salute(){
    cancelAnimationFrame(animation)
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){draw(1);setTimeout(()=>draw(0),1000);return}
    const start=performance.now()
    function frame(time){
      if(!canvas.isConnected)return
      const t=Math.max(0,(time-start)/1550)
      draw(Math.sin(Math.min(1,t*3,Math.max(0,1-t)*3)*Math.PI/2))
      if(t<1)animation=requestAnimationFrame(frame)
    }
    animation=requestAnimationFrame(frame)
  }
  let origin
  canvas.onpointerdown=e=>{origin=e.clientX;canvas.setPointerCapture(e.pointerId)}
  canvas.onclick=e=>{if(!e.detail||Math.abs(e.clientX-origin)<5)salute()}
  canvas.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();salute()}}
  canvas.onpointermove=e=>{
    if(!canvas.hasPointerCapture(e.pointerId))return
    yaw=Math.min(.85,Math.max(-.85,yaw+e.movementX*.01))
    draw(0)
  }
  draw(0)
  if(countries.includes(look.country)&&!flagPicture().complete)patchReady(look).then(()=>draw(0))
  if(arriving&&!matchMedia('(prefers-reduced-motion: reduce)').matches)salute()
  return ()=>{draw(0);patchReady(look).then(()=>draw(0))}
}

// ---------- star graph ----------
// axes: one [name, amount, target, detail] for each goal. A target of 0 means there is no data yet.
function starGraph(axes) {
  const escapeText = value => String(value).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
  const point = (i, r) => [210 + Math.sin(i * 2 * Math.PI / axes.length) * r, 175 - Math.cos(i * 2 * Math.PI / axes.length) * r]
  const polygon = r => axes.map((_, i) => point(i, r).join(',')).join(' ')
  const scores = axes.map(([, n, t]) => t ? n / t : 0)
  const tip = i => axes[i][0] + ' · ' + (axes[i][2] ? Math.round(scores[i] * 100) + '% · ' : 'No data · ') + axes[i][3]   // shown when pointing at the graph
  return `<svg viewBox="0 0 420 350" overflow="visible" role="img" aria-label="Progress toward each goal: ${escapeText(axes.map((_, i) => tip(i)).join('; '))}">
  ${[30, 60, 90, 120].map(r => `<polygon points="${polygon(r)}" class="pg-web"/>`).join('')}
  ${axes.map(([name], i) => {
    const side = Math.sin(i * 2 * Math.PI / axes.length), beside = Math.abs(side) > .3   // beside the graph a long name grows outwards
    const [x, y] = point(i, beside ? 130 : 146)
    return `<polyline points="210,175 ${point(i, 120)}" class="pg-web"/><text x="${x}" y="${y + 4}" text-anchor="${!beside ? 'middle' : side > 0 ? 'start' : 'end'}">${escapeText(name.length > 16 ? name.slice(0, 14) + '…' : name)}<title>${escapeText(tip(i))}</title></text>`
  }).join('')}
  <polygon points="${scores.map((s, i) => point(i, s * 120).join(',')).join(' ')}" class="pg-shape"/>
  ${scores.map((s, i) => { const [x, y] = point(i, s * 120); return `<circle cx="${x}" cy="${y}" r="4"><title>${escapeText(tip(i))}</title></circle>` }).join('')}</svg>`
}
// The frame of the character, as on the picture to share (share.js): the dial of a watch, whose bezel fills up on the way to the
// next level. In the coordinates of the character's canvas, so that both stay together in every size. The colours are in the CSS.
function dial(progress) {
  const x = 360, y = 252, r = 235, at = (a, d) => (x + Math.sin(a) * d).toFixed(1) + ' ' + (y - Math.cos(a) * d).toFixed(1), marks = { on: '', off: '' }
  for (let i = 0; i < 120; i++) marks[i / 120 <= progress ? 'on' : 'off'] += 'M' + at(i * Math.PI / 60, r - (i % 10 ? 7 : 12)) + 'L' + at(i * Math.PI / 60, r)
  const rings = Array.from({ length: 24 }, (_, i) => { const [cx, cy] = at(i * Math.PI / 12, 108).split(' '); return `<circle cx="${cx}" cy="${cy}" r="109"/>` }).join('')
  return `<svg class="dial" viewBox="0 0 720 580" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><g>${rings}</g><circle cx="${x}" cy="${y}" r="217"/><path class="off" d="${marks.off}"/><path d="${marks.on}"/></svg>`
}
return { uniforms, characters, tones, hairstyles, hairOf, countries, flagSize, guessCountry, patchReady, mountCharacter, starGraph, dial }
})()
