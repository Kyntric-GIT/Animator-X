import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const $ = id => document.getElementById(id);
const viewport = $('viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1422);
scene.fog = new THREE.Fog(0x0b1422, 18, 65);
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
camera.position.set(7, 5, 8);
const renderer = new THREE.WebGLRenderer({antialias:true, alpha:false});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
viewport.prepend(renderer.domElement);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.target.set(0,1,0);
const transform = new TransformControls(camera, renderer.domElement);
transform.addEventListener('dragging-changed', e => orbit.enabled = !e.value);
transform.addEventListener('objectChange', updateInspector);
scene.add(transform);

scene.add(new THREE.HemisphereLight(0xc5e5ff,0x263247,2.0));
const keyLight = new THREE.DirectionalLight(0xffffff,3.0); keyLight.position.set(5,10,7); scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x3b9dff,1.8); rimLight.position.set(-7,4,-5); scene.add(rimLight);
const grid = new THREE.GridHelper(30,30,0x35516e,0x20344c); grid.position.y=0; scene.add(grid);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({color:0x0b1421,roughness:1}));
floor.rotation.x=-Math.PI/2; floor.position.y=-0.012; scene.add(floor);
const axes = new THREE.AxesHelper(1.5); axes.position.set(0,0.02,0); scene.add(axes);

let objects=[], selected=null, currentTool='select', frame=1, playing=false, lastTime=0, keys=[], mixer=null, importedRoot=null;
let activeRig=null, rigHelpers=[];
const raycaster=new THREE.Raycaster(), pointer=new THREE.Vector2();
const clock=new THREE.Clock();

function resize(){const w=viewport.clientWidth,h=viewport.clientHeight; if(!w||!h)return;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);}
new ResizeObserver(resize).observe(viewport); resize();

