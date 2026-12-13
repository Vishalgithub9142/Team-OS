import express from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";

import { requireAuth } from "../middlewares/auth.js";
import { requireWorkspaceRole } from "../middlewares/WorkspaceAuth.js";
import { clientKeyGenerator } from "../middlewares/rateLimit.js";
import { validateObjectIdParams } from "../middlewares/validate.js";
import GitHubConnection from "../models/GitHubConnection.js";
import Project from "../models/Project.js";

const router = express.Router();
router.use(requireAuth);
router.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 120,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: clientKeyGenerator,
    message: {
      success: false,
      message: "GitHub request limit reached. Please try again later.",
    },
  })
);

const ownerSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[A-Za-z0-9-]+$/, "Invalid GitHub owner.");

const repoSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^(?!.*\.\.)[A-Za-z0-9_.-]+$/, "Invalid GitHub repository.");

const TIMEOUT_MS = 20_000;

async function githubFetch(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function githubHeaders() {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "TeamOS-AI",
    "X-GitHub-Api-Version": "2022-11-28",
  };

  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  return headers;
}

async function findProject(workspaceId, projectId) {
  if (!mongoose.isValidObjectId(projectId)) return null;
  return Project.findOne({ _id: projectId, workspaceId }).select("_id name");
}

router.get(
  "/:workspaceId/github/repos",
  requireWorkspaceRole("owner", "admin"),
  async (req, res, next) => {
    try {
      const parsed = z
        .object({ username: ownerSchema })
        .safeParse({ username: req.query.username });

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "A valid GitHub username is required.",
        });
      }

      const response = await githubFetch(
        `https://api.github.com/users/${encodeURIComponent(
          parsed.data.username
        )}/repos?per_page=20&sort=updated`,
        { headers: githubHeaders() }
      );

      if (!response.ok) {
        return res.status(response.status === 404 ? 404 : 502).json({
          success: false,
          message: "GitHub repository lookup failed.",
        });
      }

      const repos = await response.json();

      return res.json({
        success: true,
        repos: repos.map((repo) => ({
          name: repo.name,
          fullName: repo.full_name,
          url: repo.html_url,
          description: repo.description,
          updatedAt: repo.updated_at,
          private: repo.private,
        })),
      });
    } catch (error) {
      return next(error);
    }
  }
);

router.put(
  "/:workspaceId/projects/:projectId/github/connect",
  requireWorkspaceRole("owner", "admin"),
  validateObjectIdParams("projectId"),
  async (req, res, next) => {
    try {
      const parsed = z
        .object({
          owner: ownerSchema,
          repository: repoSchema,
          defaultBranch: z.string().trim().min(1).max(100).optional(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid repository details.",
        });
      }

      const project = await findProject(
        req.params.workspaceId,
        req.params.projectId
      );

      if (!project) {
        return res.status(404).json({
          success: false,
          message: "Project not found.",
        });
      }

      let defaultBranch = parsed.data.defaultBranch;

      if (!defaultBranch) {
        const repositoryResponse = await githubFetch(
          `https://api.github.com/repos/${encodeURIComponent(
            parsed.data.owner
          )}/${encodeURIComponent(parsed.data.repository)}`,
          { headers: githubHeaders() }
        );

        if (!repositoryResponse.ok) {
          return res.status(repositoryResponse.status === 404 ? 404 : 502).json({
            success: false,
            message: "Unable to read GitHub repository details.",
          });
        }

        const repositoryData = await repositoryResponse.json();
        defaultBranch = repositoryData.default_branch || "main";
      }

      const connection = await GitHubConnection.findOneAndUpdate(
        {
          workspaceId: req.params.workspaceId,
          projectId: project._id,
        },
        {
          $set: {
            owner: parsed.data.owner,
            repository: parsed.data.repository,
            defaultBranch,
          },
        },
        { upsert: true, returnDocument: "after", runValidators: true }
      );

      return res.json({ success: true, connection });
    } catch (error) {
      return next(error);
    }
  }
);

