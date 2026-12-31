import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {dump,load} from '../dist/vendor/js-yaml.mjs';
import {defaultState,JOINTS,posePoints} from '../dist/rig.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
await loadPosesFromDisk();
import {CHARACTERS,characterBounds,characterFor,characterReady,createCharacterRig,disposeCharacterRig} from '../dist/characters.js';

// The scene's character: absent means the plain mannequin (B-23; a version 1 file passes the Angel), an unknown name is refused.
assert.equal(characterFor(defaultState()),'mannequin');
assert.equal(characterFor(defaultState(),'angel'),'angel');
for(const id of Object.keys(CHARACTERS))assert.equal(characterFor({character:id}),id);
assert.throws(()=>characterFor({character:'zeus'}),/Unknown character/);
assert.throws(()=>characterFor({character:7}),/Unknown character/);
for(const [id,character] of Object.entries(CHARACTERS)){assert.equal(character.id,id);assert.ok(character.name&&character.prompt&&character.scale>0,id+' is fully defined');assert.ok(character.reference===null||/^references\/[a-z]+\.png$/.test(character.reference),id+' names its reference under references/');}
console.log('Each character file defines name, size, reference and prompt PASS');
assert.deepEqual(Object.keys(CHARACTERS),['mannequin','angel','conan','yasmina','human','human-full','hyborian-woman','hyborian-man','hyborian-man-plain','child','mermaid','centaur']);
assert.equal(characterReady('human'),false,'the human body needs its model, not part of the repository');
assert.equal(characterReady('human-full'),false,'so does the fuller one');
{const warn=console.warn,said=[];console.warn=line=>said.push(line);   // B-23: a missing model falls back to the mannequin, warned once
 const rig=createCharacterRig('human');createCharacterRig('human');console.warn=warn;
 assert.ok(rig.plain&&rig.joints.wingL.children.length===0&&rig.halo.children.length===0,'the mannequin stands in, wingless');
 assert.equal(said.length,1);assert.match(said[0],/Nefertiti's model models\/human\.json\/\.bin is missing.*fetch-characters/);
 console.log('A character whose model is missing builds as the wingless mannequin with one warning PASS');}

// Each character builds on the same joints, holds a pose, and stands on the floor at its own height.
const heights={};
for(const id of Object.keys(CHARACTERS).filter(characterReady)){
 const rig=createCharacterRig(id),state=defaultState('standing');state.character=id;
 const scene=new T.Scene();scene.add(rig.actor,rig.markers);rig.apply(state);rig.actor.updateMatrixWorld(true);
 for(const [joint] of JOINTS)assert.ok(rig.joints[joint],id+' has '+joint);
 const box=characterBounds(rig),size=box.getSize(new T.Vector3());
 assert.ok([box.min,box.max].every(v=>v.toArray().every(Number.isFinite)),id+' bounds finite');
 assert.ok(Math.abs(box.min.y)<.08,id+' feet near the floor: '+box.min.y.toFixed(3));
 heights[id]=size.y;
 assert.equal(posePoints(rig).length,18);
 const visibleWings=[rig.joints.wingL,rig.joints.wingR].some(w=>w.children.some(c=>c.isMesh&&c.visible));
 assert.equal(visibleWings,id==='angel',id+' wings shown only on the Angel');
 // A joint turn moves the body: the left wrist follows the left shoulder.
 const wrist=()=>rig.joints.wristL.getWorldPosition(new T.Vector3());
 const before=wrist();state.joints.shoulderL=[0,0,80];rig.apply(state);rig.actor.updateMatrixWorld(true);
 assert.ok(wrist().distanceTo(before)>.2,id+' left arm follows its shoulder');
 // Disposing leaves nothing behind in the scene.
 disposeCharacterRig(rig);assert.equal(scene.children.length,0,id+' disposed');
 console.log(id,'PASS height',size.y.toFixed(2));
}
assert.ok(heights.conan>heights.yasmina,'Conan stands taller than Yasmine');

// Swapping characters many times keeps exactly one figure in the scene.
const scene=new T.Scene();let rig=createCharacterRig('angel');scene.add(rig.actor,rig.markers);
for(const id of ['conan','yasmina','angel','yasmina','conan','angel']){disposeCharacterRig(rig);rig=createCharacterRig(id);scene.add(rig.actor,rig.markers);}
assert.equal(scene.children.length,2);console.log('Repeated swaps PASS');

// The character survives a YAML round trip.
const state=defaultState('reclining');state.character='yasmina';assert.equal(characterFor(load(dump(state))),'yasmina');
console.log('Character YAML round trip PASS');
