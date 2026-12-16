# TeamOS AI — Detailed Project Explanation

**Project type:** Full-stack web application (minor project)
**Frontend:** React + Vite
**Backend:** Node.js + Express 5 + MongoDB
**Main idea:** A multi-tenant team workspace that combines project management, real-time chat, and AI-assisted planning/analysis in one place.

---

## 1. Abstract

TeamOS AI is a collaborative project-management platform for small teams. A team can create a workspace, invite members, create projects, break work into tasks, assign owners, track dependencies and progress, and chat in real time. On top of the normal project-management workflow, the application adds an "AI Assistant" area that can:

- decompose a project into an approval-ready task plan,
- answer questions using project context and stored project memory,
- recommend task assignments based on skills and workload,
- analyse delivery delay risk and completion velocity,
- compute workload fairness and the critical path,
- identify skill gaps,
- generate project retrospectives,
- review a GitHub pull request, and
- connect a project to a GitHub repository for commit/PR visibility.

The application is designed so that the standard workflow still works without an external AI provider. When `OPENAI_API_KEY` is configured, OpenAI is used for language/embedding features. When the key is missing, the provider is slow, or the provider returns a quota/rate-limit error (for example HTTP 429), the backend returns deterministic fallback output instead of breaking the feature. This makes the project demonstrable in a college lab or on a machine without paid API access.

---

## 2. Problem Statement

Small student teams usually spread their work across chat apps, spreadsheets, note documents, task lists, and GitHub. This creates common problems:

1. **No single source of truth** — task status, decisions, and discussion live in different tools.
2. **Unclear ownership** — work is assigned informally and no one notices overload.
3. **Hidden dependencies** — a task is marked done even though it depends on unfinished work.
4. **Manual planning overhead** — teams struggle to break a project into actionable tasks.
5. **No early warning** — delays are discovered only near the deadline.
6. **Lost context** — important decisions are buried in chat history.

TeamOS AI addresses these problems with one workspace that combines tasks, dependencies, real-time chat, persistent project memory, and explainable planning/analysis features.

---

## 3. Objectives

- Provide secure account registration, login, logout, and session handling.
- Support multi-tenant workspaces with owner/admin/member roles.
- Implement project and task CRUD with priorities, estimates, due dates, assignments, status, and dependencies.
- Enforce business rules such as duplicate prevention, dependency-aware completion, and approval states.
- Enable real-time team communication with project-scoped chat rooms.
- Add AI-assisted planning, project memory, mentor Q&A, allocation, workload, delay, skill-gap, retrospective, and code-review features.
- Keep every feature usable through deterministic fallbacks when an external provider is unavailable.
- Apply production-style security controls: password hashing, CSRF protection, tenant scoping, validation, rate limiting, and safe error handling.
- Verify the complete flow with automated tests.

---

## 4. Key Features

### 4.1 Authentication and account management

- Register with full name, email, password, and terms acceptance.
- Passwords are hashed with **Argon2id**.
- Registration creates the account and establishes a session — the user is taken directly to the dashboard.
- Login/logout with a server-side session stored in MongoDB.
- Protected routes verify the session through `GET /api/auth/me`.
- Profile settings: name, bio, skills, skill levels, availability percentage, avatar URL, GitHub username.
- "Remember me" stores only the email address in browser local storage; the password is never stored.

### 4.2 Workspaces and membership

- A user can create multiple workspaces.
- The creator becomes the workspace **owner**.
- Memberships have three roles:
  - **owner** — full control, cannot be removed, only owner can change roles/invite admins.
  - **admin** — can manage projects, tasks, invitations, and members (except other admins/owner).
  - **member** — can work on tasks and chat, but cannot perform leader-only AI operations.
- Workspace switcher in the dashboard.
- Workspace member list with role controls and removal.
- Member removal unassigns their unfinished tasks.

### 4.3 Invitations

- Owners/admins invite users by email with a role (`admin` or `member`).
- A cryptographically random token is generated; only its SHA-256 hash is stored.
- Invitations expire after 48 hours and can be revoked.
- Invitation email is sent through SMTP when configured.
- `EMAIL_TEST_MODE=true` provides a test mail sink that returns the invitation URL in the API response; this is used by automated tests and must never be enabled in production.
- Acceptance is atomic: the invitation is claimed before membership is created, preventing double use.
- After login, the invitation page can auto-accept the invitation instead of forcing a second click.

### 4.4 Projects

- Create, list, update, and delete projects.
- Fields: name, description, deadline, priority, status (`Active`, `Completed`, `Archived`).
- Project names are unique per workspace (case-insensitive).
- Project cards show task counts, completion percentage, and pending approvals.
- Deleting a project cascades to dependent tasks, chat, memory, GitHub links, delay predictions, notifications, and dependency references.

### 4.5 Tasks

- Create, edit, delete, and move tasks across `Todo`, `In Progress`, and `Done`.
- Fields: title, description, status, priority, assignee, dependencies, required skills, due date, estimate hours, completion timestamp.
- Approval states: `draft`, `pending`, `approved`, `rejected`.
- AI-generated tasks start as `pending` and must be approved/edited/rejected by a leader.
- Duplicate task titles are rejected case-insensitively within a project.
- Dependency rules:
  - a task can only depend on tasks in the same project,
  - self-dependencies are rejected,
  - cycles are rejected,
  - a task cannot be marked `Done` while an approved dependency is unfinished,
  - leaders may explicitly force a status override where the API allows it.
