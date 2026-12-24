import http from 'node:http';
import {readFileSync} from 'node:fs';
import {randomBytes,scryptSync,timingSafeEqual,createHmac} from 'node:crypto';
import {WebSocketServer} from 'ws';
import {q,run} from './db.js';
import * as G from './game.js';
import {llm,template,abusive,ask} from './ai.js';
const SECRET=process.env.SECRET||randomBytes(32).toString('hex');
const hash=(p,salt=randomBytes(16).toString('hex'))=>salt+':'+scryptSync(p,salt,32).toString('hex');
const check=(p,h)=>timingSafeEqual(Buffer.from(hash(p,h.split(':')[0])),Buffer.from(h));
const mac=s=>createHmac('sha256',SECRET).update(s).digest('base64url');
const session=u=>{const p=`${u.id}.${Date.now()+864e5*7}`;return{token:`${p}.${mac(p)}`,user:{id:u.id,email:u.email,name:u.name,role:u.role}}};
const auth=req=>{const[id,exp,sig]=(req.headers.authorization||'').replace('Bearer ','').split('.');
 return sig===mac(`${id}.${exp}`)&&+exp>Date.now()?q('SELECT * FROM users WHERE id=?',+id)[0]:null};
const{ADMIN_EMAIL,ADMIN_PASSWORD}=process.env;
if(ADMIN_EMAIL&&ADMIN_PASSWORD)run('INSERT OR IGNORE INTO users(email,name,pass,role) VALUES(?,?,?,?)',ADMIN_EMAIL.toLowerCase(),'Admin',hash(ADMIN_PASSWORD),'admin');

const row=r=>({...JSON.parse(r.data),type:'ball',seq:r.seq,game:r.game,commentary:r.commentary});
const inn=(g,i)=>q('SELECT * FROM balls WHERE game=? AND innings=? ORDER BY seq',g,i).map(row);
const target=(g,i)=>i===2?G.score(inn(g,1)).runs:null;
function state(){const r=q('SELECT * FROM balls ORDER BY seq DESC LIMIT 1')[0];
 const game=r?.game??1,innings=r?.innings??1,balls=inn(game,innings);
 return{game,innings,balls,over:r?.over??0,ended:G.ended(balls,target(game,innings))}}
const view=s=>({type:'state',game:s.game,innings:s.innings,team:G.TEAMS[s.innings-1][0],target:target(s.game,s.innings),...G.score(s.balls),
 predict:s.ended?{innings:s.innings%2+1,over:1}:s.over<20?{innings:s.innings,over:s.over+1}:null});
const clients=new Set();
const send=m=>{const s=JSON.stringify(m);for(const c of clients)if(c.readyState===1)c.send(s)};
function tick(){
 let s=state(),{game,innings,balls}=s;
 if(s.ended){if(innings===2)game++;innings=innings%2+1;balls=[]}
 const b=G.bowl(balls,innings);
 const{lastInsertRowid}=run('INSERT INTO balls(game,innings,over,data,commentary) VALUES(?,?,?,?,?)',game,innings,b.over,JSON.stringify(b),template(b));
 const seq=Number(lastInsertRowid);
 send({...b,type:'ball',seq,game,commentary:template(b)});
 const now=state();
 if(now.ended||(b.legal&&b.ball===6)){
  const actual=G.bucket(now.balls.filter(x=>x.over===b.over).reduce((n,x)=>n+x.runs,0));
  for(const p of q('SELECT rowid,bucket FROM preds WHERE game=? AND innings=? AND over=? AND points IS NULL',game,innings,b.over))
   run('UPDATE preds SET points=? WHERE rowid=?',G.points(p.bucket,actual),p.rowid)}
 send(view(now));
 const{next,...facts}=b;
 llm('Write one lively cricket commentary line (max 20 words) using only this ball data. Add no other numbers or facts.',JSON.stringify(facts)).then(t=>{
  if(t){run('UPDATE balls SET commentary=? WHERE seq=?',t,seq);send({type:'commentary',seq,text:t})}});
}
function facts(){const s=state(),bat={},bowl={};
 for(const b of s.balls){const a=bat[b.batter]??={name:b.batter,runs:0,balls:0};a.runs+=b.batterRuns;a.balls+=b.extra==='wide'?0:1;
  const w=bowl[b.bowler]??={name:b.bowler,runs:0,wickets:0};w.runs+=b.runs;w.wickets+=b.wicket?1:0}
 const batters=Object.values(bat).sort((a,b)=>b.runs-a.runs),bowlers=Object.values(bowl).sort((a,b)=>b.wickets-a.wickets||a.runs-b.runs);
 const v=view(s);return{battingTeam:v.team,innings:v.innings,score:G.score(s.balls),target:v.target,topScorer:batters[0],topBowler:bowlers[0],batters,bowlers}}

