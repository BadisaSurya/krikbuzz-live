import test from 'node:test';import assert from 'node:assert';import{spawn}from'node:child_process';
import { score, points, ended, bowl } from '../game.js';
test('extras add runs but not balls',()=>assert.deepEqual(score([{runs:1,legal:false},{runs:4,legal:true}]),{runs:5,wickets:0,legal:1,overs:'0.1',runRate:30}));
test('prediction points',()=>{assert.equal(points('0-5','0-5'),10);assert.equal(points('0-5','6-10'),3);assert.equal(points('0-5','11+'),0)});
test('contract: health, signup, admin-only simulate',async t=>{
 const s=spawn('node',['server.js'],{env:{...process.env,PORT:'3999',DB_PATH:':memory:',LLM_KEY:''}});t.after(()=>s.kill());
 await new Promise(r=>setTimeout(r,800));const u='http://localhost:3999/api/';
 assert.equal((await(await fetch(u+'health')).json()).status,'ok');
 const{token}=await(await fetch(u+'auth/signup',{method:'POST',body:JSON.stringify({email:'a@b.co',password:'secret1',name:'A'})})).json();
 const r=await fetch(u+'matches/demo/simulate',{method:'POST',headers:{authorization:'Bearer '+token}});assert.equal(r.status,403)});
test('six legal deliveries complete one over', () => {
  const balls = Array.from({ length: 6 }, () => ({
    runs: 1,
    legal: true,
    wicket: false
  }));

  assert.equal(score(balls).overs, '1.0');
});

test('wickets are counted correctly', () => {
  const balls = [
    { runs: 1, legal: true, wicket: true },
    { runs: 4, legal: true, wicket: false }
  ];

  assert.equal(score(balls).wickets, 1);
});

test('innings ends after 20 overs', () => {
  const balls = Array.from({ length: 120 }, () => ({
    runs: 1,
    legal: true,
    wicket: false
  }));

  assert.equal(ended(balls, null), true);
});

test('innings ends after 10 wickets', () => {
  const balls = Array.from({ length: 10 }, () => ({
    runs: 0,
    legal: true,
    wicket: true
  }));

  assert.equal(ended(balls, null), true);
});

test('chase ends when target is exceeded', () => {
  const balls = [
    { runs: 11, legal: true, wicket: false }
  ];

  assert.equal(ended(balls, 10), true);
});

test('odd runs rotate strike', () => {
  const ball = bowl([], 1, () => 0.5);

  assert.equal(ball.runs, 1);
  assert.deepEqual(ball.next, [1, 0, 2]);
});

test('wicket brings in the next batter', () => {
  const ball = bowl([], 1, () => 0.99);

  assert.equal(ball.wicket, true);
  assert.deepEqual(ball.next, [2, 1, 3]);
});