- Deleting a task removes it from other tasks' dependency lists.
- "My Tasks" aggregates assigned tasks across all projects for the signed-in user.
- Completion timestamps are preserved when a task is already `Done` and are cleared when it moves back to an active status.

### 4.6 Real-time collaboration

- Socket.IO is used for live chat and typing indicators.
- The Socket.IO handshake is authenticated with the same session cookie as the REST API.
- Sockets join either a project room (`project:<projectId>`) or the general workspace room (`workspace:<workspaceId>`).
- Room joins verify workspace membership and project ownership.
- Chat history is stored in MongoDB and is strictly separated by project.
- The general workspace chat is separate from project chat.
- A per-socket event budget limits join/typing floods.

### 4.7 Notifications and activity

- Task creation, status changes, approvals, reallocations, and AI plan generation create activity records.
- Reassignment and blocked-task events create notifications.
- Unread notification count is shown in the dashboard.
- Notifications can be marked as read.

### 4.8 GitHub integration

- List repositories for a GitHub username.
- Connect a project to an `owner/repository`.
- Discover the default branch.
- Sync recent commits and pull requests.
- Create an issue only for a repository connected to the workspace, preventing the server token from being pointed at arbitrary repositories.
- Retrieve changed files/diffs from a pull request for AI code review.
- Private-repository review is only allowed when the repository is connected to the project.

### 4.9 AI Assistant features

The dashboard has a dedicated **AI Assistant** page with cards for:

1. Project decomposition
2. Context mentor
3. Project memory + memory search
4. Workload fairness + critical path
5. Dependencies and reallocation
6. Skill allocation
7. Delay analysis
8. Skill gaps and retrospective
9. AI code review
10. GitHub repositories

Each feature is described in detail in Section 8.

---

## 5. Technology Stack

### 5.1 Frontend

| Technology | Purpose |
|---|---|
| React 19 | Component-based user interface |
| Vite 8 | Development server and production build |
| React Router 7 | Public, auth, invitation, and protected routes |
| lucide-react | Icon set |
| socket.io-client | Real-time chat and typing events |
| Plain CSS | Landing page, auth pages, workspace, dashboard styling |
| Playwright | End-to-end browser testing |

### 5.2 Backend

| Technology | Purpose |
|---|---|
| Node.js (ES modules) | Runtime |
| Express 5 | HTTP API framework |
| MongoDB + Mongoose 9 | Database and schema models |
| express-session + connect-mongo | Server-side sessions stored in MongoDB |
| Argon2 (`argon2` package) | Password hashing (Argon2id) |
| Zod 4 | Request validation |
| Helmet | Security headers |
| CORS | Allowed-origin control |
| express-rate-limit | Auth/API/AI rate limiting |
| Nodemailer | Invitation email delivery |
| Socket.IO | Real-time server |
| OpenAI REST API | Chat/embedding provider (optional) |
| GitHub REST API | Repository, commit, PR, issue integration (optional) |

### 5.3 Testing and tooling

| Tool | Purpose |
|---|---|
| `node:test` + `assert` | Backend unit/security tests |
| Playwright | Full browser E2E flow |
| ESLint | Frontend static checks |
| `EMAIL_TEST_MODE` | Test-only mail sink for invitation E2E |
| `client/.env.e2e` | Points the E2E client at the test API port |

---

## 6. System Architecture

```text
┌─────────────────────────────────────────────────────────────────┐
│                        Browser (React + Vite)                    │
│                                                                 │
│  Landing / Login / Register / Accept Invitation                  │
│  Dashboard: Overview, Projects, My Tasks, Team, Chat, AI,       │
│             Settings, Help                                      │
│                                                                 │
│  workspaceApi.js  ── fetch with credentials + timeouts           │
│  socket.io-client ── authenticated real-time chat                │
└───────────────────────────────┬─────────────────────────────────┘
                                │ HTTP (JSON) + WebSocket
                                │ same-site session cookie
┌───────────────────────────────▼─────────────────────────────────┐
│                    Express 5 API (Node.js)                       │
│                                                                 │
│  app.js                                                         │
│   ├─ Helmet + CORS + JSON body limit                            │
│   ├─ Input sanitization                                          │
│   ├─ Session middleware (MongoDB store)                         │
│   ├─ Origin/Referer CSRF check + no-store headers               │
│   ├─ Rate limiters (auth / general / AI)                        │
│   └─ Routers                                                     │
│       auth, workspace, invitation, member, project, task,       │
│       chat, AI, GitHub, advanced                               │
│                                                                 │
│  server.js                                                      │
│   ├─ MongoDB connection                                         │
│   ├─ Socket.IO authenticated handshake + rooms                  │
│   └─ graceful shutdown                                          │
└───────────────┬─────────────────────────┬───────────────────────┘
                │                         │
        ┌───────▼────────┐        ┌───────▼─────────────────────┐
        │ MongoDB Atlas  │        │ External providers          │
        │ / MongoDB      │        │ OpenAI (optional)            │
        │                │        │ GitHub REST API (optional)   │
        │ users          │        │ SMTP (optional)              │
        │ workspaces     │        └─────────────────────────────┘
        │ memberships    │
        │ projects       │
        │ tasks          │
        │ invitations    │
        │ chatmessages   │
        │ projectmemories│
        │ delaypredictions│
        │ githubconnections│
        │ notifications  │
        │ activities     │
        │ sessions       │
        └────────────────┘
```

### 6.1 Request lifecycle

