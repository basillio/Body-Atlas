import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { ANATOMY_STRUCTURES, ANATOMY_BY_KEY, modelUrl, ATTRIBUTION, structuresFor } from 'open-anatomy-3d';
import './style.css';

const SYSTEM_ORDER = ['skin', 'skeleton', 'muscles', 'organs', 'vessels', 'nerves'];
const SYSTEM_NAMES = {
  ru: { skin:'Кожа', skeleton:'Скелет', muscles:'Мышцы', organs:'Внутренние органы', vessels:'Сосуды', nerves:'Нервы', joints:'Суставы' },
  ua: { skin:'Шкіра', skeleton:'Скелет', muscles:'М’язи', organs:'Внутрішні органи', vessels:'Судини', nerves:'Нерви', joints:'Суглоби' }
};
const CATEGORY_NAMES = {
  ru: { organ:'Орган', bone:'Кость', muscle:'Мышца', vessel:'Сосуд', nerve:'Нерв', joint:'Сустав', skin:'Кожа', other:'Анатомическая структура' },
  ua: { organ:'Орган', bone:'Кістка', muscle:'М’яз', vessel:'Судина', nerve:'Нерв', joint:'Суглоб', skin:'Шкіра', other:'Анатомічна структура' }
};
const T = {
  ru:{explore:'Исследовать тело',male:'Мужчина',female:'Женщина',systems:'СИСТЕМЫ ТЕЛА',all:'Все',structures:'СТРУКТУРЫ',clickHint:'Выберите слой или отдельную структуру',model:'3D МОДЕЛЬ',drag:'Вращайте модель, чтобы рассмотреть её со всех сторон',front:'Спереди',back:'Сзади',side:'Сбоку',loading:'Загружаем 3D-анатомию',loadingNote:'Модель загружается с открытого репозитория',clickModel:'Нажмите на объект, чтобы выбрать',inspector:'ИНСПЕКТОР',selected:'ВЫБРАНО',nothingSelected:'Ничего не выбрано',system:'СИСТЕМА',category:'КАТЕГОРИЯ',identifier:'ИДЕНТИФИКАТОР',selectNote:'Выберите анатомический объект на 3D-модели или в списке, чтобы увидеть его название и принадлежность к системе.',sources:'ИСТОЧНИКИ И ЛИЦЕНЗИЯ',visible:'видимых систем',objects:'анатомических объектов',rotate:'вращение и масштабирование',search:'Найти структуру…',ready:'Атлас готов',loadingError:'Не удалось загрузить 3D-модель. Проверьте подключение к CDN и обновите страницу.',noResults:'Ничего не найдено',layerOn:'Слой включён',layerOff:'Слой выключен',clickToSelect:'Выбрать'},
  ua:{explore:'Дослідити тіло',male:'Чоловік',female:'Жінка',systems:'СИСТЕМИ ТІЛА',all:'Усі',structures:'СТРУКТУРИ',clickHint:'Оберіть шар або окрему структуру',model:'3D МОДЕЛЬ',drag:'Обертайте модель, щоб роздивитися її з усіх боків',front:'Спереду',back:'Ззаду',side:'Збоку',loading:'Завантажуємо 3D-анатомію',loadingNote:'Модель завантажується з відкритого репозиторію',clickModel:'Натисніть на об’єкт, щоб вибрати',inspector:'ІНСПЕКТОР',selected:'ОБРАНО',nothingSelected:'Нічого не вибрано',system:'СИСТЕМА',category:'КАТЕГОРІЯ',identifier:'ІДЕНТИФІКАТОР',selectNote:'Оберіть анатомічний об’єкт на 3D-моделі або у списку, щоб побачити його назву та належність до системи.',sources:'ДЖЕРЕЛА ТА ЛІЦЕНЗІЯ',visible:'видимих систем',objects:'анатомічних об’єктів',rotate:'обертання та масштабування',search:'Знайти структуру…',ready:'Атлас готовий',loadingError:'Не вдалося завантажити 3D-модель. Перевірте підключення до CDN та оновіть сторінку.',noResults:'Нічого не знайдено',layerOn:'Шар увімкнено',layerOff:'Шар вимкнено',clickToSelect:'Обрати'}
};
let lang='ru', sex='male', root=null, selectedKey=null, modelMeshes=[], raycaster, pointer, originalMaterials=new Map(), highlightMaterials=[];
// Start with the intact outer body, matching the supplied reference images.
// Deeper systems are enabled explicitly so overlapping anatomy does not look like stray mesh fragments.
const enabled = Object.fromEntries(SYSTEM_ORDER.map(k=>[k,k==='skin']));
const $ = s => document.querySelector(s);
const stage=$('#stage'), canvas=$('#scene'), loading=$('#loading'), errorBox=$('#error');
const scene=new THREE.Scene(); scene.background=new THREE.Color('#081321');
const camera=new THREE.PerspectiveCamera(34,1,0.01,100); camera.position.set(0,1.05,4.5);
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false}); renderer.setPixelRatio(Math.min(devicePixelRatio,2)); renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.15;
const controls=new OrbitControls(camera,canvas); controls.enableDamping=true; controls.dampingFactor=.06; controls.target.set(0,0.9,0); controls.minDistance=1.2; controls.maxDistance=9;
scene.add(new THREE.HemisphereLight(0xc8ddff,0x293346,2.0));
const keyLight=new THREE.DirectionalLight(0xffffff,3.0); keyLight.position.set(3,5,4); scene.add(keyLight);
const rimLight=new THREE.DirectionalLight(0x70a9d8,2.2); rimLight.position.set(-4,2,-3); scene.add(rimLight);
const fillLight=new THREE.DirectionalLight(0xffffff,1.1); fillLight.position.set(-2,1,4); scene.add(fillLight);
raycaster=new THREE.Raycaster(); pointer=new THREE.Vector2();