function toast(message){$('toast').textContent=message;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2400)}
function setStatus(message){$('statusMessage').textContent=message}
function addObject(object){objects.push(object);scene.add(object);selectObject(object);renderTree();$('viewportEmpty').classList.add('hidden');}
function findRigMesh(object){
 if(!object)return null;
 if(object.isSkinnedMesh)return object;
 if(object.isMesh)return object;
 let found=null;object.traverse?.(child=>{if(!found&&child.isMesh)found=child});return found;
}
function getMeshBounds(mesh){
 if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
 const box=mesh.geometry.boundingBox.clone();
 return {min:box.min,max:box.max,size:box.getSize(new THREE.Vector3()),center:box.getCenter(new THREE.Vector3())};
}
function meshPointToParent(mesh, point){
 mesh.updateWorldMatrix(true,false);
 const world=point.clone().applyMatrix4(mesh.matrixWorld);
 return mesh.parent ? mesh.parent.worldToLocal(world) : world;
}
function createBoneChain(mesh, definitions){
 const parent=mesh.parent||scene;const bones=[];const segments=[];const byName={};
 for(const def of definitions){
  const point=meshPointToParent(mesh,def.point);
  const bone=new THREE.Bone();bone.name=def.name;
  if(def.parent){const parentBone=byName[def.parent];bone.position.copy(point).sub(parentBone.userData.rigPoint);parentBone.add(bone);segments.push({a:parentBone.userData.rigPoint.clone(),b:point.clone(),boneName:def.name});}
  else {bone.position.copy(point);parent.add(bone);}
  bone.userData.rigPoint=point.clone();byName[def.name]=bone;bones.push(bone);
 }
 bones.forEach(b=>b.updateMatrixWorld(true));
 const helper=new THREE.SkeletonHelper(bones[0]);helper.material.color.set(0x35d5ed);helper.material.depthTest=false;helper.renderOrder=5;scene.add(helper);rigHelpers.push(helper);
 return {root:bones[0],bones,segments,helper,parent};
}
function pointSegmentDistance(point,a,b){
 const ab=b.clone().sub(a);const denom=ab.lengthSq()||1;const t=THREE.MathUtils.clamp(point.clone().sub(a).dot(ab)/denom,0,1);const closest=a.clone().addScaledVector(ab,t);return point.distanceTo(closest);
}
function bindMeshToRig(mesh, rig){
 if(!mesh||!mesh.isMesh||mesh.isSkinnedMesh){toast('Choose an unrigged mesh first.');return false;}
 if(!rig?.bones?.length||!rig.segments.length){toast('Create at least one bone segment before binding.');return false;}
 const geometry=mesh.geometry.clone();const pos=geometry.getAttribute('position');
 const parent=mesh.parent||scene;mesh.updateWorldMatrix(true,false);parent.updateWorldMatrix(true,false);
 const meshToParent=mesh.matrix.clone();
 const boneIndex=new Map(rig.bones.map((bone,index)=>[bone.name,index]));
 const segmentData=rig.segments.map(seg=>({a:seg.a,b:seg.b,index:boneIndex.get(seg.boneName)})).filter(s=>Number.isInteger(s.index));
 const indices=new Uint16Array(pos.count*4);const weights=new Float32Array(pos.count*4);
 const vertex=new THREE.Vector3();
 for(let i=0;i<pos.count;i++){
  vertex.fromBufferAttribute(pos,i).applyMatrix4(meshToParent);
  const nearest=segmentData.map(seg=>({index:seg.index,d:pointSegmentDistance(vertex,seg.a,seg.b)})).sort((a,b)=>a.d-b.d).slice(0,2);
  if(!nearest.length)continue;
  const raw=nearest.map(n=>1/Math.max(.025,n.d)**2);const total=raw.reduce((a,b)=>a+b,0)||1;
  nearest.forEach((n,j)=>{indices[i*4+j]=n.index;weights[i*4+j]=raw[j]/total});
 }
 geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(indices,4));geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
 const skinned=new THREE.SkinnedMesh(geometry,mesh.material);skinned.name=mesh.name;skinned.position.copy(mesh.position);skinned.quaternion.copy(mesh.quaternion);skinned.scale.copy(mesh.scale);skinned.visible=mesh.visible;skinned.castShadow=mesh.castShadow;skinned.receiveShadow=mesh.receiveShadow;skinned.frustumCulled=false;
 const oldParent=mesh.parent;const oldIndex=oldParent?oldParent.children.indexOf(mesh):-1;
 if(oldParent){oldParent.add(skinned);oldParent.remove(mesh);if(oldIndex>=0){oldParent.children.splice(oldParent.children.indexOf(skinned),1);oldParent.children.splice(oldIndex,0,skinned)}}else scene.add(skinned);
 skinned.updateMatrixWorld(true);const skeleton=new THREE.Skeleton(rig.bones);skinned.bind(skeleton,skinned.matrixWorld);skinned.normalizeSkinWeights();
 if(objects.includes(mesh)){objects[objects.indexOf(mesh)]=skinned;}
 if(selected===mesh)selected=skinned;
 if(activeRig)activeRig.skinnedMesh=skinned;
 renderTree();updateInspector();toast('Mesh bound to '+rig.bones.length+' bones');setStatus('Rig bound · '+rig.bones.length+' bones');return true;
}
function buildAutoRig(){
 const mesh=findRigMesh(selected);if(!mesh){toast('Select or import a character mesh first.');return}
 if(mesh.isSkinnedMesh){toast('This mesh already has a skeleton.');return}
 const {min,max,size,center}=getMeshBounds(mesh);if(size.y<=0||size.y<Math.max(size.x,size.z)*.75){toast('Auto Rigger expects an upright, taller-than-wide humanoid. Try Self Rig for other shapes.');return}
 const h=size.y,w=Math.max(size.x,size.z,.1),x=center.x,z=center.z;
 const pt=(dx,fy,dz=0)=>new THREE.Vector3(x+dx*w, min.y+fy*h, z+dz*w);
 const defs=[
  {name:'Hips',point:pt(0,.51),parent:null},
  {name:'Spine',point:pt(0,.64),parent:'Hips'},
  {name:'Chest',point:pt(0,.77),parent:'Spine'},
  {name:'Neck',point:pt(0,.87),parent:'Chest'},
  {name:'Head',point:pt(0,.98),parent:'Neck'},
  {name:'LeftShoulder',point:pt(-.17,.78),parent:'Chest'},
  {name:'LeftElbow',point:pt(-.34,.68),parent:'LeftShoulder'},
  {name:'LeftWrist',point:pt(-.48,.59),parent:'LeftElbow'},
  {name:'RightShoulder',point:pt(.17,.78),parent:'Chest'},
  {name:'RightElbow',point:pt(.34,.68),parent:'RightShoulder'},
  {name:'RightWrist',point:pt(.48,.59),parent:'RightElbow'},
  {name:'LeftHip',point:pt(-.10,.49),parent:'Hips'},
  {name:'LeftKnee',point:pt(-.11,.27),parent:'LeftHip'},
  {name:'LeftAnkle',point:pt(-.11,.055),parent:'LeftKnee'},
  {name:'RightHip',point:pt(.10,.49),parent:'Hips'},
  {name:'RightKnee',point:pt(.11,.27),parent:'RightHip'},
  {name:'RightAnkle',point:pt(.11,.055),parent:'RightKnee'}
 ];
 const rig=createBoneChain(mesh,defs);activeRig={...rig,mesh,mode:'auto'};bindMeshToRig(mesh,rig);populateParentBoneSelect();
 $('manualRigControls').classList.add('hidden');toast('Humanoid auto-rig generated. Inspect the joints and test the pose.');
}
function startSelfRig(){
 const mesh=findRigMesh(selected);if(!mesh){toast('Select a mesh before starting Self Rig.');return}
 if(mesh.isSkinnedMesh){toast('This mesh already has a skeleton.');return}
 const bounds=getMeshBounds(mesh);const rootPoint=bounds.center.clone();rootPoint.y=bounds.min.y+bounds.size.y*.5;
 const rig=createBoneChain(mesh,[{name:'Root',point:rootPoint,parent:null}]);activeRig={...rig,mesh,mode:'manual'};
 $('manualRigControls').classList.remove('hidden');populateParentBoneSelect();$('boneNameInput').value='Spine';$('boneXInput').value=bounds.center.x.toFixed(2);$('boneYInput').value=(bounds.min.y+bounds.size.y*.7).toFixed(2);$('boneZInput').value=bounds.center.z.toFixed(2);
 toast('Self Rig started. Add child bones using mesh-local coordinates.');
}
function populateParentBoneSelect(){const select=$('parentBoneSelect');if(!select||!activeRig)return;select.innerHTML='';activeRig.bones.forEach(b=>{const opt=document.createElement('option');opt.value=b.name;opt.textContent=b.name;select.appendChild(opt)});select.value=activeRig.bones.at(-1)?.name||'';}
function addManualBone(){
 if(!activeRig||activeRig.mode!=='manual')return toast('Start Self Rig first.');
 const name=$('boneNameInput').value.trim()||'Bone '+activeRig.bones.length;
 if(activeRig.bones.some(b=>b.name===name))return toast('Bone names must be unique.');
 const x=Number($('boneXInput').value),y=Number($('boneYInput').value),z=Number($('boneZInput').value);
 if(![x,y,z].every(Number.isFinite))return toast('Enter valid X, Y and Z coordinates.');
 const parentBone=activeRig.bones.find(b=>b.name===$('parentBoneSelect').value)||activeRig.bones[0];
 const point=meshPointToParent(activeRig.mesh,new THREE.Vector3(x,y,z));
 const bone=new THREE.Bone();bone.name=name;bone.position.copy(point).sub(parentBone.userData.rigPoint);parentBone.add(bone);bone.userData.rigPoint=point.clone();bone.updateMatrixWorld(true);
 activeRig.bones.push(bone);activeRig.segments.push({a:parentBone.userData.rigPoint.clone(),b:point.clone(),boneName:name});
 scene.remove(activeRig.helper);activeRig.helper=new THREE.SkeletonHelper(activeRig.root);activeRig.helper.material.color.set(0x35d5ed);activeRig.helper.material.depthTest=false;activeRig.helper.renderOrder=5;scene.add(activeRig.helper);
 rigHelpers.push(activeRig.helper);populateParentBoneSelect();toast('Added bone: '+name);setStatus('Self Rig · '+activeRig.bones.length+' bones');
}
function bindManualRig(){if(!activeRig||activeRig.mode!=='manual')return toast('Start Self Rig first.');if(bindMeshToRig(activeRig.mesh,activeRig)){activeRig.mesh=activeRig.skinnedMesh||activeRig.mesh;}}
function cancelSelfRig(){if(!activeRig||activeRig.mode!=='manual')return;scene.remove(activeRig.helper);activeRig.bones[0].parent?.remove(activeRig.bones[0]);activeRig=null;$('manualRigControls').classList.add('hidden');toast('Self Rig cancelled');}
function addPrimitive(type='box'){
 let geometry, name;
 if(type==='sphere'){geometry=new THREE.SphereGeometry(.8,32,24);name='Sphere'}
 else if(type==='capsule'){geometry=new THREE.CapsuleGeometry(.45,.9,6,12);name='Capsule'}
 else {geometry=new THREE.BoxGeometry(1.4,1.4,1.4);name='Cube'}
 const material=new THREE.MeshStandardMaterial({color: type==='sphere'?0x28a9d8:0x287fcb,roughness:.45,metalness:.12});
 const mesh=new THREE.Mesh(geometry,material);mesh.name=name;mesh.position.set((objects.length%3-1)*2,.75,0);mesh.castShadow=true;mesh.receiveShadow=true;
 addObject(mesh);toast(name+' added to scene');setStatus(name+' created');
}
function renderTree(){
 const tree=$('sceneTree');tree.innerHTML='';
 $('objectCount').textContent=objects.length+' ITEMS';
 if(!objects.length){tree.innerHTML='<div class="empty-tree">Your scene is empty.<br>Import a model or add a primitive.</div>';return}
 objects.forEach((obj,i)=>{const row=document.createElement('div');row.className='tree-row'+(obj===selected?' selected':'');row.innerHTML=`<span class="tree-icon">${obj.isGroup?'◇':'▧'}</span><span class="tree-name"></span>`;row.querySelector('.tree-name').textContent=obj.name||'Object '+(i+1);row.addEventListener('click',()=>selectObject(obj));tree.appendChild(row)});
}
function selectObject(obj){
 selected=obj;transform.detach();
 if(obj && obj.isObject3D){if(currentTool!=='select')transform.attach(obj);}
 $('selectionLabel').textContent=obj?(obj.name||'UNNAMED OBJECT').toUpperCase():'NO OBJECT SELECTED';
 renderTree();updateInspector();
}
function updateInspector(){
 const panel=$('propertiesPanel');
 if(!selected){panel.innerHTML='<div class="inspector-empty"><div class="inspector-symbol">⌗</div><b>Nothing selected</b><span>Select an object in the viewport or hierarchy to inspect it.</span></div>';return}
 const p=selected.position,r=selected.rotation,s=selected.scale;
 panel.innerHTML=`<div class="section-label">ACTIVE OBJECT</div><h3 class="property-title" id="activeObjectName"></h3>
 <div class="property-section"><h4>TRANSFORM</h4>
 ${field('Position','X',p.x,'px')}${field('Position','Y',p.y,'py')}${field('Position','Z',p.z,'pz')}
 ${field('Rotation','X',THREE.MathUtils.radToDeg(r.x),'rx')}${field('Rotation','Y',THREE.MathUtils.radToDeg(r.y),'ry')}${field('Rotation','Z',THREE.MathUtils.radToDeg(r.z),'rz')}
 ${field('Scale','X',s.x,'sx')}${field('Scale','Y',s.y,'sy')}${field('Scale','Z',s.z,'sz')}
 </div><div class="property-section"><h4>OBJECT INFO</h4><div class="feature-status"><span>Type</span><b>${selected.isGroup?'GROUP':selected.isMesh?'MESH':'OBJECT'}</b></div><div class="feature-status"><span>Visible</span><b>${selected.visible?'YES':'NO'}</b></div></div>`;
 $('activeObjectName').textContent=selected.name||'Unnamed Object';
 panel.querySelectorAll('input[data-prop]').forEach(input=>input.addEventListener('change',()=>{
  const [kind,axis]=input.dataset.prop.split('-');const value=parseFloat(input.value);if(!Number.isFinite(value))return;
  if(kind==='p')selected.position[axis]=value;
  if(kind==='r')selected.rotation[axis]=THREE.MathUtils.degToRad(value);
  if(kind==='s')selected.scale[axis]=value;
  selected.updateMatrixWorld(true);updateInspector();
 }));
}
function field(label,axis,value,id){const kind=id[0],a=id[1];return `<div class="field-row"><label>${label} ${axis}</label><input data-prop="${kind}-${a}" type="number" step="0.1" value="${Number(value).toFixed(2)}"></div>`}
function setTool(tool){currentTool=tool;document.querySelectorAll('.tool-btn').forEach(b=>b.classList.toggle('active',b.dataset.tool===tool));if(!selected||tool==='select'){transform.detach();return}transform.setMode(tool==='move'?'translate':tool==='rotate'?'rotate':'scale');transform.attach(selected)}
function focusSelection(){if(!selected)return toast('Select an object first');const box=new THREE.Box3().setFromObject(selected);const center=box.getCenter(new THREE.Vector3());const size=box.getSize(new THREE.Vector3());const max=Math.max(size.x,size.y,size.z,1);orbit.target.copy(center);camera.position.copy(center).add(new THREE.Vector3(max*1.8,max*1.25,max*1.8));camera.updateProjectionMatrix();toast('Focused selected object')}
function deleteSelection(){if(!selected)return toast('Nothing selected');const old=selected;transform.detach();scene.remove(old);objects=objects.filter(o=>o!==old);selected=null;renderTree();updateInspector();if(!objects.length)$('viewportEmpty').classList.remove('hidden');$('selectionLabel').textContent='NO OBJECT SELECTED';toast('Object deleted')}
function duplicateSelection(){if(!selected)return toast('Select an object first');const clone=selected.clone(true);clone.name=(selected.name||'Object')+'_copy';clone.position.x+=1;addObject(clone);toast('Object duplicated')}
function onPointerDown(e){if(e.target!==renderer.domElement||transform.dragging)return;const rect=renderer.domElement.getBoundingClientRect();pointer.x=((e.clientX-rect.left)/rect.width)*2-1;pointer.y=-((e.clientY-rect.top)/rect.height)*2+1;raycaster.setFromCamera(pointer,camera);const hits=raycaster.intersectObjects(objects,true);if(hits.length){let o=hits[0].object;while(o.parent&&!objects.includes(o))o=o.parent;selectObject(o)}else selectObject(null)}
renderer.domElement.addEventListener('pointerdown',onPointerDown);

