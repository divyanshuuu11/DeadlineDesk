"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root=path.join(__dirname,"..");
const src=fs.readFileSync(path.join(root,"universe3d.js"),"utf8");
const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const css=fs.readFileSync(path.join(root,"styles.css"),"utf8");
const app=fs.readFileSync(path.join(root,"app.js"),"utf8");

assert.match(html,/id="universeEmpty"/);
assert.match(html,/id="universeEmptyAction"/);
assert.match(css,/\.universe-viewport canvas\s*\{[^}]*touch-action:\s*none/);
assert.match(app,/No assignments on this device yet/);

const handlers={};
let rafId=0,draws=0,arcs=[],selected=[],observer;
const frames=new Map();
const ctx={
  setTransform(){},clearRect(){draws++;arcs=[];},
  beginPath(){},arc(...args){arcs.push(args);},
  ellipse(){},stroke(){},fill(){},
  createRadialGradient(){return {addColorStop(){}};}
};
const canvas={
  style:{},width:0,height:0,listeners:{},capture:new Set(),
  setAttribute(){},addEventListener(name,fn){this.listeners[name]=fn;},
  fire(name,e){this.listeners[name]?.(e);},
  getContext(type){return type==="2d"?ctx:null;},
  getBoundingClientRect(){return {left:0,top:0,width:320,height:360};},
  setPointerCapture(id){this.capture.add(id);},
  hasPointerCapture(id){return this.capture.has(id);},
  releasePointerCapture(id){this.capture.delete(id);},
  remove(){}
};
const stage={
  clientWidth:320,clientHeight:360,children:[],
  append(child){this.children.push(child);},
  getBoundingClientRect(){return {width:320,height:360};}
};
const win={
  matchMedia(){return {matches:true};},devicePixelRatio:3,
  addEventListener(n,fn){handlers[n]=fn;},
  removeEventListener(n){delete handlers[n];}
};
const doc={
  hidden:false,createElement(){return canvas;},
  addEventListener(n,fn){handlers[n]=fn;},
  removeEventListener(n){delete handlers[n];}
};
class IO {
  constructor(callback){this.callback=callback;observer=this;}
  observe(){}
  disconnect(){this.disconnected=true;}
  send(visible){this.callback([{isIntersecting:visible}]);}
}
vm.runInNewContext(src,{
  window:win,document:doc,location:{protocol:"https:"},performance:{now:()=>0},
  IntersectionObserver:IO,
  requestAnimationFrame(fn){const id=++rafId;frames.set(id,fn);return id;},
  cancelAnimationFrame(id){frames.delete(id);}
});
const ctrl=win.DeadlineUniverse.create({
  stage,tooltip:null,engineBadge:{textContent:""},loadingEl:{hidden:false},
  onSelect(id){selected.push(id);},dayDifference(){return 2;},prefersReducedMotion(){return false;}
});
ctrl.updateItems([{id:"task-a",title:"Math assignment",subject:"Math",due:"2026-12-08",done:false}]);
ctrl.setActive(true);
const step=now=>{const batch=[...frames.values()];frames.clear();batch.forEach(fn=>fn(now));};
const touch=(id,x,y)=>({pointerId:id,pointerType:"touch",clientX:x,clientY:y,button:0,preventDefault(){}});
step(34);
const planet=arcs.find(a=>a[2]<20);
assert.ok(planet,"A planet should be drawn");
const [px,py]=planet;
canvas.fire("pointerdown",touch(1,px,py));
canvas.fire("pointerup",touch(1,px,py));
canvas.fire("click",touch(1,px,py));
assert.deepEqual(selected,["task-a"],"Touch should select once, not duplicate native click");
canvas.fire("pointerdown",touch(2,px,py));
canvas.fire("pointermove",touch(2,px+60,py+20));
canvas.fire("pointerup",touch(2,px+60,py+20));
canvas.fire("click",touch(2,px+60,py+20));
assert.equal(selected.length,1,"Dragging must not select");
canvas.fire("pointerdown",touch(3,120,180));
canvas.fire("pointerdown",touch(4,180,180));
canvas.fire("pointermove",touch(4,230,180));
step(72);
assert.ok(arcs.some(a=>a[2]>28.5 && a[2]<38),"Pinch should zoom core");
canvas.fire("pointerup",touch(4,230,180));
canvas.fire("pointerup",touch(3,120,180));
assert.equal(selected.length,1,"Pinch must not trigger planet details");
assert.equal(canvas.style.touchAction,"none");
observer.send(false);
assert.equal(frames.size,0);
ctrl.destroy();
console.log("Mobile Universe controls passed: tap, rotate drag, pinch zoom, touch capture, offscreen pause.");
