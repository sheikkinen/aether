import * as T from './dist/vendor/three.module.js';
import {load,dump} from './dist/vendor/js-yaml.mjs';
import {PRESETS, posePoints, POSE_EDGES} from './dist/rig.js';
import {createCharacterRig} from './dist/characters.js';
import {newScene, placeFigure, readScene, sceneBounds} from './dist/scene.js';
import {setLook} from './dist/texture.js';
import {texturesFor} from './node/textures-node.mjs';
import {SoftwareRenderer} from './dist/software.js';
import {loadPosesFromDisk} from './node/poses.mjs';
import {loadModelsFromDisk} from './node/models-node.mjs';
import {readPng} from './node/png-read.mjs';
import {closeupViews, layCloseups} from './node/closeups.mjs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
import path from 'node:path';
const colors=['ff0000','ff5500','ffaa00','ffff00','aaff00','55ff00','00ff00','00ff55','00ffaa','00ffff','00aaff','0055ff','0000ff','5500ff','aa00ff','ff00ff','ff00aa','ff0055'];
await loadPosesFromDisk();
await loadModelsFromDisk();
const argv=process.argv.slice(2),flag=argv.indexOf('--closeup'),closeupName=flag>=0?argv[flag+1]:null;
const args=flag>=0?argv.filter((_,i)=>i!==flag&&i!==flag+1):argv;
if(args.includes('--help')||args.length===0){console.log('Usage: node render.mjs <scene.yaml|a pose in dist/poses/> [output-directory] [--closeup <name>: the passes from that close-up\'s camera]');process.exit(0);}
const out=args[1]||'output';
const input=args[0];
const state=Object.hasOwn(PRESETS,input)?newScene(input):readScene(load(await readFile(input,'utf8')),size=>size.every(n=>Number.isInteger(n)&&n>=64&&n<=4096));
function ensure(ok,message){if(!ok)throw new Error(message);}
const vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
const [w,h]=state.resolution;
const rigs=[];for(const figure of state.figures){const rig=createCharacterRig(figure.character);if(figure.look)setLook(rig,figure.look,figure.look==='textured'?await texturesFor(figure.character):null,(r,f)=>placeFigure(r,f,false));placeFigure(rig,figure,state.halo);rigs.push(rig);}
const scene=new T.Scene();for(const rig of rigs)scene.add(rig.actor);
const bbox=sceneBounds(rigs),center=bbox.getCenter(new T.Vector3()),size=bbox.getSize(new T.Vector3());
if(Object.hasOwn(PRESETS,input)){
 const d=Math.max(size.x/(w/h),size.y,size.z)*1.45;
 state.camera.position=center.clone().add(new T.Vector3(d*.72,d*.42,d*.82)).toArray();
 state.camera.target=center.toArray();
 if(input==='reclining'){state.camera.position=[0,1.05,bbox.min.z-2.0];state.camera.target=[0,.48,center.z];}
}
ensure(flag<0||(closeupName&&!closeupName.startsWith('--')),'--closeup needs a close-up name');
if(closeupName){const c=(state.closeups||[]).find(c=>c.name===closeupName);ensure(c,'No close-up named '+closeupName);state.camera={...state.camera,...c.camera,projection:'perspective'};}
const cs=state.camera;
ensure(cs&&vec(cs.position,3)&&vec(cs.target,3)&&['perspective','orthographic'].includes(cs.projection),'Invalid camera');
ensure(new T.Vector3(...cs.position).distanceTo(new T.Vector3(...cs.target))>.1,'Camera position and target overlap');
ensure(Number.isFinite(cs.fov)&&cs.fov>=15&&cs.fov<=95&&Number.isFinite(cs.orthoScale)&&cs.orthoScale>0,'Invalid camera scale');
const camera=cs.projection==='orthographic'?new T.OrthographicCamera(-cs.orthoScale*(w/h)/2,cs.orthoScale*(w/h)/2,cs.orthoScale/2,-cs.orthoScale/2,.01,100):new T.PerspectiveCamera(cs.fov,w/h,.01,100);
camera.position.set(...cs.position);camera.lookAt(new T.Vector3(...cs.target));camera.updateMatrixWorld(true);
let image;
const canvas={width:w,height:h,getContext(){return {createImageData(w,h){return {width:w,height:h,data:new Uint8ClampedArray(w*h*4)}},putImageData(img){image=img;}}}};
const renderer=new SoftwareRenderer(canvas);
function crc32(data){let c=0xffffffff;for(let byte of data){c^=byte;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
function chunk(type,data){const header=Buffer.alloc(8);header.writeUInt32BE(data.length);header.write(type,4);const tail=Buffer.alloc(4);tail.writeUInt32BE(crc32(Buffer.concat([header.subarray(4),data])));return Buffer.concat([header,data,tail]);}
function png(rgba){const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;let raw=Buffer.alloc(h*(w*4+1));for(let y=0;y<h;y++)Buffer.from(rgba.buffer,rgba.byteOffset+y*w*4,w*4).copy(raw,y*(w*4+1)+1);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);}
await mkdir(out,{recursive:true});
renderer.setClearColor(0x161e29);renderer.render(scene,camera);await writeFile(path.join(out,'aether-rgb.png'),png(image.data));const rgb=image.data.slice(),zbuf=renderer.zbuf;let shown=rgb;
let low=Infinity,high=-Infinity;for(let x of [bbox.min.x,bbox.max.x])for(let y of [bbox.min.y,bbox.max.y])for(let z of [bbox.min.z,bbox.max.z]){const d=-new T.Vector3(x,y,z).applyMatrix4(camera.matrixWorldInverse).z;low=Math.min(low,d);high=Math.max(high,d)}
scene.overrideMaterial={uniforms:{low:{value:Math.max(.01,low-.05)},high:{value:Math.max(low+.1,high+.1)}}};
renderer.setClearColor(0);renderer.render(scene,camera);await writeFile(path.join(out,'aether-depth.png'),png(image.data));
// A comic ink line where the depth jumps (the figures' outline and where one part lies over another), on the rgb:
// aether-ink.png. An outline belongs to the view, so it is drawn here, never baked into a skin.
const INK_STEP=18,INK_WIDTH=Math.max(1,Math.round(h/700));{const dep=image.data,ink=rgb.slice(),at=(x,y)=>dep[(y*w+x)*4];
 const paint=(x,y,r)=>{for(let j=y-r+1;j<=y+r;j++)for(let i=x-r+1;i<=x+r;i++)if(i>=0&&j>=0&&i<w&&j<h)ink.set([12,10,10,255],(j*w+i)*4);};
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const d=at(x,y),right=at(x+1,y),down=at(x,y+1);
  if(!d!==!right||!d!==!down)paint(x,y,INK_WIDTH);   // the outline against the background: bold
  else if(d&&(Math.abs(d-right)>INK_STEP||Math.abs(d-down)>INK_STEP))paint(x,y,1);}   // one part over another: thin
 await writeFile(path.join(out,'aether-ink.png'),png(ink));}