1. The browser sends a JSON request with `credentials: "include"`.
2. CORS checks that the browser `Origin` is in the allow-list.
3. Helmet sets security headers.
4. The JSON body is parsed with a 100 kB limit.
5. Mongo operator keys and dotted keys are removed from `body` and `query`.
6. Express-session loads the session from MongoDB.
7. State-changing requests are checked against `Origin`/`Referer` (CSRF defence).
8. A general API rate limiter is applied.
9. The route router authenticates the user and checks workspace membership/role.
10. Zod validates the payload.
11. Mongoose performs a workspace-scoped query.
12. The response is returned with `Cache-Control: no-store`.
13. Errors go to a central handler that logs server errors but returns safe messages.

### 6.2 Multi-tenancy rule

Every workspace-owned document contains `workspaceId`. Project-owned documents also contain `projectId`. Queries always include the workspace and, where relevant, the project. This is the main defence against cross-team data leaks.

---

## 7. Folder Structure

```text
Team OS/
├─ client/
│  ├─ src/
│  │  ├─ App.jsx                  # Routes
│  │  ├─ Dashboard.jsx            # Main authenticated application UI
│  │  ├─ App.css                  # Dashboard styles
│  │  ├─ components/
│  │  │  └─ ProtectedRoutes.jsx   # Session guard with timeout
│  │  ├─ pages/
│  │  │  ├─ Landing.jsx           # Public marketing page
│  │  │  ├─ Login.jsx
│  │  │  ├─ Register.jsx
│  │  │  ├─ AcceptInvitation.jsx
│  │  │  ├─ WorkspacePage.jsx
│  │  │  └─ Auth.css
│  │  ├─ services/
│  │  │  └─ workspaceApi.js       # API client, credentials, timeouts, endpoints
│  │  └─ styles/
│  │     ├─ public.css
│  │     └─ workspace.css
│  ├─ tests/
│  │  └─ auth-workspace.spec.js   # Playwright E2E
│  ├─ playwright.config.js
│  ├─ .env.e2e
│  └─ package.json
│
├─ server/
│  ├─ src/
│  │  ├─ app.js                   # Express app and middleware stack
│  │  └─ server.js                # HTTP + Socket.IO + DB startup
│  ├─ config/
│  │  ├─ env.js                   # Environment parsing and assertions
│  │  ├─ db.js                    # Mongo connection
│  │  └─ session.js               # Session store configuration
│  ├─ middlewares/
│  │  ├─ auth.js                  # requireAuth
│  │  ├─ WorkspaceAuth.js         # requireWorkspaceRole
│  │  ├─ security.js              # CSRF, sanitization, no-store
│  │  ├─ rateLimit.js             # Safe client key generator
│  │  ├─ validate.js              # ObjectId parameter validation
│  │  └─ Origin.js                # Legacy/unused duplicate (not mounted)
│  ├─ models/
│  │  ├─ Users.js
│  │  ├─ Workspace.js
│  │  ├─ Membership.js
│  │  ├─ Invitation.js
│  │  ├─ Project.js
│  │  ├─ Task.js
│  │  ├─ ChatMessage.js
│  │  ├─ ProjectMemory.js
│  │  ├─ DelayPrediction.js
│  │  ├─ GitHubConnection.js
│  │  ├─ Notification.js
│  │  └─ Activity.js
│  ├─ routes/
│  │  ├─ auth.routes.js
│  │  ├─ Workspace.routes.js
│  │  ├─ invitation.routes.js
│  │  ├─ member.routes.js
│  │  ├─ project.routes.js
│  │  ├─ task.routes.js
│  │  ├─ chat.routes.js
│  │  ├─ ai.routes.js
│  │  ├─ github.routes.js
│  │  └─ advanced.routes.js
│  ├─ services/
│  │  └─ email.service.js
│  ├─ test/
│  │  ├─ app.test.js
│  │  └─ security.test.js
│  ├─ .env.example
│  └─ package.json
│
└─ docs/
   ├─ PROJECT_HANDOFF.md
   └─ PROJECT_EXPLANATION.md      # This document
```

---

## 8. Database Design

### 8.1 Collections and responsibilities

| Collection | Responsibility | Important fields |
|---|---|---|
| `users` | Accounts and profiles | `name`, `email`, `passwordHash`, `bio`, `skills`, `skillLevels`, `availability`, `avatarUrl`, `githubUsername` |
| `workspaces` | Team container | `name`, `description`, `createdBy` |
| `memberships` | User ↔ workspace role | `workspaceId`, `userId`, `role`, `status` |
| `invitations` | Pending email invitations | `workspaceId`, `email`, `role`, `invitedBy`, `tokenHash`, `expiresAt`, `acceptedAt`, `revokedAt` |
| `projects` | Project metadata | `workspaceId`, `name`, `description`, `deadline`, `priority`, `status`, `createdBy` |
| `tasks` | Work items | `workspaceId`, `projectId`, `title`, `description`, `status`, `approvalStatus`, `priority`, `assigneeId`, `createdBy`, `dependencies`, `requiredSkills`, `dueDate`, `completedAt`, `estimateHours` |
| `chatmessages` | Chat history | `workspaceId`, `projectId` (null = general), `senderId`, `text` |
| `projectmemories` | Long-term project context | `workspaceId`, `projectId`, `type`, `title`, `content`, `embedding` |
| `delaypredictions` | Delay/velocity snapshots | `workspaceId`, `projectId`, `riskScore`, `completionRatio`, `remainingHours`, `overdueTasks`, `velocityHoursPerDay`, `predictedCompletionAt`, `predictedLate` |
| `githubconnections` | Project ↔ GitHub repository link | `workspaceId`, `projectId`, `owner`, `repository`, `defaultBranch` |
| `notifications` | Per-user notifications | `workspaceId`, `userId`, `projectId`, `taskId`, `title`, `message`, `readAt` |
| `activities` | Workspace audit/activity feed | `workspaceId`, `projectId`, `taskId`, `actorId`, `type`, `message` |
| `sessions` | Server-side login sessions | Managed by `connect-mongo` |

