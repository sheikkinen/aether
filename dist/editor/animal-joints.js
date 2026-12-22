// The chosen animal's joints (B-14, docs/animal-rig-plan.md): its joint list in the left panel where the mannequin's
// stands, and the chosen joint's X, Y, Z sliders and Reset joint in the Inspector, as for a figure.
import {animalJointsOf} from '../animal-rig.js';
import {$, editor} from './context.js';
import {draw} from './view.js';
import {applyAll} from './figures.js';
import {range} from './range.js';

/** The built animal the scene list has chosen. */
const builtAnimal = () => editor.animals[editor.animal];

/** The joints the chosen animal's model has; the chosen joint falls back to its first when the model lacks it. */
function jointsOfChosen() {
  const joints = builtAnimal() ? animalJointsOf(builtAnimal()) : [];
  if (!joints.some(joint => joint.id === editor.animalJoint)) editor.animalJoint = joints[0]?.id;
  return joints;
}

/** The angles of one joint of a scene animal; [0, 0, 0] when it has none. */
const anglesOf = (entry, id) => entry.joints?.[id] ?? [0, 0, 0];

/** Set one joint's angles on a scene animal; a joint at rest is dropped, and `joints` with it when none is left. */
function setAnimalJoint(entry, id, angles) {
  const joints = {...entry.joints};
  if (angles.some(Boolean)) joints[id] = angles.slice();
  else delete joints[id];
  if (Object.keys(joints).length) entry.joints = joints;
  else delete entry.joints;
}

/** Pose every animal again and show the change. */
function changed() {
  applyAll();
  draw();
}

/** Fill the left panel's joint list with the chosen animal's joints; clicking one shows its sliders. */
function animalJointList(entry) {
  const list = $('jointList'), joints = jointsOfChosen();
  $('jointHeading').firstChild.textContent = 'ANIMAL ';
  $('jointHeading').querySelector('span').textContent = 'joints';
  $('attachmentHeading').hidden = $('attachmentList').hidden = true;
  list.replaceChildren(...joints.map(joint => {
    const button = document.createElement('button');
    const turned = anglesOf(entry, joint.id).some(Boolean);
    button.className = 'joint' + (editor.animalJoint === joint.id ? ' active' : '');
    button.style.paddingLeft = (15 + joint.indent * 7) + 'px';
    button.style.whiteSpace = 'nowrap';   // one line per row, so a long label never shifts the rows below
    button.innerHTML = '<span class="node"></span>';
    button.append(document.createTextNode(joint.label));
    if (turned) {
      const mark = document.createElement('span');
      mark.className = 'righttext';
      mark.textContent = '•';
      mark.title = 'Turned';
      button.append(mark);
    }
    button.onclick = () => {
      editor.animalJoint = joint.id;
      animalJointPanel(entry);
    };
    return button;
  }));
  $('jointCount').textContent = joints.length;
}

/** The chosen animal joint's X, Y, Z turns in the Inspector. */
function animalJointSliders(entry) {
  const joint = jointsOfChosen().find(each => each.id === editor.animalJoint), rotation = $('rotationControls');
  rotation.replaceChildren();
  $('jointInspector').hidden = !joint;
  if (!joint) return;
  $('selectedName').textContent = joint.label;
  ['X °', 'Y °', 'Z °'].forEach((label, i) => range(rotation, label, -180, 180, 1, anglesOf(entry, joint.id)[i], value => {
    const angles = anglesOf(entry, joint.id).slice(), wasTurned = angles.some(Boolean);
    angles[i] = value;
    setAnimalJoint(entry, joint.id, angles);
    changed();
    // the list is drawn again only when the joint's mark changes, so a click on another row is not lost to a redraw
    if (wasTurned !== angles.some(Boolean)) animalJointList(entry);
  }));
}

/** The chosen animal's joint list and the chosen joint's sliders. */
export function animalJointPanel(entry) {
  animalJointList(entry);
  animalJointSliders(entry);
}

/** Put the chosen animal's chosen joint back to its move's pose. */
export function resetAnimalJoint(entry) {
  setAnimalJoint(entry, editor.animalJoint, [0, 0, 0]);
  changed();
  animalJointPanel(entry);
}
