"use strict";
// Real HTTP integration test with a fake local Ollama server. No API keys or internet.
const http = require('node:http');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const serverRoot = __dirname;

async function listen(server, port=0) {
  await new Promise((resolve,reject)=>server.listen(port,'127.0.0.1').once('listening',resolve).once('error',reject));
  return server.address().port;
}
async function freePort() {
  const server = http.createServer();
  const port = await listen(server);
  await new Promise(resolve=>server.close(resolve));
  return port;
}
async function run() {
  let hits = 0, submitted = null;
  const fakeOllama = http.createServer(async (req,res) => {
    if (req.url === '/api/tags') {
      res.writeHead(200,{'content-type':'application/json'});
      return res.end(JSON.stringify({models:[{name:'llama3.2:3b'}]}));
    }
    if (req.url === '/api/chat') {
      hits++;
      const chunks=[];
      for await (const part of req) chunks.push(part);
      submitted = JSON.parse(Buffer.concat(chunks).toString());
      res.writeHead(200,{'content-type':'application/x-ndjson'});
      res.write(JSON.stringify({message:{role:'assistant',content:'Binary search '},done:false})+'\n');
      await delay(20);
      res.write(JSON.stringify({message:{role:'assistant',content:'checks the middle element.'},done:false})+'\n');
      await delay(20);
      res.end(JSON.stringify({done:true})+'\n');
      return;
    }
    res.writeHead(404);res.end();
  });
  const ollamaPort=await listen(fakeOllama);
  const appPort=await freePort();
  const app=spawn(process.execPath,['server.js'],{cwd:serverRoot,env:{...process.env,PORT:String(appPort),HOST:'127.0.0.1',OLLAMA_BASE_URL:'http://127.0.0.1:'+ollamaPort,OLLAMA_MODEL:'llama3.2:3b',OPENAI_API_KEY:'',AI_GATEWAY_API_KEY:'',VERCEL_OIDC_TOKEN:''},stdio:['ignore','pipe','pipe']});
  let output='';
  app.stderr.on('data',x=>output+=x.toString());
  try {
    const host='http://127.0.0.1:'+appPort;
    let status;
    for (let i=0;i<45;i++) {
      try {const r=await fetch(host+'/api/desk-pilot');if(r.ok){status=await r.json();break;}}catch{}
      await delay(70);
    }
    assert.ok(status,'app server never came online: '+output);
    assert.equal(status.configured,true,'Ollama should be detected without API key');
    assert.equal(status.provider,'Ollama Local');
    assert.equal(status.model,'llama3.2:3b');
    assert.equal(status.ollamaReachable,true);
    const response=await fetch(host+'/api/desk-pilot',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mode:'study',messages:[{role:'user',content:'Explain binary search'},{role:'assistant',content:'Sure!'},{role:'user',content:'Explain it more simply'}]})});
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-type'),/text\/event-stream/);
    const result=await response.text();
    assert.match(result,/Binary search/);
    assert.match(result,/checks the middle element/);
    assert.match(result,/"type":"done"/);
    assert.equal(hits,1);
    assert.equal(submitted.model,'llama3.2:3b');
    assert.equal(submitted.messages[0].role,'system');
    assert.equal(submitted.messages[1].content,'Explain binary search');
    assert.equal(submitted.messages[3].content,'Explain it more simply');
    assert.equal(submitted.stream,true);
    assert.equal(submitted.options.num_predict,900);
    const page=await fetch(host+'/');assert.equal(page.status,200);
    assert.match(await page.text(),/DeskPilot AI/);
    const js=await fetch(host+'/deskpilot.js');assert.equal(js.status,200);
    const forbidden=await fetch(host+'/.env.local');assert.equal(forbidden.status,404);
    console.log('PASS: model auto-detection, streaming Ollama /api/chat, follow-up history, protected files, and UI assets');
  } finally {
    app.kill('SIGTERM');
    await new Promise(r=>fakeOllama.close(r));
  }
}
run().catch(error=>{console.error(error);process.exitCode=1});
