import test from 'node:test';import assert from 'node:assert';import{spawn}from'node:child_process';
import{score,points}from'../game.js';
test('extras add runs but not balls',()=>assert.deepEqual(score([{runs:1,legal:false},{runs:4,legal:true}]),{runs:5,wickets:0,legal:1,overs:'0.1',runRate:30}));
test('prediction points',()=>{assert.equal(points('0-5','0-5'),10);assert.equal(points('0-5','6-10'),3);assert.equal(points('0-5','11+'),0)});
test('contract: health, signup, admin-only simulate',async t=>{
 const s=spawn('node',['server.js'],{env:{...process.env,PORT:'3999',DB_PATH:':memory:',LLM_KEY:''}});t.after(()=>s.kill());
 await new Promise(r=>setTimeout(r,800));const u='http://localhost:3999/api/';
 assert.equal((await(await fetch(u+'health')).json()).status,'ok');
 const{token}=await(await fetch(u+'auth/signup',{method:'POST',body:JSON.stringify({email:'a@b.co',password:'secret1',name:'A'})})).json();
 const r=await fetch(u+'matches/demo/simulate',{method:'POST',headers:{authorization:'Bearer '+token}});assert.equal(r.status,403)});