test('strike rotates after a completed over', () => {
  const balls = Array.from({ length: 5 }, () => ({
    runs: 0,
    legal: true,
    wicket: false
  }));

  const values = [0.5, 0];

  const ball = bowl(balls, 1, () => values.shift() ?? 0);

  assert.equal(ball.ball, 6);
  assert.deepEqual(ball.next, [1, 0, 2]);
});
test('prediction API accepts valid predictions and rejects duplicates', async t => {
  const s = spawn('node', ['server.js'], {
    env: {
      ...process.env,
      PORT: '4000',
      DB_PATH: ':memory:',
      BALL_MS: '60000',
      LLM_KEY: ''
    }
  });

  t.after(() => s.kill());

  const base = 'http://localhost:4000/api/';

  let ready = false;

  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch(base + 'health');
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {}

    await new Promise(r => setTimeout(r, 200));
  }

  assert.equal(ready, true, 'Server should start');

  const signup = await fetch(base + 'auth/signup', {
    method: 'POST',
    body: JSON.stringify({
      email: 'prediction@test.com',
      password: 'secret123',
      name: 'Prediction Tester'
    })
  });

  const { token } = await signup.json();
  assert.equal(signup.status, 200);

  const submit = () => fetch(base + 'matches/demo/predictions', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token },
    body: JSON.stringify({
      innings: 1,
      over: 1,
      bucket: '0-5'
    })
  });

  const first = await submit();
  assert.equal(first.status, 200);

  const duplicate = await submit();
  assert.equal(duplicate.status, 409);
});
test('prediction API locks started overs and allows upcoming overs', async t => {
  const s = spawn('node', ['server.js'], {
    env: {
      ...process.env,
      PORT: '4001',
      DB_PATH: ':memory:',
      BALL_MS: '60000',
      LLM_KEY: '',
      ADMIN_EMAIL: 'admin@test.com',
      ADMIN_PASSWORD: 'admin123'
    }
  });

  t.after(() => s.kill());

  const base = 'http://localhost:4001/api/';

  let ready = false;

  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch(base + 'health');
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {}

    await new Promise(r => setTimeout(r, 200));
  }

  assert.equal(ready, true, 'Server should start');

  const login = await fetch(base + 'auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'admin@test.com',
      password: 'admin123'
    })
  });

  const { token: adminToken } = await login.json();
  assert.equal(login.status, 200);

  const simulation = await fetch(base + 'matches/demo/simulate', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + adminToken }
  });

  assert.equal(simulation.status, 200);

  const signup = await fetch(base + 'auth/signup', {
    method: 'POST',
    body: JSON.stringify({
      email: 'locking@test.com',
      password: 'secret123',
      name: 'Locking Tester'
    })
  });

  const { token } = await signup.json();
  assert.equal(signup.status, 200);

  const predict = (over) => fetch(base + 'matches/demo/predictions', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token },
    body: JSON.stringify({
      innings: 1,
      over,
      bucket: '0-5'
    })
  });

  const locked = await predict(1);
  assert.equal(locked.status, 409);

  const upcoming = await predict(2);
  assert.equal(upcoming.status, 200);
});
test('prediction scoring awards points after an over completes', async t => {
  const s = spawn('node', ['server.js'], {
    env: {
      ...process.env,
      PORT: '4002',
      DB_PATH: ':memory:',
      BALL_MS: '60000',
      LLM_KEY: '',
      ADMIN_EMAIL: 'scoreadmin@test.com',
      ADMIN_PASSWORD: 'admin123'
    }
  });

  t.after(() => s.kill());

  const base = 'http://localhost:4002/api/';
  let ready = false;

  for (let i = 0; i < 30; i++) {
    try {
      if ((await fetch(base + 'health')).ok) {
        ready = true;
        break;
      }
    } catch {}

    await new Promise(r => setTimeout(r, 200));
  }

  assert.equal(ready, true);

  const login = await fetch(base + 'auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'scoreadmin@test.com',
      password: 'admin123'
    })
  });

  const { token: adminToken } = await login.json();
  assert.equal(login.status, 200);

  const buckets = ['0-5', '6-10', '11+'];
  const users = [];

  for (let i = 0; i < buckets.length; i++) {
    const signup = await fetch(base + 'auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        email: `score${i}@test.com`,
        password: 'secret123',
        name: `Score Tester ${i}`
      })
    });

    const { token } = await signup.json();
    assert.equal(signup.status, 200);

    users.push(`Score Tester ${i}`);

    const prediction = await fetch(
      base + 'matches/demo/predictions',
      {
        method: 'POST',
        headers: { authorization: 'Bearer ' + token },
        body: JSON.stringify({
          innings: 1,
          over: 1,
          bucket: buckets[i]
        })
      }
    );

    assert.equal(prediction.status, 200);
  }

  let completed = false;
  let balls = [];

  for (let i = 0; i < 30; i++) {
    const simulation = await fetch(
      base + 'matches/demo/simulate',
      {
        method: 'POST',
        headers: { authorization: 'Bearer ' + adminToken }
      }
    );

    assert.equal(simulation.status, 200);

    const response = await fetch(base + 'matches/demo/balls');
    const data = await response.json();

    balls = data.balls.filter(
      b => b.game === 1 && b.innings === 1 && b.over === 1
    );

    const legal = balls.filter(b => b.legal).length;
    const wickets = balls.filter(b => b.wicket).length;

    if (legal >= 6 || wickets >= 10) {
      completed = true;
      break;
    }
  }

  assert.equal(completed, true, 'First over should complete');

  const total = balls.reduce((sum, b) => sum + b.runs, 0);

  const actual = total <= 5 ? '0-5'
    : total <= 10 ? '6-10'
    : '11+';

  const expected = buckets.map(bucket =>
    bucket === actual ? 10
      : Math.abs(buckets.indexOf(bucket) - buckets.indexOf(actual)) === 1
        ? 3 : 0
  );

  const leaderboard = await fetch(base + 'matches/demo/leaderboard');
  const { leaderboard: rows } = await leaderboard.json();

  for (let i = 0; i < users.length; i++) {
    const user = rows.find(row => row.name === users[i]);
    assert.ok(user, `Missing leaderboard entry for ${users[i]}`);
    assert.equal(user.points, expected[i]);
  }
});