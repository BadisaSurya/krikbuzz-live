# 🏏 Krikbuzz Live

**A Real-Time Cricket Simulation and Fan Engagement Platform**

Krikbuzz Live is a full-stack cricket web application that brings cricket fans closer to the game through live match simulation, ball-by-ball score updates, predictions, leaderboards and interactive fan chat.

🌐 **Live Demo:** https://krikbuzz-live-b2kh.onrender.com  
💻 **GitHub Repository:** https://github.com/BadisaSurya/krikbuzz-live

---

## 🚀 Features

- **Live Cricket Scoreboard:** Real-time ball-by-ball match simulation and score updates.
- **Fan Authentication:** User registration, login and logout.
- **Match Predictions:** Predict the runs scored in the next over.
- **Leaderboard:** Track and compare fan prediction points.
- **Fan Chat:** Interactive chat for cricket fans.
- **Ask the Match:** Ask questions about the ongoing match.
- **AI Commentary:** AI-powered match commentary with fallback commentary when the AI service is unavailable.
- **Admin Dashboard:** Manage and simulate cricket matches.
- **Persistent Database:** Store users, scores, predictions and chat messages using Neon PostgreSQL.

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| JavaScript (Node.js) | Backend development |
| HTML, CSS, JavaScript | Frontend development |
| WebSockets (`ws`) | Real-time communication |
| PostgreSQL | Database |
| Neon | Cloud PostgreSQL hosting |
| Render | Application deployment |
| Cloudflare Workers AI | AI-generated commentary |

## 🏗️ Project Architecture

```text
Krikbuzz Live
│
├── public/
│   └── index.html
│
├── test/
│   └── app.test.js
│
├── ai.js
├── db.js
├── game.js
├── server.js
├── package.json
└── README.md
```

## ⚙️ Installation and Setup

### 1. Clone the repository

```bash
git clone https://github.com/BadisaSurya/krikbuzz-live.git
```

### 2. Navigate to the project directory

```bash
cd krikbuzz-live
```

### 3. Install dependencies

```bash
npm install
```

### 4. Configure environment variables

Create your environment variables in a `.env` file or configure them through your deployment platform.

| Variable | Description |
|---|---|
| `PORT` | Server port |
| `SECRET` | Application authentication secret |
| `ADMIN_EMAIL` | Admin login email |
| `ADMIN_PASSWORD` | Admin login password |
| `DATABASE_URL` | Neon PostgreSQL connection string |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID |
| `CLOUDFLARE_API_TOKEN` | Cloudflare API token |

Keep all credentials private. Never commit secrets or `.env` files to GitHub.

### 5. Start the application

```bash
npm start
```

The application will start on the configured port.

## 🧪 Run Tests

Run the automated test suite:

```bash
npm test
```

## ☁️ Deployment

Krikbuzz Live is deployed using **Render**.

Deployment configuration:

- Runtime: Node.js
- Build Command: `npm install`
- Start Command: `npm start`
- Database: Neon PostgreSQL
- Communication: WebSockets

Environment variables and database credentials should be configured securely in Render.

## 🗄️ Database

The application uses Neon PostgreSQL to persist application data.

Database tables:

- `users` – Fan account information.
- `balls` – Ball-by-ball match records.
- `preds` – Fan predictions and scoring.
- `chat` – Fan chat messages.

## 🎯 Project Objective

The main objective of Krikbuzz Live is to develop an interactive cricket platform that combines real-time web technologies, backend development, database integration and fan engagement features in a single application.

## 🔮 Future Enhancements

- Integration with real-time cricket data APIs.
- Improved AI-powered match analysis.
- Advanced player and team statistics.
- Mobile-responsive enhancements.
- Additional prediction formats and tournaments.

## 👨‍💻 Developer

**Badisa Surya Prakash**

Project: Krikbuzz Live v1.0

---

⭐ If you like this project, consider giving the repository a star!

**Note:** This version uses simulated cricket match data. It is not currently connected to an official live cricket data provider.