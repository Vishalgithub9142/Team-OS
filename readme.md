# AI Operating System for Teams 🧠⚙️

An AI-assisted collaborative workspace for managing users, teams, projects, tasks, approvals, and code activity. Deployment steps for Vercel (client), Render (server), and MongoDB Atlas are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). For the current implementation status, architecture, verification instructions, and remaining work, see [docs/PROJECT_HANDOFF.md](docs/PROJECT_HANDOFF.md). For a complete project explanation suitable for a report or presentation, see [docs/PROJECT_EXPLANATION.md](docs/PROJECT_EXPLANATION.md).

## 🚀 The Vision

Modern teams lose hours syncing context across chats, docs, and task boards. The project brings that information together and uses Large Language Models (LLMs) and vector search to identify blockers and keep teams aligned. Core AI planning, project memory retrieval, PR review, and mentor features are implemented; the broader capabilities below remain future work.

## 🧭 Product Direction

The product direction includes meeting intelligence, richer project health reporting, blocker detection, presence indicators, larger-scale semantic search, and enterprise audit features. Some core versions of planning, project memory, chat, approvals, and analytics are already implemented; see the handoff document for scope and known limitations.

### 1. AI-Driven Project Planning
* **Brief-to-Plan Decomposition:** Upload a raw product brief (PDF/Markdown), and the AI will automatically break it down into epics, actionable tasks, and assign dependencies.
* **Meeting Intelligence:** Transcribes meeting notes and automatically extracts decisions and action items, linking them directly to project boards.

### 2. Active Risk Management
* **Blocker Detection:** The AI continuously reads chats, pull requests, and task comments to detect blockers, downstream delays, and duplicate work.
* **Health Summaries:** Automated weekly project health reports generated based on real-time team activity.

### 3. Smart Collaboration Hub
* **Real-time Sync:** Socket.IO delivers project-scoped live chat with typing indicators. Presence and read receipts remain future work.
* **Workspace RAG (Semantic Search):** Project memory supports embedding-based retrieval when an OpenAI key is configured; broad workspace indexing is future work.

### 4. Enterprise-Grade Security & Auditing
* **Agent Approval Boundaries:** The AI can draft task updates and reassignments, but a human must explicitly click "Approve" before changes are executed.
* **Strict Audit Trail:** Key human and AI actions are recorded in the workspace activity feed for accountability.
* **Multi-Tenant Architecture:** Total data isolation between different workspaces.

## 🛠️ Current Technology Stack

**Frontend:**
* React 19 with JavaScript
* Vite
* CSS and Socket.IO client
* Lucide React icons

**Backend:**
* Node.js, Express 5, and Socket.IO
* Mongoose for MongoDB access
* Helmet and CORS middleware
* dotenv for environment configuration

**Database:**
* MongoDB

## 📊 Future Performance Goals

These are aspirational targets; the current prototype has not been benchmarked against them:
* **Scale:** Capable of indexing and searching 100,000+ workspace objects (tasks, messages, docs).
* **Speed:** Semantic search queries return results in **< 1 second**.
* **Reliability:** Background LLM operations are decoupled via queues to ensure 0 UI freezing.

## 💻 Getting Started

### Prerequisites
* Node.js 20.19+ or 22.12+
* MongoDB instance (local or Atlas)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/Vishalgithub9142/Team-OS.git
   cd Team-OS
   ```

2. **Configure the server:**
   * Copy `server/.env.example` to `server/.env`.
   * Set `MONGODB_URI`, a `SESSION_SECRET` of at least 32 characters, and `CLIENT_URL=http://localhost:5173`.
   * Add provider credentials (`OPENAI_API_KEY`, `GITHUB_TOKEN`, SMTP) only when testing those integrations. Never commit `server/.env`.

3. **Install dependencies and run the server:**
   ```bash
   cd server
   npm install
   npm run dev
   ```

4. **Run the client:** Open a second terminal in the repository root and run:
   ```bash
   cd client
   npm install
   npm run dev
   ```

## ✅ Working Features

Registration and login, workspace membership and invitations, project/task CRUD, dependency tracking, leader approval for generated tasks, skill-based recommendations, project chat, memory search, GitHub sync, and rule-based delivery analysis are implemented to varying completeness. These still need broader failure-mode, permission, and external-provider testing. Run `npm run test:e2e` from `client` for the browser suite and consult the handoff document before contributing.

---
*Built by [Your Name/Handle] - Combining full-stack engineering with applied AI.*
