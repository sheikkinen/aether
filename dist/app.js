import * as T from './vendor/three.module.js';
import {SoftwareRenderer} from './software.js';
import {OrbitControls} from './vendor/OrbitControls.js';
import {load,dump} from './vendor/js-yaml.mjs';
import {defaultState,JOINTS,loadPoses,PRESETS,POSE_EDGES,posePoints} from './rig.js';
import {CHARACTERS,characterBounds,characterFor,createCharacterRig,disposeCharacterRig} from './characters.js';
import {zipStore} from './zip.js';
import {setupDrawPanel} from './draw-panel.js';
const $=id=>document.getElementById(id);
await loadPoses(async name=>{const answer=await fetch('poses/'+name);if(!answer.ok)throw Error('Missing poses/'+name);return answer.text();},load);
$('preset').replaceChildren(...Object.entries(PRESETS).map(([key,pose])=>new Option(pose.label||pose.name,key)),new Option('Custom','custom'));
let state=defaultState(), selected='root', mode='rgb', camera, controls, applying=false, exportBusy=false;
let canvas=$('render'); const poseCanvas=$('poseCanvas'), viewport=$('viewport');
let renderer, software=false;
try {renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});}catch(e){const replacement=document.createElement('canvas');replacement.id='render';canvas.replaceWith(replacement);canvas=replacement;renderer=new SoftwareRenderer(canvas);software=true;}
renderer.setPixelRatio(1);renderer.setClearColor(0x161e29);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;
const scene=new T.Scene();scene.add(new T.HemisphereLight(0xe0ebff,0x596473,2.1));
for(const [color,power,pos] of [[0xffe6be,3.8,[2,4,3]],[0xb6d5ff,2.2,[-3,2,-3]],[0xd0e6ff,1.3,[0,3,-4]]]){let l=new T.DirectionalLight(color,power);l.position.set(...pos);scene.add(l);}
const floor=new T.GridHelper(12,48,0x546579,0x2d3b4c);floor.position.y=-.018;scene.add(floor);
const pictures={overlay:null,background:null};let backdrop=null;const overlayImage=$('overlay');
for(const [id,character] of Object.entries(CHARACTERS))$('character').add(new Option(character.name,id));
let rig=createCharacterRig('angel');scene.add(rig.actor,rig.markers);
state.character='angel';
const depthMat=new T.ShaderMaterial({uniforms:{low:{value:0},high:{value:10}},vertexShader:`varying float vD;void main(){vec4 p=modelViewMatrix*vec4(position,1.);vD=-p.z;gl_Position=projectionMatrix*p;}`,fragmentShader:`uniform float low;uniform float high;varying float vD;void main(){float g=clamp(1.0-(vD-low)/(high-low),0.,1.);gl_FragColor=vec4(vec3(g),1.);}`,side:T.DoubleSide});
const V=a=>new T.Vector3(...a);
const status=(msg,err=false)=>{$('status').textContent=msg;$('status').style.color=err?'#e99d94':'#a3cdaf'};
function cameraFromState(){
 if(controls)controls.dispose();
 const c=state.camera,a=state.resolution[0]/state.resolution[1];
 camera=c.projection==='orthographic'?new T.OrthographicCamera(-c.orthoScale*a/2,c.orthoScale*a/2,c.orthoScale/2,-c.orthoScale/2,.01,100):new T.PerspectiveCamera(c.fov,a,.01,100);
 camera.position.copy(V(c.position));camera.lookAt(V(c.target));camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
 controls=new OrbitControls(camera,canvas);controls.target.copy(V(c.target));controls.enableDamping=false;controls.minDistance=.3;controls.maxDistance=30;controls.update();
 controls.addEventListener('change',()=>{if(applying||exportBusy)return;syncCamera();$('view').value='custom';draw();});
}
function syncCamera(){state.camera.position=camera.position.toArray();state.camera.target=controls.target.toArray();if(camera.isOrthographicCamera){state.camera.orthoScale=(camera.top-camera.bottom)/camera.zoom;}}
function bounds(){return characterBounds(rig);}
function useCharacter(character){if(rig.character===character)return;disposeCharacterRig(rig);rig=createCharacterRig(character);scene.add(rig.actor,rig.markers);}
function setCharacter(character){state.character=character;useCharacter(character);if(character!=='angel'&&(selected==='wingL'||selected==='wingR'))selected='root';jointButtons();refresh();inspector();status('Character: '+$('character').selectedOptions[0].textContent);}
function angelControls(){const angel=state.character==='angel';$('haloRow').hidden=!angel;$('attachmentHeading').hidden=!angel;$('attachmentList').hidden=!angel;$('wingsMetric').hidden=!angel;$('characterNote').textContent=CHARACTERS[state.character].description;}
function depthRange(){const b=bounds();camera.updateMatrixWorld(true);let lo=Infinity,hi=-Infinity;for(let x of [b.min.x,b.max.x])for(let y of [b.min.y,b.max.y])for(let z of [b.min.z,b.max.z]){const d=-new T.Vector3(x,y,z).applyMatrix4(camera.matrixWorldInverse).z;lo=Math.min(lo,d);hi=Math.max(hi,d);}return [Math.max(.01,lo-.05),Math.max(lo+.1,hi+.1)];}
function viewportSize(){const a=state.resolution[0]/state.resolution[1];let w=Math.max(1,viewport.clientWidth),h=Math.max(1,viewport.clientHeight);if(w/h>a)w=h*a;else h=w/a;return [Math.max(1,Math.floor(w)),Math.max(1,Math.floor(h))]}
function updateProjection(){const a=state.resolution[0]/state.resolution[1];if(camera.isPerspectiveCamera){camera.aspect=a;camera.fov=state.camera.fov;}else{const size=state.camera.orthoScale;camera.zoom=1;camera.left=-size*a/2;camera.right=size*a/2;camera.top=size/2;camera.bottom=-size/2;}camera.updateProjectionMatrix();}
const colors=['#ff0000','#ff5500','#ffaa00','#ffff00','#aaff00','#55ff00','#00ff00','#00ff55','#00ffaa','#00ffff','#00aaff','#0055ff','#0000ff','#5500ff','#aa00ff','#ff00ff','#ff00aa','#ff0055'];
function drawPose(target,w,h){target.width=w;target.height=h;const c=target.getContext('2d');c.fillStyle='#000';c.fillRect(0,0,w,h);camera.updateMatrixWorld(true);
 const pts=posePoints(rig).map(p=>{const q=p.clone().project(camera);return {x:(q.x+1)*w/2,y:(1-q.y)*h/2,visible:q.z>=-1&&q.z<=1}});
 c.lineCap='round';c.lineWidth=Math.max(3,Math.min(w,h)*.009);
 POSE_EDGES.forEach(([a,b],i)=>{if(!pts[a].visible||!pts[b].visible)return;c.strokeStyle=colors[i];c.beginPath();c.moveTo(pts[a].x,pts[a].y);c.lineTo(pts[b].x,pts[b].y);c.stroke();});
 pts.forEach((p,i)=>{if(!p.visible)return;c.fillStyle=colors[i];c.beginPath();c.arc(p.x,p.y,Math.max(2,Math.min(w,h)*.006),0,Math.PI*2);c.fill();});
}
function renderPass(pass,w,h,exp=false){
 renderer.setSize(w,h,false);camera.updateMatrixWorld(true);
 const oldFloor=floor.visible,oldMarks=rig.markers.visible;floor.visible=pass==='rgb'&&!exp&&state.floor;rig.markers.visible=pass==='rgb'&&!exp&&state.skeleton;
 if(pass==='depth'){const [lo,hi]=depthRange();depthMat.uniforms.low.value=lo;depthMat.uniforms.high.value=hi;scene.overrideMaterial=depthMat;renderer.setClearColor(0x000000);}
 else{scene.overrideMaterial=null;renderer.setClearColor(pass==='pose'?0x000000:0x161e29);}
 if(pass==='rgb'&&!exp&&backdrop)scene.background=backdrop;if(pass!=='pose')renderer.render(scene,camera);scene.overrideMaterial=null;scene.background=null;floor.visible=oldFloor;rig.markers.visible=oldMarks;
 if(pass==='pose')drawPose(poseCanvas,w,h);
}
function draw(){if(!camera||exportBusy)return;let [w,h]=viewportSize();if(software&&w>800){h=Math.round(h*800/w);w=800;}renderPass(mode,w,h);canvas.style.width=w+'px';canvas.style.height=h+'px';canvas.style.opacity=mode==='pose'?'0':'1';poseCanvas.style.width=w+'px';poseCanvas.style.height=h+'px';poseCanvas.style.display=mode==='pose'?'block':'none';placeOverlay(w,h);$('renderSize').textContent=w+' × '+h+' preview';$('modeLabel').textContent=state.camera.projection.toUpperCase()+' / '+mode.toUpperCase()+(software?' / CPU':'');}
function placeOverlay(w,h){const o=state.overlay;overlayImage.hidden=!(pictures.overlay&&o&&o.shown);Object.assign(overlayImage.style,{width:w+'px',height:h+'px',left:canvas.offsetLeft+'px',top:canvas.offsetTop+'px',opacity:o?o.opacity:1});}
/** Lay a picture over the viewport ('overlay') or behind the mannequin ('background'); null clears it. */
function setPicture(kind,blob,file){pictures[kind]=blob;if(kind==='overlay'){if(overlayImage.src)URL.revokeObjectURL(overlayImage.src);overlayImage.src=blob?URL.createObjectURL(blob):'';if(blob)state.overlay={file,opacity:state.overlay?.opacity??0.5,shown:true};else delete state.overlay;}
 else{if(backdrop)backdrop.dispose();backdrop=null;if(blob){state.background={file};createImageBitmap(blob,{imageOrientation:'flipY'}).then(bitmap=>{backdrop=new T.Texture(bitmap);backdrop.colorSpace=T.SRGBColorSpace;backdrop.flipY=false;backdrop.needsUpdate=true;draw();});}else delete state.background;}
 pictureControls();draw();status(blob?(kind==='overlay'?'Overlay: ':'Background: ')+file:(kind==='overlay'?'Overlay cleared':'Background cleared'));}
