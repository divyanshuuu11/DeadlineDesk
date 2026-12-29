"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const js = fs.readFileSync(path.join(root, "auth.js"), "utf8")
  .replace('await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm")',
    "await Promise.resolve({createClient: () => mockClient})");
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
assert.equal(new Set(ids).size, ids.length, "HTML IDs must remain unique");

class Element {
  constructor(id) {
    Object.assign(this,{id,hidden:false,disabled:false,textContent:"",title:"",value:"",open:false,listeners:{},attributes:{}});
    this.classList = { toggle() {} };
  }
  addEventListener(name,fn) { (this.listeners[name] ||= []).push(fn); }
  fire(name,event={}) { for(const fn of this.listeners[name]||[]) fn(event); }
  setAttribute(key,val) { this.attributes[key]=val; }
  focus() {}
  showModal() { this.open=true; }
  close() { this.open=false; }
}
const elements = Object.fromEntries(ids.map(id=>[id,new Element(id)]));
const needed = ["ddDisplayNameForm","ddDisplayNameInput","ddDisplayNameReset","ddDisplayNameStatus",
  "ddAccountName","ddAccountEmail","ddAccountAvatar","ddAuthButton","ddAuthDialog"];
for(const name of needed) assert.ok(elements[name], "Required profile element missing: " + name);
const document = {getElementById:id=>elements[id],dispatchEvent(){}};
const userA = {id:"test-uid-A",email:"a@example.com",user_metadata:{full_name:"Original A"}};
const userB = {id:"test-uid-B",email:"b@example.com",user_metadata:{full_name:"Original B"}};
let authCallback;
const mockClient={auth:{
  onAuthStateChange(fn){authCallback=fn;},
  async getSession(){return {data:{session:{user:userA}},error:null};},
  async signOut(){authCallback("SIGNED_OUT",null);return {error:null};},
  async signInWithOAuth(){return {error:null};}
}};
const memory=new Map();
const storage={
  getItem:key=>memory.get(key)||null,
  setItem:(key,val)=>memory.set(key,val),
  removeItem:key=>memory.delete(key)
};
const context={
  document,window:{location:{origin:"https://example.test"},confirm:()=>true},
  localStorage:storage,
  CustomEvent:class { constructor(type,opts){this.type=type;this.detail=opts.detail;} },
  fetch:async()=>({ok:true,json:async()=>({configured:true,supabase:{
    url:"https://example.supabase.co",publishableKey:"test-publishable"}})}),
  mockClient
};
vm.runInNewContext(js,context,{filename:"auth.js"});
(async()=>{
  for(let i=0;i<20;i++) await Promise.resolve();
  assert.equal(elements.ddAccountName.textContent,"Original A");
  assert.equal(elements.ddAccountEmail.textContent,"a@example.com");
  assert.equal(elements.ddDisplayNameForm.hidden,false);

  elements.ddDisplayNameInput.value="  Preferred Name  ";
  elements.ddDisplayNameForm.fire("submit",{preventDefault(){}});
  assert.equal(elements.ddAccountName.textContent,"Preferred Name");
  assert.match(elements.ddAuthButton.textContent,/Preferred/);
  assert.equal(elements.ddAccountEmail.textContent,"a@example.com","Google email never changes");
  assert.equal(memory.get("deadlinedesk-display-name-v1:test-uid-A"),"Preferred Name");

  authCallback("SIGNED_IN",{user:userB});
  assert.equal(elements.ddAccountName.textContent,"Original B","Different account must not inherit name");
  authCallback("SIGNED_IN",{user:userA});
  assert.equal(elements.ddAccountName.textContent,"Preferred Name","Account alias persists");

  elements.ddDisplayNameInput.value="<script>";
  elements.ddDisplayNameForm.fire("submit",{preventDefault(){}});
  assert.equal(elements.ddAccountName.textContent,"Preferred Name","Invalid name must not be applied");
  elements.ddDisplayNameReset.fire("click");
  assert.equal(elements.ddAccountName.textContent,"Original A","Reset restores Google name");

  authCallback("SIGNED_OUT",null);
  assert.equal(elements.ddDisplayNameForm.hidden,true);
  assert.equal(elements.ddAuthButton.textContent,"Sign in");
  console.log("Display name test passed: personalization, account isolation, reset, validation, and sign-out.");
})().catch(error => {console.error(error);process.exitCode=1;});
