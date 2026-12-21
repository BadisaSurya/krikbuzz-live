export const TEAMS=[['Hyderabad Hawks',['Arjun','Vikram','Sameer','Rahul','Irfan','Kiran','Dev','Manoj','Faiz','Nikhil','Ravi']],
['Mumbai Mariners',['Rohan','Aditya','Karan','Yash','Imran','Suresh','Ajay','Tarun','Harsh','Pranav','Anil']]];
export const score=balls=>{let runs=0,wickets=0,legal=0;for(const b of balls){runs+=b.runs;wickets+=b.wicket?1:0;legal+=b.legal?1:0}
 return{runs,wickets,legal,overs:`${Math.floor(legal/6)}.${legal%6}`,runRate:legal?+(runs*6/legal).toFixed(2):0}};
export const ended=(balls,target)=>{const s=score(balls);return s.legal>=120||s.wickets>=10||(target!=null&&s.runs>target)};
export const bucket=r=>r<=5?'0-5':r<=10?'6-10':'11+';
const B=['0-5','6-10','11+'];
export const points=(p,actual)=>p===actual?10:Math.abs(B.indexOf(p)-B.indexOf(actual))===1?3:0;
export function bowl(balls,innings,rnd=Math.random){
 const s=score(balls),bat=TEAMS[innings-1][1],field=TEAMS[2-innings][1];
 let [st,non,nx]=balls.at(-1)?.next??[0,1,2];
 const r=rnd(),extra=r<.03?'wide':r<.045?'no ball':null,wicket=!extra&&r>.95;
 const off=extra||wicket?0:[0,0,0,1,1,1,1,2,2,3,4,4,6][Math.floor(rnd()*13)];
 const b={innings,over:Math.floor(s.legal/6)+1,ball:s.legal%6+1,batter:bat[st],bowler:field[10-Math.floor(s.legal/6)%5],
  batterRuns:off,runs:extra?1:off,extra,legal:!extra,wicket};
 if(wicket){st=Math.min(nx,10);nx++}
 if(off%2)[st,non]=[non,st];
 if(b.legal&&b.ball===6)[st,non]=[non,st];
 b.next=[st,non,nx];return b}
