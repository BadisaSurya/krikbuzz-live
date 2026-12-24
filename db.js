import {DatabaseSync} from 'node:sqlite';
export const db=new DatabaseSync(process.env.DB_PATH||'krikbuzz.db');
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,name TEXT,pass TEXT,role TEXT);
CREATE TABLE IF NOT EXISTS balls(seq INTEGER PRIMARY KEY AUTOINCREMENT,game INT,innings INT,over INT,data TEXT,commentary TEXT);
CREATE TABLE IF NOT EXISTS preds(user INT,game INT,innings INT,over INT,bucket TEXT,points INT,UNIQUE(user,game,innings,over));
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,user INT,name TEXT,text TEXT,at INT);`);
export const q=(s,...a)=>db.prepare(s).all(...a);
export const run=(s,...a)=>db.prepare(s).run(...a);
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_balls_game_innings_seq
  ON balls(game, innings, seq);

  CREATE INDEX IF NOT EXISTS idx_preds_game_innings_over_points
  ON preds(game, innings, over, points);

  CREATE INDEX IF NOT EXISTS idx_preds_user_points
  ON preds(user, points);
`);