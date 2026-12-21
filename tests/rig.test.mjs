import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {dump,load} from '../dist/vendor/js-yaml.mjs';
import {createRig,defaultState,JOINTS,PRESETS,posePoints,POSE_EDGES} from '../dist/rig.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
await loadPosesFromDisk();
assert.deepEqual(Object.keys(PRESETS),['standing','reclining','flight','carrying','fetus','kneeling','on-fours','jack-o']);
for(const [key,pose] of Object.entries(PRESETS)){assert.ok(pose.label&&pose.description.length>60,key+' has a label and a description');assert.equal(defaultState(key).description,pose.description);}
console.log('Each pose file has a label and a prose description PASS');
const rig=createRig();
const w=id=>rig.joints[id].getWorldPosition(new T.Vector3());
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
for(const key of Object.keys(PRESETS)){
 const state=defaultState(key);rig.apply(state);
 assert.deepEqual(load(dump(state)),state);
 for(const [id,,parent] of JOINTS){assert.equal(rig.joints[id].parent,parent?rig.joints[parent]:rig.actor);assert.ok(w(id).toArray().every(Number.isFinite))}
 for(const s of ['L','R']){near(w('shoulder'+s).distanceTo(w('elbow'+s)),.285);near(w('elbow'+s).distanceTo(w('wrist'+s)),.25);near(w('hip'+s).distanceTo(w('knee'+s)),.41);near(w('knee'+s).distanceTo(w('ankle'+s)),.41);assert.ok(rig.joints['wing'+s].children.length>=30)}
 const b=new T.Box3().setFromObject(rig.actor);assert.ok(b.getSize(new T.Vector3()).length()>2);
 assert.ok([...rig.robe.geometry.attributes.position.array].every(Number.isFinite));assert.equal(posePoints(rig).length,18);assert.equal(POSE_EDGES.length,17);
 if(key==='reclining'){
  near(w('neck').x,0);near(w('root').x,0);assert.ok(w('neck').z<w('root').z);
  assert.ok(w('kneeL').y>w('hipL').y);assert.ok(w('kneeR').y>w('hipR').y);
  assert.ok(w('wingL').x>0&&w('wingR').x<0);
  const c=new T.PerspectiveCamera(42,1280/720,.01,100);c.position.set(0,1.05,b.min.z-2.0);c.lookAt(0,.48,b.getCenter(new T.Vector3()).z);c.updateMatrixWorld(true);
  const p=posePoints(rig).map(q=>q.project(c));assert.ok(p.every(q=>q.z>-1&&q.z<1));assert.ok(p.every(q=>Math.abs(q.x)<1&&Math.abs(q.y)<1));
  assert.ok(p[0].y<p[9].y); // face nearer the bottom than the knee
 }
 console.log(key,'PASS',b.min.toArray().map(n=>n.toFixed(2)),b.max.toArray().map(n=>n.toFixed(2)));
}
const state=defaultState();rig.apply(state);const old=w('wingL');state.joints.spine=[15,25,10];rig.apply(state);assert.ok(w('wingL').distanceTo(old)>.05);assert.equal(rig.joints.wingL.parent,rig.joints.chest);console.log('Wing inheritance and YAML round trip PASS');