### 8.2 Relationships

```text
User 1 ─── N Membership N ─── 1 Workspace
Workspace 1 ─── N Project
Project 1 ─── N Task
Task N ─── N Task        (dependencies)
User 1 ─── N Task        (assignee)
Project 1 ─── N ChatMessage
Project 1 ─── N ProjectMemory
Project 1 ─── 1 GitHubConnection
Project 1 ─── N DelayPrediction
User 1 ─── N Notification
Workspace 1 ─── N Activity
```

### 8.3 Important constraints and indexes

- Unique email on users.
- Unique `(workspaceId, userId)` on memberships — one role per user per workspace.
- Unique `(workspaceId, name)` on projects — no duplicate project names in a workspace.
- Unique `projectId` on GitHub connections — one repository link per project.
- Unique `tokenHash` on invitations — invitation tokens cannot collide.
- Indexes on workspace/project/time fields for scoped, time-ordered reads.
- Task indexes for status, approval status, assignee, and title lookups.

---

## 9. API Reference

All routes are prefixed with `/api`. Except for register/login/health, routes require an authenticated session. Workspace routes additionally require an active membership.

### 9.1 Authentication

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Create account and start session |
| POST | `/api/auth/login` | Log in and start session |
| GET | `/api/auth/me` | Current user profile |
| PATCH | `/api/auth/me` | Update profile |
| POST | `/api/auth/logout` | Destroy session |

### 9.2 Workspaces

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/workspaces` | Create workspace (creator becomes owner) |
| GET | `/api/workspaces` | List signed-in user's workspaces with roles |
| GET | `/api/workspaces/:workspaceId` | Get workspace details |
| PATCH | `/api/workspaces/:workspaceId` | Update workspace (owner/admin) |

### 9.3 Members and invitations

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/workspaces/:workspaceId/members` | List active members |
| PATCH | `/api/workspaces/:workspaceId/members/:userId/role` | Change role (owner only) |
| DELETE | `/api/workspaces/:workspaceId/members/:userId` | Remove member (owner/admin) |
| POST | `/api/workspaces/:workspaceId/invitations` | Invite by email (owner/admin) |
| GET | `/api/workspaces/:workspaceId/invitations` | List pending invitations (owner/admin) |
| DELETE | `/api/workspaces/:workspaceId/invitations/:invitationId` | Revoke invitation |
| POST | `/api/workspaces/accept` | Accept invitation token (authenticated) |

### 9.4 Projects

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/workspaces/:workspaceId/projects` | Create project |
| GET | `/api/workspaces/:workspaceId/projects` | List projects with task statistics |
| GET | `/api/workspaces/:workspaceId/projects/:projectId` | Get project |
| PATCH | `/api/workspaces/:workspaceId/projects/:projectId` | Update project (owner/admin) |
| DELETE | `/api/workspaces/:workspaceId/projects/:projectId` | Delete project + cascade (owner/admin) |

### 9.5 Tasks

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/workspaces/:workspaceId/projects/:projectId/tasks` | List tasks (`includePending=true` for leaders) |
| POST | `/api/workspaces/:workspaceId/projects/:projectId/tasks` | Create task |
| PATCH | `/api/workspaces/:workspaceId/projects/:projectId/tasks/:taskId` | Edit task |
| PATCH | `/api/workspaces/:workspaceId/projects/:projectId/tasks/:taskId/approval` | Approve/reject/edit AI suggestion (leader) |
| DELETE | `/api/workspaces/:workspaceId/projects/:projectId/tasks/:taskId` | Delete task |

### 9.6 Chat

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/workspaces/:workspaceId/chat?projectId=...` | Get project chat (omit projectId for general chat) |
| POST | `/api/workspaces/:workspaceId/chat` | Send chat message; emits Socket.IO event |

### 9.7 Advanced operations

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/workspaces/:workspaceId/activity` | Recent workspace activity |
| GET | `/api/workspaces/:workspaceId/notifications` | Current user's notifications |
| POST | `/api/workspaces/:workspaceId/notifications/:notificationId/read` | Mark notification read |
| GET | `/api/workspaces/:workspaceId/projects/:projectId/dependencies` | Dependency graph and blocked tasks |
| PATCH | `/api/workspaces/:workspaceId/projects/:projectId/tasks/:taskId/status` | Dependency-aware status change |
| POST | `/api/workspaces/:workspaceId/projects/:projectId/tasks/:taskId/reallocation` | Candidate list for a task (leader) |
| PATCH | `/api/workspaces/:workspaceId/projects/:projectId/tasks/:taskId/reallocation/approve` | Confirm reassignment (leader) |
| GET | `/api/workspaces/:workspaceId/projects/:projectId/delay-history` | Delay/velocity history |

### 9.8 AI routes

All AI routes are mounted under `/api/workspaces/:workspaceId/projects/:projectId`.

