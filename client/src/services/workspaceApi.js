const configuredApiUrl = import.meta.env.VITE_API_URL || "http://localhost:5000";

export const API_URL = configuredApiUrl.replace(/\/+$/, "");

async function request(endpoint, options = {}) {
  const { timeoutMs = 30_000, signal, ...fetchOptions } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;

  try {
    response = await fetch(`${API_URL}${endpoint}`, {
      ...fetchOptions,
      credentials: "include",
      signal: signal || controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...fetchOptions.headers,
      },
    });
  } catch (error) {
    if (error.name === "AbortError") {
      const timeoutError = new Error("The request timed out. Please try again.");
      timeoutError.status = 0;
      throw timeoutError;
    }

    const networkError = new Error(
      "Unable to reach the server. Check your connection and try again."
    );
    networkError.status = 0;
    throw networkError;
  } finally {
    clearTimeout(timer);
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.message || "Something went wrong.");
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export const workspaceApi = {
  getMe() {
    return request("/api/auth/me");
  },

  updateProfile(payload) {
    return request("/api/auth/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  logout() {
    return request("/api/auth/logout", { method: "POST" });
  },

  getWorkspaces() {
    return request("/api/workspaces");
  },

  createWorkspace(payload) {
    return request("/api/workspaces", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getMembers(workspaceId) {
    return request(`/api/workspaces/${workspaceId}/members`);
  },

  inviteMember(workspaceId, payload) {
    return request(`/api/workspaces/${workspaceId}/invitations`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getInvitations(workspaceId) {
    return request(`/api/workspaces/${workspaceId}/invitations`);
  },

  revokeInvitation(workspaceId, invitationId) {
    return request(
      `/api/workspaces/${workspaceId}/invitations/${invitationId}`,
      { method: "DELETE" }
    );
  },

  changeRole(workspaceId, userId, role) {
    return request(
      `/api/workspaces/${workspaceId}/members/${userId}/role`,
      {
        method: "PATCH",
        body: JSON.stringify({ role }),
      }
    );
  },

  removeMember(workspaceId, userId) {
    return request(
      `/api/workspaces/${workspaceId}/members/${userId}`,
      { method: "DELETE" }
    );
  },

  getProjects(workspaceId) {
    return request(`/api/workspaces/${workspaceId}/projects`);
  },

  createProject(workspaceId, payload) {
    return request(`/api/workspaces/${workspaceId}/projects`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateProject(workspaceId, projectId, payload) {
    return request(`/api/workspaces/${workspaceId}/projects/${projectId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  deleteProject(workspaceId, projectId) {
    return request(`/api/workspaces/${workspaceId}/projects/${projectId}`, {
      method: "DELETE",
    });
  },

  getTasks(workspaceId, projectId, includePending = false) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/tasks${
        includePending ? "?includePending=true" : ""
      }`
    );
  },

  createTask(workspaceId, projectId, payload) {
    return request(`/api/workspaces/${workspaceId}/projects/${projectId}/tasks`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateTask(workspaceId, projectId, taskId, payload) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
  },

  reviewTaskApproval(workspaceId, projectId, taskId, payload) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/approval`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
  },

  deleteTask(workspaceId, projectId, taskId) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}`,
      { method: "DELETE" }
    );
  },

  getChat(workspaceId, projectId = null) {
    const query = projectId
      ? `?projectId=${encodeURIComponent(projectId)}`
      : "";
    return request(`/api/workspaces/${workspaceId}/chat${query}`);
  },

  sendChat(workspaceId, payload) {
    return request(`/api/workspaces/${workspaceId}/chat`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  decomposeProject(workspaceId, projectId, payload = {}) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/decompose`,
      {
        method: "POST",
        body: JSON.stringify(payload),
        timeoutMs: 60_000,
      }
    );
  },

  addProjectMemory(workspaceId, projectId, payload) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/memory`,
      {
        method: "POST",
        body: JSON.stringify(payload),
        timeoutMs: 45_000,
      }
    );
  },

  searchProjectMemory(workspaceId, projectId, query) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/memory/search?q=${encodeURIComponent(
        query
      )}`,
      { timeoutMs: 45_000 }
    );
  },

  getWorkload(workspaceId, projectId) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/workload`
    );
  },

  getDynamicReallocationRecommendations(workspaceId, projectId) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/reallocation-recommendations`
    );
  },

  getAllocationRecommendations(workspaceId, projectId, taskId) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/allocation?taskId=${encodeURIComponent(
        taskId
      )}`
    );
  },

  getDeliveryAnalysis(workspaceId, projectId) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/delivery-analysis`
    );
  },

  getCriticalPath(workspaceId, projectId) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/critical-path`
    );
  },

  askMentor(workspaceId, projectId, question) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/mentor`,
      {
        method: "POST",
        body: JSON.stringify({ question }),
        timeoutMs: 60_000,
      }
    );
  },

  getGitHubRepos(workspaceId, username) {
    return request(
      `/api/workspaces/${workspaceId}/github/repos?username=${encodeURIComponent(
        username
      )}`,
      { timeoutMs: 45_000 }
    );
  },

  createGitHubIssue(workspaceId, owner, repo, payload) {
    return request(
      `/api/workspaces/${workspaceId}/github/repos/${encodeURIComponent(
        owner
      )}/${encodeURIComponent(repo)}/issues`,
      {
        method: "POST",
        body: JSON.stringify(payload),
        timeoutMs: 45_000,
      }
    );
  },

  getActivity(workspaceId) {
    return request(`/api/workspaces/${workspaceId}/activity`);
  },

  getNotifications(workspaceId) {
    return request(`/api/workspaces/${workspaceId}/notifications`);
  },

  markNotificationRead(workspaceId, notificationId) {
    return request(
      `/api/workspaces/${workspaceId}/notifications/${notificationId}/read`,
      { method: "POST" }
    );
  },

  getDependencies(workspaceId, projectId) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/dependencies`
    );
  },

  updateTaskStatus(workspaceId, projectId, taskId, payload) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/status`,
      { method: "PATCH", body: JSON.stringify(payload) }
    );
  },

  getReallocationCandidates(workspaceId, projectId, taskId) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/reallocation`,
      { method: "POST" }
    );
  },

  approveReallocation(workspaceId, projectId, taskId, assigneeId) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/reallocation/approve`,
      { method: "PATCH", body: JSON.stringify({ assigneeId }) }
    );
  },

  getSkillGaps(workspaceId, projectId) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/skill-gaps`
    );
  },

  createRetrospective(workspaceId, projectId) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/retrospective`,
      { method: "POST", body: "{}", timeoutMs: 60_000 }
    );
  },

  createCodeReview(workspaceId, projectId, payload) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/code-review`,
      {
        method: "POST",
        body: JSON.stringify(payload),
        timeoutMs: 60_000,
      }
    );
  },

  connectGitHubProject(workspaceId, projectId, payload) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/github/connect`,
      {
        method: "PUT",
        body: JSON.stringify(payload),
        timeoutMs: 45_000,
      }
    );
  },

  syncGitHubProject(workspaceId, projectId) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/github/sync`,
      { timeoutMs: 45_000 }
    );
  },

  getGitHubConnection(workspaceId, projectId) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/github/connect`
    );
  },

  getDelayHistory(workspaceId, projectId) {
    return request(
      `/api/workspaces/${workspaceId}/projects/${projectId}/delay-history`
    );
  },

  acceptInvitation(token) {
    return request("/api/workspaces/accept", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
  },
};
