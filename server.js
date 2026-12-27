
import http from 'node:http';
import { readFileSync } from 'node:fs';
import {
  randomBytes, scryptSync, timingSafeEqual, createHmac
} from 'node:crypto';
import { WebSocketServer } from 'ws';
import { q, run, usePostgres } from './db.js';
import * as G from './game.js';
import { llm, template, abusive, ask } from './ai.js';

const SECRET = process.env.SECRET || randomBytes(32).toString('hex');

const hash = (p, salt = randomBytes(16).toString('hex')) =>
  salt + ':' + scryptSync(p, salt, 32).toString('hex');

const check = (p, h) => {
  if (!h || typeof h !== 'string') return false;
  const [salt, expected] = h.split(':');
  if (!salt || !expected) return false;
  const actual = scryptSync(p, salt, 32);
  const stored = Buffer.from(expected, 'hex');
  return actual.length === stored.length && timingSafeEqual(actual, stored);
};

const mac = s => createHmac('sha256', SECRET)
  .update(s).digest('base64url');

const session = u => {
  const p = `${u.id}.${Date.now() + 864e5 * 7}`;
  return {
    token: `${p}.${mac(p)}`,
    user: { id: u.id, email: u.email, name: u.name, role: u.role }
  };
};

const auth = async req => {
  const [id, exp, sig] = (req.headers.authorization || '')
    .replace('Bearer ', '').split('.');

  if (!id || !exp || !sig || sig !== mac(`${id}.${exp}`) || +exp <= Date.now()) {
    return null;
  }

  return (await q('SELECT * FROM users WHERE id=?', id))[0] || null;
};

const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;

if (ADMIN_EMAIL && ADMIN_PASSWORD) {
  if (usePostgres) {
    await run(
      `INSERT INTO users(email,name,pass,role)
       VALUES(?,?,?,?) ON CONFLICT(email) DO NOTHING`,
      ADMIN_EMAIL.toLowerCase(), 'Admin', hash(ADMIN_PASSWORD), 'admin'
    );
  } else {
    await run(
      'INSERT OR IGNORE INTO users(email,name,pass,role) VALUES(?,?,?,?)',
      ADMIN_EMAIL.toLowerCase(), 'Admin', hash(ADMIN_PASSWORD), 'admin'
    );
  }
}

const row = r => ({
  ...JSON.parse(r.data),
  type: 'ball',
  seq: Number(r.seq),
  game: r.game,
  commentary: r.commentary
});

const inn = async (g, i) =>
  (await q(
    'SELECT * FROM balls WHERE game=? AND innings=? ORDER BY seq',
    g, i
  )).map(row);

const target = async (g, i) => {
  if (i !== 2) return null;
  return G.score(await inn(g, 1)).runs;
};

async function state() {
  const r = (await q(
    'SELECT * FROM balls ORDER BY seq DESC LIMIT 1'
  ))[0];

  const game = r?.game ?? 1;
  const innings = r?.innings ?? 1;
  const balls = await inn(game, innings);

  return {
    game,
    innings,
    balls,
    over: r?.over ?? 0,
    ended: G.ended(balls, await target(game, innings))
  };
}

const view = async s => ({
  type: 'state',
  game: s.game,
  innings: s.innings,
  team: G.TEAMS[s.innings - 1][0],
  target: await target(s.game, s.innings),
  ...G.score(s.balls),
  predict: s.ended
    ? { innings: s.innings % 2 + 1, over: 1 }
    : s.over < 20
      ? { innings: s.innings, over: s.over + 1 }
      : null
});

const clients = new Set();

const send = message => {
  const data = JSON.stringify(message);

  for (const c of clients) {
    if (c.readyState !== 1) continue;

    if (c.replaying) {
      c.pending.push(data);
    } else {
      c.send(data);
    }
  }
};

let ticking = false;

