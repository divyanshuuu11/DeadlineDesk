"use strict";
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");

class Element {
  constructor(tag="div") {
    this.tagName=tag; this.listeners={}; this.children=[];this.dataset={};this.attributes={};
    this.hidden=false;this.style={};this.value="";this.textContent="";
    this.classList={add(){},remove(){},toggle(){}};
  }
  addEventListener(key,callback){(this.listeners[key]??=[]).push(callback);}
  append(...children){this.children.push(...children);}
  before(){} after(){}
  replaceChildren(...items){this.children=[...items];}
  setAttribute(k,v){this.attributes[k]=v;}
  showModal(){this.open=true;}
  close(){this.open=false;}
  focus(){}
  click(){for(const cb of this.listeners.click||[])cb({preventDefault(){}});}
  querySelectorAll(){return [];}
}
const elements = new Map();
const byId = id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
const data = new Map();
const storage={getItem:k=>data.has(k)?data.get(k):null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
const document={getElementById:byId,querySelectorAll:()=>[],createElement:tag=>new Element(tag),addEventListener:()=>{},body:new Element(),head:new Element()};
let rendered=0,navigated="",reloads=0;
const context={
  document, localStorage:storage, assignments:[],classes:[],attendance:[],resources:[],notices:[],demoMode:false,
  window:{addEventListener:()=>{},confirm:()=>true},navigator:{},location:{reload(){reloads++;},protocol:"http:",hostname:"example.test"},
  crypto:require("node:crypto").webcrypto,Blob,URL,Date,console,clearTimeout,
  setTimeout:fn=>{ /* avoid running toasts or reload timers while inspecting */ return 1; },
  openEditor:()=>{},render:()=>{rendered++;},navigate:page=>{navigated=page;},
  ordered:items=>[...items].sort((a,b)=>a.due.localeCompare(b.due)),
  dayDifference: date=>Math.round((new Date(date+"T00:00:00")-new Date(new Date().toDateString()))/86400000),
  openDetails:()=>{}
};
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname+"/os-upgrades.js","utf8"),context);
const app=context.window.DeadlineDeskOSExtras;
assert(app,"Extras API should be exposed");

const extracted=app.parseAnnouncement("Submit the Physics lab report by 10 December 2026. Include experiments 1–3 and upload the PDF to LMS.","Classroom announcement");
assert.equal(extracted.due,"2026-12-10");
assert.equal(extracted.subject,"Physics");
assert.match(extracted.title,/Physics lab report/i);
assert.equal(app.parseAnnouncement("The lab report is due on Friday.","LMS").due,"","Ambiguous date should not be guessed");
assert.equal(app.parseAnnouncement("Complete the Math homework by 2027-01-03.","Email").due,"2027-01-03");
assert(app.validIso("2028-02-29"));
assert(!app.validIso("2027-02-30"));

// Demo mode must be isolated from real localStorage data.
const persisted=[{id:"real-1",title:"Actual assignment",subject:"Math",due:"2027-01-02",source:"LMS",done:false}];
storage.setItem("deadlinedesk-assignments-v1",JSON.stringify(persisted));
context.assignments=[...persisted];
app.startDemo();
assert(context.demoMode,"Demo must become active");
assert(context.assignments.some(x=>x.id==="demo-ai"),"Demo assignments should be visible");
assert.equal(data.get("deadlinedesk-assignments-v1"),JSON.stringify(persisted),"Demo must not alter saved records");
assert(rendered>0&&navigated==="dashboard");
assert(byId("demoRibbon").hidden===false);

// Backup of real data should include well-defined schema and no chat transcripts.
context.demoMode=false;
const result=byId("osBackupFile");
let importPayload={app:"DeadlineDeskOS",schema:1,demo:false,collections:{
  assignments:[{id:"imported-1",title:"New test",subject:"Physics",due:"2027-01-09",source:"Classroom",notes:"",done:false}],
  classes:[],attendance:[],resources:[],notices:[],focusHistory:[]
}};
result.listeners.change[0]({target:{files:[{name:"sample.json",size:200,text:async()=>JSON.stringify(importPayload)}]}}).then(()=>{
  const preview=byId("osImportPreview");
  assert(!preview.hidden,"Valid import should show preview");
  const buttonContainer=preview.children.find(child=>child.className==="os-buttons");
  assert(buttonContainer,"Must present merge/replace choices");
  buttonContainer.children[0].click(); // merge
  const merged=JSON.parse(data.get("deadlinedesk-assignments-v1"));
  assert.equal(merged.length,2);
  assert.equal(merged[0].title,"Actual assignment");
  assert.equal(merged[1].title,"New test");
  console.log("PASS: announcement extraction, no ambiguous dates, calendar validity, demo isolation, backup import preview and safe merge");
}).catch(error=>{console.error(error);process.exitCode=1;});
