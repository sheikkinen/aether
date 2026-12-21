import * as T from './vendor/three.module.js';
import {bendSpine, CHEST_HEIGHT} from './bend.js';
import {addWingFeathers, WING_ROOT} from './wings.js';
import {SECOND_SHOULDER} from './second-arms.js';
export {CHEST_HEIGHT};
export const rad = n => T.MathUtils.degToRad(n);
export const JOINTS = [
 ['root','Root',null,0],['spine','Spine','root',1],['chest','Chest','spine',2],['neck','Neck','chest',3],['head','Head','neck',4],
 ['shoulderL','Left shoulder','chest',3],['elbowL','Left elbow','shoulderL',4],['wristL','Left wrist','elbowL',5],
 ['shoulderR','Right shoulder','chest',3],['elbowR','Right elbow','shoulderR',4],['wristR','Right wrist','elbowR',5],
 ['hipL','Left hip','root',1],['kneeL','Left knee','hipL',2],['ankleL','Left ankle','kneeL',3],
 ['hipR','Right hip','root',1],['kneeR','Right knee','hipR',2],['ankleR','Right ankle','kneeR',3],
 ['wingL','Left wing','chest',3],['wingR','Right wing','chest',3],
 ['shoulder2L','Second left shoulder','chest',3],['elbow2L','Second left elbow','shoulder2L',4],['wrist2L','Second left wrist','elbow2L',5],
 ['shoulder2R','Second right shoulder','chest',3],['elbow2R','Second right elbow','shoulder2R',4],['wrist2R','Second right wrist','elbow2R',5]
];
/** Whether a joint belongs to the second pair of arms (second-arms.js), shown only on a figure wearing them. */
export const isSecondArm = id => /^(shoulder|elbow|wrist)2[LR]$/.test(id);
// The poses, one file each in poses/ (poses/index.yaml lists them in menu order); loadPoses fills this before use.
export const PRESETS = {};
/** Read the pose files listed in poses/index.yaml into PRESETS; readText(name) gives a file's text. */
export async function loadPoses(readText, parseYaml) {
 for (const key of Object.keys(PRESETS)) delete PRESETS[key];
 for (const file of parseYaml(await readText('index.yaml'))) {
  const pose = parseYaml(await readText(file));
  if (typeof pose?.name !== 'string' || !Number.isFinite(pose.rootY) || typeof pose.joints !== 'object') throw Error(`poses/${file} needs a name, rootY and joints`);
  PRESETS[file.replace(/\.yaml$/, '')] = pose;
 }
 return PRESETS;
}
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const mat=(color,metalness=0,roughness=.65)=>new T.MeshStandardMaterial({color,metalness,roughness});
export function createRig(){
 const actor=new T.Group();actor.name='Armoured mannequin';
 const joints={}; const markers=new T.Group();markers.name='Joint markers';
 const steel=mat(0x899cae,.68,.33), edge=mat(0xcab17c,.55,.42), dark=mat(0x273440,.25), cloth=mat(0xe4e0d5,.0,.9), face=mat(0xbfc4c9,.05,.54);
 const sphere=new T.SphereGeometry(1,24,16);
 function mesh(parent,g,m,x=0,y=0,z=0){const o=new T.Mesh(g,m);o.position.set(x,y,z);parent.add(o);return o;}
 function ell(parent,m,x,y,z,sx,sy,sz,g=sphere){let o=mesh(parent,g,m,x,y,z);o.scale.set(sx,sy,sz);return o;}
 function link(parent,a,b,r1,r2,m){a=V(...a);b=V(...b);const d=b.clone().sub(a);const o=mesh(parent,new T.CylinderGeometry(r2,r1,d.length(),16),m);o.position.copy(a).add(b).multiplyScalar(.5);o.quaternion.setFromUnitVectors(V(0,1,0),d.normalize());return o;}
 function j(id,parent,x,y,z){const g=new T.Group();g.name=id;g.position.set(x,y,z);parent.add(g);joints[id]=g;return g;}
 let root=j('root',actor,0,0,0), spine=j('spine',root,0,.13,0);
 ell(root,cloth,0,-.025,0,.205,.15,.13);ell(root,dark,0,.075,0,.19,.055,.135);
 ell(spine,cloth,0,.22,0,.225,.255,.145);ell(spine,steel,0,.275,.035,.23,.22,.15);
 ell(spine,edge,0,.23,.167,.016,.105,.016);ell(spine,edge,0,.30,.15,.105,.012,.02);
 for(let i=0;i<3;i++){ell(spine,steel,0,.025+i*.06,.047,.18+i*.012,.065,.115);ell(spine,edge,0,.025+i*.06,.15,.16,.008,.009);}
 // The chest joint (brief 948) carries the neck, shoulders and wings; the parts on the spine bend toward it (bend.js).
 let chest=j('chest',spine,0,CHEST_HEIGHT,0);
 let neck=j('neck',chest,0,.49-CHEST_HEIGHT,0);link(neck,[0,0,0],[0,.105,0],.073,.066,cloth);
 ell(neck,steel,0,.012,0,.10,.045,.095);
 let head=j('head',neck,0,.105,0);
 ell(head,face,0,.092,0,.105,.139,.11);ell(head,face,0,.060,.065,.073,.082,.065);
 ell(head,face,0,.085,.116,.018,.036,.025);
 for(let s of [-1,1]){ell(head,dark,.042*s,.103,.101,.027,.009,.009);ell(head,face,.106*s,.083,0,.014,.032,.022)}
 ell(head,dark,0,.025,.113,.036,.006,.008);
 const halo=new T.Group();halo.name='Broken halo';head.add(halo);
 // The broken ring is rigidly attached to the head, behind its crown.
 for(const [a,len] of [[.13,2.77],[3.23,2.68]]){const r=mesh(halo,new T.TorusGeometry(.164,.011,10,64,len),edge,0,.19,-.04);r.rotation.z=a;}
 for(const s of [-1,1]){
 const side=s===1?'L':'R';
 const shoulder=j('shoulder'+side,chest,.218*s,.395-CHEST_HEIGHT,0);
 ell(shoulder,cloth,0,-.05,0,.085,.14,.08);ell(shoulder,steel,.025*s,-.035,0,.115,.098,.105);ell(shoulder,edge,.035*s,-.09,.005,.089,.018,.088);
 link(shoulder,[0,-.045,0],[0,-.285,0],.072,.061,steel);
 const elbow=j('elbow'+side,shoulder,0,-.285,0);
 ell(elbow,dark,0,0,0,.065,.062,.065);ell(elbow,steel,0,0,.035,.073,.055,.05);
 link(elbow,[0,-.025,0],[0,-.245,0],.065,.047,cloth);link(elbow,[0,-.045,.012],[0,-.225,.012],.071,.053,steel);
 ell(elbow,edge,0,-.221,.009,.055,.019,.058);
 const wrist=j('wrist'+side,elbow,0,-.25,0);
 ell(wrist,steel,0,-.065,0,.048,.083,.037);ell(wrist,steel,-s*.041,-.045,.012,.021,.044,.023);
 const hip=j('hip'+side,root,.105*s,-.045,0);
 link(hip,[0,0,0],[0,-.405,0],.1,.078,cloth);ell(hip,steel,0,-.13,.027,.076,.15,.073);
 const knee=j('knee'+side,hip,0,-.41,0);
 ell(knee,dark,0,0,0,.078,.073,.079);ell(knee,steel,0,.005,.052,.09,.091,.054);ell(knee,edge,0,.005,.102,.037,.038,.013);
 link(knee,[0,-.045,0],[0,-.41,0],.075,.047,cloth);ell(knee,steel,0,-.20,.029,.064,.18,.057);
 const ankle=j('ankle'+side,knee,0,-.41,0);
 ell(ankle,dark,0,0,0,.054,.06,.055);ell(ankle,steel,0,-.055,.064,.066,.059,.125);ell(ankle,edge,0,-.044,.15,.057,.015,.025);
 const wing=j('wing'+side,chest,WING_ROOT[0]*s,WING_ROOT[1],WING_ROOT[2]);addWingFeathers(wing,s);   // the feathers: wings.js
 // The second arms' joints (no shapes of their own: a skinned body copies its arms onto them, second-arms.js).
 const shoulder2=j('shoulder2'+side,chest,(.218+SECOND_SHOULDER[0])*s,.395-CHEST_HEIGHT+SECOND_SHOULDER[1],SECOND_SHOULDER[2]);
 j('wrist2'+side,j('elbow2'+side,shoulder2,0,-.285,0),0,-.25,0);
 }
 // Continuous closed overskirt with a folded rim. Ring centres follow leg joints.
 const rings=5,N=48,positions=new Float32Array(rings*N*3),indices=[];
 for(let r=0;r<rings-1;r++)for(let i=0;i<N;i++){const a=r*N+i,b=r*N+(i+1)%N,c=b+N,d=a+N;indices.push(a,b,d,b,c,d)}
 // cap at hem
 for(let i=1;i<N-1;i++)indices.push((rings-1)*N,(rings-1)*N+i,(rings-1)*N+i+1);
 const skirtGeo=new T.BufferGeometry();skirtGeo.setAttribute('position',new T.BufferAttribute(positions,3));skirtGeo.setIndex(indices);const robe=mesh(actor,skirtGeo,cloth);robe.name='Draped gown';robe.frustumCulled=false;robe.material.side=T.DoubleSide;
 const markerMat=new T.MeshBasicMaterial({color:0xe9b86f,depthTest:false});const markerNodes={};
 for(const [id] of JOINTS){markerNodes[id]=ell(markers,markerMat,0,0,0,.025,.025,.025);markerNodes[id].renderOrder=10;if(isSecondArm(id))markerNodes[id].visible=false}
 function refresh(){
  bendSpine(spine,chest);
  actor.updateMatrixWorld(true);
  const wp=(id)=>joints[id].getWorldPosition(V());
  const mid=(a,b)=>a.clone().lerp(b,.5);
  const pelvis=wp('root'), hips=mid(wp('hipL'),wp('hipR')), knees=mid(wp('kneeL'),wp('kneeR')), ankles=mid(wp('ankleL'),wp('ankleR'));
  const cs=[pelvis,hips.clone().lerp(knees,.45),knees.clone().lerp(hips,.16),knees.clone().lerp(ankles,.43),knees.clone().lerp(ankles,.94)];
  const side=wp('hipL').sub(wp('hipR')).normalize();
  const hipWidth=wp('hipL').distanceTo(wp('hipR'))/2,kneeWidth=wp('kneeL').distanceTo(wp('kneeR'))/2,ankleWidth=wp('ankleL').distanceTo(wp('ankleR'))/2;
  const widths=[hipWidth+.09,Math.max(hipWidth,kneeWidth)*.88+.12,kneeWidth+.11,(kneeWidth+ankleWidth)/2+.13,ankleWidth+.15];
  for(let r=0;r<rings;r++){const tangent=(cs[Math.min(r+1,rings-1)].clone().sub(cs[Math.max(r-1,0)])).normalize();let front=side.clone().cross(tangent).normalize();if(front.lengthSq()<.5)front=V(0,0,1);
   const depths=[.145,.125,.11,.14,.17];
   for(let i=0;i<N;i++){let a=i/N*Math.PI*2,fold=1+.075*Math.cos(a*12+r*.6),p=cs[r].clone().addScaledVector(side,Math.cos(a)*widths[r]*fold).addScaledVector(front,Math.sin(a)*depths[r]*fold); // world coordinates converted to actor-local
   p=actor.worldToLocal(p);positions.set(p.toArray(),(r*N+i)*3)}
  }
  skirtGeo.attributes.position.needsUpdate=true;skirtGeo.computeVertexNormals();skirtGeo.computeBoundingSphere();
  for(const [id] of JOINTS)markerNodes[id].position.copy(wp(id));
 }
 function apply(state){root.position.y=state.rootY;for(const [id] of JOINTS){const a=state.joints[id]||[0,0,0];joints[id].rotation.set(...a.map(rad),'XYZ');}halo.visible=state.halo;refresh();}
 return {actor,joints,markers,markerNodes,halo,robe,apply,refresh};
}
export function defaultState(preset='standing'){
 const p=PRESETS[preset]||PRESETS.standing;
 return {version:1,preset,name:p.name,...(p.character?{character:p.character}:{}),...(p.description?{description:p.description}:{}),rootY:p.rootY,joints:Object.fromEntries(JOINTS.map(([id])=>[id,p.joints[id]?.slice()||[0,0,0]])),halo:true,floor:true,skeleton:false,resolution:[1280,720],camera:{position:[3.8,2.5,4.2],target:[0,1,0],fov:42,projection:'perspective',orthoScale:3.6}};
}
export const POSE_KEYS=['nose','neck','shoulderR','elbowR','wristR','shoulderL','elbowL','wristL','hipR','kneeR','ankleR','hipL','kneeL','ankleL','eyeR','eyeL','earR','earL'];
export const POSE_EDGES=[[0,1],[1,2],[2,3],[3,4],[1,5],[5,6],[6,7],[1,8],[8,9],[9,10],[1,11],[11,12],[12,13],[0,14],[14,16],[0,15],[15,17]];
export function posePoints(rig){const head=rig.joints.head;const off={nose:[0,.085,.14],eyeL:[.042,.103,.114],eyeR:[-.042,.103,.114],earL:[.109,.083,0],earR:[-.109,.083,0]};return POSE_KEYS.map(k=>rig.keypoint?rig.keypoint(k,off[k]):off[k]?head.localToWorld(V(...off[k])):rig.joints[k].getWorldPosition(V()));}   // a skinned body gives its own points (skinned.js)
