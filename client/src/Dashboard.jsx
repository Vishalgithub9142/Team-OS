import { useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Bell,
  BrainCircuit,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  FolderKanban,
  LayoutDashboard,
  MessageCircle,
  Pencil,
  Plus,
  Trash2,
  Search,
  Settings,
  Users,
  Zap,
} from "lucide-react";
import "./App.css";

import { useNavigate } from "react-router-dom";
import { API_URL, workspaceApi } from "./services/workspaceApi";
import { io } from "socket.io-client";

const navItems = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Projects", icon: FolderKanban },
  { label: "My Tasks", icon: CheckCircle2 },
  { label: "Team", icon: Users },
  { label: "Chat", icon: MessageCircle },
];

const columns = ["Todo", "In Progress", "Done"];

function dedupeProjects(projects) {
  const byId = new Map();

  for (const project of projects || []) {
    if (project?._id) byId.set(project._id, project);
  }

  return [...byId.values()];
}

function App() {
  const [tasks, setTasks] = useState([]);
  const [workspaceTasks, setWorkspaceTasks] = useState([]);
  const [myTasksLoading, setMyTasksLoading] = useState(false);
  const [projects, setProjects] = useState([]);
  const [workspaces, setWorkspaces] = useState([]);
  const [workspace, setWorkspace] = useState(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [activeProject, setActiveProject] = useState("");
  const [activeNav, setActiveNav] = useState("Overview");
  const [showForm, setShowForm] = useState(false);
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [projectDeadline, setProjectDeadline] = useState("");
  const [projectPriority, setProjectPriority] = useState("Medium");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [taskEstimate, setTaskEstimate] = useState("");
  const [taskRequiredSkills, setTaskRequiredSkills] = useState("");
  const [taskDependencies, setTaskDependencies] = useState([]);
  const [taskAssigneeId, setTaskAssigneeId] = useState("");
  const [currentUser, setCurrentUser] = useState(null);
  const [members, setMembers] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatDraft, setChatDraft] = useState("");
  const [typingUser, setTypingUser] = useState("");
  const [mentorQuestion, setMentorQuestion] = useState("");
  const [mentorAnswer, setMentorAnswer] = useState("");
  const [mentorSources, setMentorSources] = useState([]);
  const [decomposeSuggestions, setDecomposeSuggestions] = useState([]);
  const [memoryQuery, setMemoryQuery] = useState("");
  const [memoryTitle, setMemoryTitle] = useState("");
  const [memoryContent, setMemoryContent] = useState("");
  const [dependencyTasks, setDependencyTasks] = useState([]);
  const [blockedTasks, setBlockedTasks] = useState([]);
  const [reallocationCandidates, setReallocationCandidates] = useState([]);
  const [memoryMatches, setMemoryMatches] = useState([]);
  const [workload, setWorkload] = useState([]);
  const [fairnessIndex, setFairnessIndex] = useState(null);
  const [fairnessWarnings, setFairnessWarnings] = useState([]);
  const [dynamicReallocations, setDynamicReallocations] = useState([]);
  const [criticalPath, setCriticalPath] = useState(null);
  const [githubOwner, setGithubOwner] = useState("");
  const [githubRepository, setGithubRepository] = useState("");
  const [githubSync, setGithubSync] = useState(null);
  const [githubIssueTitle, setGithubIssueTitle] = useState("");
  const [profileDraft, setProfileDraft] = useState({ name: "", bio: "", skills: "", skillLevels: "", availability: 100, githubUsername: "", avatarUrl: "" });
  const [allocationTaskId, setAllocationTaskId] = useState("");
  const [allocationRecommendations, setAllocationRecommendations] = useState([]);
  const [deliveryAnalysis, setDeliveryAnalysis] = useState(null);
  const [delayHistory, setDelayHistory] = useState(null);
  const [skillGaps, setSkillGaps] = useState([]);
  const [retrospective, setRetrospective] = useState(null);
  const [codeReview, setCodeReview] = useState(null);
  const [codeReviewMeta, setCodeReviewMeta] = useState(null);
  const [codeReviewPullRequest, setCodeReviewPullRequest] = useState("");
  const [codeReviewDiff, setCodeReviewDiff] = useState("");
  const [activity, setActivity] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState("");
  const [editingProjectName, setEditingProjectName] = useState("");
  const [editingTaskId, setEditingTaskId] = useState("");
  const [editingTaskTitle, setEditingTaskTitle] = useState("");
  const [editingTaskDependencies, setEditingTaskDependencies] = useState([]);
  const [editingTaskAssignee, setEditingTaskAssignee] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [feedback, setFeedback] = useState({ type: "", text: "" });
  const socketRef = useRef(null);
  const typingTimer = useRef(null);
  const chatEndRef = useRef(null);
  const projectSectionRef = useRef(null);
  const pendingScrollRef = useRef("");
  const dataVersionRef = useRef(0);
  const busyKeysRef = useRef(new Set());
  const navigate = useNavigate();

  function markDataChanged() {
    dataVersionRef.current += 1;
  }

  function markBusy(key) {
    busyKeysRef.current.add(key);
    setBusyAction(key);
  }

  function clearBusy(key) {
    busyKeysRef.current.delete(key);
    setBusyAction(busyKeysRef.current.size ? [...busyKeysRef.current][0] : "");
  }

  function showError(error) {
    setFeedback({
      type: "error",
      text: error?.message || "Something went wrong. Please try again.",
    });
  }

  function showSuccess(text) {
    setFeedback({ type: "success", text });
  }

  async function withBusy(key, operation, successText = "") {
    // Only block a repeated invocation of the same action. Blocking every
    // action globally silently drops user clicks while another request (for
    // example a slow task save) is still in flight.
    if (busyKeysRef.current.has(key)) return undefined;
    markBusy(key);
    setFeedback({ type: "", text: "" });

    try {
      const result = await operation();
      if (successText) showSuccess(successText);
      return result;
    } catch (error) {
      showError(error);
      return undefined;
    } finally {
      clearBusy(key);
    }
  }

  function resetWorkspaceScopedState() {
    setMembers([]);
    setProjects([]);
    setTasks([]);
    setWorkspaceTasks([]);
    setActiveProject("");
    setChatMessages([]);
    setDecomposeSuggestions([]);
    setDependencyTasks([]);
    setBlockedTasks([]);
    setReallocationCandidates([]);
    setMemoryMatches([]);
    setWorkload([]);
    setFairnessIndex(null);
    setFairnessWarnings([]);
    setDynamicReallocations([]);
    setCriticalPath(null);
    setGithubSync(null);
    setAllocationRecommendations([]);
    setDeliveryAnalysis(null);
    setDelayHistory(null);
    setSkillGaps([]);
    setRetrospective(null);
    setCodeReview(null);
    setCodeReviewMeta(null);
    setGithubOwner("");
    setGithubRepository("");
    setGithubIssueTitle("");
    setAllocationTaskId("");
    setCodeReviewPullRequest("");
    setCodeReviewDiff("");
    setEditingTaskId("");
    setEditingTaskTitle("");
    setEditingTaskDependencies([]);
    setEditingTaskAssignee("");
    setActivity([]);
    setNotifications([]);
    setMentorAnswer("");
    setMentorSources([]);
  }

  async function fetchProjectTasks(
    workspaceId,
    projectId,
    knownProjects = projects
  ) {
    const version = dataVersionRef.current;

    const [taskResult, pendingResult] = await Promise.all([
      workspaceApi.getTasks(workspaceId, projectId),
      workspaceApi.getTasks(workspaceId, projectId, true),
    ]);

    if (dataVersionRef.current !== version) return;

    const project = knownProjects.find((item) => item._id === projectId);

    setTasks(
      (taskResult.tasks || []).map((task) => ({
        ...task,
        id: task._id,
        project: project?.name || "",
        projectId: task.projectId,
      }))
    );

    setDecomposeSuggestions(
      (pendingResult.tasks || []).filter(
        (task) => task.approvalStatus === "pending"
      )
    );
  }

  async function loadWorkspaceData(targetWorkspace) {
    if (!targetWorkspace?._id) {
      resetWorkspaceScopedState();
      return;
    }

    const version = dataVersionRef.current;

    const [memberResult, activityResult, notificationResult, projectResult] =
      await Promise.all([
        workspaceApi.getMembers(targetWorkspace._id),
        workspaceApi.getActivity(targetWorkspace._id),
        workspaceApi.getNotifications(targetWorkspace._id),
        workspaceApi.getProjects(targetWorkspace._id),
      ]);

    setMembers(memberResult.members || []);
    setActivity(activityResult.activity || []);
    setNotifications(notificationResult.notifications || []);

    const loadedProjects = projectResult.projects || [];

    // Merge instead of replacing so a project created while this request was
    // in flight is not overwritten by a stale response.
    setProjects((current) => {
      if (current.length === 0) return dedupeProjects(loadedProjects);

      const merged = new Map(
        loadedProjects.map((project) => [project._id, project])
      );
      for (const project of current) merged.set(project._id, project);
      return dedupeProjects([...merged.values()]);
    });

    // A project/task mutation happened while loading; keep the user's newer
    // selection and task list instead of resetting it.
    if (dataVersionRef.current !== version) return;

    const preferredProject =
      loadedProjects.find((project) => project._id === activeProject)?._id ||
      loadedProjects[0]?._id ||
      "";

    setActiveProject(preferredProject);

    if (preferredProject) {
      await fetchProjectTasks(
        targetWorkspace._id,
        preferredProject,
        loadedProjects
      );
    } else {
      setTasks([]);
      setDecomposeSuggestions([]);
    }
  }

  useEffect(() => {
    let active = true;

    async function loadInitialWorkspace() {
      try {
        const workspaceResult = await workspaceApi.getWorkspaces();
        if (!active) return;

        const loadedWorkspaces = workspaceResult.workspaces || [];
        setWorkspaces(loadedWorkspaces);

        const savedWorkspaceId = window.localStorage.getItem(
          "teamos.workspaceId"
        );
        const selectedWorkspace =
          loadedWorkspaces.find(
            (item) => item._id === savedWorkspaceId
          ) ||
          loadedWorkspaces[0] ||
          null;

        setWorkspace(selectedWorkspace);

        if (selectedWorkspace) {
          window.localStorage.setItem(
            "teamos.workspaceId",
            selectedWorkspace._id
          );
          await loadWorkspaceData(selectedWorkspace);
        }
      } catch (error) {
        if (active) showError(error);
      } finally {
        if (active) setWorkspaceLoading(false);
      }
    }

    loadInitialWorkspace();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    async function loadCurrentUser() {
      try {
        const response = await workspaceApi.getMe();
        setCurrentUser(response.user || null);
        if (response.user) {
          setProfileDraft({
            name: response.user.name || "",
            bio: response.user.bio || "",
            skills: (response.user.skills || []).join(", "),
            skillLevels: (response.user.skillLevels || [])
              .map((item) => `${item.skill}:${item.level}`)
              .join(", "),
            availability: response.user.availability ?? 100,
            githubUsername: response.user.githubUsername || "",
            avatarUrl: response.user.avatarUrl || "",
          });
        }
      } catch {
        setCurrentUser(null);
      }
    }

    loadCurrentUser();
  }, []);

  useEffect(() => {
    if (!workspace?._id) return;

    let active = true;

    const scope = activeProject || null;

    workspaceApi
      .getChat(workspace._id, scope)
      .then((result) => {
        if (!active) return;

        // Keep messages that arrived over the socket while this request was in
        // flight. Older messages from a different project are dropped by the
        // scope check so switching projects never mixes conversations.
        setChatMessages((current) => {
          const merged = new Map(
            (result.messages || []).map((message) => [message._id, message])
          );
          for (const message of current) {
            if ((message.projectId || null) === scope) {
              merged.set(message._id, message);
            }
          }
          return [...merged.values()].sort(
            (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
          );
        });
      })
      .catch((error) => {
        if (active) showError(error);
      });

    return () => {
      active = false;
    };
  }, [workspace?._id, activeProject]);

  useEffect(() => {
    if (!workspace?._id || !activeProject) return undefined;

    let active = true;

    workspaceApi
      .getGitHubConnection(workspace._id, activeProject)
      .then((result) => {
        if (!active || !result.connection) return;
        // Only populate from a real connection; an empty response must not
        // wipe values the user is currently typing.
        setGithubOwner(result.connection.owner || "");
        setGithubRepository(result.connection.repository || "");
      })
      .catch(() => {
        // A missing connection is not an error; the fields stay empty.
      });

    return () => {
      active = false;
    };
  }, [workspace?._id, activeProject]);

  useEffect(() => {
    if (!workspace?._id) return undefined;

    const socket = io(API_URL, { withCredentials: true });
    socketRef.current = socket;

    socket.emit(
      "join",
      { workspaceId: workspace._id, projectId: activeProject || null },
      (response) => {
        if (response && response.ok === false) {
          showError(new Error(response.message || "Unable to join chat."));
        }
      }
    );

    socket.on("chat-message", (message) => {
      // Ignore messages from other rooms (a socket may still receive a late
      // event from the room it just left).
      if ((message.projectId || null) !== (activeProject || null)) return;
      setChatMessages((current) => {
        if (current.some((item) => item._id === message._id)) return current;
        return [...current, message];
      });
    });

    socket.on("typing", ({ name } = {}) => {
      setTypingUser(name || "");
      window.clearTimeout(typingTimer.current);
      typingTimer.current = window.setTimeout(
        () => setTypingUser(""),
        2500
      );
    });

    socket.on("connect_error", () => {
      // The REST API remains usable; the next reconnect retries silently.
    });

    return () => {
      window.clearTimeout(typingTimer.current);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [workspace?._id, activeProject]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, typingUser]);

  useEffect(() => {
    if (!pendingScrollRef.current) return undefined;

    pendingScrollRef.current = "";
    const frame = window.requestAnimationFrame(() => {
      projectSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [activeNav]);

  useEffect(() => {
    if (!workspace?._id) return undefined;

    let active = true;

    Promise.all(
      projects.map((project) =>
        workspaceApi
          .getTasks(workspace._id, project._id)
          .then((result) => ({ project, tasks: result.tasks || [] }))
          .catch(() => ({ project, tasks: [] }))
      )
    )
      .then((results) => {
        if (!active) return;

        setWorkspaceTasks(
          results.flatMap(({ project, tasks: projectTasks }) =>
            projectTasks.map((task) => ({
              ...task,
              id: task._id,
              project: project.name,
              projectId: project._id,
            }))
          )
        );
      })
      .finally(() => {
        if (active) setMyTasksLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeNav, workspace?._id, projects]);

  async function switchWorkspace(nextWorkspaceId) {
    if (!nextWorkspaceId || nextWorkspaceId === workspace?._id) return;

    const nextWorkspace = workspaces.find(
      (item) => item._id === nextWorkspaceId
    );
    if (!nextWorkspace) return;

    markBusy("workspace");
    setFeedback({ type: "", text: "" });
    markDataChanged();
    setWorkspace(nextWorkspace);
    window.localStorage.setItem("teamos.workspaceId", nextWorkspace._id);
    resetWorkspaceScopedState();
    if (activeNav === "My Tasks") setMyTasksLoading(true);

    try {
      await loadWorkspaceData(nextWorkspace);
      showSuccess(`Switched to ${nextWorkspace.name}.`);
    } catch (error) {
      showError(error);
    } finally {
      clearBusy("workspace");
    }
  }

  function resetProjectInsights() {
    setDecomposeSuggestions([]);
    setMentorAnswer("");
    setMentorSources([]);
    setMemoryMatches([]);
    setDependencyTasks([]);
    setBlockedTasks([]);
    setReallocationCandidates([]);
    setWorkload([]);
    setFairnessIndex(null);
    setFairnessWarnings([]);
    setDynamicReallocations([]);
    setCriticalPath(null);
    setGithubSync(null);
    setAllocationRecommendations([]);
    setDeliveryAnalysis(null);
    setDelayHistory(null);
    setSkillGaps([]);
    setRetrospective(null);
    setCodeReview(null);
    setCodeReviewMeta(null);
    setAllocationTaskId("");
    setGithubOwner("");
    setGithubRepository("");
    setGithubIssueTitle("");
    setCodeReviewPullRequest("");
    setCodeReviewDiff("");
    setEditingTaskId("");
    setEditingTaskTitle("");
    setEditingTaskDependencies([]);
    setEditingTaskAssignee("");
  }

  async function loadProjectTasks(projectId, knownProjects) {
    if (!workspace?._id || !projectId) return;

    if (projectId !== activeProject) {
      resetProjectInsights();
    }

    try {
      await fetchProjectTasks(workspace._id, projectId, knownProjects);
    } catch (error) {
      showError(error);
    }
  }

  function resetTaskDraft() {
    setTaskTitle("");
    setTaskDescription("");
    setTaskDueDate("");
    setTaskEstimate("");
    setTaskRequiredSkills("");
    setTaskDependencies([]);
    setTaskAssigneeId("");
  }

  async function addTask(event) {
    event.preventDefault();

    const title = taskTitle.trim();
    if (!title) return;

    if (!workspace?._id || !activeProject) {
      showError(new Error("Create or select a project before adding tasks."));
      return;
    }

    markDataChanged();

    const result = await withBusy(
      "add-task",
      () =>
        workspaceApi.createTask(workspace._id, activeProject, {
          title,
          status: "Todo",
          priority: "Medium",
          description: taskDescription,
          dueDate: taskDueDate
            ? new Date(`${taskDueDate}T23:59:59.000Z`).toISOString()
            : null,
          estimateHours: taskEstimate ? Number(taskEstimate) : null,
          requiredSkills: taskRequiredSkills
            .split(",")
            .map((skill) => skill.trim())
            .filter(Boolean),
          dependencies: taskDependencies,
          // A task created from "My Tasks" should belong to the person who
          // created it, otherwise it would not appear in that view.
          assigneeId:
            taskAssigneeId ||
            (activeNav === "My Tasks" ? currentUserId : "") ||
            null,
        }),
      "Task created."
    );

    if (!result) return;

    // Invalidate any task-list fetch that may have started before this create
    // completed, so its stale response cannot replace the new task.
    markDataChanged();

    const project = projects.find((item) => item._id === activeProject);
    setTasks((current) => {
      const createdTask = {
        ...result.task,
        id: result.task._id,
        project: project?.name || "",
        projectId: result.task.projectId,
      };
      // A background refresh may already contain this task; keep a single copy.
      return [
        createdTask,
        ...current.filter(
          (task) => task._id !== result.task._id && task.id !== result.task._id
        ),
      ];
    });

    resetTaskDraft();
    setShowForm(false);
  }

  async function moveTask(id, status, projectId = activeProject) {
    if (!workspace?._id || !projectId) return;

    markDataChanged();

    try {
      const result = await withBusy(
        "move-task",
        () =>
          workspaceApi.updateTaskStatus(
            workspace._id,
            projectId,
            id,
            { status }
          )
      );

      if (!result) return;

      const applyUpdate = (current) =>
        current.map((task) =>
          task.id === id || task._id === id
            ? { ...task, ...result.task, id: result.task._id }
            : task
        );

      setTasks(applyUpdate);
      setWorkspaceTasks(applyUpdate);
    } catch (error) {
      showError(error);
    }
  }

  async function addProject(event) {
    event.preventDefault();

    const name = projectName.trim();
    if (!name) return;

    let workspaceId = workspace?._id;

    if (!workspaceId) {
      const workspaceResult = await workspaceApi.getWorkspaces();
      workspaceId = workspaceResult.workspaces?.[0]?._id;
      if (workspaceId) setWorkspace(workspaceResult.workspaces[0]);
    }

    if (!workspaceId) {
      showError(new Error("Create a workspace before adding projects."));
      return;
    }

    markDataChanged();

    const result = await withBusy(
      "add-project",
      () =>
        workspaceApi.createProject(workspaceId, {
          name,
          description: projectDescription.trim(),
          deadline: projectDeadline
            ? new Date(`${projectDeadline}T23:59:59.000Z`).toISOString()
            : null,
          priority: projectPriority,
        }),
      "Project created."
    );

    if (!result) return;

    setProjects((current) => dedupeProjects([result.project, ...current]));
    setActiveProject(result.project._id);
    resetProjectInsights();
    setTasks([]);
    setDecomposeSuggestions([]);
    setMentorAnswer("");
    setMentorSources([]);
    setProjectName("");
    setProjectDescription("");
    setProjectDeadline("");
    setProjectPriority("Medium");
    setShowProjectForm(false);
  }

  async function updateProjectName(project) {
    if (!workspace?._id || !editingProjectName.trim()) return;

    markDataChanged();

    const result = await withBusy(
      "update-project",
      () =>
        workspaceApi.updateProject(workspace._id, project._id, {
          name: editingProjectName.trim(),
        }),
      "Project updated."
    );

    if (!result) return;

    const nextProjects = projects.map((item) =>
      item._id === project._id ? result.project : item
    );

    setProjects(nextProjects);
    setEditingProjectId("");
    await loadProjectTasks(project._id, nextProjects);
  }

  async function deleteProject(projectId) {
    if (!workspace?._id) return;
    if (!window.confirm("Delete this project and all its tasks?")) return;

    markDataChanged();

    const result = await withBusy(
      "delete-project",
      () => workspaceApi.deleteProject(workspace._id, projectId),
      "Project deleted."
    );

    if (!result) return;

    const remaining = projects.filter(
      (project) => project._id !== projectId
    );
    setProjects(remaining);

    if (activeProject === projectId) {
      setActiveProject(remaining[0]?._id || "");
      setTasks([]);
      if (remaining[0]?._id) await loadProjectTasks(remaining[0]._id);
    }
  }

  async function updateTaskTitle(task) {
    if (!workspace?._id || !activeProject || !editingTaskTitle.trim()) return;

    markDataChanged();

    const result = await withBusy(
      "update-task",
      () =>
        workspaceApi.updateTask(workspace._id, activeProject, task._id, {
          title: editingTaskTitle.trim(),
          dependencies: editingTaskDependencies,
          assigneeId: editingTaskAssignee || null,
        }),
      "Task updated."
    );

    if (!result) return;

    // Close the editor immediately so stale inline controls cannot linger while
    // the refreshed task list is still loading.
    setEditingTaskId("");
    await loadProjectTasks(activeProject);
  }

  async function deleteTask(task) {
    if (!workspace?._id || !activeProject) return;
    if (!window.confirm("Delete this task?")) return;

    markDataChanged();

    const result = await withBusy(
      "delete-task",
      () => workspaceApi.deleteTask(workspace._id, activeProject, task._id),
      "Task deleted."
    );

    if (!result) return;

    await loadProjectTasks(activeProject);
  }

  async function reviewDecomposeTask(task, approvalStatus) {
    if (!workspace?._id || !activeProject) return;

    markDataChanged();

    const result = await withBusy(
      "approval",
      () =>
        workspaceApi.reviewTaskApproval(
          workspace._id,
          activeProject,
          task._id,
          { approvalStatus }
        ),
      approvalStatus === "approved" ? "Task approved." : "Task rejected."
    );

    if (!result) return;

    setDecomposeSuggestions((current) =>
      current.filter((item) => item._id !== task._id)
    );
    if (approvalStatus === "approved") {
      await loadProjectTasks(activeProject);
    }
  }

  async function editDecomposeTask(task) {
    const title = window.prompt("Edit generated task title", task.title);
    if (!title?.trim() || !workspace?._id || !activeProject) return;

    const result = await withBusy(
      "edit-approval",
      () =>
        workspaceApi.updateTask(workspace._id, activeProject, task._id, {
          title: title.trim(),
        }),
      "Suggestion updated."
    );

    if (!result) return;

    setDecomposeSuggestions((current) =>
      current.map((item) =>
        item._id === task._id ? result.task : item
      )
    );
  }

  function handleChatDraftChange(value) {
    setChatDraft(value);
    if (value && socketRef.current) {
      socketRef.current.emit("typing", { projectId: activeProject || null });
    }
  }

  async function sendChat(event) {
    event.preventDefault();
    if (!chatDraft.trim() || !workspace?._id) return;

    const draft = chatDraft.trim();

    const result = await withBusy("chat", () =>
      workspaceApi.sendChat(workspace._id, {
        text: draft,
        projectId: activeProject || null,
      })
    );

    if (!result) return;

    setChatMessages((current) =>
      current.some((item) => item._id === result.message._id)
        ? current
        : [...current, result.message]
    );
    setChatDraft("");
  }

  async function decomposeProject() {
    if (!workspace?._id || !activeProject) {
      showError(new Error("Select a project first."));
      return;
    }

    const result = await withBusy(
      "decompose",
      () => workspaceApi.decomposeProject(workspace._id, activeProject),
      "Plan generated. Review the suggestions below."
    );

    if (result) {
      setDecomposeSuggestions((current) => {
        const merged = new Map(
          current.map((suggestion) => [suggestion._id, suggestion])
        );
        for (const suggestion of result.suggestions || []) {
          merged.set(suggestion._id, suggestion);
        }
        return [...merged.values()];
      });
    }
  }

  async function askMentor(event) {
    event.preventDefault();
    if (!workspace?._id || !activeProject || !mentorQuestion.trim()) return;

    const result = await withBusy("mentor", () =>
      workspaceApi.askMentor(
        workspace._id,
        activeProject,
        mentorQuestion.trim()
      )
    );

    if (!result) return;

    setMentorAnswer(result.answer);
    setMentorSources(result.sources || []);
  }

  async function addProjectMemory(event) {
    event.preventDefault();
    if (
      !workspace?._id ||
      !activeProject ||
      !memoryTitle.trim() ||
      !memoryContent.trim()
    ) {
      return;
    }

    const result = await withBusy(
      "memory-add",
      () =>
        workspaceApi.addProjectMemory(workspace._id, activeProject, {
          title: memoryTitle.trim(),
          content: memoryContent.trim(),
          type: "document",
        }),
      "Project memory saved."
    );

    if (!result) return;

    setMemoryTitle("");
    setMemoryContent("");
    await searchMemory({ preventDefault: () => {} });
  }

  async function searchMemory(event) {
    event.preventDefault();
    if (!workspace?._id || !activeProject) return;

    const result = await withBusy("memory-search", () =>
      workspaceApi.searchProjectMemory(
        workspace._id,
        activeProject,
        memoryQuery
      )
    );

    if (result) setMemoryMatches(result.matches || []);
  }

  async function loadDependencies() {
    if (!workspace?._id || !activeProject) return;

    const result = await withBusy("dependencies", () =>
      workspaceApi.getDependencies(workspace._id, activeProject)
    );

    if (!result) return;

    setDependencyTasks(result.tasks || []);
    setBlockedTasks(result.blocked || []);
  }

  async function scanDynamicReallocations() {
    if (!workspace?._id || !activeProject) return;

    const result = await withBusy("reallocation-scan", () =>
      workspaceApi.getDynamicReallocationRecommendations(
        workspace._id,
        activeProject
      )
    );

    if (result) setDynamicReallocations(result.recommendations || []);
  }

  async function approveDynamicReallocation(taskId, userId) {
    if (!workspace?._id || !activeProject) return;

    const result = await withBusy(
      "reallocation-approve",
      () =>
        workspaceApi.approveReallocation(
          workspace._id,
          activeProject,
          taskId,
          userId
        ),
      "Task reassigned."
    );

    if (!result) return;

    setDynamicReallocations((current) =>
      current.filter((item) => item.task._id !== taskId)
    );
    await loadProjectTasks(activeProject);
  }

  async function getReallocationCandidates() {
    if (!workspace?._id || !activeProject || !allocationTaskId) {
      showError(new Error("Select a task first."));
      return;
    }

    const result = await withBusy("reallocation-candidates", () =>
      workspaceApi.getReallocationCandidates(
        workspace._id,
        activeProject,
        allocationTaskId
      )
    );

    if (result) setReallocationCandidates(result.candidates || []);
  }

  async function approveReallocation(userId) {
    if (!workspace?._id || !activeProject || !allocationTaskId) return;

    const result = await withBusy(
      "reallocation-assign",
      () =>
        workspaceApi.approveReallocation(
          workspace._id,
          activeProject,
          allocationTaskId,
          userId
        ),
      "Task reassigned."
    );

    if (!result) return;

    setReallocationCandidates([]);
    await loadProjectTasks(activeProject);
  }

  async function markNotificationRead(notification) {
    if (!workspace?._id || notification.readAt) return;

    try {
      await workspaceApi.markNotificationRead(
        workspace._id,
        notification._id
      );
      setNotifications((current) =>
        current.map((item) =>
          item._id === notification._id
            ? { ...item, readAt: new Date() }
            : item
        )
      );
    } catch (error) {
      showError(error);
    }
  }

  async function getAllocationRecommendations() {
    if (!workspace?._id || !activeProject || !allocationTaskId) {
      showError(new Error("Select a task first."));
      return;
    }

    const result = await withBusy("allocation", () =>
      workspaceApi.getAllocationRecommendations(
        workspace._id,
        activeProject,
        allocationTaskId
      )
    );

    if (result) setAllocationRecommendations(result.recommendations || []);
  }

  async function loadAdvancedHistory() {
    if (!workspace?._id) return;

    const result = await withBusy("history", async () => {
      const [activityResult, notificationResult] = await Promise.all([
        workspaceApi.getActivity(workspace._id),
        workspaceApi.getNotifications(workspace._id),
      ]);
      return {
        activity: activityResult.activity || [],
        notifications: notificationResult.notifications || [],
      };
    });

    if (!result) return;

    setActivity(result.activity);
    setNotifications(result.notifications);
  }

  async function loadSkillGaps() {
    if (!workspace?._id || !activeProject) return;

    const result = await withBusy("skill-gaps", () =>
      workspaceApi.getSkillGaps(workspace._id, activeProject)
    );

    if (result) setSkillGaps(result.gaps || []);
  }

  async function createRetrospective() {
    if (!workspace?._id || !activeProject) return;

    const result = await withBusy(
      "retrospective",
      () => workspaceApi.createRetrospective(workspace._id, activeProject),
      "Retrospective generated."
    );

    if (result) setRetrospective(result.report);
  }

  async function connectGitHub(event) {
    event.preventDefault();
    if (
      !workspace?._id ||
      !activeProject ||
      !githubOwner.trim() ||
      !githubRepository.trim()
    ) {
      return;
    }

    const result = await withBusy(
      "github-connect",
      async () => {
        await workspaceApi.connectGitHubProject(
          workspace._id,
          activeProject,
          {
            owner: githubOwner.trim(),
            repository: githubRepository.trim(),
          }
        );
        return workspaceApi.syncGitHubProject(workspace._id, activeProject);
      },
      "GitHub repository connected."
    );

    if (result) setGithubSync(result);
  }

  async function syncGitHub() {
    if (!workspace?._id || !activeProject) return;

    const result = await withBusy(
      "github-sync",
      () => workspaceApi.syncGitHubProject(workspace._id, activeProject),
      "GitHub activity synced."
    );

    if (result) setGithubSync(result);
  }

  async function createGitHubIssue(event) {
    event.preventDefault();
    if (
      !workspace?._id ||
      !githubOwner.trim() ||
      !githubRepository.trim() ||
      !githubIssueTitle.trim()
    ) {
      return;
    }

    const result = await withBusy(
      "github-issue",
      () =>
        workspaceApi.createGitHubIssue(
          workspace._id,
          githubOwner.trim(),
          githubRepository.trim(),
          { title: githubIssueTitle.trim() }
        ),
      "GitHub issue created."
    );

    if (result) setGithubIssueTitle("");
  }

  async function runCodeReview(event) {
    event.preventDefault();
    if (
      !workspace?._id ||
      !activeProject ||
      !githubOwner.trim() ||
      !githubRepository.trim() ||
      !codeReviewPullRequest.trim()
    ) {
      showError(new Error("Enter a repository and pull request number."));
      return;
    }

    const result = await withBusy("code-review", () =>
      workspaceApi.createCodeReview(workspace._id, activeProject, {
        repository: `${githubOwner.trim()}/${githubRepository.trim()}`,
        pullRequest: Number(codeReviewPullRequest),
        diffSummary: codeReviewDiff,
      })
    );

    if (result) {
      setCodeReview(result.findings || []);
      setCodeReviewMeta(result);
    }
  }

  async function analyzeDelivery() {
    if (!workspace?._id || !activeProject) return;

    const result = await withBusy("delivery", async () => {
      const [analysisResult, historyResult] = await Promise.all([
        workspaceApi.getDeliveryAnalysis(workspace._id, activeProject),
        workspaceApi.getDelayHistory(workspace._id, activeProject),
      ]);
      return {
        analysis: analysisResult,
        history: historyResult.latest || null,
      };
    });

    if (!result) return;

    setDeliveryAnalysis(result.analysis);
    setDelayHistory(result.history);
  }

  async function assignRecommendedMember(userId) {
    if (!workspace?._id || !activeProject || !allocationTaskId) return;

    const result = await withBusy(
      "assign",
      () =>
        workspaceApi.updateTask(
          workspace._id,
          activeProject,
          allocationTaskId,
          { assigneeId: userId }
        ),
      "Task assigned."
    );

    if (!result) return;

    await loadProjectTasks(activeProject);
    setAllocationRecommendations([]);
  }

  async function analyzeWorkload() {
    if (!workspace?._id || !activeProject) return;

    const result = await withBusy("workload", async () => {
      const [workloadResult, pathResult] = await Promise.all([
        workspaceApi.getWorkload(workspace._id, activeProject),
        workspaceApi.getCriticalPath(workspace._id, activeProject),
      ]);
      return { workloadResult, pathResult };
    });

    if (!result) return;

    setWorkload(result.workloadResult.workload || []);
    setFairnessIndex(result.workloadResult.fairnessIndex ?? null);
    setFairnessWarnings(result.workloadResult.warnings || []);
    setCriticalPath(result.pathResult);
  }

  async function saveProfile(event) {
    event.preventDefault();

    const result = await withBusy(
      "profile",
      () =>
        workspaceApi.updateProfile({
          name: profileDraft.name,
          bio: profileDraft.bio,
          skills: profileDraft.skills
            .split(",")
            .map((skill) => skill.trim())
            .filter(Boolean),
          availability: Number(profileDraft.availability),
          githubUsername: profileDraft.githubUsername,
          avatarUrl: profileDraft.avatarUrl,
          skillLevels: profileDraft.skillLevels
            .split(",")
            .map((entry) => entry.trim())
            .filter(Boolean)
            .map((entry) => {
              const [skill, level] = entry.split(":");
              return {
                skill: skill?.trim(),
                level:
                  Number(level) >= 1 && Number(level) <= 5
                    ? Number(level)
                    : 1,
              };
            })
            .filter((item) => item.skill),
        }),
      "Profile saved."
    );

    if (result) setCurrentUser(result.user);
  }

  async function handleLogout() {
    try {
      await workspaceApi.logout();
      navigate("/login", { replace: true });
    } catch (error) {
      showError(error);
    }
  }

  const completed = tasks.filter((task) => task.status === "Done").length;
  const currentUserId = currentUser?.id;
  const isLeader =
    workspace?.role === "owner" || workspace?.role === "admin";
  const assignableMembers = members.filter(
    (member) =>
      member.user &&
      (isLeader || String(member.user._id) === String(currentUserId))
  );
  const activeProjectName =
    projects.find((project) => project._id === activeProject)?.name || "";
  // The board keeps the freshly loaded active project in `tasks`; keep that
  // list authoritative and take every other project from the workspace-wide
  // fetch. This keeps project cards and "My Tasks" in sync after edits without
  // waiting for a refetch.
  const allProjectTasks = [
    ...workspaceTasks.filter((task) => task.projectId !== activeProject),
    ...tasks,
  ];
  const myTasks = allProjectTasks.filter((task) => {
    const assigneeId =
      typeof task.assigneeId === "object"
        ? task.assigneeId?._id
        : task.assigneeId;
    return assigneeId && String(assigneeId) === String(currentUserId);
  });
  // Only render messages from the active scope so a slow fetch or a late
  // socket event from another project cannot leak into this conversation.
  const visibleChatMessages = chatMessages.filter(
    (message) => (message.projectId || null) === (activeProject || null)
  );

  return (
    <main className="app-shell">
      <aside className="sidebar soft-panel">
        <div className="brand">
          <div className="brand-icon">
            <BrainCircuit size={23} />
          </div>
          <div>
            <h2>
              TeamOS <span>AI</span>
            </h2>
            <p>Workspace intelligence</p>
          </div>
        </div>

        <div className="workspace-switcher soft-inset">
          <div className="workspace-avatar">
            {(workspace?.name || "W").charAt(0).toUpperCase()}
          </div>
          <div className="workspace-name">
            <strong>
              {workspace?.name ||
                (workspaceLoading ? "Loading workspace..." : "No workspace")}
            </strong>
            <small>
              {workspace
                ? `${members.length} member${members.length === 1 ? "" : "s"}`
                : "Create a workspace to get started"}
            </small>
          </div>
          <select
            className="workspace-select"
            aria-label="Switch workspace"
            value={workspace?._id || ""}
            onChange={(event) => switchWorkspace(event.target.value)}
            disabled={workspaces.length < 2 || busyAction === "workspace"}
          >
            {workspaces.length === 0 && <option value="">No workspaces</option>}
            {workspaces.map((item) => (
              <option key={item._id} value={item._id}>
                {item.name}
              </option>
            ))}
          </select>
          <ChevronDown size={16} />
        </div>

        <p className="section-label">WORKSPACE</p>
        <nav className="nav-list">
          {navItems.map(({ label, icon: Icon }) => (
            <button
              key={label}
              className={`nav-item ${activeNav === label ? "active" : ""}`}
              onClick={() => {
                setShowForm(false);
                if (label === "My Tasks") {
                  resetTaskDraft();
                  setMyTasksLoading(true);
                }
                if (label === "Projects") {
                  if (activeNav === "Projects") {
                    projectSectionRef.current?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    });
                  } else {
                    pendingScrollRef.current = "projects";
                  }
                }
                setActiveNav(label);
              }}
            >
              <Icon size={19} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <p className="section-label">INTELLIGENCE</p>
        <button
          className={`nav-item ${activeNav === "AI Assistant" ? "active" : ""}`}
          onClick={() => setActiveNav("AI Assistant")}
        >
          <BrainCircuit size={19} />
          <span>AI Assistant</span>
          <span className="new-tag">NEW</span>
        </button>

        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => setActiveNav("Settings")}>
            <Settings size={19} />
            <span>Settings</span>
          </button>
          <button className="nav-item" onClick={() => setActiveNav("Help")}>
            <CircleHelp size={19} />
            <span>Help & support</span>
          </button>

          <button className="logout-button" onClick={handleLogout}>Logout</button>
          
          <div className="profile soft-inset">
            <div className="profile-avatar">
              {currentUser?.name?.charAt(0)?.toUpperCase() || "U"}
            </div>
            <div className="workspace-name">
              <strong>{currentUser?.name || "User"}</strong>
              <small>{currentUser?.email || "Signed-in account"}</small>
            </div>
            <ChevronDown size={16} />
          </div>
        </div>
      </aside>

      <section className="main-content">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <span>/</span> <strong>{activeNav}</strong>
          </div>
          <div className="topbar-actions">
            <button className="icon-button soft-panel" aria-label="Search">
              <Search size={18} />
            </button>
            <button
              className="icon-button soft-panel notification-button"
              aria-label="Notifications"
              onClick={() => {
                setShowNotifications((current) => !current);
                loadAdvancedHistory();
              }}
            >
              <Bell size={18} />
              {notifications.filter((item) => !item.readAt).length > 0 && (
                <span className="notification-count">
                  {notifications.filter((item) => !item.readAt).length}
                </span>
              )}
            </button>
            {currentUser?.avatarUrl ? (
              <img
                className="profile-avatar member-avatar-image"
                src={currentUser.avatarUrl}
                alt=""
              />
            ) : (
              <div className="profile-avatar">
                {currentUser?.name?.charAt(0)?.toUpperCase() || "U"}
              </div>
            )}
          </div>
        </header>

        {showNotifications && (
          <div className="notification-panel soft-panel">
            <div className="section-header">
              <h2>Notifications</h2>
              <button className="move-button" type="button" onClick={() => setShowNotifications(false)}>Close</button>
            </div>
            {notifications.length === 0 && <p className="empty-column">No notifications yet.</p>}
            {busyAction === "history" && <p className="empty-column">Loading notifications...</p>}
            {notifications.map((notification) => (
              <button
                type="button"
                className={`notification-item ${notification.readAt ? "read" : ""}`}
                key={notification._id}
                onClick={() => markNotificationRead(notification)}
              >
                <strong>{notification.title}</strong>
                <span>{notification.message}</span>
              </button>
            ))}
          </div>
        )}

        <div className="page-content">
          {feedback.text && (
            <div
              className={`workspace-alert ${
                feedback.type === "success" ? "success" : "error"
              }`}
              role="status"
            >
              <span>{feedback.text}</span>
              <button
                type="button"
                onClick={() => setFeedback({ type: "", text: "" })}
              >
                Dismiss
              </button>
            </div>
          )}

          {workspaceLoading && (
            <div className="workspace-alert">Loading your workspace...</div>
          )}

          {!workspaceLoading && !workspace && (
            <div className="workspace-alert error">
              No workspace found for this account.{" "}
              <button
                type="button"
                onClick={() => navigate("/app/workspaces")}
              >
                Create a workspace
              </button>
            </div>
          )}

          <section className="welcome-row">
            <div>
              <p className="eyebrow">
                {new Date()
                  .toLocaleDateString(undefined, { weekday: "long" })
                  .toUpperCase()}
                {" / "}
                {(workspace?.name || "Your workspace").toUpperCase()}
              </p>
              <h1>
                Good to see you <span>👋</span>
              </h1>
              <p className="subtitle">
                Here's what's happening across {workspace?.name || "your workspace"}.
              </p>
            </div>
            <button
              className="primary-button"
              onClick={() => setShowForm(true)}
            >
              <Plus size={18} /> New task
            </button>
          </section>


          {(activeNav === "Overview" || activeNav === "Projects") && (
            <>
          <section className="stats-grid">
            <StatCard
              icon={<FolderKanban />}
              label="Total tasks"
              value={tasks.length}
              note={activeProjectName || "Select a project"}
              color="lavender"
            />
            <StatCard
              icon={<Activity />}
              label="In progress"
              value={tasks.filter((t) => t.status === "In Progress").length}
              note="Currently being worked on"
              color="mint"
            />
            <StatCard
              icon={<CheckCircle2 />}
              label="Completed"
              value={completed}
              note={
                tasks.length
                  ? `${Math.round((completed / tasks.length) * 100)}% complete`
                  : "Marked as done"
              }
              color="peach"
            />
            <StatCard
              icon={<Zap />}
              label="Pending approval"
              value={decomposeSuggestions.length}
              note="AI-generated tasks awaiting review"
              color="blue"
            />
          </section>

          <section className="section-heading" ref={projectSectionRef}>
            <div>
              <h2>Project workspace</h2>
              <p>Organize work and track progress.</p>
            </div>
            <button
              className="primary-button"
              type="button"
              onClick={() => setShowProjectForm(true)}
            >
              <Plus size={18} /> Create project
            </button>
          </section>

          <section className="projects-list">
            {projects.map((project) => {
              const projectTasks = allProjectTasks.filter(
                (task) =>
                  task.projectId === project._id ||
                  (!task.projectId && task.project === project.name),
              );
              const projectCompleted = projectTasks.filter(
                (task) => task.status === "Done",
              ).length;
              const progress = projectTasks.length
                ? Math.round((projectCompleted / projectTasks.length) * 100)
                : 0;

              return (
                <article
                  className={`project-card soft-panel ${
                    activeProject === project._id ? "project-active" : ""
                  }`}
                  key={project._id}
                  onClick={() => {
                    setActiveProject(project._id);
                    loadProjectTasks(project._id);
                  }}
                >
                  <div className="project-info">
                    <div className="project-icon">
                      <BrainCircuit size={23} />
                    </div>
                    <div>
                      {editingProjectId === project._id ? (
                        <div className="inline-edit-row">
                          <input
                            value={editingProjectName}
                            onChange={(event) => setEditingProjectName(event.target.value)}
                            autoFocus
                          />
                          <button type="button" className="move-button" onClick={(event) => { event.stopPropagation(); updateProjectName(project); }}>Save</button>
                          <button type="button" className="move-button" onClick={(event) => { event.stopPropagation(); setEditingProjectId(""); }}>Cancel</button>
                        </div>
                      ) : (
                        <h3>{project.name}</h3>
                      )}
                      <p>{project.description || "No project description added."}</p>
                      <small>
                        Priority: {project.priority}
                        {project.deadline
                          ? ` / Due ${formatDate(project.deadline)}`
                          : " / No deadline"}
                      </small>
                    </div>
                  </div>
                  <div className="project-actions">
                    <button type="button" aria-label={`Open ${project.name}`} onClick={(event) => { event.stopPropagation(); setActiveProject(project._id); loadProjectTasks(project._id); }}>
                      <ArrowUpRight size={15} />
                    </button>
                    {isLeader && (
                      <>
                        <button type="button" aria-label={`Edit ${project.name}`} onClick={(event) => { event.stopPropagation(); setEditingProjectId(project._id); setEditingProjectName(project.name); }}>
                          <Pencil size={15} />
                        </button>
                        <button type="button" aria-label={`Delete ${project.name}`} onClick={(event) => { event.stopPropagation(); deleteProject(project._id); }}>
                          <Trash2 size={15} />
                        </button>
                      </>
                    )}
                  </div>
                  <span className="status-pill">{project.status}</span>
                  <div className="progress-area">
                    <div className="progress-label">
                      <span>Task completion</span>
                      <strong>{progress}%</strong>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${progress}%` }} />
                    </div>
                    <small>{projectTasks.length} task(s)</small>
                  </div>
                </article>
              );
            })}
          </section>

          {showProjectForm && (
            <div
              role="presentation"
              onClick={(event) => {
                if (event.target === event.currentTarget) setShowProjectForm(false);
              }}
              style={{
                position: "fixed", inset: 0, zIndex: 1000,
                background: "rgba(35, 39, 58, 0.28)",
                display: "grid", placeItems: "center", padding: 20,
              }}
            >
              <form
                onSubmit={addProject}
                className="soft-panel"
                style={{
                  width: "min(100%, 480px)", padding: 28, borderRadius: 22,
                  background: "#edf0f8", display: "grid", gap: 14,
                }}
              >
                <div>
                  <h2 style={{ margin: 0 }}>Create a project</h2>
                  <p style={{ margin: "6px 0 0", color: "#777f93" }}>
                    Add a project to organize your team's work.
                  </p>
                </div>

                <label style={{ display: "grid", gap: 6 }}>
                  Project name <span aria-hidden="true">*</span>
                  <input
                    value={projectName}
                    onChange={(event) => setProjectName(event.target.value)}
                    placeholder="e.g. Customer portal"
                    maxLength={80}
                    required
                    autoFocus
                  />
                </label>

                <label style={{ display: "grid", gap: 6 }}>
                  Description
                  <textarea
                    value={projectDescription}
                    onChange={(event) => setProjectDescription(event.target.value)}
                    placeholder="What is this project about?"
                    maxLength={500}
                    rows={3}
                  />
                </label>

                <label style={{ display: "grid", gap: 6 }}>
                  Deadline
                  <input
                    type="date"
                    value={projectDeadline}
                    onChange={(event) => setProjectDeadline(event.target.value)}
                  />
                </label>

                <label style={{ display: "grid", gap: 6 }}>
                  Priority
                  <select
                    value={projectPriority}
                    onChange={(event) => setProjectPriority(event.target.value)}
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                  </select>
                </label>

                <div className="form-actions" style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setShowProjectForm(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="primary-button">
                    <Plus size={16} /> Create project
                  </button>
                </div>
              </form>
            </div>
          )}

          <section className="section-heading board-heading">
            <div>
              <h2>Task board</h2>
              <p>
                Viewing <strong>{activeProjectName}</strong>. Move tasks through your workflow.
              </p>
            </div>
            <div className="task-board-actions">
              <select
                className="project-switcher"
                value={activeProject}
                onChange={(event) => {
                  setActiveProject(event.target.value);
                  loadProjectTasks(event.target.value);
                }}
                aria-label="Select project"
              >
                {projects.map((project) => (
                  <option key={project._id} value={project._id}>
                    {project.name}
                  </option>
                ))}
              </select>
            <button
              className="secondary-button"
              onClick={() => setShowForm(true)}
            >
              <Plus size={17} /> Add task
            </button>
            </div>
          </section>

          {showForm && (
            <form className="task-form soft-panel" onSubmit={addTask}>
              <label htmlFor="task-title">Task title</label>
              <input
                id="task-title"
                autoFocus
                value={taskTitle}
                onChange={(event) => setTaskTitle(event.target.value)}
                placeholder="e.g. Implement workspace authentication"
                maxLength={160}
                required
              />
              <label htmlFor="task-description">Description</label>
              <textarea
                id="task-description"
                value={taskDescription}
                onChange={(event) => setTaskDescription(event.target.value)}
                placeholder="Task details"
                maxLength={2000}
              />
              <div className="task-form-grid">
                <label>Due date<input type="date" value={taskDueDate} onChange={(event) => setTaskDueDate(event.target.value)} /></label>
                <label>Estimate hours<input type="number" min="0" max="1000" value={taskEstimate} onChange={(event) => setTaskEstimate(event.target.value)} /></label>
                <label>Required skills<input value={taskRequiredSkills} onChange={(event) => setTaskRequiredSkills(event.target.value)} placeholder="react, node" /></label>
                <label>
                  Assignee
                  <select
                    value={taskAssigneeId}
                    onChange={(event) => setTaskAssigneeId(event.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {assignableMembers.map((member) => (
                      <option key={member.user._id} value={member.user._id}>
                        {member.user.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label htmlFor="task-dependencies">Dependencies</label>
              <select
                id="task-dependencies"
                multiple
                value={taskDependencies}
                onChange={(event) => setTaskDependencies([...event.target.selectedOptions].map((option) => option.value))}
              >
                {tasks.filter((task) => task.status !== "Done").map((task) => (
                  <option key={task._id} value={task._id}>{task.title}</option>
                ))}
              </select>
              <div className="form-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setShowForm(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="primary-button">
                  Create task
                </button>
              </div>
            </form>
          )}

          <section className="task-board">
            {columns.map((column) => {
              const columnTasks = tasks.filter(
                (task) =>
                  task.status === column && task.projectId === activeProject,
              );

              return (
                <div className="task-column" key={column}>
                  <div className="column-heading">
                    <div
                      className={`column-dot ${column.toLowerCase().replace(" ", "-")}`}
                    />
                    <h3>{column}</h3>
                    <span className="count-badge">{columnTasks.length}</span>
                  </div>

                  {columnTasks.map((task) => (
                    <article className="task-card soft-panel" key={task.id}>
                      <div className="task-card-top">
                        <span
                          className={`priority ${task.priority.toLowerCase()}`}
                        >
                          {task.priority}
                        </span>
                        <button
                          className="task-menu"
                          aria-label={`Move ${task.title} to next status`}
                          onClick={() => {
                            const next =
                              columns[
                                (columns.indexOf(task.status) + 1) %
                                  columns.length
                              ];
                            moveTask(task.id, next);
                          }}
                        >
                          <ArrowUpRight size={17} />
                        </button>
                      </div>
                      {editingTaskId === task._id ? (
                        <div className="inline-edit-row">
                          <input value={editingTaskTitle} onChange={(event) => setEditingTaskTitle(event.target.value)} autoFocus />
                          <select
                            value={editingTaskAssignee}
                            onChange={(event) => setEditingTaskAssignee(event.target.value)}
                            aria-label="Task assignee"
                          >
                            <option value="">Unassigned</option>
                            {assignableMembers.map((member) => (
                              <option key={member.user._id} value={member.user._id}>
                                {member.user.name}
                              </option>
                            ))}
                          </select>
                          <select
                            multiple
                            size={Math.min(
                              Math.max(tasks.length - 1, 2),
                              4
                            )}
                            style={{ minWidth: 180 }}
                            value={editingTaskDependencies}
                            onChange={(event) =>
                              setEditingTaskDependencies(
                                [...event.target.selectedOptions].map(
                                  (option) => option.value
                                )
                              )
                            }
                            aria-label="Task dependencies"
                          >
                            {tasks
                              .filter(
                                (candidate) => candidate._id !== task._id
                              )
                              .map((candidate) => (
                                <option
                                  key={candidate._id}
                                  value={candidate._id}
                                >
                                  {candidate.title}
                                </option>
                              ))}
                          </select>
                          <button type="button" className="move-button" onClick={() => updateTaskTitle(task)}>Save</button>
                          <button type="button" className="move-button" onClick={() => setEditingTaskId("")}>Cancel</button>
                        </div>
                      ) : (
                        <h4>{task.title}</h4>
                      )}
                      <p className="task-project">{task.project}</p>
                      <div className="task-card-actions">
                        <button type="button" aria-label={`Edit ${task.title}`} onClick={() => { setEditingTaskId(task._id); setEditingTaskTitle(task.title); setEditingTaskDependencies((task.dependencies || []).map((dependency) => typeof dependency === "string" ? dependency : dependency._id)); setEditingTaskAssignee(typeof task.assigneeId === "object" ? task.assigneeId?._id || "" : task.assigneeId || ""); }}>
                          <Pencil size={14} />
                        </button>
                        <button type="button" aria-label={`Delete ${task.title}`} onClick={() => deleteTask(task)}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <div className="task-footer">
                        <div className="task-assignee">
                          <div className="mini-avatar">
                            {typeof task.assigneeId === "object"
                              ? task.assigneeId?.name?.charAt(0)?.toUpperCase() || "?"
                              : "?"}
                          </div>
                          <span>
                            {typeof task.assigneeId === "object"
                              ? task.assigneeId?.name || "Unassigned"
                              : "Unassigned"}
                          </span>
                        </div>
                        <button
                          className="move-button"
                          onClick={() => {
                            const next =
                              columns[
                                (columns.indexOf(task.status) + 1) %
                                  columns.length
                              ];
                            moveTask(task.id, next);
                          }}
                        >
                          Move <ArrowUpRight size={14} />
                        </button>
                      </div>
                    </article>
                  ))}

                  {columnTasks.length === 0 && (
                    <div className="empty-column">No tasks here yet</div>
                  )}

                  <button
                    className="add-column-task"
                    onClick={() => setShowForm(true)}
                  >
                    <Plus size={16} /> Add task
                  </button>
                </div>
              );
            })}
          </section>
            </>
          )}

          {activeNav === "My Tasks" && (
            <section className="my-tasks-section">
              <div className="my-tasks-header">
                <div>
                  <h2>My tasks</h2>
                  <p>Tasks assigned to you across all projects.</p>
                </div>
                <button
                  className="secondary-button"
                  onClick={() => setShowForm(true)}
                >
                  <Plus size={17} /> Add task
                </button>
              </div>

              {showForm && (
                <form className="task-form soft-panel" onSubmit={addTask}>
                  {projects.length > 0 ? (
                    <>
                      <label htmlFor="my-task-project">Project</label>
                      <select
                        id="my-task-project"
                        value={activeProject}
                        onChange={(event) => {
                          setActiveProject(event.target.value);
                          loadProjectTasks(event.target.value);
                        }}
                      >
                        {projects.map((project) => (
                          <option key={project._id} value={project._id}>
                            {project.name}
                          </option>
                        ))}
                      </select>
                    </>
                  ) : (
                    <p className="empty-column">
                      Create a project before adding tasks.
                    </p>
                  )}
                  <label htmlFor="my-task-title">Task title</label>
                  <input
                    id="my-task-title"
                    autoFocus
                    value={taskTitle}
                    onChange={(event) => setTaskTitle(event.target.value)}
                    placeholder="e.g. Review project requirements"
                    maxLength={160}
                    required
                  />
                  <div className="form-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => setShowForm(false)}
                    >
                      Cancel
                    </button>
                    <button type="submit" className="primary-button">
                      Create task
                    </button>
                  </div>
                </form>
              )}

              {myTasksLoading && (
                <p className="empty-column">Loading your tasks...</p>
              )}

              {!myTasksLoading && myTasks.length === 0 && (
                <p className="empty-column">
                  No tasks are assigned to you yet. Assign a task to yourself
                  from the project board.
                </p>
              )}

              <section className="task-board my-tasks-board">
                {columns.map((column) => {
                  const columnTasks = myTasks.filter(
                    (task) => task.status === column
                  );

                  return (
                    <div className="task-column" key={column}>
                      <div className="column-heading">
                        <div className={`column-dot ${column.toLowerCase().replace(" ", "-")}`} />
                        <h3>{column}</h3>
                        <span className="count-badge">{columnTasks.length}</span>
                      </div>
                      {columnTasks.map((task) => (
                        <article className="task-card soft-panel" key={task.id}>
                          <span className={`priority ${task.priority.toLowerCase()}`}>
                            {task.priority}
                          </span>
                          <h4>{task.title}</h4>
                          <p className="task-project">{task.project}</p>
                          <button
                            className="move-button"
                            onClick={() => {
                              const next = columns[(columns.indexOf(task.status) + 1) % columns.length];
                              moveTask(task.id, next, task.projectId);
                            }}
                          >
                            Move <ArrowUpRight size={14} />
                          </button>
                        </article>
                      ))}
                      {columnTasks.length === 0 && (
                        <div className="empty-column">No tasks here yet</div>
                      )}
                    </div>
                  );
                })}
              </section>
            </section>
          )}

          {activeNav === "Team" && (
            <section className="workspace-section">
              <div className="section-header">
                <div>
                  <h2>Team</h2>
                  <p>Manage people and invitations for your workspace.</p>
                </div>
                <button
                  className="primary-button"
                  onClick={() => navigate("/app/workspaces")}
                >
                  <Users size={16} /> Open workspace
                </button>
              </div>
              {members.map((member) => (
                <article className="project-card soft-panel" key={member.user._id}>
                  <div className="project-info">
                    {member.user.avatarUrl ? (
                      <img className="member-avatar-image" src={member.user.avatarUrl} alt="" />
                    ) : (
                      <div className="profile-avatar">
                        {member.user.name?.charAt(0)?.toUpperCase() || "U"}
                      </div>
                    )}
                    <div>
                      <h3>{member.user.name}</h3>
                      <p>{member.user.email}</p>
                    </div>
                  </div>
                  <div>
                    <span className="status-pill">{member.role}</span>
                    {(member.user.skills || []).length > 0 && (
                      <small className="member-skills">Skills: {(member.user.skills || []).join(", ")}</small>
                    )}
                  </div>
                  <div className="progress-area">
                    <small>Joined {new Date(member.joinedAt).toLocaleDateString()}</small>
                  </div>
                </article>
              ))}
              {activity.length > 0 && (
                <section className="workspace-section">
                  <h2>Recent activity</h2>
                  {activity.slice(0, 12).map((item) => (
                    <div className="ai-suggestion" key={item._id}>
                      <strong>{item.actorId?.name || "Team member"}</strong>
                      <small>{item.message} · {new Date(item.createdAt).toLocaleString()}</small>
                    </div>
                  ))}
                </section>
              )}
            </section>
          )}

          {activeNav === "Chat" && (
            <section className="chat-section">
              <div className="chat-header">
                <div>
                  <h2>Workspace chat</h2>
                  <p>Conversation history for your team.</p>
                </div>
                <select
                  className="project-switcher"
                  aria-label="Chat project"
                  value={activeProject}
                  onChange={(event) => {
                    setActiveProject(event.target.value);
                    loadProjectTasks(event.target.value);
                  }}
                >
                  {projects.map((project) => (
                    <option key={project._id} value={project._id}>{project.name}</option>
                  ))}
                </select>
              </div>
              <div className="chat-messages">
                {visibleChatMessages.map((message) => (
                  <article className="chat-message soft-panel" key={message._id}>
                    <div className="profile-avatar">
                      {message.senderId?.name?.charAt(0)?.toUpperCase() || "U"}
                    </div>
                    <div>
                      <strong>{message.senderId?.name || "Team member"}</strong>
                      <span>{new Date(message.createdAt).toLocaleString()}</span>
                      <p>{message.text}</p>
                    </div>
                  </article>
                ))}
                {visibleChatMessages.length === 0 && (
                  <div className="empty-column">No messages yet.</div>
                )}
              </div>
              {typingUser && (
                <p className="typing-indicator">{typingUser} is typing...</p>
              )}
              <form className="chat-compose" onSubmit={sendChat}>
                <input
                  value={chatDraft}
                  onChange={(event) => handleChatDraftChange(event.target.value)}
                  placeholder="Write a message..."
                  maxLength={2000}
                />
                <button
                  className="primary-button"
                  type="submit"
                  disabled={busyAction === "chat" || !chatDraft.trim()}
                >
                  <MessageCircle size={16} /> Send
                </button>
              </form>
            </section>
          )}

          {activeNav === "AI Assistant" && (
            <section className="ai-section">
              <div className="section-header">
                <div><h2>AI project assistant</h2><p>Decompose work, mentor execution, and analyze delivery risk.</p></div>
              </div>
              {busyAction && (
                <p className="empty-column">
                  Running {busyAction.replace(/-/g, " ")}...
                </p>
              )}
              <div className="ai-grid">
                <article className="workspace-section">
                  <h3>Project decomposition</h3>
                  <p>Generate an approval-ready task plan for the selected project.</p>
                  {isLeader ? (
                    <button className="primary-button" onClick={decomposeProject}>Generate plan</button>
                  ) : (
                    <p className="empty-column">Only workspace leaders can generate task plans.</p>
                  )}
                  {decomposeSuggestions.map((task, index) => (
                    <div className="ai-suggestion" key={task._id || `${task.title}-${index}`}>
                      <strong>{task.title}</strong>
                      <small>{task.priority} · {task.estimateHours}h · {(task.requiredSkills || []).join(", ")}</small>
                      {task._id && (
                        <div className="ai-suggestion-actions">
                          <button type="button" className="primary-button" onClick={() => reviewDecomposeTask(task, "approved")}>Approve</button>
                          <button type="button" className="secondary-button" onClick={() => editDecomposeTask(task)}>Edit</button>
                          <button type="button" className="danger-button" onClick={() => reviewDecomposeTask(task, "rejected")}>Reject</button>
                        </div>
                      )}
                    </div>
                  ))}
                </article>

                <article className="workspace-section">
                  <h3>Context mentor</h3>
                  <form className="chat-compose" onSubmit={askMentor}>
                    <input value={mentorQuestion} onChange={(event) => setMentorQuestion(event.target.value)} placeholder="Ask about the project..." />
                    <button className="primary-button" type="submit">Ask</button>
                  </form>
                  {mentorAnswer && <p className="ai-answer">{mentorAnswer}</p>}
                  {mentorSources.length > 0 && (
                    <div className="mentor-sources">
                      <strong>Project sources</strong>
                      {mentorSources.map((source) => (
                        <small key={source.id}>
                          {source.title} · {source.type}
                          {source.similarity ? ` · ${Math.round(source.similarity * 100)}% match` : ""}
                        </small>
                      ))}
                    </div>
                  )}
                </article>

                <article className="workspace-section">
                  <h3>Project memory</h3>
                  {isLeader && (
                    <form className="profile-form memory-form" onSubmit={addProjectMemory}>
                      <label>Title<input value={memoryTitle} onChange={(event) => setMemoryTitle(event.target.value)} placeholder="Decision or document title" /></label>
                      <label>Content<textarea rows={4} value={memoryContent} onChange={(event) => setMemoryContent(event.target.value)} placeholder="Store project decisions, documents, or context" /></label>
                      <button className="primary-button" type="submit">Save memory</button>
                    </form>
                  )}
                  <h3>Memory search</h3>
                  <form className="chat-compose" onSubmit={searchMemory}>
                    <input value={memoryQuery} onChange={(event) => setMemoryQuery(event.target.value)} placeholder="Search project decisions..." />
                    <button className="secondary-button" type="submit">Search</button>
                  </form>
                  {memoryMatches.map((memory) => <div className="ai-suggestion" key={memory._id}><strong>{memory.title}</strong><small>{memory.content}</small></div>)}
                </article>

                <article className="workspace-section">
                  <h3>Fairness and critical path</h3>
                  <button className="secondary-button" onClick={analyzeWorkload}>Analyze workload</button>
                  {fairnessIndex !== null && <p className="ai-answer">Workload fairness index: {fairnessIndex} (1.0 is evenly distributed).</p>}
                  {fairnessWarnings.map((warning) => <p className="workspace-alert error" key={warning}>{warning}</p>)}
                  {workload.map((item, index) => <div className="ai-suggestion" key={item.member?._id || index}><strong>{item.member?.name || "Unassigned"}</strong><small>{item.taskCount} tasks · {item.estimatedHours}h</small></div>)}
                  {criticalPath && <p className="ai-answer">Critical path: {criticalPath.criticalPath.map((task) => task.title).join(" → ")} ({criticalPath.estimatedHours}h)</p>}

                  <h3 className="allocation-heading">Dependencies and reallocation</h3>
                  <button className="secondary-button" onClick={loadDependencies}>Load dependencies</button>
                  {blockedTasks.map((task) => (
                    <div className="ai-suggestion" key={task._id}><strong>Blocked: {task.title}</strong><small>{task.blockerIds.length} incomplete dependency/dependencies</small></div>
                  ))}
                  {blockedTasks.length === 0 && dependencyTasks.length > 0 && <p className="ai-answer">No blocked tasks.</p>}
                  {isLeader && (
                    <>
                      <button className="secondary-button" onClick={getReallocationCandidates}>Reallocation candidates</button>
                      {reallocationCandidates.map((item) => (
                        <div className="ai-suggestion" key={item.user._id}>
                          <strong>{item.user.name} · Score {item.score}</strong>
                          <small>{item.reason}</small>
                          <button type="button" className="move-button" onClick={() => approveReallocation(item.user._id)}>Approve reallocation</button>
                        </div>
                      ))}

                      <button className="secondary-button" onClick={scanDynamicReallocations}>Scan project for reallocation</button>
                      {dynamicReallocations.map((item) => (
                        <div className="ai-suggestion" key={item.task._id}>
                          <strong>{item.task.title}</strong>
                          <small>{item.reason}</small>
                          {item.candidates.map((candidate) => (
                            <button
                              className="move-button"
                              key={candidate.user._id}
                              onClick={() => approveDynamicReallocation(item.task._id, candidate.user._id)}
                            >
                              Assign to {candidate.user.name} · {candidate.score}
                            </button>
                          ))}
                        </div>
                      ))}
                    </>
                  )}

                  {isLeader && (
                    <>
                      <h3 className="allocation-heading">Skill allocation</h3>
                      <select className="project-switcher" aria-label="Select task" value={allocationTaskId} onChange={(event) => setAllocationTaskId(event.target.value)}>
                        <option value="">Select task</option>
                        {tasks.filter((task) => task.approvalStatus !== "rejected").map((task) => <option key={task._id} value={task._id}>{task.title}</option>)}
                      </select>
                      <button className="secondary-button" onClick={getAllocationRecommendations}>Recommend</button>
                      {allocationRecommendations.map((item) => (
                        <div className="ai-suggestion" key={item.user._id}>
                          <strong>{item.user.name} · Score {item.score}</strong>
                          <small>{item.skillMatches} skill match(es) · {item.activeHours}h active · {item.availability}% available</small>
                          <button type="button" className="move-button" onClick={() => assignRecommendedMember(item.user._id)}>Assign with approval</button>
                        </div>
                      ))}
                    </>
                  )}

                  <button className="secondary-button" onClick={analyzeDelivery}>Delay analysis</button>
                  {deliveryAnalysis && (
                    <div className="ai-answer">
                      <strong>Delay risk: {deliveryAnalysis.delayRisk}%</strong>
                      <p>{deliveryAnalysis.retrospective.delayed}</p>
                      <p>Succeeded: {deliveryAnalysis.retrospective.succeeded}</p>
                      <p>Blockers: {deliveryAnalysis.retrospective.blockers.join("; ")}</p>
                      {delayHistory && (
                        <p>
                          Recent velocity: {delayHistory.velocityHoursPerDay.toFixed(1)}h/day.
                          {delayHistory.predictedCompletionAt
                            ? ` Forecast: ${formatDate(delayHistory.predictedCompletionAt)}.`
                            : " Not enough completion history to forecast a date."}
                        </p>
                      )}
                    </div>
                  )}
                </article>

                <article className="workspace-section">
                  <h3>Skill gaps and retrospective</h3>
                  {isLeader ? (
                    <>
                      <button className="secondary-button" onClick={loadSkillGaps}>Detect gaps</button>
                      {skillGaps.map((gap) => (
                        <div className="ai-suggestion" key={gap.skill}>
                          <strong>{gap.skill}</strong>
                          <small>{gap.severity} gap · required by {gap.taskCount} task(s)</small>
                        </div>
                      ))}
                      <button className="secondary-button" onClick={createRetrospective}>Generate retrospective</button>
                      {retrospective && (
                        <div className="ai-answer">
                          <strong>Succeeded</strong>
                          <p>{retrospective.succeeded.join(", ") || "No completed tasks recorded."}</p>
                          <strong>Delayed</strong>
                          <p>{retrospective.delayed.join(", ") || "No unfinished tasks."}</p>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="empty-column">Only workspace leaders can run skill-gap and retrospective analysis.</p>
                  )}
                </article>

                <article className="workspace-section">
                  <h3>AI code review</h3>
                  {isLeader ? (
                    <>
                      <form className="profile-form" onSubmit={runCodeReview}>
                        <label>Pull request<input type="number" min="1" value={codeReviewPullRequest} onChange={(event) => setCodeReviewPullRequest(event.target.value)} /></label>
                        <label>Diff summary<textarea rows={4} value={codeReviewDiff} onChange={(event) => setCodeReviewDiff(event.target.value)} /></label>
                        <button className="primary-button" type="submit" disabled={busyAction === "code-review"}>Review PR</button>
                      </form>
                      {busyAction === "code-review" && (
                        <p className="empty-column">Reviewing pull request...</p>
                      )}
                      {codeReviewMeta && (
                        <p className="ai-answer">
                          {codeReviewMeta.diffRetrieved
                            ? `Retrieved ${codeReviewMeta.filesReviewed} changed file(s) from GitHub (${codeReviewMeta.provider}).`
                            : "No diff was retrieved from GitHub. Paste a diff summary or check the pull request number."}
                        </p>
                      )}
                      {codeReview?.map((finding, index) => (
                        <div className="ai-suggestion" key={index}><strong>{finding.severity}: {finding.title}</strong><small>{finding.detail}</small></div>
                      ))}
                    </>
                  ) : (
                    <p className="empty-column">Only workspace leaders can run AI code review.</p>
                  )}
                </article>

                <article className="workspace-section">
                  <h3>GitHub repositories</h3>
                  {isLeader ? (
                    <form className="profile-form" onSubmit={connectGitHub}>
                      <label>Owner<input value={githubOwner} onChange={(event) => setGithubOwner(event.target.value)} placeholder="GitHub owner" /></label>
                      <label>Repository<input value={githubRepository} onChange={(event) => setGithubRepository(event.target.value)} placeholder="repository-name" /></label>
                      <button className="primary-button" type="submit" disabled={busyAction === "github-connect"}>Connect project</button>
                    </form>
                  ) : (
                    <p className="empty-column">Only workspace leaders can connect repositories.</p>
                  )}
                  <button className="secondary-button" type="button" onClick={syncGitHub} disabled={busyAction === "github-sync"}>Sync commits and pull requests</button>
                  {busyAction.startsWith("github") && (
                    <p className="empty-column">Contacting GitHub...</p>
                  )}
                  {githubSync && (
                    <div>
                      <p className="ai-answer">Synced {githubSync.commits.length} commit(s) and {githubSync.pullRequests.length} pull request(s).</p>
                      {githubSync.commits.slice(0, 5).map((commit) => <a className="ai-suggestion" href={commit.url} target="_blank" rel="noreferrer" key={commit.sha}><strong>{commit.message}</strong><small>{commit.author}</small></a>)}
                    </div>
                  )}
                  {isLeader && (
                    <form className="chat-compose" onSubmit={createGitHubIssue}>
                      <input value={githubIssueTitle} onChange={(event) => setGithubIssueTitle(event.target.value)} placeholder="Create GitHub issue" />
                      <button className="secondary-button" type="submit" disabled={busyAction === "github-issue" || !githubIssueTitle.trim()}>Create issue</button>
                    </form>
                  )}
                </article>
              </div>
            </section>
          )}

          {activeNav === "Settings" && (
            <section className="workspace-section">
              <div className="section-header"><div><h2>Profile settings</h2><p>Skills and availability power allocation recommendations.</p></div></div>
              <form className="profile-form" onSubmit={saveProfile}>
                <label>Name<input value={profileDraft.name} onChange={(event) => setProfileDraft({ ...profileDraft, name: event.target.value })} /></label>
                <label>Bio<textarea rows={4} value={profileDraft.bio} onChange={(event) => setProfileDraft({ ...profileDraft, bio: event.target.value })} /></label>
                <label>Skills<input value={profileDraft.skills} onChange={(event) => setProfileDraft({ ...profileDraft, skills: event.target.value })} placeholder="react, node, mongodb" /></label>
                <label>Skill levels<input value={profileDraft.skillLevels} onChange={(event) => setProfileDraft({ ...profileDraft, skillLevels: event.target.value })} placeholder="react:4, node:3" /></label>
                <label>Avatar URL<input value={profileDraft.avatarUrl} onChange={(event) => setProfileDraft({ ...profileDraft, avatarUrl: event.target.value })} placeholder="https://..." /></label>
                <label>Availability (%)<input type="number" min="0" max="100" value={profileDraft.availability} onChange={(event) => setProfileDraft({ ...profileDraft, availability: event.target.value })} /></label>
                <label>GitHub username<input value={profileDraft.githubUsername} onChange={(event) => setProfileDraft({ ...profileDraft, githubUsername: event.target.value })} /></label>
                <button className="primary-button" type="submit">Save profile</button>
              </form>
            </section>
          )}

          {activeNav === "Help" && (
            <section className="workspace-section">
              <h2>Help and support</h2>
              <p>Use Projects to organize work, My Tasks to track assignments, Team to manage membership, and AI Assistant for planning and analysis.</p>
            </section>
          )}

          <footer className="page-footer">
            <span>
              <CalendarDays size={15} /> TeamOS AI · Workspace preview
            </span>
            <span>AI-powered collaboration, built step by step.</span>
          </footer>
        </div>
      </section>
    </main>
  );
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function StatCard({ icon, label, value, note, color }) {
  return (
    <article className="stat-card soft-panel">
      <div className="stat-top">
        <div className={`stat-icon ${color}`}>{icon}</div>
        <span className="stat-note">{note}</span>
      </div>
      <p className="stat-label">{label}</p>
      <h2>{value}</h2>
    </article>
  );
}

export default App;