router.get(
  "/:workspaceId/projects/:projectId/github/connect",
  requireWorkspaceRole(),
  validateObjectIdParams("projectId"),
  async (req, res, next) => {
    try {
      const connection = await GitHubConnection.findOne({
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
      });

      return res.json({ success: true, connection });
    } catch (error) {
      return next(error);
    }
  }
);

router.get(
  "/:workspaceId/projects/:projectId/github/sync",
  requireWorkspaceRole(),
  validateObjectIdParams("projectId"),
  async (req, res, next) => {
    try {
      const connection = await GitHubConnection.findOne({
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
      });

      if (!connection) {
        return res.status(404).json({
          success: false,
          message: "GitHub repository is not connected.",
        });
      }

      const baseUrl = `https://api.github.com/repos/${encodeURIComponent(
        connection.owner
      )}/${encodeURIComponent(connection.repository)}`;

      const [commitsResponse, pullsResponse] = await Promise.all([
        githubFetch(
          `${baseUrl}/commits?per_page=20&sha=${encodeURIComponent(
            connection.defaultBranch || "main"
          )}`,
          { headers: githubHeaders() }
        ),
        githubFetch(`${baseUrl}/pulls?per_page=20&state=all`, {
          headers: githubHeaders(),
        }),
      ]);

      if (!commitsResponse.ok || !pullsResponse.ok) {
        return res.status(502).json({
          success: false,
          message: "GitHub synchronization failed.",
        });
      }

      const [commits, pulls] = await Promise.all([
        commitsResponse.json(),
        pullsResponse.json(),
      ]);

      return res.json({
        success: true,
        repository: `${connection.owner}/${connection.repository}`,
        commits: commits.map((commit) => ({
          sha: commit.sha,
          message: commit.commit?.message,
          author: commit.commit?.author?.name,
          url: commit.html_url,
          date: commit.commit?.author?.date,
        })),
        pullRequests: pulls.map((pull) => ({
          number: pull.number,
          title: pull.title,
          state: pull.state,
          url: pull.html_url,
          author: pull.user?.login,
          updatedAt: pull.updated_at,
        })),
      });
    } catch (error) {
      return next(error);
    }
  }
);

router.post(
  "/:workspaceId/github/repos/:owner/:repo/issues",
  requireWorkspaceRole("owner", "admin"),
  async (req, res, next) => {
    try {
      const params = z
        .object({ owner: ownerSchema, repo: repoSchema })
        .safeParse(req.params);

      const parsed = z
        .object({
          title: z.string().trim().min(2).max(200),
          body: z.string().trim().max(2000).optional(),
        })
        .safeParse(req.body);

      if (!params.success || !parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid issue details.",
        });
      }

      // Only allow issue creation on repositories this workspace connected.
      // This prevents the server token from being used against arbitrary repos.
      const connection = await GitHubConnection.findOne({
        workspaceId: req.params.workspaceId,
        owner: params.data.owner,
        repository: params.data.repo,
      }).collation({ locale: "en", strength: 2 });

      if (!connection) {
        return res.status(403).json({
          success: false,
          message: "Connect this repository to a project before creating issues.",
        });
      }

      if (!process.env.GITHUB_TOKEN) {
        return res.status(503).json({
          success: false,
          message: "GITHUB_TOKEN is not configured.",
        });
      }

      const response = await githubFetch(
        `https://api.github.com/repos/${encodeURIComponent(
          params.data.owner
        )}/${encodeURIComponent(params.data.repo)}/issues`,
        {
          method: "POST",
          headers: {
            ...githubHeaders(),
            Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
          },
          body: JSON.stringify({
            title: parsed.data.title,
            body: parsed.data.body || "",
          }),
        }
      );

      const issue = await response.json();

      if (!response.ok) {
        return res.status(502).json({
          success: false,
          message: "GitHub issue creation failed.",
        });
      }

      return res.status(201).json({
        success: true,
        issue: {
          number: issue.number,
          title: issue.title,
          url: issue.html_url,
        },
      });
    } catch (error) {
      return next(error);
    }
  }
);

export default router;