| Method | Path suffix | Description | Role |
|---|---|---|---|
| POST | `/decompose` | Generate pending task suggestions | owner/admin |
| POST | `/memory` | Store project memory (with embedding if available) | owner/admin |
| GET | `/memory/search?q=...` | Search memory by embedding or lexical match | member |
| GET | `/workload` | Workload, utilization, fairness index | member |
| GET | `/reallocation-recommendations` | Rule-based reallocation suggestions | owner/admin |
| GET | `/critical-path` | Longest dependency path by estimated hours | member |
| GET | `/allocation?taskId=...` | Skill-based assignment ranking | owner/admin |
| GET | `/delivery-analysis` | Delay risk and delivery retrospective | member |
| GET | `/skill-gaps` | Required skills missing from the team | owner/admin |
| POST | `/retrospective` | Generate and store a retrospective | owner/admin |
| POST | `/code-review` | Review a GitHub PR / supplied diff | owner/admin |
| POST | `/mentor` | Context-aware project Q&A | member |

### 9.9 GitHub routes

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/workspaces/:workspaceId/github/repos?username=...` | List GitHub repositories |
| PUT | `/api/workspaces/:workspaceId/projects/:projectId/github/connect` | Connect project to repository |
| GET | `/api/workspaces/:workspaceId/projects/:projectId/github/connect` | Read current connection |
| GET | `/api/workspaces/:workspaceId/projects/:projectId/github/sync` | Sync commits and pull requests |
| POST | `/api/workspaces/:workspaceId/github/repos/:owner/:repo/issues` | Create issue for a connected repo |

### 9.10 Health check

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Returns API status; skipped by rate limiting |

---

## 10. AI and Intelligent Features in Detail

The project intentionally combines **provider-backed AI** with **explainable heuristics**. This is important for a minor project: the app does not claim that every feature is a trained machine-learning model.

| Feature | What it does | Provider-backed? | Fallback |
|---|---|---|---|
| Decomposition | Splits project goals into tasks | OpenAI chat (JSON mode) | Deterministic 3-task plan per goal |
| Mentor | Answers project questions | OpenAI chat + embeddings | Rule-based summary answer + lexical memory retrieval |
| Memory search | Finds relevant decisions/documents | OpenAI embeddings + cosine similarity | Keyword/lexical matching |
| Workload/fairness | Shows utilization and fairness index | No | Rule-based calculation |
| Reallocation | Suggests better assignees | No | Skill match, current load, availability heuristic |
| Skill allocation | Ranks members for a task | No | Weighted heuristic score |
| Critical path | Finds longest dependency chain | No | Dynamic programming over the task DAG |
| Delay analysis | Estimates delay risk | No | Rule-based risk score |
| Velocity forecast | Predicts completion date | No | 14-day completed-hours velocity |
| Skill gaps | Finds missing team skills | No | Set difference between required and available skills |
| Retrospective | Summarises success/delays/blockers | OpenAI chat (JSON mode) | Deterministic report from task data |
| Code review | Reviews a diff/PR | OpenAI chat | Static fallback message based on diff retrieval |
| GitHub sync | Lists commits/PRs | GitHub API | Error response with safe message |

### 10.1 Project decomposition

Endpoint: `POST /api/workspaces/:workspaceId/projects/:projectId/decompose`

Process:

1. Load the project and optional `goals` from the request.
2. If OpenAI is configured, request JSON with 3–12 tasks (`title`, `priority`, `estimateHours`, `requiredSkills`).
3. Validate every suggestion with Zod.
4. Normalise skill names to lowercase.
5. Remove duplicates and titles that already exist in the project.
6. Insert the remaining suggestions as `approvalStatus: "pending"`.
7. Return the suggestions for leader review.

Fallback (no key, provider error, invalid JSON, or empty output): generate three deterministic tasks per goal — plan requirements, implement, review/test.

The approval endpoint lets leaders approve, reject, or edit the title/priority/estimate/skills before the task becomes visible to members.

### 10.2 Context mentor

Endpoint: `POST /api/workspaces/:workspaceId/projects/:projectId/mentor`

Process:

1. Load the project, latest approved tasks, up to 100 memories, and the latest 5 chat messages.
2. Create an embedding for the question if OpenAI embeddings are available.
3. Rank memories by cosine similarity (or lexical matching when embeddings are unavailable).
4. Build a context object with project metadata, completion stats, tasks, memory excerpts, and recent chat.
5. Ask OpenAI to answer using only that context.
6. Return the answer and the memory sources used.

Fallback: a deterministic answer that states how many approved tasks are complete and recommends prioritising high-priority Todo work and resolving dependencies. Sources are still returned when lexical matching finds relevant memories.

### 10.3 Project memory

- Leaders can store decisions, documents, retrospectives, and other context.
- Content is embedded when possible; otherwise `embedding` stays empty.
- Memory search uses cosine similarity when both the query and stored memory have embeddings; otherwise it uses lexical scoring.
- Mentor answers cite memory titles, making the output traceable.

### 10.4 Workload and fairness

Endpoint: `GET .../workload`

- For every active member, capacity = `40 hours × availability%`.
- Active task estimates are summed per member.
- Utilization = estimated hours / capacity.
- Fairness index = `(Σx)² / (n × Σx²)`, where `x` is utilization. A value near 1 means evenly distributed workload.
- Members over 100% utilization produce warning messages.

### 10.5 Reallocation recommendations

Endpoint: `GET .../reallocation-recommendations`

A task becomes a reallocation candidate when at least one of these is true:

- it is past its due date,
- it has been `In Progress` with no update for seven days,
- its assignee is over capacity,
- it is unassigned.

Candidates are ranked with a score combining:

- required-skill match,
- current member load versus capacity,
- availability percentage.

The leader must explicitly approve a reassignment. Approval updates the assignee, writes an activity record, and creates notifications for the new and previous assignees.

### 10.6 Skill allocation

Endpoint: `GET .../allocation?taskId=...`

For each active member:

```text
score = skillMatchRatio × 100 − activeHours + availability
```

The dashboard shows the top recommendations and requires leader confirmation before assignment.

### 10.7 Critical path

Endpoint: `GET .../critical-path`

The project's approved tasks form a dependency DAG. The algorithm recursively computes the longest estimated-hours path ending at each task, memoises results, and returns the longest path. It protects against cycles with a visiting set. The result is an estimate based on task estimates, not a schedule optimisation engine.

### 10.8 Delay analysis and velocity forecast

Endpoints:

- `GET .../delivery-analysis`
- `GET .../delay-history`

Delivery risk considers:

- project deadline versus remaining estimate,
- number of unfinished tasks,
- completion ratio,
- overdue tasks.

Risk is capped at 100%.

The delay-history endpoint also measures velocity over the last 14 days:

```text
velocity = completed estimated hours in the last 14 days / 14
forecastDays = remaining estimated hours / velocity
```

A snapshot is stored at most once every 15 minutes (or sooner if the risk score changes), and old snapshots are pruned. This prevents a read endpoint from growing the database without bound.

### 10.9 Skill gaps

Endpoint: `GET .../skill-gaps`

- Collect required skills from approved tasks.
- Collect available skills from active members.
- Any required skill with no available member is a gap.
- Severity is `high` when three or more tasks require the missing skill, otherwise `medium`.

### 10.10 Retrospective

Endpoint: `POST .../retrospective`

- Loads approved tasks and recent project chat.
- Builds a deterministic report (succeeded, delayed, blockers, recommendations).
- If OpenAI is configured, requests a JSON retrospective grounded only in the supplied data.
- Stores the report as a `retrospective` project memory with an embedding when possible.
- Returns the report and provider used.

### 10.11 AI code review

Endpoint: `POST .../code-review`

Request body: `repository` (`owner/name`), `pullRequest` (positive integer), optional `diffSummary`.

Process:

1. Validate the repository format and PR number.
2. If a GitHub token exists, verify repository access.
3. For private repositories, require a workspace GitHub connection.
4. Fetch up to 30 changed files from the PR and build a diff summary.
5. If OpenAI is configured, request a security-focused review.
6. Otherwise return a static fallback finding that states whether a diff was retrieved.

The review is fail-closed: if the server token cannot verify a repository and no diff is supplied, the request is rejected.

### 10.12 GitHub integration

- Repository listing uses the GitHub REST API.
- Connecting a project stores `owner`, `repository`, and the default branch.
- Sync returns recent commits and pull requests.
- Issue creation verifies that the target repository is connected to the workspace.
- The GitHub token is only read from server environment variables; it is never sent to the client.

---

## 11. Security Design

### 11.1 Authentication

- Argon2id password hashing with tuned memory/time parameters.
- Unknown emails are checked against a dummy hash so login timing does not reveal whether an account exists.
- Generic login error: "Invalid email or password."
- Session regeneration after login prevents session fixation.
- Session cookie: `HttpOnly`, `Secure` in production, 7-day rolling expiry, and `SameSite=Strict` in development. In production it uses `SameSite=None` so the Vercel-hosted client can send it to the Render-hosted API; CSRF protection still relies on the Origin/Referer allow-list.
- Sessions are stored in MongoDB through `connect-mongo`.

### 11.2 CSRF and origin control

- CORS accepts only configured `CLIENT_URL` origins.
- State-changing requests must have an allowed `Origin` or `Referer`.
- In production, requests without an origin are rejected.
- Sessions use `SameSite=Strict` in development and `SameSite=None; Secure` in production for the cross-site Vercel + Render deployment (see `docs/DEPLOYMENT.md`).
- The frontend and API are expected to be deployed on the same site. A cross-site deployment would require a different CSRF strategy.

### 11.3 Input and query safety

- Zod validates every write payload.
- ObjectId route parameters are validated.
- Mongo operator keys (`$...`), dotted keys, `__proto__`, `constructor`, and `prototype` are stripped from request bodies and query objects.
- JSON body size is limited to 100 kB.
- Duplicate project/task titles are checked case-insensitively.

### 11.4 Authorization

- `requireAuth` resolves the session user.
- `requireWorkspaceRole` verifies active membership and optional role restrictions.
- Every workspace/project/task/chat/AI/GitHub query includes the workspace scope.
- Leader-only operations are enforced on the server, not only hidden in the UI.
- The workspace owner cannot be removed or demoted through the member endpoints.
- Admins cannot remove other admins.
- Only owners can invite admins or change roles.

### 11.5 Rate limiting and abuse control

- Separate rate limiters for authentication, general API, and AI routes.
- A shared client key generator tolerates destroyed sockets.
- Socket.IO uses an authenticated handshake and a per-socket event budget.
- Room joins verify membership and project ownership.

### 11.6 Safe error handling

- Central error handler maps validation, cast, duplicate-key, JSON, and timeout errors to safe responses.
- Server errors are logged; stack traces and provider details are never returned to clients.
- Unknown API routes return a generic 404 JSON response.

### 11.7 Other protections

- Helmet security headers.
- `Cache-Control: no-store` on API responses.
- Invitation tokens are random 32-byte values; only hashes are stored.
- Invitations expire and can be revoked.
- GitHub issue creation is restricted to connected repositories.
- `EMAIL_TEST_MODE` is rejected in production.
- Runtime configuration is asserted at startup.

---

## 12. Frontend Design and User Experience

### 12.1 Routes

| Route | Access | Purpose |
|---|---|---|
| `/` | Public | Landing page |
| `/login` | Public | Login |
| `/register` | Public | Registration |
| `/accept-invitation?token=...` | Public, but acceptance needs login | Invitation acceptance |
| `/app` | Protected | Redirects to dashboard |
| `/app/dashboard` | Protected | Main application |
| `/app/workspaces` | Protected | Workspace management |
| `/app/workspaces/:workspaceId` | Protected | Specific workspace management |

### 12.2 Dashboard navigation

The dashboard sidebar contains:

- Overview
- Projects
- My Tasks
- Team
- Chat
- AI Assistant
- Settings
- Help & support
- Logout

Clicking **Projects** scrolls to the project workspace section. Clicking it again re-scrolls even if the section is already active.

### 12.3 Dashboard sections

- **Overview / Projects:** stats, project cards, task board.
- **My Tasks:** tasks assigned to the signed-in user across all projects.
- **Team:** member cards with skills, availability, and role.
- **Chat:** project selector, live message list, typing indicator, composer.
- **AI Assistant:** a masonry-style card grid containing the AI tools.
- **Settings:** profile, skills, skill levels, availability, avatar, GitHub username.
- **Help:** usage guidance.

### 12.4 Frontend reliability details

- API calls use a shared client with a 30-second default timeout (longer for AI/GitHub operations).
- Login, register, and the protected-route session check also use abort timeouts.
- Errors are shown in a dismissible feedback banner.
- Per-action busy states prevent double submissions without disabling unrelated controls.
- Project switches clear per-project AI/GitHub results so old data does not leak into another project.
- Chat messages are filtered by the active project before rendering, even if a late socket event arrives.
- Projects and workspace tasks are deduplicated.
- GitHub connection fields prefill when selecting a project and clear when no connection exists.
- The AI card grid uses CSS multi-column layout so cards keep their natural height instead of stretching to match the tallest card.

---

## 13. Configuration

### 13.1 Server environment variables

Create `server/.env` from `server/.env.example`.

Required:

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB connection string |
| `SESSION_SECRET` | Session signing secret, at least 32 characters |
| `CLIENT_URL` | Comma-separated allowed frontend origins |

Common optional:

| Variable | Default / Purpose |
|---|---|
| `NODE_ENV` | `development`; use `production` for deployment |
| `PORT` | `5000` |
| `AUTH_RATE_LIMIT_MAX` | `10` per 15 minutes |
| `API_RATE_LIMIT_MAX` | `600` per 15 minutes |
| `AI_RATE_LIMIT_MAX` | `40` per 15 minutes |
| `OPENAI_API_KEY` | Enables OpenAI chat/embedding features |
| `OPENAI_MODEL` | Default `gpt-4o-mini` |
| `OPENAI_EMBEDDING_MODEL` | Default `text-embedding-3-small` |
| `GITHUB_TOKEN` | Enables GitHub API calls |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Invitation email delivery |
| `EMAIL_TEST_MODE` | Test-only mail sink; never enable in production |

### 13.2 Client environment variables

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | API base URL; defaults to `http://localhost:5000` |
| `VITE_*` (E2E) | `client/.env.e2e` points the test client at `http://localhost:5001` |