async function tick() {
  if (ticking) return;
  ticking = true;

  try {
    let s = await state();
    let { game, innings, balls } = s;

    if (s.ended) {
      if (innings === 2) game++;
      innings = innings % 2 + 1;
      balls = [];
    }

    const b = G.bowl(balls, innings);
    const commentary = template(b);

    let seq;

    if (usePostgres) {
      const result = await run(
        `INSERT INTO balls(game,innings,over,data,commentary)
         VALUES(?,?,?,?,?) RETURNING seq`,
        game, innings, b.over, JSON.stringify(b), commentary
      );
      seq = Number(result.rows[0].seq);
    } else {
      const result = await run(
        'INSERT INTO balls(game,innings,over,data,commentary) VALUES(?,?,?,?,?)',
        game, innings, b.over, JSON.stringify(b), commentary
      );
      seq = Number(result.lastInsertRowid);
    }

    send({
      ...b,
      type: 'ball',
      seq,
      game,
      commentary
    });

    const now = await state();

    if (now.ended || (b.legal && b.ball === 6)) {
      const actual = G.bucket(
        now.balls
          .filter(x => x.over === b.over)
          .reduce((n, x) => n + x.runs, 0)
      );

      const predictions = usePostgres
        ? await q(
            `SELECT id,bucket FROM preds
             WHERE game=? AND innings=? AND over=? AND points IS NULL`,
            game, innings, b.over
          )
        : await q(
            `SELECT rowid AS id,bucket FROM preds
             WHERE game=? AND innings=? AND over=? AND points IS NULL`,
            game, innings, b.over
          );

      for (const p of predictions) {
        const updateSQL = usePostgres
          ? 'UPDATE preds SET points=? WHERE id=?'
          : 'UPDATE preds SET points=? WHERE rowid=?';

        await run(updateSQL, G.points(p.bucket, actual), p.id);
      }
    }

    send(await view(now));

    const { next, ...ballFacts } = b;

    llm(
      'Write one lively cricket commentary line (max 20 words) using only this ball data. Add no other numbers or facts.',
      JSON.stringify(ballFacts)
    ).then(async text => {
      if (!text) return;

      await run(
        'UPDATE balls SET commentary=? WHERE seq=?',
        text, seq
      );

      send({ type: 'commentary', seq, text });
    }).catch(error => {
      console.error('Commentary update failed:', error.message);
    });

  } catch (error) {
    console.error('Match tick failed:', error.message);
  } finally {
    ticking = false;
  }
}

async function facts() {
  const s = await state();
  const bat = {};
  const bowl = {};

  for (const b of s.balls) {
    const a = bat[b.batter] ??= {
      name: b.batter, runs: 0, balls: 0
    };

    a.runs += b.batterRuns;
    a.balls += b.extra === 'wide' ? 0 : 1;

    const w = bowl[b.bowler] ??= {
      name: b.bowler, runs: 0, wickets: 0
    };

    w.runs += b.runs;
    w.wickets += b.wicket ? 1 : 0;
  }

  const batters = Object.values(bat)
    .sort((a, b) => b.runs - a.runs);

  const bowlers = Object.values(bowl)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);

  const v = await view(s);

  return {
    battingTeam: v.team,
    innings: v.innings,
    score: G.score(s.balls),
    target: v.target,
    topScorer: batters[0],
    topBowler: bowlers[0],
    batters,
    bowlers
  };
}

const limits = new Map();
const err = (code, error) => {
  throw { code, error };
};

