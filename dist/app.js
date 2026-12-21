import * as T from './vendor/three.module.js';
import {SoftwareRenderer} from './software.js';
import {OrbitControls} from './vendor/OrbitControls.js';
import {load,dump} from './vendor/js-yaml.mjs';
import {defaultState,JOINTS,loadPoses,PRESETS,POSE_EDGES,posePoints} from './rig.js';
import {CHARACTERS,characterBounds,characterFor,characterReady,createCharacterRig,disposeCharacterRig,loadModels} from './characters.js';
import {importPose} from './import/retarget.js';
import {isSkeletonFile,skeletonFromBytes} from './import/skeleton-file.js';
import {activeFigure,MAX_FIGURES,newScene,placeFigure,poseFigure,readScene,REACH,MAX_HEIGHT,sceneBounds} from './scene.js';
import {characterTextures,setLook} from './texture.js';
import {zipStore} from './zip.js';
import {setupDrawPanel} from './draw-panel.js';
const $=id=>document.getElementById(id);
await loadPoses(async name=>{const answer=await fetch('poses/'+name);if(!answer.ok)throw Error('Missing poses/'+name);return answer.text();},load);
await loadModels(async(file,kind)=>{const answer=await fetch(file);if(!answer.ok)return null;if(kind==='binary')return answer.arrayBuffer();if(kind==='text')return answer.text();const bitmap=await createImageBitmap(await answer.blob()),c=new OffscreenCanvas(bitmap.width,bitmap.height),g=c.getContext('2d');g.drawImage(bitmap,0,0);return g.getImageData(0,0,bitmap.width,bitmap.height);});
$('preset').replaceChildren(...Object.entries(PRESETS).map(([key,pose])=>new Option(pose.label||pose.name,key)),new Option('Custom','custom'));
let state=newScene(), selected='root', mode='rgb', camera, controls, applying=false, exportBusy=false;
let canvas=$('render'); const poseCanvas=$('poseCanvas'), viewport=$('viewport');
let renderer, software=false;
try {renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});}catch(e){const replacement=document.createElement('canvas');replacement.id='render';canvas.replaceWith(replacement);canvas=replacement;renderer=new SoftwareRenderer(canvas);software=true;}
renderer.setPixelRatio(1);renderer.setClearColor(0x161e29);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;
const scene=new T.Scene();scene.add(new T.HemisphereLight(0xe0ebff,0x596473,2.1));
for(const [color,power,pos] of [[0xffe6be,3.8,[2,4,3]],[0xb6d5ff,2.2,[-3,2,-3]],[0xd0e6ff,1.3,[0,3,-4]]]){let l=new T.DirectionalLight(color,power);l.position.set(...pos);scene.add(l);}
const floor=new T.GridHelper(12,48,0x546579,0x2d3b4c);floor.position.y=-.018;scene.add(floor);
const pictures={overlay:null,background:null};let backdrop=null;const overlayImage=$('overlay');
for(const [id,character] of Object.entries(CHARACTERS)){const o=new Option(character.name+(characterReady(id)?'':' (model missing)'),id);o.disabled=!characterReady(id);$('character').add(o);}
let rigs=[];const F=()=>activeFigure(state);
const depthMat=new T.ShaderMaterial({uniforms:{low:{value:0},high:{value:10}},vertexShader:`#include <common>
#include <skinning_pars_vertex>
varying float vD;void main(){
#include <skinbase_vertex>
#include <begin_vertex>
#include <skinning_vertex>
#include <project_vertex>
vD=-mvPosition.z;}`,fragmentShader:`uniform float low;uniform float high;varying float vD;void main(){float g=clamp(1.0-(vD-low)/(high-low),0.,1.);gl_FragColor=vec4(vec3(g),1.);}`,side:T.DoubleSide});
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
function bounds(){return sceneBounds(rigs);}
/** One rig per figure, of the figure's character; rigs of removed figures are thrown away. */
function syncRigs(){state.figures.forEach((f,i)=>{if(rigs[i]?.character===f.character)return;if(rigs[i])disposeCharacterRig(rigs[i]);rigs[i]=createCharacterRig(f.character);scene.add(rigs[i].actor,rigs[i].markers);});for(const extra of rigs.splice(state.figures.length))disposeCharacterRig(extra);}
/** Place, dress and pose every figure's rig. */
function applyAll(){syncRigs();state.figures.forEach((f,i)=>{const look=CHARACTERS[f.character].build?f.look||'mannequin':'mannequin';setLook(rigs[i],look,look==='textured'?texturesOf(f.character):null,(r,fig)=>placeFigure(r,fig,false));placeFigure(rigs[i],f,state.halo);});}
const textures={};
/** A character's textured look once its drawn views are loaded; starts loading them the first time, then redraws. */
function texturesOf(id){if(id in textures)return textures[id];const entry=CHARACTERS[id].texture;textures[id]=null;if(!entry)return null;
 const read=async file=>{const answer=await fetch(file);if(!answer.ok)throw Error(`${CHARACTERS[id].name}'s ${file} is missing: put it beside index.html`);const bitmap=await createImageBitmap(await answer.blob());const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;const g=c.getContext('2d');g.drawImage(bitmap,0,0);return g.getImageData(0,0,c.width,c.height);};
 const names=Object.keys(entry.views);Promise.all(names.map(name=>read(entry.views[name].picture).catch(error=>name==='front'?Promise.reject(error):null))).then(found=>{const pictures={};names.forEach((name,i)=>{if(found[i])pictures[name]=found[i];});textures[id]=characterTextures(entry,pictures);refresh();status(CHARACTERS[id].name+': textured');},error=>{lookNote();status(error.message,true);});
 return null;}