Do not commit real secrets. `server/.env` is git-ignored.

---

## 14. Local Setup

### Prerequisites

- Node.js 20.19+ or 22.12+
- npm
- A MongoDB database (local or MongoDB Atlas)

### Steps

1. Install backend dependencies:

   ```powershell
   cd server
   npm install
   ```

2. Create the backend environment file:

   ```powershell
   copy .env.example .env
   ```

3. Set `MONGODB_URI`, `SESSION_SECRET`, and `CLIENT_URL` in `server/.env`.

4. Install frontend dependencies:

   ```powershell
   cd ../client
   npm install
   ```

5. Start the backend:

   ```powershell
   cd ../server
   npm run dev
   ```

6. In another terminal, start the frontend:

   ```powershell
   cd client
   npm run dev
   ```

7. Open the Vite URL, normally `http://localhost:5173`.

### First-use flow

1. Register an account.
2. Create a workspace.
3. Open the task dashboard.
4. Create a project.
5. Add tasks, assign members, set dependencies and estimates.
6. Invite team members from the workspace page.
7. Use the Chat and AI Assistant sections.

> If the frontend and backend are on different sites, the strict session cookie will not be sent. Keep them on the same site for this project.

---

## 15. Testing and Verification

### 15.1 Backend tests

```powershell
cd server
npm test
```