// The scene's background picture (a path from the scene file's folder) behind the figures: aether-scene.png, and the
// figures' outline from the depth pass (nothing drawn stays black): aether-mask.png.
const mask=new Uint8ClampedArray(w*h*4);for(let i=0;i<w*h;i++){const on=image.data[i*4]+image.data[i*4+1]+image.data[i*4+2]>0?255:0;mask.set([on,on,on,255],i*4);}
await writeFile(path.join(out,'aether-mask.png'),png(mask));
if(state.background&&!Object.hasOwn(PRESETS,input)){const bg=await readPng(path.resolve(path.dirname(input),state.background.file)),both=rgb.slice();
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;if(mask[i])continue;const j=(Math.min(bg.height-1,Math.floor(y*bg.height/h))*bg.width+Math.min(bg.width-1,Math.floor(x*bg.width/w)))*4;both.set([bg.data[j],bg.data[j+1],bg.data[j+2],255],i);}
 await writeFile(path.join(out,'aether-scene.png'),png(both));shown=both;}
// The scene's close-ups laid onto the figures where each was seen from (node/closeups.mjs): aether-closeups.png, and
// where they were taken, aether-closeups-mask.png (white in full, soft at a close-up's edge).
const drawn=(state.closeups||[]).filter(c=>c.file);   // a close-up with no picture yet is only a place
if(drawn.length&&!closeupName&&!Object.hasOwn(PRESETS,input)){const pictures=await Promise.all(drawn.map(c=>readPng(path.resolve(path.dirname(input),c.file))));
 const views=closeupViews(scene,drawn.map((c,k)=>({...c,picture:pictures[k]})));const laid=layCloseups({camera,zbuf,w,h,base:shown,views});
 await writeFile(path.join(out,'aether-closeups.png'),png(laid.rgba));const grey=new Uint8ClampedArray(w*h*4);laid.mask.forEach((m,i)=>grey.set([m,m,m,255],i*4));await writeFile(path.join(out,'aether-closeups-mask.png'),png(grey));}
const data=new Uint8ClampedArray(w*h*4);for(let i=3;i<data.length;i+=4)data[i]=255;
function dot(x,y,r,hex){const val=parseInt(hex,16);for(let j=Math.max(0,Math.floor(y-r));j<=Math.min(h-1,Math.ceil(y+r));j++)for(let i=Math.max(0,Math.floor(x-r));i<=Math.min(w-1,Math.ceil(x+r));i++){if((i-x)**2+(j-y)**2>r*r)continue;const at=(j*w+i)*4;data[at]=val>>16;data[at+1]=(val>>8)&255;data[at+2]=val&255;}}
const radius=Math.max(1.5,Math.min(w,h)*.0045);
for(const rig of rigs){const pts=posePoints(rig).map(p=>{const q=p.project(camera);return [(q.x+1)*w/2,(1-q.y)*h/2,q.z]});
POSE_EDGES.forEach(([a,b],i)=>{const [x,y,z]=pts[a],[xx,yy,zz]=pts[b];if(Math.abs(z)>1||Math.abs(zz)>1)return;const steps=Math.min(10000,Math.max(1,Math.ceil(Math.hypot(xx-x,yy-y))));for(let j=0;j<=steps;j++){const t=j/steps;dot(x+(xx-x)*t,y+(yy-y)*t,radius,colors[i]);}});
pts.forEach(([x,y,z],i)=>{if(Math.abs(z)<=1)dot(x,y,Math.max(2,Math.min(w,h)*.006),colors[i]);});}
await writeFile(path.join(out,'aether-pose.png'),png(data));
// Each figure's OpenPose points in pixels (null when off the picture), for tools that crop around a head or a hand.
await writeFile(path.join(out,'keypoints.json'),JSON.stringify(rigs.map(rig=>posePoints(rig).map(p=>{const q=p.clone().project(camera);return Math.abs(q.z)<=1?[Math.round((q.x+1)*w/2),Math.round((1-q.y)*h/2)]:null}))));
await writeFile(path.join(out,'scene.yaml'),dump(state));
console.log(JSON.stringify({output:path.resolve(out),resolution:[w,h],passes:['rgb','depth','ink','pose'],renderer:'cpu'},null,2));
