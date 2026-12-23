export const TEAMS=[['Hyderabad Hawks',['Arjun','Vikram','Sameer','Rahul','Irfan','Kiran','Dev','Manoj','Faiz','Nikhil','Ravi']],
['Mumbai Mariners',['Rohan','Aditya','Karan','Yash','Imran','Suresh','Ajay','Tarun','Harsh','Pranav','Anil']]];
export const score=balls=>{let runs=0,wickets=0,legal=0;for(const b of balls){runs+=b.runs;wickets+=b.wicket?1:0;legal+=b.legal?1:0}
 return{runs,wickets,legal,overs:`${Math.floor(legal/6)}.${legal%6}`,runRate:legal?+(runs*6/legal).toFixed(2):0}};
export const ended=(balls,target)=>{const s=score(balls);return s.legal>=120||s.wickets>=10||(target!=null&&s.runs>target)};
export const bucket=r=>r<=5?'0-5':r<=10?'6-10':'11+';
const B=['0-5','6-10','11+'];
export const points=(p,actual)=>p===actual?10:Math.abs(B.indexOf(p)-B.indexOf(actual))===1?3:0;

export function bowl(balls, innings, rnd = Math.random) {
  const s = score(balls);
  const bat = TEAMS[innings - 1][1];
  const field = TEAMS[2 - innings][1];

  let [st, non, nx] = balls.at(-1)?.next ?? [0, 1, 2];

  const r = rnd();

  const extra = r < 0.03 ? 'wide'
    : r < 0.045 ? 'no ball'
    : null;

  const wicket = !extra && r > 0.95;

  const outcomes = [0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 4, 4, 6];

  const off = extra || wicket
    ? 0
    : outcomes[Math.floor(rnd() * outcomes.length)];

  const legal = extra !== 'wide' && extra !== 'no ball';

  const b = {
    innings,
    over: Math.floor(s.legal / 6) + 1,
    ball: s.legal % 6 + 1,
    batter: bat[st],
    bowler: field[10 - Math.floor(s.legal / 6) % 5],
    batterRuns: off,
    runs: extra ? 1 : off,
    extra,
    legal,
    wicket
  };

  if (wicket) {
    st = Math.min(nx, 10);
    nx++;
  }

  // Rotate strike when the batters complete an odd number of runs.
  if (off % 2 === 1) {
    [st, non] = [non, st];
  }

  // Rotate strike at the end of a completed over.
  if (legal && b.ball === 6) {
    [st, non] = [non, st];
  }

  b.next = [st, non, nx];

  return b;
}
