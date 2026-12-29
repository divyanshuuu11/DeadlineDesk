"use strict";
const assert = require("node:assert/strict");
const handler = require("../api/supabase-config");
const keys=["SUPABASE_URL","SUPABASE_PUBLISHABLE_KEY","SUPABASE_SERVICE_ROLE_KEY"];
const original=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
const invoke=(method="GET")=>{
  const headers={};
  const res={statusCode:200,setHeader(k,v){headers[k.toLowerCase()]=v;},end(body){this.body=JSON.parse(body);}};
  handler({method},res);
  return {status:res.statusCode,body:res.body,headers};
};
try {
  for(const key of keys)delete process.env[key];
  let output=invoke();
  assert.equal(output.status,200);
  assert.deepEqual(output.body,{configured:false});
  assert.equal(output.headers["cache-control"],"no-store");
  assert.equal(invoke("POST").status,405);

  process.env.SUPABASE_URL="https://sample.supabase.co";
  process.env.SUPABASE_PUBLISHABLE_KEY="sb_publishable_abcdefghijkl";
  process.env.SUPABASE_SERVICE_ROLE_KEY="PRIVATE_KEY_MUST_NOT_LEAK";
  output=invoke();
  assert.equal(output.body.configured,true);
  assert.equal(output.body.supabase.url,"https://sample.supabase.co");
  assert.equal(output.body.supabase.publishableKey,process.env.SUPABASE_PUBLISHABLE_KEY);
  assert.equal(JSON.stringify(output.body).includes("PRIVATE_KEY_MUST_NOT_LEAK"),false);

  process.env.SUPABASE_PUBLISHABLE_KEY="sb_secret_abcdefgh";
  assert.deepEqual(invoke().body,{configured:false});
  process.env.SUPABASE_PUBLISHABLE_KEY="sb_publishable_abcdefghijkl";
  process.env.SUPABASE_URL="http://sample.supabase.co";
  assert.deepEqual(invoke().body,{configured:false});
  console.log("Supabase config tests passed.");
} finally {
  for(const key of keys){
    if(original[key]===undefined)delete process.env[key];
    else process.env[key]=original[key];
  }
}