function t(k){return T[lang][k]||k}
function translateStatic(){document.documentElement.lang=lang;document.querySelectorAll('[data-t]').forEach(el=>{const k=el.dataset.t;if(T[lang][k])el.textContent=T[lang][k]});$('#search').placeholder=t('search');$('#attribution').textContent=ATTRIBUTION;}
function systemLabel(key){return SYSTEM_NAMES[lang][key]||key}
function categoryLabel(item){const c=String(item?.category||'other').toLowerCase();return CATEGORY_NAMES[lang][c]||c}
function getCatalog(){return structuresFor(sex).filter(x=>x && x.key)}
function disposeModel(){if(root){scene.remove(root);root.traverse(o=>{if(o.isMesh){o.geometry?.dispose();const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach(m=>m?.dispose())}})}highlightMaterials.forEach(m=>m.dispose());highlightMaterials=[];root=null;modelMeshes=[];originalMaterials.clear();selectedKey=null;renderSelected(null)}
function frameModel(obj){const box=new THREE.Box3().setFromObject(obj);const size=box.getSize(new THREE.Vector3());const center=box.getCenter(new THREE.Vector3());obj.position.x-=center.x;obj.position.z-=center.z;obj.position.y-=box.min.y;const maxDim=Math.max(size.x,size.y,size.z);camera.position.set(0,maxDim*.56,maxDim*2.9);camera.near=maxDim/1000;camera.far=maxDim*30;camera.updateProjectionMatrix();controls.target.set(0,size.y*.49,0);controls.update()}
async function loadModel(){
  disposeModel();$('#status-text').textContent=lang==='ru'?'Загрузка модели…':'Завантаження моделі…';loading.classList.remove('hidden');errorBox.classList.add('hidden');
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  try{
    const gltf=await loader.loadAsync(modelUrl(sex));root=gltf.scene;scene.add(root);frameModel(root);
    root.traverse(obj=>{if(obj.isMesh){obj.castShadow=true;obj.receiveShadow=true;modelMeshes.push(obj);originalMaterials.set(obj,obj.material);}});
    // System nodes are the authoritative layer boundaries in the source GLB.
    applyLayerVisibility();
    $('#mesh-count').textContent=modelMeshes.length.toLocaleString(lang==='ru'?'ru-RU':'uk-UA');
    renderLayers();renderStructures();$('#status-text').textContent=t('ready');loading.classList.add('hidden');
    // Keep the clean external-body view on first load; selection is user-driven.
    updateVisibleCount();
  }catch(err){console.error(err);loading.classList.add('hidden');errorBox.textContent=t('loadingError');errorBox.classList.remove('hidden');$('#status-text').textContent='Offline';}
}
function renderLayers(){const box=$('#layers');box.innerHTML='';SYSTEM_ORDER.forEach((key,i)=>{const on=enabled[key];const row=document.createElement('button');row.className='layer-row'+(on?' is-on':'');row.innerHTML=`<span class="layer-swatch sw-${key}"></span><span class="layer-name">${systemLabel(key)}</span><span class="layer-state">${on?'●':'○'}</span>`;row.title=on?t('layerOn'):t('layerOff');row.addEventListener('click',()=>toggleLayer(key));box.append(row)});updateVisibleCount()}
function applyLayerVisibility(){if(!root)return;for(const sys of SYSTEM_ORDER){const group=root.getObjectByName(sys);if(group)group.visible=enabled[sys];}}
function toggleLayer(key){enabled[key]=!enabled[key];applyLayerVisibility();renderLayers();renderStructures();if(selectedKey){const item=ANATOMY_BY_KEY[selectedKey];if(item&&item.system===key&&!enabled[key])renderSelected(item)}}
function renderStructures(){const list=$('#structure-list'),q=$('#search').value.trim().toLowerCase();const catalog=getCatalog().filter(x=>!q||`${x.label} ${x.key} ${x.system}`.toLowerCase().includes(q));$('#structure-count').textContent=catalog.length;list.innerHTML='';catalog.forEach(item=>{const row=document.createElement('button');row.className='structure-row'+(selectedKey===item.key?' selected':'');row.dataset.key=item.key;row.innerHTML=`<span class="structure-dot" style="--dot:${item.color||'#8aa4bd'}"></span><span>${item.label||item.key}</span>`;row.addEventListener('click',()=>selectStructure(item));list.append(row)});if(!catalog.length)list.innerHTML=`<div class="muted">${t('noResults')}</div>`}
function restoreHighlight(){for(const [mesh,mat] of originalMaterials)mesh.material=mat;highlightMaterials.forEach(m=>m.dispose());highlightMaterials=[]}
function findStructureNode(key){return root?.getObjectByName(key)||null}
function selectStructure(item){if(!item)return;selectedKey=item.key;if(item.system&&SYSTEM_ORDER.includes(item.system)&&!enabled[item.system]){enabled[item.system]=true;applyLayerVisibility();renderLayers()}restoreHighlight();const node=findStructureNode(item.key);if(node){node.traverse(obj=>{if(!obj.isMesh)return;const source=Array.isArray(obj.material)?obj.material:[obj.material];const clones=source.map(m=>{const c=m.clone();if(c.emissive){c.emissive.set('#ffad68');c.emissiveIntensity=.9;}else{c.color?.lerp(new THREE.Color('#ffad68'),.32);}highlightMaterials.push(c);return c;});obj.material=Array.isArray(obj.material)?clones:clones[0];});let p=node;while(p&&p!==root){if(p.name&&SYSTEM_ORDER.includes(p.name))p.visible=true;p=p.parent}}
  renderSelected(item);renderStructures();if(node){const b=new THREE.Box3().setFromObject(node);if(!b.isEmpty()){const c=b.getCenter(new THREE.Vector3());controls.target.lerp(c,.65);controls.update()}}}
