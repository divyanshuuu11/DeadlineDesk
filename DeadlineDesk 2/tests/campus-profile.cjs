"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {URL} = require("node:url");

const source=fs.readFileSync(path.join(__dirname,"..","campus-profile.js"),"utf8");
const ids=["ddCampusDialog","ddCampusForm","ddAuthButton","ddCampusName","ddCampusDescription",
"ddCampusQuickHeading","ddCampusQuickLinks","ddWhatsappCard","ddWhatsappIntro",
"ddWhatsappForm","ddWhatsappURL","ddWhatsappOpen","ddWhatsappRemove","ddWhatsappStatus",
"ddCampusError","ddCampusOnboardingWhatsApp","ddCampusGroupHint","ddCampusChange",
"ddCampusSwitch","hubTabLabel","heroHubLabel","ddCampusLater","ddCampusClose"];
class El {
  constructor(id) {Object.assign(this,{id,hidden:false,textContent:"",value:"",children:[],listeners:{},open:false,href:"",selected:null});}
  addEventListener(k,fn) {(this.listeners[k] ||= []).push(fn);}
  fire(k,event={}) {for(const fn of this.listeners[k]||[])fn(event);}
  setAttribute(k,v) {this[k]=v;}
  replaceChildren(...nodes) {this.children=nodes;}
  append(...nodes) {this.children.push(...nodes);}
  showModal() {this.open=true;}
  close() {this.open=false;}
  focus() {}
  click() {this.fire("click");}
  reset() {this.selected=null;this.value="";}
  querySelector(q) {
    if(q.includes(":checked"))return this.selected ? {value:this.selected} : null;
    const match=q.match(/\[value="([^"]+)"\]/);
    if (!match) return null;
    const el=this;
    return {get checked(){return el.selected===match[1];},set checked(v){if(v)el.selected=match[1];}};
  }
}
const elements=Object.fromEntries(ids.map(id=>[id,new El(id)]));
const form=elements.ddCampusForm;
const handlers={};
const document={
  getElementById:id=>elements[id]||null,
  createElement:tag=>new El(tag),
  addEventListener:(k,fn)=>{handlers[k]=fn;}
};
const memory=new Map();
const storage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)};
const tasks=[];
const window={};
vm.runInNewContext(source,{document,window,localStorage:storage,URL,queueMicrotask:fn=>tasks.push(fn)},{filename:"campus-profile.js"});
function auth(uid) {
  handlers["deadlinedesk:auth-change"]({detail:{signedIn:!!uid,uid}});
  while(tasks.length)tasks.shift()();
}
const submit=()=>form.fire("submit",{preventDefault(){}});
const choose=value=>{form.selected=value;form.fire("change",{target:{name:"ddCollege",value}});};

assert.equal(elements.ddCampusDialog.open,false);
assert.equal(elements.ddCampusQuickLinks.children.length,1);
auth("account-A");
assert.equal(elements.ddCampusDialog.open,true,"new signed-in student should be asked");
choose("mirai");
elements.ddCampusOnboardingWhatsApp.value="https://chat.whatsapp.com/ABCDEabcde0123456789?q=ignored";
submit();
assert.equal(elements.ddCampusQuickLinks.children.length,4,"Mirai view should have only Mirai links");
assert.equal(elements.ddWhatsappOpen.href,"https://chat.whatsapp.com/ABCDEabcde0123456789");
elements.ddCampusChange.click();
choose("stride");
assert.equal(elements.ddCampusOnboardingWhatsApp.value,"","switch should clear old campus group link");
submit();
assert.equal(elements.ddCampusQuickLinks.children.length,1);
assert.equal(elements.ddCampusQuickLinks.children[0].href,"https://hub.strideschool.ai/");
assert.equal(elements.ddWhatsappOpen.hidden,true);
elements.ddCampusChange.click();
choose("jagannath");
submit();
assert.equal(elements.ddCampusQuickLinks.children.length,1);
assert.match(elements.ddCampusQuickLinks.children[0].textContent,/WhatsApp/);
elements.ddWhatsappURL.value="https://chat.whatsapp.com/ABCDEabcde0123456789";
elements.ddWhatsappForm.fire("submit",{preventDefault(){}});
assert.equal(elements.ddWhatsappOpen.hidden,false);
const savedLink=elements.ddWhatsappOpen.href;
auth("account-B");
assert.equal(elements.ddCampusDialog.open,true,"different signed-in account needs separate onboarding");
assert.equal(elements.ddWhatsappCard.hidden,true);
elements.ddCampusDialog.close();
auth("account-A");
assert.equal(elements.ddCampusName.textContent,"Jagannath University");
assert.equal(elements.ddWhatsappOpen.href,savedLink);
assert.equal(window.DeadlineDeskCampus.validateGroupLink("https://example.com/group"),null);
assert.equal(window.DeadlineDeskCampus.validateGroupLink("javascript:alert(1)"),null);
auth(null);
assert.equal(elements.ddWhatsappCard.hidden,true);
assert.equal(elements.ddCampusName.textContent,"Choose your campus");
console.log("Campus personalization tests passed: onboarding, filtering, account isolation, WhatsApp validation, logout.");