function lookNote(){const f=F(),entry=CHARACTERS[f.character];$('look').value=entry.build?f.look||'mannequin':'mannequin';for(const o of $('look').options)o.disabled=o.value!=='mannequin'&&(!entry.build||(o.value==='textured'&&!entry.texture&&!entry.skin));
 $('lookNote').textContent=f.look==='textured'?(textures[f.character]?'Wearing the drawn views ('+textures[f.character].views.map(v=>v.name).join(', ')+')':'Loading the drawn views… (bare until they arrive)'):f.look==='bare'?'Clothing hidden, flat skin':'';}
function setCharacter(character){F().character=character;applyAll();if(character!=='angel'&&(selected==='wingL'||selected==='wingR'))selected='root';jointButtons();refresh();inspector();status('Character: '+$('character').selectedOptions[0].textContent);}
function angelControls(){const angel=F().character==='angel';$('haloRow').hidden=!angel;$('attachmentHeading').hidden=!angel;$('attachmentList').hidden=!angel;$('wingsMetric').hidden=!angel;$('characterNote').textContent=CHARACTERS[F().character].description;}
function depthRange(){const b=bounds();camera.updateMatrixWorld(true);let lo=Infinity,hi=-Infinity;for(let x of [b.min.x,b.max.x])for(let y of [b.min.y,b.max.y])for(let z of [b.min.z,b.max.z]){const d=-new T.Vector3(x,y,z).applyMatrix4(camera.matrixWorldInverse).z;lo=Math.min(lo,d);hi=Math.max(hi,d);}return [Math.max(.01,lo-.05),Math.max(lo+.1,hi+.1)];}
function viewportSize(){const a=state.resolution[0]/state.resolution[1];let w=Math.max(1,viewport.clientWidth),h=Math.max(1,viewport.clientHeight);if(w/h>a)w=h*a;else h=w/a;return [Math.max(1,Math.floor(w)),Math.max(1,Math.floor(h))]}
function updateProjection(){const a=state.resolution[0]/state.resolution[1];if(camera.isPerspectiveCamera){camera.aspect=a;camera.fov=state.camera.fov;}else{const size=state.camera.orthoScale;camera.zoom=1;camera.left=-size*a/2;camera.right=size*a/2;camera.top=size/2;camera.bottom=-size/2;}camera.updateProjectionMatrix();}
const colors=['#ff0000','#ff5500','#ffaa00','#ffff00','#aaff00','#55ff00','#00ff00','#00ff55','#00ffaa','#00ffff','#00aaff','#0055ff','#0000ff','#5500ff','#aa00ff','#ff00ff','#ff00aa','#ff0055'];
function drawPose(target,w,h){target.width=w;target.height=h;const c=target.getContext('2d');c.fillStyle='#000';c.fillRect(0,0,w,h);camera.updateMatrixWorld(true);
 c.lineCap='round';c.lineWidth=Math.max(3,Math.min(w,h)*.009);
 for(const rig of rigs){const pts=posePoints(rig).map(p=>{const q=p.clone().project(camera);return {x:(q.x+1)*w/2,y:(1-q.y)*h/2,visible:q.z>=-1&&q.z<=1}});
 POSE_EDGES.forEach(([a,b],i)=>{if(!pts[a].visible||!pts[b].visible)return;c.strokeStyle=colors[i];c.beginPath();c.moveTo(pts[a].x,pts[a].y);c.lineTo(pts[b].x,pts[b].y);c.stroke();});
 pts.forEach((p,i)=>{if(!p.visible)return;c.fillStyle=colors[i];c.beginPath();c.arc(p.x,p.y,Math.max(2,Math.min(w,h)*.006),0,Math.PI*2);c.fill();});}
}
function renderPass(pass,w,h,exp=false){
 renderer.setSize(w,h,false);camera.updateMatrixWorld(true);
 const oldFloor=floor.visible;floor.visible=pass==='rgb'&&!exp&&state.floor;rigs.forEach((rig,i)=>{rig.markers.visible=i===state.active&&pass==='rgb'&&!exp&&state.skeleton;});
 if(pass==='depth'){const [lo,hi]=depthRange();depthMat.uniforms.low.value=lo;depthMat.uniforms.high.value=hi;scene.overrideMaterial=depthMat;renderer.setClearColor(0x000000);}
 else{scene.overrideMaterial=null;renderer.setClearColor(pass==='pose'?0x000000:0x161e29);}
 if(pass==='rgb'&&!exp&&backdrop)scene.background=backdrop;if(pass!=='pose')renderer.render(scene,camera);scene.overrideMaterial=null;scene.background=null;floor.visible=oldFloor;for(const rig of rigs)rig.markers.visible=false;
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
function refresh(){applyAll();$('character').value=F().character;angelControls();$('floor').checked=state.floor;$('halo').checked=state.halo;$('skeleton').checked=state.skeleton;$('sceneName').textContent=F().name+(state.figures.length>1?' · '+(state.active+1)+' of '+state.figures.length:'');$('outSize').textContent=state.resolution.join(' × ');$('preset').value=F().preset;lookNote();$('resolution').value=state.resolution.join(',');$('projection').value=state.camera.projection;draw();}
function markCustom(){F().preset='custom';$('preset').value='custom';}
function viewPreset(view){const b=bounds(),center=b.getCenter(new T.Vector3()),size=b.getSize(new T.Vector3()),d=Math.max(size.x/ (state.resolution[0]/state.resolution[1]),size.y,size.z)*1.45;let pos;
 switch(view){case'front':pos=[0,0,d];break;case'side':pos=[d,0,0];break;case'back':pos=[0,0,-d];break;case'top':pos=[0,d,.001];break;case'head':pos=[0,Math.max(.43,d*.14),-d*.84];break;default:pos=[d*.72,d*.42,d*.82];}
 state.camera.position=center.clone().add(V(pos)).toArray();state.camera.target=center.toArray();
 if(view==='head'&&state.figures.length===1&&Math.abs(F().joints.root[0]+90)<20){state.camera.position=[0,1.05,b.min.z-2.0];state.camera.target=[0,.48,center.z];}
 state.camera.orthoScale=Math.max(size.y,size.x/(state.resolution[0]/state.resolution[1]),size.z)*1.20;
 applying=true;cameraFromState();applying=false;$('view').value=view;draw();
}
function range(parent,label,min,max,step,value,cb){
 const row=document.createElement('label');row.className='range-row';const title=document.createElement('span');title.textContent=label;
 const slider=document.createElement('input');slider.type='range';const num=document.createElement('input');num.type='number';[slider,num].forEach(e=>{e.min=min;e.max=max;e.step=step;e.value=value;e.setAttribute('aria-label',label)});
 const set=(v)=>{if(!Number.isFinite(v))return;v=Math.min(max,Math.max(min,v));slider.value=v;num.value=v;cb(v)};
 slider.addEventListener('input',()=>set(Number(slider.value)));num.addEventListener('change',()=>set(Number(num.value)));row.append(title,slider,num);parent.append(row);
}
function jointButtons(){const p=$('jointList'),a=$('attachmentList');p.replaceChildren();a.replaceChildren();for(const [id,label,_,indent] of JOINTS){if(id.startsWith('wing')&&F().character!=='angel')continue;const b=document.createElement('button');b.className='joint'+(selected===id?' active':'');b.style.paddingLeft=(15+(id.startsWith('wing')?0:indent*7))+'px';b.innerHTML='<span class="node"></span>';b.append(document.createTextNode(label));b.onclick=()=>{selected=id;jointButtons();inspector()};(id.startsWith('wing')?a:p).append(b);} $('jointCount').textContent=JOINTS.length;}
function inspector(){const info=JOINTS.find(j=>j[0]===selected);$('selectedTag').textContent=selected.toUpperCase();$('selectedName').textContent=info[1];const p=$('rotationControls');p.replaceChildren();['X °','Y °','Z °'].forEach((label,i)=>range(p,label,-180,180,1,F().joints[selected][i],v=>{F().joints[selected][i]=v;markCustom();refresh()}));figurePanel();
 const c=$('cameraControls');c.replaceChildren();range(c,'FOV °',15,95,1,state.camera.fov,v=>{state.camera.fov=v;updateProjection();draw()});range(c,'Ortho',.6,12,.1,state.camera.orthoScale,v=>{state.camera.orthoScale=v;updateProjection();draw()});
}
/** Put the active figure in a pose, keeping where it stands on the floor; a lone figure is framed again. */
function setPreset(key){if(!PRESETS[key])return;const f=F(),next=poseFigure(key,PRESETS[key].character||f.character,[f.position[0],f.position[2]]);state.figures[state.active]=next;if(next.character!=='angel'&&selected.startsWith('wing'))selected='root';applyAll();jointButtons();if(state.figures.length===1)viewPreset(key==='reclining'?'head':'studio');refresh();inspector();status('Loaded '+next.name);}
function downloadBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
function toBlob(c){return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('PNG encoding failed')),'image/png'))}
async function exportImage(pass){if(exportBusy)return;exportBusy=true;try{syncCamera();const [w,h]=state.resolution;renderPass(pass,w,h,true);downloadBlob(await toBlob(pass==='pose'?poseCanvas:canvas),'aether-'+pass+'.png');status(pass.toUpperCase()+' exported · '+w+' × '+h);}catch(e){status(e.message,true)}finally{exportBusy=false;draw()}}
async function exportAll(){if(exportBusy)return;exportBusy=true;try{syncCamera();const [w,h]=state.resolution;const files=[];for(const pass of ['rgb','depth','pose']){renderPass(pass,w,h,true);files.push({name:'aether-'+pass+'.png',bytes:new Uint8Array(await (await toBlob(pass==='pose'?poseCanvas:canvas)).arrayBuffer())});}files.push({name:'scene.yaml',bytes:new TextEncoder().encode(dump(state))});downloadBlob(zipStore(files),'aether-passes.zip');status('RGB, depth, pose and YAML exported');}catch(e){status(e.message,true)}finally{exportBusy=false;draw()}}
function validate(obj){return readScene(obj,size=>[...$('resolution').options].some(o=>o.value===size.join(',')));}
function applyYaml(text){const next=validate(load(text));state=next;pictures.overlay=pictures.background=null;overlayImage.src='';if(backdrop)backdrop.dispose();backdrop=null;pictureControls();if(F().character!=='angel'&&selected.startsWith('wing'))selected='root';applyAll();jointButtons();applying=true;cameraFromState();applying=false;$('view').value='custom';refresh();inspector();status('Imported scene YAML');}
$('preset').onchange=e=>setPreset(e.target.value);
$('character').onchange=e=>setCharacter(e.target.value);
$('reset').onclick=()=>{state=newScene('standing',F().character);applyAll();jointButtons();cameraFromState();viewPreset('studio');refresh();inspector();status('Scene reset')};
$('resetJoint').onclick=()=>{F().joints[selected]=[0,0,0];markCustom();refresh();inspector()};
for(const k of ['halo','floor','skeleton'])$(k).onchange=e=>{state[k]=e.target.checked;refresh()};
$('modes').onclick=e=>{if(!e.target.dataset.mode)return;mode=e.target.dataset.mode;document.querySelectorAll('#modes button').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));draw()};
$('view').onchange=e=>{if(e.target.value!=='custom')viewPreset(e.target.value)};
$('frame').onclick=()=>viewPreset($('view').value==='custom'?'studio':$('view').value);
$('resolution').onchange=e=>{state.resolution=e.target.value.split(',').map(Number);updateProjection();refresh()};
$('projection').onchange=e=>{syncCamera();state.camera.projection=e.target.value;cameraFromState();draw();inspector()};
document.querySelectorAll('[data-export]').forEach(b=>b.onclick=()=>exportImage(b.dataset.export));$('allExport').onclick=exportAll;
$('yamlBtn').onclick=()=>{syncCamera();downloadBlob(new Blob([dump(state)],{type:'text/yaml'}),'scene.yaml');status('Scene YAML exported')};
$('importBtn').onclick=()=>$('fileInput').click();$('fileInput').onchange=async e=>{const f=e.target.files[0];if(f)try{if(isSkeletonFile(f.name))await importPoseFile(f);else applyYaml(await f.text())}catch(err){status(err.message,true)}e.target.value=''};
// A BVH, glTF or GLB file poses the selected figure (brief 948): its bones are mapped onto Aether's joints, wings kept.
async function importPoseFile(f){const fig=F(),pose=importPose(await skeletonFromBytes(f.name,new Uint8Array(await f.arrayBuffer())),{character:fig.character});fig.joints={...fig.joints,...pose.joints,wingL:fig.joints.wingL,wingR:fig.joints.wingR};fig.position[1]=pose.rootY;fig.name=f.name.replace(/\.[^.]+$/,'');markCustom();applyAll();refresh();inspector();status('Imported pose from '+f.name+' ('+pose.profile+' skeleton)');}
$('editYaml').onclick=()=>{syncCamera();$('yamlText').value=dump(state);$('yamlError').textContent='';$('yamlDialog').showModal()};
$('closeDialog').onclick=()=>$('yamlDialog').close();$('applyYaml').onclick=()=>{try{applyYaml($('yamlText').value);$('yamlDialog').close()}catch(e){$('yamlError').textContent=e.message}};
const pickPicture=kind=>{const input=Object.assign(document.createElement('input'),{type:'file',accept:'image/*'});input.onchange=()=>{if(input.files[0])setPicture(kind,input.files[0],input.files[0].name)};input.click();};
$('overlayLoad').onclick=()=>pickPicture('overlay');$('overlayClear').onclick=()=>setPicture('overlay',null);$('backgroundLoad').onclick=()=>pickPicture('background');$('backgroundClear').onclick=()=>setPicture('background',null);
$('overlayOpacity').oninput=e=>{if(state.overlay){state.overlay.opacity=Number(e.target.value);draw();}};$('overlayShown').onchange=e=>{if(state.overlay){state.overlay.shown=e.target.checked;draw();}};
/** The figure list (click one to edit it) and the active figure's X, Y, Z. */
function figurePanel(){$('figureList').replaceChildren(...state.figures.map((f,i)=>{const b=document.createElement('button');b.className='joint'+(i===state.active?' active':'');b.textContent=(i+1)+' · '+CHARACTERS[f.character].name+' · '+f.name;b.onclick=()=>selectFigure(i);return b;}));
 $('figureAdd').disabled=state.figures.length>=MAX_FIGURES;$('figureRemove').disabled=state.figures.length<2;const p=$('figurePosition');p.replaceChildren();
 ['X m','Y m','Z m'].forEach((label,i)=>range(p,label,i===1?0:-REACH,i===1?MAX_HEIGHT:REACH,.01,F().position[i],v=>{F().position[i]=v;if(i===1)markCustom();refresh()}));}