The suite covers:

- health endpoint,
- unknown-route 404,
- unauthenticated endpoint rejection,
- malformed JSON rejection,
- CSRF origin rejection,
- NoSQL operator payload rejection,
- security headers,
- input sanitization,
- ObjectId validation,
- Express 5 query sanitization.

Current result: **10/10 passing**.

### 15.2 Frontend checks

```powershell
cd client
npm run lint
npm run build
```

Both must pass with no errors. The production build outputs the CSS and JavaScript bundles under `client/dist`.

### 15.3 End-to-end test

```powershell
cd client
npm run test:e2e
```

Playwright starts a test API on port `5001` and a test client on port `5174`, then verifies:

- registration and session creation,
- protected dashboard route,
- workspace creation,
- project and task creation,
- multi-dependency editing,
- task deletion,
- AI plan generation and approval (with deterministic fallback when OpenAI is unavailable),
- delay analysis,
- allocation recommendation,
- GitHub repository connection and sync,
- guarded issue creation,
- PR review with diff retrieval,
- project isolation,
- invitation acceptance through the test mail sink,
- cross-account live chat.

Current result: **1/1 passing**.

### 15.4 Manual smoke checks

Recommended manual checks after setup:

- Register, log out, log in.
- Invite a second account and accept the invitation after logging in.
- Create two projects and switch between them; confirm AI results clear.
- Create a task, add a dependency, and try marking the dependent task Done.
- Send a chat message from two browsers and confirm room isolation.
- Disable `OPENAI_API_KEY` and confirm every AI card still returns a usable result.