const limits=new Map();
const err=(code,error)=>{throw{code,error}};
async function api(req,url,body){
 const p=url.pathname,m=req.method;
 if(p==='/api/health')return{status:'ok'};
 if(m==='POST'&&p==='/api/auth/signup'){
  const{email,password,name}=body;
  if(![email,password,name].every(x=>typeof x==='string'&&x.trim())||!email.includes('@')||password.length<6)err(400,'Enter a name, a valid email and a password of 6+ characters');
  try{run('INSERT INTO users(email,name,pass,role) VALUES(?,?,?,?)',email.toLowerCase(),name.slice(0,30),hash(password),'fan')}catch{err(409,'That email is already registered')}
  return session(q('SELECT * FROM users WHERE email=?',email.toLowerCase())[0])}
 if(m==='POST'&&p==='/api/auth/login'){
  const u=q('SELECT * FROM users WHERE email=?',String(body.email).toLowerCase())[0];
  if(!u||!check(String(body.password),u.pass))err(401,'Wrong email or password');return session(u)}
 if(p==='/api/matches')return[{id:'demo',teams:G.TEAMS.map(t=>t[0]),status:'live'}];
 const[,id,act]=p.match(/^\/api\/matches\/([^/]+)\/(\w+)$/)||[];
 if(id!=='demo')err(404,'Not found');
 if(m==='GET'&&act==='balls')return{balls:q('SELECT * FROM balls WHERE seq>? ORDER BY seq',+url.searchParams.get('since')||0).map(row)};
 if(m==='GET'&&act==='leaderboard')return{leaderboard:q('SELECT u.id userId,u.name,SUM(p.points) points FROM preds p JOIN users u ON u.id=p.user WHERE p.points IS NOT NULL GROUP BY u.id ORDER BY points DESC LIMIT 20')};
 if(m!=='POST')err(404,'Not found');
 const u=auth(req)||err(401,'Log in first');
 if(act==='simulate'){if(u.role!=='admin')err(403,'Admins only');tick();return view(state())}
 if(act==='predictions'){
  const{innings,over,bucket}=body,s=state();

  if(![1,2].includes(innings)||!Number.isInteger(over)||over<1||over>20||!['0-5','6-10','11+'].includes(bucket))
    err(400,'Invalid prediction');

  const ok=s.ended?innings===s.innings%2+1:innings===s.innings&&over>s.over;

  if(!ok)err(409,'That over is locked');

  const game=s.game+(s.ended&&s.innings===2?1:0);

  try {
    run(
      'INSERT INTO preds VALUES(?,?,?,?,?,NULL)',
      u.id, game, innings, over, bucket
    );
  } catch (e) {
    if (e.message?.includes('UNIQUE constraint failed')) {
      err(409, 'You already predicted that over');
    }

    throw e;
  }

  return{ok:true,innings,over,bucket};
}
 const text=String((act==='chat'?body.text:body.question)??'').trim();
 if(!text||text.length>300)err(400,'Write 1 to 300 characters');
 const key=act+u.id,recent=(limits.get(key)||[]).filter(t=>t>Date.now()-10000);
 if(recent.length>=5)err(429,'Slow down: 5 messages per 10 seconds');
 limits.set(key,[...recent,Date.now()]);
 if(act==='ask')return{answer:await ask(text,facts())};
 if(act==='chat'){
  if(await abusive(text))err(422,'Message blocked as abusive');
  const msg={type:'chat',name:u.name,text,at:Date.now()};
  run('INSERT INTO chat(user,name,text,at) VALUES(?,?,?,?)',u.id,u.name,text,msg.at);send(msg);return msg}
 err(404,'Not found')}

const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://x');
 const out=(code,data,type='application/json')=>{res.writeHead(code,{'content-type':type});res.end(data)};
 if(url.pathname==='/')return out(200,readFileSync(new URL('./public/index.html',import.meta.url)),'text/html; charset=utf-8');
 try{let raw='';for await(const c of req){raw+=c;if(raw.length>1e4)err(413,'Too large')}
  let body;try{body=JSON.parse(raw||'{}')||{}}catch{err(400,'Bad JSON')}
  out(200,JSON.stringify(await api(req,url,body)))}
 catch(e){if(!e.code||typeof e.code!=='number')console.error(e);out(typeof e.code==='number'?e.code:500,JSON.stringify({error:e.error||'Server error'}))}});
const wss=new WebSocketServer({noServer:true});
server.on('upgrade',(req,sock,head)=>{const url=new URL(req.url,'http://x');
 if(url.pathname!=='/ws'||url.searchParams.get('matchId')!=='demo')return sock.destroy();
 wss.handleUpgrade(req,sock,head,ws=>{
  const since=url.searchParams.get('since');
  const rows=since===null?q('SELECT * FROM balls ORDER BY seq DESC LIMIT 30').reverse():q('SELECT * FROM balls WHERE seq>? ORDER BY seq',+since||0);
  // synchronous replay then subscribe: no ball can slip in between
  for(const r of rows)ws.send(JSON.stringify(row(r)));
  for(const c of q('SELECT name,text,at FROM chat ORDER BY id DESC LIMIT 30').reverse())ws.send(JSON.stringify({type:'chat',...c}));
  ws.send(JSON.stringify(view(state())));clients.add(ws);
  ws.on('close',()=>clients.delete(ws));ws.on('error',()=>ws.terminate())})});
server.listen(process.env.PORT||3000);
setInterval(tick,+process.env.BALL_MS||2500);
