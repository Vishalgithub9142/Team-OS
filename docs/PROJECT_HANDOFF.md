# TeamOS AI Project Handoff

Last updated: 2026-12-13

This document is the working handoff for developers and coding agents. Treat checked-in code and tests as authoritative; this file separates verified implementation from remaining work and does not claim that heuristic features are trained AI.

## Project Summary

TeamOS AI is a React/Vite client with an Express 5, MongoDB/Mongoose backend. It supports account sessions, multi-tenant workspaces, membership invitations, project/task workflows, AI-assisted planning, and team collaboration.

## Architecture Map

- `client/src/App.jsx`: routes and protected views.
- `client/src/Dashboard.jsx`: authenticated overview, projects, tasks, team, chat, and AI tools.
- `client/src/pages/WorkspacePage.jsx`: workspace list, members, roles, and invitations.
- `client/src/pages/AcceptInvitation.jsx`: invitation acceptance, including the login-required path.
- `client/src/services/workspaceApi.js`: credentialed frontend API client with timeouts.
- `client/src/components/ProtectedRoutes.jsx`: session-protected route wrapper.
- `server/src/app.js`: Express middleware, security controls, and API route mounting.
- `server/src/server.js`: Mongo connection, HTTP server, Socket.IO rooms, and graceful shutdown.
- `server/config/env.js`: validated runtime configuration and origin parsing.
- `server/config/session.js`: shared session middleware (Mongo store in runtime, memory store in tests).
- `server/middlewares/security.js`: Origin/Referer CSRF checks, Mongo input sanitization, no-store headers.
- `server/middlewares/rateLimit.js`: safe client key generation shared by all rate limiters.
- `server/middlewares/validate.js`: ObjectId parameter validation.
- `server/models/`: users, memberships, workspaces, projects, tasks, messages, memory, activity, notifications, GitHub links, and delay snapshots.
- `server/routes/`: authentication, workspace, invitation, project, task, chat, AI, GitHub, and advanced operations.
- `server/services/email.service.js`: SMTP invitations plus test-only mail sink.
- `client/tests/auth-workspace.spec.js`: end-to-end browser flow.
- `docs/PROJECT_EXPLANATION.md`: detailed project explanation for reports/presentations (purpose, architecture, models, API reference, AI features, security, setup, verification).

## Implemented

- Session authentication, registration, login, logout, and protected pages.
- Workspaces, owner/admin/member membership, invitation acceptance, role management, and member removal with task unassignment.
- Persistent projects and tasks with create/update/delete, status, assignment, priorities, estimates, due dates, and dependencies.
- Task dependency cycle prevention, blocked-task API, dependency-aware completion checks, and critical-path estimate.
- User bio, avatar URL, skills, skill levels, availability, and GitHub username.
- Task approval states (`draft`, `pending`, `approved`, `rejected`); AI plan generation creates pending tasks, and leaders can approve/edit/reject.
- Skill match recommendations and leader-confirmed assignments.
- Workload capacity metrics, fairness index, overload warnings, and rule-based reallocation suggestions with approval and notifications.
- Project chat history stored in MongoDB; Socket.IO messages delivered in workspace/project rooms. Project chat history and rooms are separated by project.
- Project memory with OpenAI embeddings when configured and lexical fallback. Mentor retrieval ranks embeddings and supplies project, task, memory, and recent chat context; response cites memory sources.
- GitHub repository connection, default branch discovery, commit/PR listing, guarded issue creation, and PR-file diff retrieval for AI review.
- Rule-based delay risk plus 14-day completion-velocity estimates and stored prediction snapshots. These are not a trained prediction model.
- Retrospective endpoint using task/chat context, AI output when available, deterministic fallback, and memory persistence.
- Skill-gap checks based on requested task skills versus active member skills.
- Playwright test-only email sink controlled by `EMAIL_TEST_MODE=true`.

## Security Hardening