---

## 16. Recent Quality Fixes

The final polish pass included:

- Registration now aligns with the server password rule (at least eight characters, one letter, and one number).
- Registration auto-logs the user in and redirects to the dashboard, matching the session the server already created.
- Login, registration, and protected-route session checks now have abort timeouts and safe JSON parsing.
- Invitation acceptance can auto-complete after login instead of requiring the user to click Accept again.
- Task completion timestamps are preserved on repeated "Done" updates instead of being reset.
- Dashboard heading and status-pill styles no longer leak from public-page CSS.
- AI Assistant cards use a responsive multi-column layout with consistent spacing.
- Clicking the Projects navigation item scrolls to the project section.

---

## 17. Known Limitations

1. **No trained ML model.** Allocation, fairness, delay risk, critical path, velocity, and skill-gap analysis are transparent heuristics. Only decomposition, mentor answers, retrospective prose, embeddings, and code-review prose use an LLM.
2. **OpenAI and GitHub are optional.** Without keys, those features use fallbacks; GitHub-dependent features cannot fetch live data.
3. **Cross-site cookie dependency.** Production uses a `SameSite=None; Secure` session cookie for the Vercel + Render split deployment; browsers that block third-party cookies (e.g. Safari by default) will not keep the session, in which case host client and API on the same site.
4. **Synchronous AI calls.** Decomposition, retrospective, mentor, and review calls run inside the request with timeouts. A production system with high traffic should move them to a queue.
5. **In-memory rate limiting.** The default rate-limit store is per-process. Multiple API instances should use Redis.
6. **No database-backed integration test suite.** Current automated coverage is unit/security tests plus the browser E2E suite.
7. **GitHub issue creation** is verified by guard tests, not by creating issues in a live sandbox repository.
8. **Embeddings are stored as arrays** in MongoDB. For large memory collections, a dedicated vector index would be more efficient.
9. **Password reset is not implemented**; the login page currently shows a placeholder message.

---

## 18. Future Enhancements

- Add password reset with expiring email tokens.
- Add email verification for new accounts.
- Add a Kanban drag-and-drop board with optimistic updates.
- Add task comments, mentions, and file attachments.
- Add calendar and timeline views.
- Add recurring tasks and sprint/milestone planning.
- Move AI jobs to a background queue with retries and job status.
- Add Redis-backed rate limiting and Socket.IO adapter for multi-instance deployment.
- Add vector search (e.g., Atlas Vector Search) for project memory.
- Add an audit log UI with filters.
- Add role-based UI tests for member/admin/owner permissions.
- Add database integration tests with a disposable MongoDB instance.
- Add accessibility and mobile-layout audits.
- Add per-workspace AI usage limits and cost reporting.

---

## 19. Why This Project Is Useful for a Minor Project

This project demonstrates several areas in one coherent application:

- **Frontend engineering:** React components, routing, protected routes, forms, responsive CSS, real-time updates, error/loading states.
- **Backend engineering:** REST API design, middleware, validation, authentication, authorization, error handling, background state changes.
- **Database design:** relational-style references in MongoDB, indexes, constraints, multi-tenancy, cascade cleanup.
- **Security:** password hashing, sessions, CSRF, CORS, rate limiting, input sanitization, tenant isolation.
- **AI integration:** provider abstraction with deterministic fallbacks, prompt grounding, JSON validation, embeddings, retrieval.
- **Real-time systems:** authenticated Socket.IO handshake, rooms, typing events, flood control.
- **Testing:** unit/security tests, browser end-to-end tests, linting, production build.
- **Product thinking:** the AI features support a real workflow instead of being isolated demos.

---

## 20. Conclusion

TeamOS AI is a complete, demonstration-ready team workspace. It covers the full path from account creation and workspace invitations to projects, tasks, dependencies, chat, notifications, and AI-assisted planning. The design deliberately keeps the core application functional without external AI access, while using OpenAI and GitHub when credentials are available. The result is a project that is practical to demonstrate, explainable in a viva, and structured for further extension.

---

## 21. Quick Viva / Demo Script

1. **Register** a new account — note that the app signs you in and opens the dashboard.
2. **Create a workspace** and show the member/invitation page.
3. **Create a project** and add tasks with priorities, estimates, and due dates.
4. Add a **dependency** and try to mark the dependent task Done — the API blocks it until the dependency is complete.
5. Open **My Tasks** and show cross-project assignment.
6. Open **Chat**, send a message from a second account, and show project-room isolation.
7. Open **AI Assistant**:
   - Generate a plan and approve one suggestion.
   - Ask the mentor a question and point out the cited memory sources.
   - Run workload, critical path, delay analysis, and reallocation.
   - Generate a retrospective.
8. Connect a GitHub repository and sync commits/PRs.
9. Mention the fallback behavior: the same demo works without an OpenAI key.
10. Finish with the security summary: Argon2id, sessions, CSRF, tenant scoping, validation, and rate limits.