async function api(req, url, body) {
  const p = url.pathname;
  const m = req.method;

  if (p === '/api/health') return { status: 'ok' };

  if (m === 'POST' && p === '/api/auth/signup') {
    const { email, password, name } = body;

    if (
      ![email, password, name].every(
        x => typeof x === 'string' && x.trim()
      ) ||
      !email.includes('@') ||
      password.length < 6
    ) {
      err(400, 'Enter a name, a valid email and a password of 6+ characters');
    }

    try {
      await run(
        'INSERT INTO users(email,name,pass,role) VALUES(?,?,?,?)',
        email.toLowerCase(),
        name.slice(0, 30),
        hash(password),
        'fan'
      );
    } catch (e) {
      if (
        e.code === '23505' ||
        e.message?.includes('UNIQUE constraint failed')
      ) {
        err(409, 'That email is already registered');
      }
      throw e;
    }

    const user = (await q(
      'SELECT * FROM users WHERE email=?',
      email.toLowerCase()
    ))[0];

    return session(user);
  }

  if (m === 'POST' && p === '/api/auth/login') {
    const u = (await q(
      'SELECT * FROM users WHERE email=?',
      String(body.email || '').toLowerCase()
    ))[0];

    if (!u || !check(String(body.password || ''), u.pass)) {
      err(401, 'Wrong email or password');
    }

    return session(u);
  }

  if (p === '/api/matches') {
    return [{
      id: 'demo',
      teams: G.TEAMS.map(t => t[0]),
      status: 'live'
    }];
  }

  const [, id, act] =
    p.match(/^\/api\/matches\/([^/]+)\/(\w+)$/) || [];

  if (id !== 'demo') err(404, 'Not found');

  if (m === 'GET' && act === 'balls') {
    const since = Number(url.searchParams.get('since')) || 0;

    return {
      balls: (await q(
        'SELECT * FROM balls WHERE seq>? ORDER BY seq',
        since
      )).map(row)
    };
  }

  if (m === 'GET' && act === 'leaderboard') {
    return {
      leaderboard: await q(
        `SELECT u.id userId,u.name,SUM(p.points) points
         FROM preds p JOIN users u ON u.id=p."user"
         WHERE p.points IS NOT NULL
         GROUP BY u.id ORDER BY points DESC LIMIT 20`
      )
    };
  }

  if (m !== 'POST') err(404, 'Not found');

  const u = await auth(req);
  if (!u) err(401, 'Log in first');

  if (act === 'simulate') {
    if (u.role !== 'admin') err(403, 'Admins only');
    await tick();
    return view(await state());
  }

  if (act === 'predictions') {
    const { innings, over, bucket } = body;
    const s = await state();

    if (
      ![1, 2].includes(innings) ||
      !Number.isInteger(over) ||
      over < 1 ||
      over > 20 ||
      !['0-5', '6-10', '11+'].includes(bucket)
    ) {
      err(400, 'Invalid prediction');
    }

    const ok = s.ended
      ? innings === s.innings % 2 + 1
      : innings === s.innings && over > s.over;

    if (!ok) err(409, 'That over is locked');

    const game = s.game + (s.ended && s.innings === 2 ? 1 : 0);

    let result;

    if (usePostgres) {
      result = await run(
        `INSERT INTO preds("user",game,innings,over,bucket,points)
         VALUES(?,?,?,?,?,NULL)
         ON CONFLICT("user",game,innings,over) DO NOTHING`,
        u.id, game, innings, over, bucket
      );
    } else {
      result = await run(
        `INSERT INTO preds(user,game,innings,over,bucket,points)
         VALUES(?,?,?,?,?,NULL)
         ON CONFLICT(user,game,innings,over) DO NOTHING`,
        u.id, game, innings, over, bucket
      );
    }

    if (result.changes === 0 || result.rowCount === 0) {
      err(409, 'You already predicted that over');
    }

    return { ok: true, innings, over, bucket };
  }

  const text = String(
    (act === 'chat' ? body.text : body.question) ?? ''
  ).trim();

  if (!text || text.length > 300) {
    err(400, 'Write 1 to 300 characters');
  }

  const key = act + u.id;
  const recent = (limits.get(key) || [])
    .filter(t => t > Date.now() - 10000);

  if (recent.length >= 5) {
    err(429, 'Slow down: 5 messages per 10 seconds');
  }

  limits.set(key, [...recent, Date.now()]);

  if (act === 'ask') {
    return { answer: await ask(text, await facts()) };
  }

  if (act === 'chat') {
    if (await abusive(text)) {
      err(422, 'Message blocked as abusive');
    }

    const msg = {
      type: 'chat',
      name: u.name,
      text,
      at: Date.now()
    };

    await run(
      'INSERT INTO chat("user",name,text,at) VALUES(?,?,?,?)',
      u.id, u.name, text, msg.at
    );

    send(msg);
    return msg;
  }

  err(404, 'Not found');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');

  const out = (code, data, type = 'application/json') => {
    res.writeHead(code, { 'content-type': type });
    res.end(data);
  };

  if (url.pathname === '/') {
    return out(
      200,
      readFileSync(new URL('./public/index.html', import.meta.url)),
      'text/html; charset=utf-8'
    );
  }

  try {
    let raw = '';

    for await (const c of req) {
      raw += c;
      if (raw.length > 1e4) err(413, 'Too large');
    }

    let body;

    try {
      body = JSON.parse(raw || '{}') || {};
    } catch {
      err(400, 'Bad JSON');
    }

    out(200, JSON.stringify(await api(req, url, body)));
  } catch (e) {
    if (!e.code || typeof e.code !== 'number') {
      console.error(e);
    }

    out(
      typeof e.code === 'number' ? e.code : 500,
      JSON.stringify({ error: e.error || 'Server error' })
    );
  }
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, sock, head) => {
  const url = new URL(req.url, 'http://x');

  if (
    url.pathname !== '/ws' ||
    url.searchParams.get('matchId') !== 'demo'
  ) {
    return sock.destroy();
  }

  wss.handleUpgrade(req, sock, head, ws => {
    ws.replaying = true;
    ws.pending = [];
    clients.add(ws);

    const replay = async () => {
      try {
        const since = url.searchParams.get('since');

        const rows = since === null
          ? (await q(
              'SELECT * FROM balls ORDER BY seq DESC LIMIT 30'
            )).reverse()
          : await q(
              'SELECT * FROM balls WHERE seq>? ORDER BY seq',
              Number(since) || 0
            );

        for (const r of rows) {
          ws.send(JSON.stringify(row(r)));
        }

        const chats = (await q(
          'SELECT name,text,at FROM chat ORDER BY id DESC LIMIT 30'
        )).reverse();

        for (const c of chats) {
          ws.send(JSON.stringify({ type: 'chat', ...c }));
        }

        ws.send(JSON.stringify(await view(await state())));

        ws.replaying = false;

        for (const message of ws.pending) {
          if (ws.readyState === 1) ws.send(message);
        }

        ws.pending = [];
      } catch (error) {
        console.error('WebSocket replay failed:', error.message);
        ws.close();
      }
    };

    replay();

    ws.on('close', () => clients.delete(ws));
    ws.on('error', () => {
      clients.delete(ws);
      ws.terminate();
    });
  });
});

server.listen(process.env.PORT || 3000, () => {
  console.log('Krikbuzz Live server started');
});

setInterval(() => {
  tick();
}, Number(process.env.BALL_MS) || 2500);
