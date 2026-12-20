import * as T from './vendor/three.module.js';
export const rad = n => T.MathUtils.degToRad(n);
export const JOINTS = [
 ['root','Root',null,0],['spine','Spine','root',1],['neck','Neck','spine',2],['head','Head','neck',3],
 ['shoulderL','Left shoulder','spine',2],['elbowL','Left elbow','shoulderL',3],['wristL','Left wrist','elbowL',4],
 ['shoulderR','Right shoulder','spine',2],['elbowR','Right elbow','shoulderR',3],['wristR','Right wrist','elbowR',4],
 ['hipL','Left hip','root',1],['kneeL','Left knee','hipL',2],['ankleL','Left ankle','kneeL',3],
 ['hipR','Right hip','root',1],['kneeR','Right knee','hipR',2],['ankleR','Right ankle','kneeR',3],
 ['wingL','Left wing','spine',2],['wingR','Right wing','spine',2]
];
export const PRESETS = {
 standing:{name:'Guardian',rootY:0.99,joints:{shoulderL:[0,0,24],shoulderR:[0,0,-24],elbowL:[-14,0,0],elbowR:[-14,0,0],wingL:[0,-10,8],wingR:[0,10,-8]}},
 reclining:{name:'Reclining',rootY:0.45,joints:{root:[-90,0,0],head:[-25,42,0],shoulderL:[0,0,80],shoulderR:[0,0,-80],elbowL:[0,0,5],elbowR:[0,0,-5],hipL:[-30,0,3],hipR:[-30,0,-3],kneeL:[58,0,0],kneeR:[58,0,0],wingL:[0,0,-8],wingR:[0,0,8]}},
 carrying:{name:'Carrying',character:'conan',rootY:0.924,joints:{spine:[12,19,-23],neck:[42,0,0],head:[-80.2,56.7,50.9],shoulderL:[-56.6,11.2,-20.6],elbowL:[26.7,-12.5,-49.5],shoulderR:[-1.5,0.3,-24.5],elbowR:[-36.1,15.3,-44.7],hipL:[-3.3,-0.4,14.5],kneeL:[3.3,-0.3,-11.1],ankleL:[0,0,-3.4],hipR:[2.2,-0.3,-14.6],kneeR:[-2.2,-0.2,11.1],ankleR:[0,0,3.4]}},
 fetus:{name:'Fetus',character:'yasmina',rootY:0.317,joints:{root:[-114.9,-52.2,-85.2],spine:[-13,9,-5],neck:[59,0,0],head:[-0.2,14.9,-29.8],shoulderL:[-85,-2,24],elbowL:[31,9,-49],wristL:[16,78,-35],shoulderR:[21.4,-12.3,-59.4],elbowR:[-55.2,-4.4,8.4],hipL:[-71.2,-11.4,15.8],kneeL:[70.2,-27.7,-38.7],ankleL:[21.2,-3.2,-17],hipR:[-73.7,-7,9.3],kneeR:[65.4,-25.4,-38.7],ankleR:[24.5,-3.6,-16.6]}},
 flight:{name:'Flight',rootY:1.55,joints:{root:[12,0,0],shoulderL:[0,0,95],shoulderR:[0,0,-95],elbowL:[-8,0,12],elbowR:[-8,0,-12],hipL:[8,0,8],hipR:[-8,0,-8],kneeL:[15,0,0],kneeR:[22,0,0],wingL:[-12,-15,18],wingR:[-12,15,-18]}}
};
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const mat=(color,metalness=0,roughness=.65)=>new T.MeshStandardMaterial({color,metalness,roughness});
export function createRig(){
 const actor=new T.Group();actor.name='Armoured mannequin';
 const joints={}; const markers=new T.Group();markers.name='Joint markers';
 const steel=mat(0x899cae,.68,.33), edge=mat(0xcab17c,.55,.42), dark=mat(0x273440,.25), cloth=mat(0xe4e0d5,.0,.9), ivory=mat(0xd6d0c3,.05,.79), face=mat(0xbfc4c9,.05,.54), feather=mat(0xd9e1e6,.05,.67), feather2=mat(0x9caab5,.03,.75);
 const sphere=new T.SphereGeometry(1,24,16), featherGeo=new T.SphereGeometry(1,12,8);
 function mesh(parent,g,m,x=0,y=0,z=0){const o=new T.Mesh(g,m);o.position.set(x,y,z);parent.add(o);return o;}
 function ell(parent,m,x,y,z,sx,sy,sz,g=sphere){let o=mesh(parent,g,m,x,y,z);o.scale.set(sx,sy,sz);return o;}
 function link(parent,a,b,r1,r2,m){a=V(...a);b=V(...b);const d=b.clone().sub(a);const o=mesh(parent,new T.CylinderGeometry(r2,r1,d.length(),16),m);o.position.copy(a).add(b).multiplyScalar(.5);o.quaternion.setFromUnitVectors(V(0,1,0),d.normalize());return o;}
 function j(id,parent,x,y,z){const g=new T.Group();g.name=id;g.position.set(x,y,z);parent.add(g);joints[id]=g;return g;}
 let root=j('root',actor,0,0,0), spine=j('spine',root,0,.13,0);
 ell(root,cloth,0,-.025,0,.205,.15,.13);ell(root,dark,0,.075,0,.19,.055,.135);
 ell(spine,cloth,0,.22,0,.225,.255,.145);ell(spine,steel,0,.275,.035,.23,.22,.15);
 ell(spine,edge,0,.23,.167,.016,.105,.016);ell(spine,edge,0,.30,.15,.105,.012,.02);
 for(let i=0;i<3;i++){ell(spine,steel,0,.025+i*.06,.047,.18+i*.012,.065,.115);ell(spine,edge,0,.025+i*.06,.15,.16,.008,.009);}
 let neck=j('neck',spine,0,.49,0);link(neck,[0,0,0],[0,.105,0],.073,.066,cloth);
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
 const shoulder=j('shoulder'+side,spine,.218*s,.395,0);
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
 const wing=j('wing'+side,spine,.14*s,.32,-.13);
 // Paired sculptural wing geometry, feather rows follow a common scapular origin.
 const f=(a,b,w,th,m)=>{const start=V(...a),end=V(...b),d=end.clone().sub(start);const o=ell(wing,m,0,0,0,w,d.length()/2,th,featherGeo);o.position.copy(start).lerp(end,.5);o.quaternion.setFromUnitVectors(V(0,1,0),d.normalize());return o;};
 f([0,0,0],[s*.52,.24,-.12],.15,.095,feather2);
 f([s*.22,.12,-.07],[s*.88,.39,-.18],.16,.085,feather);
 for(let i=0;i<12;i++){
  const t=i/11, ax=s*(.15+.69*t), ay=.02+.34*t;
  const bx=s*(.42+.99*t), by=-.67+1.02*t;
  f([ax,ay,-.09],[bx,by,-.15-.10*t],.066+.018*t,.036, i%3===0?feather2:feather);
 }
 for(let i=0;i<11;i++){let t=i/10;f([s*(.035+.64*t),.025+.29*t,.015],[s*(.25+.83*t),-.35+.72*t,-.055],.067,.048,feather)}
 for(let i=0;i<8;i++){let t=i/7;f([s*(.02+.48*t),.055+.20*t,.045],[s*(.18+.62*t),-.15+.43*t,.012],.067,.04,ivory)}
 }
 // Continuous closed overskirt with a folded rim. Ring centres follow leg joints.
 const rings=5,N=48,positions=new Float32Array(rings*N*3),indices=[];
 for(let r=0;r<rings-1;r++)for(let i=0;i<N;i++){const a=r*N+i,b=r*N+(i+1)%N,c=b+N,d=a+N;indices.push(a,b,d,b,c,d)}
 // cap at hem
 for(let i=1;i<N-1;i++)indices.push((rings-1)*N,(rings-1)*N+i,(rings-1)*N+i+1);
 const skirtGeo=new T.BufferGeometry();skirtGeo.setAttribute('position',new T.BufferAttribute(positions,3));skirtGeo.setIndex(indices);const robe=mesh(actor,skirtGeo,cloth);robe.name='Draped gown';robe.frustumCulled=false;robe.material.side=T.DoubleSide;
 const markerMat=new T.MeshBasicMaterial({color:0xe9b86f,depthTest:false});const markerNodes={};
 for(const [id] of JOINTS){markerNodes[id]=ell(markers,markerMat,0,0,0,.025,.025,.025);markerNodes[id].renderOrder=10}
 function refresh(){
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
 return {version:1,preset,name:p.name,...(p.character?{character:p.character}:{}),rootY:p.rootY,joints:Object.fromEntries(JOINTS.map(([id])=>[id,p.joints[id]?.slice()||[0,0,0]])),halo:true,floor:true,skeleton:false,resolution:[1280,720],camera:{position:[3.8,2.5,4.2],target:[0,1,0],fov:42,projection:'perspective',orthoScale:3.6}};
}
export const POSE_KEYS=['nose','neck','shoulderR','elbowR','wristR','shoulderL','elbowL','wristL','hipR','kneeR','ankleR','hipL','kneeL','ankleL','eyeR','eyeL','earR','earL'];
export const POSE_EDGES=[[0,1],[1,2],[2,3],[3,4],[1,5],[5,6],[6,7],[1,8],[8,9],[9,10],[1,11],[11,12],[12,13],[0,14],[14,16],[0,15],[15,17]];
export function posePoints(rig){const head=rig.joints.head;const off={nose:[0,.085,.14],eyeL:[.042,.103,.114],eyeR:[-.042,.103,.114],earL:[.109,.083,0],earR:[-.109,.083,0]};return POSE_KEYS.map(k=>off[k]?head.localToWorld(V(...off[k])):rig.joints[k].getWorldPosition(V()));}
