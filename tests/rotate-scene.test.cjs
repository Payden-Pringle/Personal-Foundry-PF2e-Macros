const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const code = fs.readFileSync('macros/rotate-scene.js','utf8');
assert.equal(JSON.parse(fs.readFileSync('macros/rotate-scene.json','utf8')).command, code, 'Import JSON must match the script');
async function run(angle, changes = {}, sourceChanges = {}, config = {}) {
  let result, error, options, warning, fetched, imageRotation;
  const fetchedPaths = [];
  const form = Object.assign({angle:String(angle), sceneSource:'viewed', sceneId:'source', images:'remove',folder:'scene-rotations',lights:'rotate',tokens:'rotate',walls:'rotate',regions:'rotate',notes:'rotate',sounds:'rotate',tiles:'rotate',drawings:'rotate'},changes);
  const src = Object.assign({width:400,height:200,padding:0.25,grid:{type:1,size:100},levels:[{_id:'L',background:{src:'map.png'},foreground:{src:null},fog:{src:null}}],initial:{x:150,y:100},tokens:[{_id:'T',x:100,y:50,width:1,height:1,rotation:0}],walls:[{c:[50,50,450,250]}],lights:[{x:100,y:100,rotation:20}],notes:[{x:150,y:150}],sounds:[{x:200,y:100}],tiles:[{x:120,y:80,rotation:30,anchorX:.2}],drawings:[{x:100,y:50,shape:{width:100,height:100},rotation:0}],regions:[]},sourceChanges);
  class Scene {
    constructor(data) {this.data=data;}
    getDimensions(){return {sceneX:50,sceneY:50};}
    static async create(data, op){result = data; options=op;return {name:data.name};}
  }
  const regions = new Map((src.regions || []).map(r => [r._id, {shapes: (r.shapes || []).map(sh => ({type: sh.type, clone: async () => ({type:sh.type, origin:{x:sh.x,y:sh.y}, rotate(n){this.rotation=n}, move(p){this.origin=p}, toObject(){return {type:this.type,x:this.origin.x,y:this.origin.y,rotation:this.rotation}}})}))}]));
  const scene = {id:'source',name:config.name || 'Test',grid:src.grid,shiftX:0,shiftY:0,dimensions:{sceneX:50,sceneY:50},toObject:()=>structuredClone(src),regions};
  const decoy = {...scene,id:'decoy',name:'Other scene',toObject:()=>({...structuredClone(src),width:700})};
  const root = {...scene,id:'root',name:'Original',toObject:()=>structuredClone(config.rootData || src)};
  const scenes = {contents:[scene,decoy,root,...(config.existingNames||[]).map((name,i)=>({id:`existing${i}`,name}))], get:id=>({source:scene,decoy,root:config.missingRoot ? undefined : root})[id]};
  const context = {game:{version:'14.371',user:{isGM:true},scenes},canvas:{scene:changes.sceneSource === 'select' ? decoy : scene},CONST:{GRID_TYPES:{GRIDLESS:0,SQUARE:1}},foundry:{applications:{api:{DialogV2:{input:async()=>form,confirm:async info=>{warning=info.content;return config.confirm !== false}}},apps:{FilePicker:{browse:async()=>({files:[...(config.existingFiles||[])]}),upload:async(_s,_f,file)=>({path:'rotated/'+file.name})}}},utils:{deepClone:structuredClone}},CONFIG:{Scene:{documentClass:Scene}},ui:{notifications:{error:m=>error=m,info:()=>{}}},console:{error:()=>{}},Number,String,Math,Map,crypto:require('node:crypto').webcrypto,Blob,File,Uint8Array,fetch:async path=>{fetched=path;fetchedPaths.push(path);const blob=new Blob([config.files?.[path]??'source']);return {ok:true,blob:async()=>blob,arrayBuffer:async()=>blob.arrayBuffer()}},createImageBitmap:async()=>({width:400,height:200,close(){}}),document:{createElement:()=>({width:0,height:0,getContext:()=>({translate(){},rotate(n){imageRotation=n},drawImage(){}}),toBlob:cb=>cb(new Blob(['generated'],{type:'image/webp'}))})}};
  await vm.runInNewContext(code,context);
  return {result,error,options,src,warning,fetched,fetchedPaths,imageRotation};
}
(async()=>{
  // Exercise the actual preview level predicate without opening a Foundry window.
  const probe = code.replace('  async function drawPreview(', '  globalThis.previewTest.matches = previewMatchesLevel; return;\n  async function drawPreview(');
  assert.notEqual(probe, code, 'Preview test hook location must exist');
  const previewTest = {};
  await vm.runInNewContext(probe,{previewTest,game:{version:'14.371',user:{isGM:true},scenes:{contents:[{id:'s',name:'Scene'}]}},canvas:{scene:{id:'s'}},foundry:{applications:{api:{DialogV2:{}},apps:{FilePicker:{}}}},ui:{notifications:{error:()=>{}}},Set,Map});
  const lower={_id:'lower',elevation:{bottom:0,top:20}};
  assert.equal(previewTest.matches({level:'lower',elevation:25},lower),true,'Explicit level takes priority over elevation');
  assert.equal(previewTest.matches({level:'upper',elevation:5},lower),false);
  assert.equal(previewTest.matches({levels:['lower'],elevation:25},lower),true);
  assert.equal(previewTest.matches({levels:new Set(['upper'])},lower),false);
  assert.equal(previewTest.matches({elevation:25},lower),false);
  assert.equal(previewTest.matches({elevation:5},lower),true);
  const imageProbe = code.replace('  async function drawPreview(', '  globalThis.previewTest.load = previewImage; return;\n  async function drawPreview(');
  let imageAttempts=0;
  class FakeImage { set src(path) { queueMicrotask(()=>{imageAttempts++;if(imageAttempts===1)this.onerror();else this.onload();}); } }
  const imageTest = {};
  await vm.runInNewContext(imageProbe,{previewTest:imageTest,game:{version:'14.371',user:{isGM:true},scenes:{contents:[{id:'s',name:'Scene'}]}},canvas:{scene:{id:'s'}},foundry:{applications:{api:{DialogV2:{}},apps:{FilePicker:{}}}},ui:{notifications:{error:()=>{}}},Image:FakeImage,setTimeout,clearTimeout,Set,Map,WeakMap});
  assert.equal(await imageTest.load('retry.png'),null);
  assert.ok(await imageTest.load('retry.png'));
  assert.equal(imageAttempts,2,'Failed preview image loads should be retried');
  const renderProbe = code.replace('  async function createRotatedScene(', '  globalThis.previewTest.draw = drawPreview; return;\n  async function createRotatedScene(');
  const scales=[], composites=[];
  const fakeContext = () => ({save(){},restore(){},translate(){},rotate(){},scale(x,y){scales.push([x,y])},fillRect(){},drawImage(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},strokeRect(){},fill(){},arc(){},ellipse(){},fillText(){},set globalCompositeOperation(value){composites.push(value)}});
  const fakeCanvas = () => ({width:100,height:100,getContext:()=>fakeContext()});
  class LoadedImage {constructor(){this.naturalWidth=100;this.naturalHeight=100} set src(path){queueMicrotask(()=>this.onload())}}
  const renderTest={};
  await vm.runInNewContext(renderProbe,{previewTest:renderTest,game:{version:'14.371',user:{isGM:true},scenes:{contents:[{id:'s',name:'Scene'}]}},canvas:{scene:{id:'s'}},foundry:{applications:{api:{DialogV2:{}},apps:{FilePicker:{}}}},ui:{notifications:{error:()=>{}}},document:{createElement:fakeCanvas},Image:LoadedImage,setTimeout,clearTimeout,Set,Map,WeakMap,CONST:{GRID_TYPES:{SQUARE:1}}});
  const previewData={width:400,height:200,grid:{type:0,size:100},levels:[{_id:'L',name:'Level'}],tiles:[{x:10,y:10,width:100,height:80,texture:{src:'tile.png',scaleX:-1,scaleY:2,tint:'#ff0000'}}],tokens:[{x:10,y:10,width:1,height:1,texture:{src:'token.png',scaleX:.5,scaleY:-1,tint:'#00ff00'}}]};
  await renderTest.draw({data:previewData,scene:{regions:[]},imagePlan:{L:{background:{},foreground:{},fog:{}}},dest:{width:400,height:200,sceneX:0,sceneY:0},point:(x,y)=>({x,y})},{regions:'clear'},'L',fakeCanvas(),()=>true);
  assert.ok(scales.some(([x,y])=>x===-1&&y===2),'Tile texture scale and flip should be previewed');
  assert.ok(scales.some(([x,y])=>x===.5&&y===-1),'Token texture scale and flip should be previewed');
  assert.ok(composites.includes('multiply')&&composites.includes('destination-in'),'Tinted preview should preserve image alpha');
  let r=await run(90); assert.equal(r.error,undefined); assert.equal(r.result.width,200); assert.equal(r.result.height,400); assert.deepEqual([r.result.walls[0].c[0],r.result.walls[0].c[1],r.result.walls[0].c[2],r.result.walls[0].c[3]],[250,50,50,450]); assert.deepEqual([r.result.tokens[0].x,r.result.tokens[0].y],[150,100]); assert.equal(r.result.lights[0].rotation,110); assert.deepEqual([r.result.tiles[0].x,r.result.tiles[0].y],[220,120]); assert.equal(r.result.levels[0].background.src,null); assert.equal(r.options.keepEmbeddedIds,true); assert.equal(r.src.width,400);
  r=await run(180); assert.deepEqual(Array.from(r.result.walls[0].c),[450,250,50,50]);
  r=await run(270); assert.deepEqual(Array.from(r.result.walls[0].c),[50,450,250,50]);
  r=await run(90,{invert:true});assert.equal(r.result.name,'Test — rotated 270°');assert.deepEqual(Array.from(r.result.walls[0].c),[50,450,250,50]);assert.equal(r.result.lights[0].rotation,290);assert.equal(r.result.flags.world.sceneRotationMacro.degrees,270);
  r=await run(180,{invert:true});assert.deepEqual(Array.from(r.result.walls[0].c),[450,250,50,50]);assert.equal(r.result.flags.world.sceneRotationMacro.degrees,180);
  r=await run(270,{invert:true});assert.deepEqual(Array.from(r.result.walls[0].c),[250,50,50,450]);assert.equal(r.result.flags.world.sceneRotationMacro.degrees,90);
  r=await run(90,{sceneSource:'select',sceneId:'source'}); assert.equal(r.error,undefined); assert.equal(r.result.name,'Test — rotated 90°'); assert.equal(r.result.height,400);
  r=await run(90,{}, {},{existingNames:['Test — rotated 90°','Test — rotated 90° (2)']});assert.equal(r.result.name,'Test — rotated 90° (3)');
  r=await run(90,{sceneSource:'select',sceneId:'missing'}); assert.match(r.error,/selected scene is no longer available/); assert.equal(r.result,undefined);
  r=await run(90,{walls:'clear',lights:'clear',tokens:'clear',regions:'clear'}); for (const k of ['walls','lights','tokens','regions']) assert.equal(r.result[k].length,0);
  r=await run(90,{}, {grid:{type:2,size:100}}); assert.match(r.error,/Hex grids/); assert.equal(r.result,undefined);
  r=await run(90,{}, {width:450}); assert.match(r.error,/whole multiples/); assert.equal(r.result,undefined);
  r=await run(90,{}, {regions:[{_id:'R',name:'Zone',shapes:[{type:'circle',x:100,y:150}]}]}); assert.equal(r.error,undefined); assert.equal(r.result.regions[0].shapes[0].x,150); assert.equal(r.result.regions[0].shapes[0].y,100); assert.equal(r.result.regions[0].shapes[0].rotation,90);
  r=await run(90,{}, {regions:[{_id:'R',name:'Zone',shapes:[{type:'grid',x:100,y:150}]}]}); assert.match(r.error,/grid shape/); assert.equal(r.result,undefined);
  r=await run(90,{tokens:'clear'},{regions:[{name:'Attached',attachment:{token:'T'}}]}); assert.match(r.error,/attached to a token/); assert.equal(r.result,undefined);
  const meta={version:1,rootSceneId:'root',degrees:90,assets:{L:{background:{original:'map.png',output:'first.webp'},foreground:{original:null,output:null},fog:{original:null,output:null}}}};
  const rootData={levels:[{_id:'L',background:{src:'map.png'},foreground:{src:null},fog:{src:null}}]};
  const tracked={flags:{world:{sceneRotationMacro:meta}},levels:[{_id:'L',background:{src:'first.webp'},foreground:{src:null},fog:{src:null}}]};
  r=await run(90,{images:'upload'},tracked,{rootData}); assert.equal(r.error,undefined);assert.equal(r.result.name,'Original — rotated 180°');assert.match(r.warning,/Previous rotation: 90°/);assert.match(r.warning,/Total: 180°/);assert.equal(r.fetched,'map.png');assert.equal(r.imageRotation,Math.PI);assert.equal(r.result.flags.world.sceneRotationMacro.degrees,180);assert.match(r.result.levels[0].background.src,/\.webp$/);
  r=await run(90,{images:'upload',invert:true},tracked,{rootData});assert.equal(r.error,undefined);assert.equal(r.result.levels[0].background.src,'map.png');assert.equal(r.result.flags.world.sceneRotationMacro.degrees,0);assert.match(r.warning,/-90° counterclockwise/);assert.match(r.warning,/Total: 0°/);
  r=await run(270,{images:'upload'},tracked,{rootData});assert.equal(r.error,undefined);assert.equal(r.result.levels[0].background.src,'map.png');assert.equal(r.fetched,'map.png');assert.match(r.warning,/Total: 0°/);
  r=await run(90,{images:'upload'},tracked,{rootData,confirm:false});assert.equal(r.result,undefined);assert.equal(r.fetched,undefined);
  r=await run(90,{images:'upload'},{...tracked,levels:[{_id:'L',background:{src:'changed.webp'},foreground:{src:null},fog:{src:null}}]},{rootData});assert.match(r.error,/changed after rotation/);assert.equal(r.result,undefined);
  r=await run(90,{images:'upload'},tracked,{rootData:{levels:[{_id:'L',background:{src:'replacement.png'}}]}});assert.match(r.error,/original background image.*changed/);assert.equal(r.result,undefined);
  r=await run(90,{images:'upload'},tracked,{rootData,missingRoot:true});assert.match(r.error,/original scene.*no longer exists/);assert.equal(r.result,undefined);
  r=await run(90,{images:'upload'},tracked,{rootData});assert.match(r.warning,/no file fingerprints/);assert.match(r.result.flags.world.sceneRotationMacro.assets.L.background.originalHash,/^[a-f0-9]{64}$/);
  const sourceHash=require('node:crypto').createHash('sha256').update('source').digest('hex');
  const hashed=structuredClone(tracked);hashed.flags.world.sceneRotationMacro.assets.L.background.originalHash=sourceHash;
  r=await run(90,{images:'upload'},hashed,{rootData,files:{'map.png':'changed'}});assert.match(r.error,/replaced or changed at the same path/);assert.equal(r.result,undefined);
  r=await run(270,{images:'upload'},hashed,{rootData,files:{'map.png':'changed'}});assert.match(r.error,/replaced or changed at the same path/);assert.equal(r.result,undefined);
  const generatedHash=require('node:crypto').createHash('sha256').update('generated').digest('hex');
  const generatedPath=`rotated/scene-rotation-${generatedHash}.webp`;
  r=await run(90,{images:'upload'}, {},{existingFiles:[generatedPath],files:{[generatedPath]:'tampered'}});assert.match(r.error,/does not match its filename/);assert.equal(r.result,undefined);
  r=await run(90,{images:'upload'}, {},{existingFiles:[generatedPath],files:{[generatedPath]:'generated'}});assert.equal(r.error,undefined);assert.equal(r.result.levels[0].background.src,generatedPath);
  const swap={replaceArt:true,art_L_background:'replacement.png',art_L_background_orientation:'rotate'};
  r=await run(90,{images:'remove',...swap});assert.equal(r.error,undefined);assert.equal(r.fetched,'replacement.png');assert.equal(r.imageRotation,Math.PI/2);assert.equal(r.result.flags.world.sceneRotationMacro.assets.L.background.baseAngle,0);assert.equal(r.result.flags.world.sceneRotationMacro.assets.L.background.replacement,true);
  r=await run(90,{images:'remove',...swap,art_L_background_orientation:'ready'});assert.equal(r.error,undefined);assert.equal(r.result.levels[0].background.src,'replacement.png');assert.equal(r.result.flags.world.sceneRotationMacro.assets.L.background.baseAngle,90);assert.equal(r.result.flags.world.sceneRotationMacro.assets.L.background.originalHash,sourceHash);
  const swapped=structuredClone(r.result);swapped.flags.world.sceneRotationMacro.rootSceneId='root';
  r=await run(90,{images:'upload'},swapped,{rootData});assert.equal(r.error,undefined);assert.equal(r.fetched,'replacement.png');assert.equal(r.imageRotation,Math.PI/2);assert.equal(r.result.flags.world.sceneRotationMacro.degrees,180);
  r=await run(90,{images:'upload',...swap,art_L_background_orientation:'ready'},hashed,{rootData,files:{'map.png':'changed'}});assert.equal(r.error,undefined);assert.equal(r.result.levels[0].background.src,'replacement.png');
  const levels=[{_id:'L',name:'Lower',background:{src:'map.png'},foreground:{src:null},fog:{src:null}},{_id:'M',name:'Upper',background:{src:'upper.png'},foreground:{src:null},fog:{src:null}}];
  r=await run(90,{images:'remove',replaceArt:true,art_L_background:'lower.png',art_L_background_orientation:'ready',art_M_foreground:'roof.png',art_M_foreground_orientation:'rotate'},{levels});assert.equal(r.error,undefined);assert.equal(r.result.levels[0].background.src,'lower.png');assert.equal(r.result.levels[1].background.src,null);assert.match(r.result.levels[1].foreground.src,/\.webp$/);assert.equal(r.result.flags.world.sceneRotationMacro.assets.M.foreground.original,'roof.png');
  r=await run(90,{images:'upload',...swap,art_L_background_orientation:'invalid'});assert.match(r.error,/Invalid replacement image orientation/);assert.equal(r.result,undefined);
  r=await run(90,{}, {},{name:'Test (90° clockwise)'});assert.match(r.error,/older macro version/);assert.equal(r.result,undefined);
  console.log('Passed: rotation geometry, layer clearing, lineage, source/output fingerprints, replacement orientations, and stale/legacy safeguards.');
})().catch(e=>{console.error(e);process.exitCode=1;});