function selectFigure(i){state.active=i;if(F().character!=='angel'&&selected.startsWith('wing'))selected='root';jointButtons();refresh();inspector();status('Editing figure '+(i+1)+' · '+CHARACTERS[F().character].name);}
/** A new standing figure beside the others, of a character not yet the active one's. */
function addFigure(){if(state.figures.length>=MAX_FIGURES)return;const b=bounds(),x=Math.min(REACH,Math.round((b.max.x+.45)*100)/100);const other=Object.keys(CHARACTERS).find(id=>id!=='angel'&&!state.figures.some(f=>f.character===id))||F().character;state.figures.push(poseFigure('standing',other,[x,0]));selectFigure(state.figures.length-1);}
function removeFigure(){if(state.figures.length<2)return;state.figures.splice(state.active,1);selectFigure(Math.max(0,state.active-1));}
$('look').onchange=e=>{if(e.target.value==='mannequin')delete F().look;else F().look=e.target.value;refresh();status('Look: '+e.target.value);};
$('saveView').onclick=()=>exportImage(mode);
$('figureAdd').onclick=addFigure;$('figureRemove').onclick=removeFigure;
setupDrawPanel({state:()=>state,passBlob,picture:kind=>pictures[kind],setPicture,download:downloadBlob});pictureControls();
applyAll();jointButtons();cameraFromState();viewPreset('studio');inspector();refresh();new ResizeObserver(draw).observe(viewport);if(software)status('Software renderer active · same 3D geometry');