function showLoading(show,text='Loading model…'){$('loadingOverlay').classList.toggle('hidden',!show);$('loadingText').textContent=text}
function importModel(file){
 const ext=file.name.split('.').pop().toLowerCase();if(!['glb','gltf','obj','fbx'].includes(ext)){toast('Unsupported file. Use GLB, GLTF, OBJ or FBX.');return}
 showLoading(true,'Loading '+file.name+'…');setStatus('Importing '+file.name);
 const url=URL.createObjectURL(file);
 const done=(root)=>{
  root.name=file.name.replace(/\.[^/.]+$/,'');root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;if(o.material){const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach(m=>{if(m){m.side=THREE.DoubleSide;if(m.map)m.map.colorSpace=THREE.SRGBColorSpace}})}}});
  const box=new THREE.Box3().setFromObject(root);const size=box.getSize(new THREE.Vector3());const center=box.getCenter(new THREE.Vector3());
  root.position.sub(center);const max=Math.max(size.x,size.y,size.z)||1;if(max>12)root.scale.setScalar(8/max);
  root.position.y+=Math.max(size.y,1)/2;addObject(root);focusSelection();
  showLoading(false);URL.revokeObjectURL(url);toast('Imported '+file.name);setStatus('Imported '+file.name);
 };
 const fail=err=>{console.error(err);showLoading(false);URL.revokeObjectURL(url);toast('Could not load model. Check the file and try again.');setStatus('Import failed')};
 if(ext==='obj')new OBJLoader().load(url,done,undefined,fail);
 else if(ext==='fbx')new FBXLoader().load(url,done,undefined,fail);
 else new GLTFLoader().load(url,g=>{if(g.animations?.length){mixer=new THREE.AnimationMixer(g.scene);g.animations.forEach(clip=>{const action=mixer.clipAction(clip);action.play()});}done(g.scene)},undefined,fail);
}
$('modelFile').addEventListener('change',e=>{const f=e.target.files?.[0];if(f)importModel(f);e.target.value=''});
function openImport(){$('modelFile').click()}
$('importTopBtn').onclick=openImport;$('emptyImportBtn').onclick=openImport;
$('addPrimitiveBtn').onclick=()=>addPrimitive('box');
$('resetViewBtn').onclick=()=>{camera.position.set(7,5,8);orbit.target.set(0,1,0);orbit.update();toast('View reset')};
$('fullscreenBtn').onclick=()=>{if(!document.fullscreenElement)viewport.requestFullscreen?.();else document.exitFullscreen?.()};
$('focusBtn').onclick=focusSelection;$('duplicateBtn').onclick=duplicateSelection;$('deleteBtn').onclick=deleteSelection;
$('autoRigBtn').onclick=buildAutoRig;$('startSelfRigBtn').onclick=startSelfRig;$('addBoneBtn').onclick=addManualBone;$('bindManualRigBtn').onclick=bindManualRig;$('cancelManualRigBtn').onclick=cancelSelfRig;
document.querySelectorAll('.tool-btn').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
document.querySelectorAll('.inspector-tab').forEach(b=>b.onclick=()=>{document.querySelectorAll('.inspector-tab').forEach(x=>x.classList.toggle('active',x===b));$('propertiesPanel').classList.toggle('hidden',b.dataset.panel!=='properties');$('toolsPanel').classList.toggle('hidden',b.dataset.panel!=='tools');$('rigPanel').classList.add('hidden')});
document.querySelectorAll('.nav-item').forEach(b=>b.onclick=()=>{document.querySelectorAll('.nav-item').forEach(x=>x.classList.toggle('active',x===b));if(b.dataset.tab==='rig'){$('propertiesPanel').classList.add('hidden');$('toolsPanel').classList.add('hidden');$('rigPanel').classList.remove('hidden');document.querySelectorAll('.inspector-tab').forEach(x=>x.classList.remove('active'));}else if(b.dataset.tab==='scene'){$('rigPanel').classList.add('hidden');$('toolsPanel').classList.add('hidden');$('propertiesPanel').classList.remove('hidden');document.querySelector('[data-panel=properties]').classList.add('active');}else toast('Animation editor tools are planned for Stage 3.')});
function makeRuler(){const r=$('ruler');r.innerHTML='';for(let i=1;i<=10;i++){const s=document.createElement('span');s.textContent=Math.round((i-1)*24+1);r.appendChild(s)}}makeRuler();
function setFrame(n){frame=Math.max(1,Math.min(240,n));$('currentFrame').textContent=frame;$('playhead').style.left=((frame-1)/239*100)+'%'}
$('firstFrameBtn').onclick=()=>setFrame(1);$('lastFrameBtn').onclick=()=>setFrame(240);
$('playBtn').onclick=()=>{playing=!playing;$('playBtn').textContent=playing?'Ⅱ':'▶';if(playing)lastTime=performance.now()};
$('addKeyBtn').onclick=()=>{if(!selected)return toast('Select an object before adding a keyframe');keys.push({frame,object:selected.uuid,position:selected.position.clone(),rotation:selected.rotation.clone(),scale:selected.scale.clone()});renderKeys();toast('Keyframe added at frame '+frame)};
function renderKeys(){$('keyframeTrack').innerHTML='';keys.forEach(k=>{const dot=document.createElement('span');dot.className='key-dot';dot.style.left=((k.frame-1)/239*100)+'%';$('keyframeTrack').appendChild(dot)});$('keyCount').textContent=keys.length+' KEYFRAMES'}
function animate(t){requestAnimationFrame(animate);const dt=clock.getDelta();orbit.update();if(mixer)mixer.update(dt);rigHelpers.forEach(h=>h.update());if(playing&&t-lastTime>1000/24){setFrame(frame+1);lastTime=t;if(frame>=240)setFrame(1)}renderer.render(scene,camera)}
requestAnimationFrame(animate);
window.addEventListener('keydown',e=>{if(['INPUT','TEXTAREA'].includes(document.activeElement.tagName))return;if(e.key==='Delete'||e.key==='Backspace')deleteSelection();if(e.key.toLowerCase()==='f')focusSelection();if(e.key==='1')setTool('select');if(e.key==='2')setTool('move');if(e.key==='3')setTool('rotate');if(e.key==='4')setTool('scale')});
addPrimitive('box');selected=null;transform.detach();renderTree();updateInspector();$('viewportEmpty').classList.add('hidden');toast('ANIMATOR X workspace initialized');