- Argon2id password hashing, session regeneration on login, and generic login errors. Unknown emails are verified against a dummy Argon2 hash so response timing cannot enumerate accounts.
- HttpOnly, SameSite=Strict, `Secure`-in-production session cookies; Mongo-backed sessions with 7-day rolling expiry.
- CORS allow-list, Origin/Referer CSRF validation, Helmet headers, JSON body limit, Mongo operator/key sanitization, and Zod validation on write endpoints.
- Every workspace/project/task/chat/AI/GitHub query is scoped by workspace and, where relevant, project.
- Rate limits: authentication, general API, AI, and GitHub endpoints. Every limiter uses a shared key generator that tolerates a destroyed socket, so aborted requests cannot crash draft-8 rate-limit headers. AI and GitHub calls use abort timeouts and deterministic fallbacks.
- Authenticated Socket.IO handshake using the shared session; room joins verify workspace membership and project ownership; per-socket event budget limits floods.
- Central error handler that logs server errors but never leaks stack traces or provider details; 404 handler for unknown routes.
- GitHub issue creation is restricted to repositories connected to the workspace; private-repository code review requires the repository to be connected.
- Cascade deletes remove dependent tasks, chat, memory, GitHub links, delay predictions, notifications, and dependency references.
- Indexed models for scoped and time-ordered reads.
- Startup configuration assertions; `EMAIL_TEST_MODE` is rejected in production.
- Delay-history reads throttle persistence (one sample per 15 minutes, sooner only when risk changes) and prune old samples, so a GET cannot grow the collection without bound.
- AI decomposition drops suggestions whose titles already exist in the project or duplicate each other; task create/edit/approval paths reject case-insensitive duplicate titles.
- Leader-only operations (decomposition, allocation, reallocation, code review, repository connection, retrospective, memory writes) are hidden from members in the dashboard and enforced by the API.

## Verified So Far

- Full Playwright suite passes: registration/login, workspace and project/task CRUD, dependency editing, AI plan approval, delay analysis, allocation recommendation, GitHub connect/sync, PR review with diff retrieval, project isolation, invitation acceptance with the test mail sink, and cross-account Socket.IO chat (`client npm run test:e2e`).
- Server test suite passes 10/10 and exits cleanly without opening a database connection (`server npm test`).
- Client lint and production build pass (`client npm run lint`, `client npm run build`).
- Manual smoke test against the live database passed for ownership isolation, CSRF rejection, dependency blocking, cascade deletion, and cookie flags.
- Dashboard consistency pass: project cards and "My Tasks" share a single task source, project switches clear per-project AI/GitHub fields, existing GitHub connections prefill on selection, inline editing supports multiple dependencies, chat history is strictly project-scoped (REST and Socket.IO rooms), and unrelated actions no longer disable chat/GitHub controls.
- Final auth/UX pass: client password rules match the server, registration auto-logs in and lands on the dashboard, login/register/session checks use abort timeouts, invitation acceptance auto-completes after login, and repeated "Done" status updates no longer reset `completedAt`.

## Remaining Work

1. Add database-backed integration tests (disposable MongoDB) for route authorization, duplicate names, dependency cycles, and approval roles. Current automated coverage is unit/security tests plus browser E2E.
2. Exercise live GitHub issue creation only against a designated sandbox repository. The E2E suite verifies the connection guard and code review path without creating issues.
3. Move embedding, decomposition, retrospective, and review calls to a queue with retries if traffic grows; they are currently synchronous with timeouts and fallbacks.
4. Replace the in-memory rate-limit store with Redis when running multiple API instances.
5. Deploy review: MongoDB indexes/backups, least-privilege `GITHUB_TOKEN`, managed secrets, SMTP reputation, HTTPS-only cookies, Socket.IO sticky sessions or a proxy that supports WebSockets.
6. Deployment steps for Vercel + Render + Atlas are in `docs/DEPLOYMENT.md`. Production uses a `SameSite=None; Secure` cookie for cross-site hosting; if third-party cookie blocking is a concern, serve the client and API from the same site and restore `SameSite=Strict`.
7. Treat dynamic allocation, fairness, delay analysis, and skill gaps as explainable heuristics until sufficient historical data exists for model training.

## Local Setup

1. Install Node.js 20.19+ or 22.12+ and configure a MongoDB database.
2. Copy `server/.env.example` to `server/.env` and set real local credentials. Never commit `server/.env`.
3. Install dependencies with `npm install` in both `server` and `client`.
4. Run `npm run dev` in `server` and `client` terminals.
5. Open the Vite URL (normally `http://localhost:5173`).

Required server settings: `MONGODB_URI`, `SESSION_SECRET` (at least 32 characters), and `CLIENT_URL` (comma-separated allow-list). Optional limits: `AUTH_RATE_LIMIT_MAX`, `API_RATE_LIMIT_MAX`, `AI_RATE_LIMIT_MAX`. Integrations use `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_EMBEDDING_MODEL`, `GITHUB_TOKEN`, and SMTP variables. Keep real values local/secret-managed.

## Verification Commands

```powershell
cd client
npm run lint
npm run build
npm run test:e2e

cd ../server
npm test
```

The Playwright test uses `client/.env.e2e` and the test mail sink. Do not set `EMAIL_TEST_MODE=true` in production.