function pictureControls(){const o=state.overlay;$('overlayName').textContent=pictures.overlay?o.file:(o?o.file+' (load it again)':'none');$('overlayShown').checked=!!o?.shown;$('overlayOpacity').value=o?.opacity??0.5;$('backgroundName').textContent=pictures.background?state.background.file:(state.background?state.background.file+' (load it again)':'none');}
async function passBlob(pass,[w,h]){if(exportBusy)throw Error('An export is running');exportBusy=true;try{syncCamera();renderPass(pass,w,h,true);return await toBlob(pass==='pose'?poseCanvas:canvas);}finally{exportBusy=false;draw();}}
function refresh(){rig.apply(state);$('character').value=state.character;angelControls();$('floor').checked=state.floor;$('halo').checked=state.halo;$('skeleton').checked=state.skeleton;$('sceneName').textContent=state.name;$('outSize').textContent=state.resolution.join(' × ');$('preset').value=state.preset;$('resolution').value=state.resolution.join(',');$('projection').value=state.camera.projection;draw();}
function markCustom(){state.preset='custom';$('preset').value='custom';}
function viewPreset(view){const b=bounds(),center=b.getCenter(new T.Vector3()),size=b.getSize(new T.Vector3()),d=Math.max(size.x/ (state.resolution[0]/state.resolution[1]),size.y,size.z)*1.45;let pos;
 switch(view){case'front':pos=[0,0,d];break;case'side':pos=[d,0,0];break;case'back':pos=[0,0,-d];break;case'top':pos=[0,d,.001];break;case'head':pos=[0,Math.max(.43,d*.14),-d*.84];break;default:pos=[d*.72,d*.42,d*.82];}
 state.camera.position=center.clone().add(V(pos)).toArray();state.camera.target=center.toArray();
 if(view==='head'&&Math.abs(state.joints.root[0]+90)<20){state.camera.position=[0,1.05,b.min.z-2.0];state.camera.target=[0,.48,center.z];}
 state.camera.orthoScale=Math.max(size.y,size.x/(state.resolution[0]/state.resolution[1]),size.z)*1.20;
 applying=true;cameraFromState();applying=false;$('view').value=view;draw();
}
function range(parent,label,min,max,step,value,cb){
 const row=document.createElement('label');row.className='range-row';const title=document.createElement('span');title.textContent=label;
 const slider=document.createElement('input');slider.type='range';const num=document.createElement('input');num.type='number';[slider,num].forEach(e=>{e.min=min;e.max=max;e.step=step;e.value=value;e.setAttribute('aria-label',label)});
 const set=(v)=>{if(!Number.isFinite(v))return;v=Math.min(max,Math.max(min,v));slider.value=v;num.value=v;cb(v)};
 slider.addEventListener('input',()=>set(Number(slider.value)));num.addEventListener('change',()=>set(Number(num.value)));row.append(title,slider,num);parent.append(row);
}
function jointButtons(){const p=$('jointList'),a=$('attachmentList');p.replaceChildren();a.replaceChildren();for(const [id,label,_,indent] of JOINTS){if(id.startsWith('wing')&&state.character!=='angel')continue;const b=document.createElement('button');b.className='joint'+(selected===id?' active':'');b.style.paddingLeft=(15+(id.startsWith('wing')?0:indent*7))+'px';b.innerHTML='<span class="node"></span>';b.append(document.createTextNode(label));b.onclick=()=>{selected=id;jointButtons();inspector()};(id.startsWith('wing')?a:p).append(b);} $('jointCount').textContent=JOINTS.length;}
function inspector(){const info=JOINTS.find(j=>j[0]===selected);$('selectedTag').textContent=selected.toUpperCase();$('selectedName').textContent=info[1];const p=$('rotationControls');p.replaceChildren();['X °','Y °','Z °'].forEach((label,i)=>range(p,label,-180,180,1,state.joints[selected][i],v=>{state.joints[selected][i]=v;markCustom();refresh()}));if(selected==='root')range(p,'Height',0,3,.01,state.rootY,v=>{state.rootY=v;markCustom();refresh()});
 const c=$('cameraControls');c.replaceChildren();range(c,'FOV °',15,95,1,state.camera.fov,v=>{state.camera.fov=v;updateProjection();draw()});range(c,'Ortho',.6,12,.1,state.camera.orthoScale,v=>{state.camera.orthoScale=v;updateProjection();draw()});
}
function setPreset(key){if(!PRESETS[key])return;const old=state;state=defaultState(key);state.resolution=old.resolution;state.camera.projection=old.camera.projection;state.floor=old.floor;state.skeleton=old.skeleton;state.halo=old.halo;state.character=PRESETS[key].character||old.character;useCharacter(state.character);jointButtons();rig.apply(state);viewPreset(key==='reclining'?'head':'studio');refresh();inspector();status('Loaded '+state.name);}
function downloadBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
function toBlob(c){return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('PNG encoding failed')),'image/png'))}
async function exportImage(pass){if(exportBusy)return;exportBusy=true;try{syncCamera();const [w,h]=state.resolution;renderPass(pass,w,h,true);downloadBlob(await toBlob(pass==='pose'?poseCanvas:canvas),'aether-'+pass+'.png');status(pass.toUpperCase()+' exported · '+w+' × '+h);}catch(e){status(e.message,true)}finally{exportBusy=false;draw()}}
async function exportAll(){if(exportBusy)return;exportBusy=true;try{syncCamera();const [w,h]=state.resolution;const files=[];for(const pass of ['rgb','depth','pose']){renderPass(pass,w,h,true);files.push({name:'aether-'+pass+'.png',bytes:new Uint8Array(await (await toBlob(pass==='pose'?poseCanvas:canvas)).arrayBuffer())});}files.push({name:'scene.yaml',bytes:new TextEncoder().encode(dump(state))});downloadBlob(zipStore(files),'aether-passes.zip');status('RGB, depth, pose and YAML exported');}catch(e){status(e.message,true)}finally{exportBusy=false;draw()}}
function validNum(x,min,max){return typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;}
function validate(obj){
 if(!obj||obj.version!==1)throw Error('Expected scene version: 1'); const out=defaultState();
 if(typeof obj.name==='string')out.name=obj.name.slice(0,100);out.preset=PRESETS[obj.preset]?obj.preset:'custom';delete out.description;if(typeof obj.description==='string')out.description=obj.description.slice(0,2000);
 if(!validNum(obj.rootY,0,3))throw Error('rootY must be 0–3');out.rootY=obj.rootY;
 if(!obj.joints)throw Error('Missing joints');for(const [id] of JOINTS){let a=obj.joints[id];if(!Array.isArray(a)||a.length!==3||!a.every(x=>validNum(x,-180,180)))throw Error('Invalid rotation for '+id);out.joints[id]=a.slice();}
 for(const k of ['halo','floor','skeleton']){if(typeof obj[k]!=='boolean')throw Error('Expected boolean for '+k);out[k]=obj[k];}
 const allowed=[...$('resolution').options].map(o=>o.value);if(!Array.isArray(obj.resolution)||!allowed.includes(obj.resolution.join(',')))throw Error('Unsupported output dimensions');out.resolution=obj.resolution.map(Number);
 const c=obj.camera;if(!c||!['perspective','orthographic'].includes(c.projection)||!validNum(c.fov,15,95)||!validNum(c.orthoScale,.6,12))throw Error('Invalid camera settings');for(let k of ['position','target'])if(!Array.isArray(c[k])||c[k].length!==3||!c[k].every(v=>validNum(v,-30,30)))throw Error('Invalid camera '+k);if(V(c.position).distanceTo(V(c.target))<.1)throw Error('Camera and target overlap');
 out.character=characterFor(obj);
 if(obj.overlay!==undefined){const o=obj.overlay;if(!o||typeof o.file!=='string'||!validNum(o.opacity,0,1)||typeof o.shown!=='boolean')throw Error('overlay needs file, opacity 0–1 and shown');out.overlay={file:o.file.slice(0,200),opacity:o.opacity,shown:o.shown};}
 if(obj.background!==undefined){if(!obj.background||typeof obj.background.file!=='string')throw Error('background needs a file');out.background={file:obj.background.file.slice(0,200)};}
 out.camera={position:c.position.slice(),target:c.target.slice(),fov:c.fov,orthoScale:c.orthoScale,projection:c.projection};return out;
}
function applyYaml(text){const next=validate(load(text));state=next;pictures.overlay=pictures.background=null;overlayImage.src='';if(backdrop)backdrop.dispose();backdrop=null;pictureControls();useCharacter(state.character);jointButtons();rig.apply(state);applying=true;cameraFromState();applying=false;$('view').value='custom';refresh();inspector();status('Imported scene YAML');}
$('preset').onchange=e=>setPreset(e.target.value);
$('character').onchange=e=>setCharacter(e.target.value);
$('reset').onclick=()=>{const character=state.character;state=defaultState();state.character=character;rig.apply(state);cameraFromState();viewPreset('studio');refresh();inspector();status('Scene reset')};
$('resetJoint').onclick=()=>{state.joints[selected]=[0,0,0];markCustom();refresh();inspector()};
for(const k of ['halo','floor','skeleton'])$(k).onchange=e=>{state[k]=e.target.checked;refresh()};
$('modes').onclick=e=>{if(!e.target.dataset.mode)return;mode=e.target.dataset.mode;document.querySelectorAll('#modes button').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));draw()};
$('view').onchange=e=>{if(e.target.value!=='custom')viewPreset(e.target.value)};
$('frame').onclick=()=>viewPreset($('view').value==='custom'?'studio':$('view').value);
$('resolution').onchange=e=>{state.resolution=e.target.value.split(',').map(Number);updateProjection();refresh()};
$('projection').onchange=e=>{syncCamera();state.camera.projection=e.target.value;cameraFromState();draw();inspector()};
document.querySelectorAll('[data-export]').forEach(b=>b.onclick=()=>exportImage(b.dataset.export));$('allExport').onclick=exportAll;
$('yamlBtn').onclick=()=>{syncCamera();downloadBlob(new Blob([dump(state)],{type:'text/yaml'}),'scene.yaml');status('Scene YAML exported')};
$('importBtn').onclick=()=>$('fileInput').click();$('fileInput').onchange=async e=>{const f=e.target.files[0];if(f)try{applyYaml(await f.text())}catch(err){status(err.message,true)}e.target.value=''};
$('editYaml').onclick=()=>{syncCamera();$('yamlText').value=dump(state);$('yamlError').textContent='';$('yamlDialog').showModal()};
$('closeDialog').onclick=()=>$('yamlDialog').close();$('applyYaml').onclick=()=>{try{applyYaml($('yamlText').value);$('yamlDialog').close()}catch(e){$('yamlError').textContent=e.message}};
const pickPicture=kind=>{const input=Object.assign(document.createElement('input'),{type:'file',accept:'image/*'});input.onchange=()=>{if(input.files[0])setPicture(kind,input.files[0],input.files[0].name)};input.click();};
$('overlayLoad').onclick=()=>pickPicture('overlay');$('overlayClear').onclick=()=>setPicture('overlay',null);$('backgroundLoad').onclick=()=>pickPicture('background');$('backgroundClear').onclick=()=>setPicture('background',null);
$('overlayOpacity').oninput=e=>{if(state.overlay){state.overlay.opacity=Number(e.target.value);draw();}};$('overlayShown').onchange=e=>{if(state.overlay){state.overlay.shown=e.target.checked;draw();}};
setupDrawPanel({state:()=>state,passBlob,picture:kind=>pictures[kind],setPicture,download:downloadBlob});pictureControls();
jointButtons();rig.apply(state);cameraFromState();viewPreset('studio');inspector();refresh();new ResizeObserver(draw).observe(viewport);if(software)status('Software renderer active · same 3D geometry');
