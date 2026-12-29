"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const script = fs.readFileSync(path.join(root,"universe3d.js"),"utf8");
const css = fs.readFileSync(path.join(root,"styles.css"),"utf8");
const app = fs.readFileSync(path.join(root,"app.js"),"utf8");
assert.match(css, /@media\s*\(max-width:\s*1024px\)\s*and\s*\(pointer:\s*coarse\)/);
assert.match(css, /\.art-3d[\s\S]*?animation:\s*none\s*!important/);
assert.match(css, /backdrop-filter:\s*none\s*!important/);
assert.match(app, /mobileTouch\)\s*\?\s*"auto"/);

const tasks = new Map();
let nextId=1, draws=0, glRequests=0, io;
const ctx = {
  setTransform(){}, clearRect(){draws++;}, beginPath(){},arc(){},
  ellipse(){},stroke(){},fill(){},
  createRadialGradient(){return {addColorStop(){}};}
};
const canvas={
  style:{},width:0,height:0,
  setAttribute(){},
  getContext(type) {
    if(type!=="2d"){glRequests++;return null;}
    return ctx;
  },
  addEventListener(){},
  getBoundingClientRect(){return {left:0,top:0,width:320,height:360};},
  remove(){}
};
const stage={
  clientWidth:320,clientHeight:360,children:[],
  append(node){this.children.push(node);},
  getBoundingClientRect(){return {width:320,height:360};}
};
const handlers={};
const document={
  hidden:false,
  createElement(){return canvas;},
  addEventListener(name,handler){handlers[name]=handler;},
  removeEventListener(name){delete handlers[name];}
};
const window={
  matchMedia(){return {matches:true};},
  devicePixelRatio:3,
  addEventListener(){},removeEventListener(){}
};
class IntersectionObserver {
  constructor(callback){this.callback=callback;io=this;}
  observe(){}
  disconnect(){this.disconnected=true;}
  send(visible){this.callback([{isIntersecting:visible}]);}
}
vm.runInNewContext(script,{
  document,window,IntersectionObserver,
  performance:{now:()=>0},
  location:{protocol:"https:"},
  requestAnimationFrame(fn) {const id=nextId++;tasks.set(id,fn);return id;},
  cancelAnimationFrame(id) {tasks.delete(id);}
});
const controller=window.DeadlineUniverse.create({
  stage,tooltip:null,engineBadge:{textContent:""},loadingEl:{hidden:false},
  onSelect(){},dayDifference(){return 2;},prefersReducedMotion(){return false;}
});
assert.equal(canvas.width,320,"Mobile DPR must be capped at 1");
assert.equal(glRequests,0,"Do not request WebGL on a mobile touch screen");
controller.setActive(true);
function step(now){
  const callbacks=[...tasks.values()];tasks.clear();
  callbacks.forEach(fn=>fn(now));
}
step(16);assert.equal(draws,0,"No frame before 30 FPS interval");
step(34);assert.equal(draws,1,"Render after >=33ms");
step(50);assert.equal(draws,1,"Skip next short frame");
step(70);assert.equal(draws,2);
io.send(false);assert.equal(tasks.size,0,"Pause when scene scrolled away");
io.send(true);assert.equal(tasks.size,1,"Resume when scene visible");
document.hidden=true;handlers.visibilitychange();assert.equal(tasks.size,0,"Pause in background tabs");
document.hidden=false;handlers.visibilitychange();assert.equal(tasks.size,1,"Resume on return");
controller.destroy();assert.equal(tasks.size,0);assert.equal(io.disconnected,true);
console.log("Mobile performance checks passed (reduced GPU use, 30 FPS, visibility lifecycle).");
