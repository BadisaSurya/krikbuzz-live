# Krikbuzz Live
Needs Node 22.13+. `npm install && npm start`, open http://localhost:3000. Tests: `npm test`.

Env: `SECRET` (keeps logins valid across restarts), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DB_PATH` (put on a persistent disk),
`ANTHROPIC_API_KEY` (uses Claude; `LLM_MODEL` defaults to `claude-haiku-5-5`) or `LLM_KEY`+`LLM_MODEL`, `LLM_URL` (any OpenAI-compatible endpoint; default Groq), `BALL_MS` (max 3000), `PORT`.

Deploy: any host that runs one long-lived Node process with WebSockets and a disk (Render, Railway, Fly.io). Run one instance.

Design: one process; SQLite stores users, balls, predictions, chat. Replay is sent synchronously before subscribing, so no ball is lost or reordered.
Without `LLM_KEY`: template commentary, word-list moderation, and only basic questions answered.

Not built: Redis scale-out, innings summary, push, offline PWA, voice.