function renderSelected(item){$('#selected-title').textContent=item?.label||t('nothingSelected');$('#selected-meta').textContent=item?.sex?`${item.sex} · ${item.key}`:(item?.key||'—');$('#selected-system').textContent=item?systemLabel(item.system):'—';$('#selected-category').textContent=item?categoryLabel(item):'—';$('#selected-key').textContent=item?.key||'—'}
function updateVisibleCount(){$('#visible-count').textContent=SYSTEM_ORDER.filter(k=>enabled[k]).length}
function resize(){const w=stage.clientWidth,h=stage.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
function setCamera(which){const distance=camera.position.distanceTo(controls.target)||4;const y=which==='front'?controls.target.y:which==='back'?controls.target.y:controls.target.y;const pos=which==='front'?new THREE.Vector3(0,y,distance):which==='back'?new THREE.Vector3(0,y,-distance):new THREE.Vector3(distance,y,0);camera.position.copy(controls.target).add(pos.sub(controls.target).normalize().multiplyScalar(distance));camera.lookAt(controls.target);controls.update();document.querySelectorAll('[data-camera]').forEach(b=>b.classList.toggle('active',b.dataset.camera===which))}
function isEffectivelyVisible(obj){for(let p=obj;p&&p!==root;p=p.parent)if(!p.visible)return false;return true}
function onPick(e){const rect=canvas.getBoundingClientRect();pointer.x=((e.clientX-rect.left)/rect.width)*2-1;pointer.y=-((e.clientY-rect.top)/rect.height)*2+1;raycaster.setFromCamera(pointer,camera);const hits=raycaster.intersectObjects(modelMeshes.filter(isEffectivelyVisible),false);if(!hits.length)return;let obj=hits[0].object,item=null;while(obj&&obj!==root&&!item){item=ANATOMY_BY_KEY[obj.name]||null;obj=obj.parent;}if(item)selectStructure(item)}

$('#lang-btn').addEventListener('click',()=>{lang=lang==='ru'?'ua':'ru';translateStatic();renderLayers();renderStructures();if(selectedKey)renderSelected(ANATOMY_BY_KEY[selectedKey]);});
document.querySelectorAll('[data-sex]').forEach(b=>b.addEventListener('click',()=>{if(sex===b.dataset.sex)return;sex=b.dataset.sex;document.querySelectorAll('[data-sex]').forEach(x=>x.classList.toggle('active',x===b));loadModel()}));
$('#all-layers').addEventListener('click',()=>{SYSTEM_ORDER.forEach(k=>enabled[k]=true);applyLayerVisibility();renderLayers();renderStructures()});
$('#search').addEventListener('input',renderStructures);
document.querySelectorAll('[data-camera]').forEach(b=>b.addEventListener('click',()=>setCamera(b.dataset.camera)));
$('#zoom-in').addEventListener('click',()=>{camera.position.lerp(controls.target,.12);controls.update()});$('#zoom-out').addEventListener('click',()=>{camera.position.lerp(controls.target,-.12);controls.update()});$('#reset').addEventListener('click',()=>{if(root)frameModel(root);document.querySelectorAll('[data-camera]').forEach(x=>x.classList.toggle('active',x.dataset.camera==='front'))});
canvas.addEventListener('click',onPick);window.addEventListener('resize',resize);resize();
function animate(){requestAnimationFrame(animate);controls.update();renderer.render(scene,camera)}animate();
translateStatic();renderLayers();loadModel();
