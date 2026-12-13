import { useEffect, useRef, useState, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Plus,
  Users,
  Mail,
  Trash2,
  Building2,
  RefreshCw,
  ShieldCheck,
  ChevronDown,
  LayoutDashboard,
  X,
} from "lucide-react";

import { workspaceApi } from "../services/workspaceApi";
import "../styles/workspace.css";

export default function WorkspacePage() {
  const navigate = useNavigate();
  const { workspaceId } = useParams();

  const [workspaces, setWorkspaces] = useState([]);
  const [selected, setSelected] = useState(null);
  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);

  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [showCreate, setShowCreate] = useState(false);
  const [showInvite, setShowInvite] = useState(false);

  const [workspaceName, setWorkspaceName] = useState("");
  const [description, setDescription] = useState("");

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("member");

  const [saving, setSaving] = useState(false);
  const detailsRequestRef = useRef(0);

  const loadWorkspaces = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const result = await workspaceApi.getWorkspaces();
      setWorkspaces(result.workspaces || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadWorkspaceDetails = useCallback(async (id) => {
    const requestId = detailsRequestRef.current + 1;
    detailsRequestRef.current = requestId;
    const isCurrent = () => detailsRequestRef.current === requestId;

    try {
      setDetailsLoading(true);
      setError("");

      const [memberResult] = await Promise.all([
        workspaceApi.getMembers(id),
      ]);

      const workspace = workspaces.find(
        (item) => item._id === id
      );

      if (workspace?.role === "owner" || workspace?.role === "admin") {
        const invitationResult =
          await workspaceApi.getInvitations(id);

        if (!isCurrent()) return;
        setMembers(memberResult.members || []);
        setInvitations(invitationResult.invitations || []);
      } else {
        if (!isCurrent()) return;
        setMembers(memberResult.members || []);
        setInvitations([]);
      }

      if (!isCurrent()) return;
      setSelected(workspace || null);
    } catch (err) {
      if (!isCurrent()) return;
      setError(err.message);
      setMembers([]);
      setInvitations([]);
    } finally {
      if (isCurrent()) setDetailsLoading(false);
    }
  }, [workspaces]);

  useEffect(() => {
    // Initial workspace hydration comes from the protected API response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadWorkspaces();
  }, [loadWorkspaces]);

  useEffect(() => {
    if (!loading && workspaces.length > 0) {
      const validWorkspace = workspaces.find(
        (item) => item._id === workspaceId
      );

      if (validWorkspace) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSelected(validWorkspace);
      } else {
        navigate(
          `/app/workspaces/${workspaces[0]._id}`,
          { replace: true }
        );
      }
    }

    if (!loading && workspaces.length === 0) {
      setSelected(null);
      setMembers([]);
      setInvitations([]);
    }
  }, [loading, workspaces, workspaceId, navigate]);

  useEffect(() => {
    if (selected?._id && selected._id === workspaceId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      loadWorkspaceDetails(selected._id);
    }
  }, [selected?._id, workspaceId, loadWorkspaceDetails]);

  async function handleCreateWorkspace(event) {
    event.preventDefault();

    if (workspaceName.trim().length < 2) {
      setError("Workspace name must contain at least 2 characters.");
      return;
    }

    try {
      setSaving(true);
      setError("");

      const result = await workspaceApi.createWorkspace({
        name: workspaceName.trim(),
        description: description.trim(),
      });

      setWorkspaceName("");
      setDescription("");
      setShowCreate(false);
      setMessage("Workspace created successfully.");

      await loadWorkspaces();

      navigate(`/app/workspaces/${result.workspace._id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleInvite(event) {
    event.preventDefault();

    if (!selected) return;

    try {
      setSaving(true);
      setError("");

      await workspaceApi.inviteMember(selected._id, {
        email: inviteEmail.trim().toLowerCase(),
        role: inviteRole,
      });

      setInviteEmail("");
      setInviteRole("member");
      setShowInvite(false);
      setMessage("Invitation email sent successfully.");

      await loadWorkspaceDetails(selected._id);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleRoleChange(userId, role) {
    try {
      setError("");

      await workspaceApi.changeRole(
        selected._id,
        userId,
        role
      );

      setMessage("Member role updated.");
      await loadWorkspaceDetails(selected._id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRemoveMember(userId) {
    const confirmed = window.confirm(
      "Are you sure you want to remove this member?"
    );

    if (!confirmed) return;

    try {
      setError("");

      await workspaceApi.removeMember(
        selected._id,
        userId
      );

      setMessage("Member removed successfully.");
      await loadWorkspaceDetails(selected._id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRevokeInvitation(invitationId) {
    const confirmed = window.confirm(
      "Revoke this invitation?"
    );

    if (!confirmed) return;

    try {
      await workspaceApi.revokeInvitation(
        selected._id,
        invitationId
      );

      setMessage("Invitation revoked.");
      await loadWorkspaceDetails(selected._id);
    } catch (err) {
      setError(err.message);
    }
  }

  function selectWorkspace(id) {
    navigate(`/app/workspaces/${id}`);
  }

  const role = selected?.role;
  const canInvite = role === "owner" || role === "admin";
  const canManageRoles = role === "owner";
  const canRemoveMembers = canManageRoles || role === "admin";

  if (loading) {
    return <div className="workspace-loading">Loading workspaces...</div>;
  }

  return (
    <div className="workspace-layout">
      <aside className="workspace-sidebar">
        <div className="workspace-brand">
          <div className="brand-mark">T</div>
          <div>
            <h2>TeamOS AI</h2>
            <span>Team workspace</span>
          </div>
        </div>

        <div className="sidebar-heading">
          <span>YOUR WORKSPACES</span>

          <button
            className="icon-button"
            onClick={() => setShowCreate(true)}
            title="Create workspace"
          >
            <Plus size={18} />
          </button>
        </div>

        <div className="workspace-list">
          {workspaces.map((workspace) => (
            <button
              key={workspace._id}
              className={`workspace-option ${
                workspace._id === selected?._id ? "active" : ""
              }`}
              onClick={() => selectWorkspace(workspace._id)}
            >
              <span className="workspace-option-icon">
                <Building2 size={17} />
              </span>

              <span className="workspace-option-name">
                {workspace.name}
              </span>

              <ChevronDown size={14} />
            </button>
          ))}

          {workspaces.length === 0 && (
            <p className="empty-sidebar">
              No workspaces yet.
            </p>
          )}
        </div>

        <button
          className="sidebar-create"
          onClick={() => setShowCreate(true)}
        >
          <Plus size={17} />
          Create workspace
        </button>
      </aside>

      <main className="workspace-main">
        <header className="workspace-topbar">
          <div>
            <span className="breadcrumb">TeamOS AI / Workspaces</span>
            <h1>{selected?.name || "Your workspaces"}</h1>
          </div>

          <div className="workspace-header-actions">
            <button
              className="sidebar-create task-dashboard-button"
              onClick={() => navigate("/app/dashboard")}
            >
              <LayoutDashboard size={16} />
              Open task dashboard
            </button>

            <button
              className="refresh-button"
              onClick={() => {
                loadWorkspaces();
                if (selected?._id) {
                  loadWorkspaceDetails(selected._id);
                }
              }}
            >
              <RefreshCw size={16} />
              Refresh
            </button>
          </div>
        </header>

        {error && (
          <div className="workspace-alert error">
            {error}
            <button onClick={() => setError("")}>
              <X size={15} />
            </button>
          </div>
        )}

        {message && (
          <div className="workspace-alert success">
            {message}
            <button onClick={() => setMessage("")}>
              <X size={15} />
            </button>
          </div>
        )}

        {!selected ? (
          <section className="empty-workspace">
            <div className="empty-icon">
              <Building2 size={34} />
            </div>

            <h2>Create your first workspace</h2>

            <p>
              Bring your team together and start managing
              projects in one intelligent workspace.
            </p>

            <button
              className="primary-button"
              onClick={() => setShowCreate(true)}
            >
              <Plus size={17} />
              Create workspace
            </button>
          </section>
        ) : (
          <>
            <section className="workspace-summary">
              <div className="summary-card">
                <div className="summary-icon purple">
                  <Users size={21} />
                </div>
                <div>
                  <span>Total members</span>
                  <strong>{members.length}</strong>
                </div>
              </div>

              <div className="summary-card">
                <div className="summary-icon mint">
                  <Mail size={21} />
                </div>
                <div>
                  <span>Pending invitations</span>
                  <strong>{invitations.length}</strong>
                </div>
              </div>

              <div className="summary-card">
                <div className="summary-icon peach">
                  <ShieldCheck size={21} />
                </div>
                <div>
                  <span>Your role</span>
                  <strong className="capitalize">{role}</strong>
                </div>
              </div>
            </section>

            <section className="workspace-section">
              <div className="section-header">
                <div>
                  <h2>Workspace members</h2>
                  <p>Manage your team's access and permissions.</p>
                </div>

                {canInvite && (
                  <button
                    className="primary-button"
                    onClick={() => setShowInvite(true)}
                  >
                    <Plus size={17} />
                    Invite member
                  </button>
                )}
              </div>

              {detailsLoading ? (
                <p className="muted-text">Loading members...</p>
              ) : (
                <div className="members-table">
                  <div className="member-row table-heading">
                    <span>MEMBER</span>
                    <span>ROLE</span>
                    <span>JOINED</span>
                    <span>ACTIONS</span>
                  </div>

                  {members.map((membership) => {
                    const user = membership.user;

                    if (!user) return null;

                    return (
                      <div className="member-row" key={user._id}>
                        <div className="member-profile">
                          <div className="member-avatar">
                            {user.name?.charAt(0).toUpperCase() || "U"}
                          </div>

                          <div>
                            <strong>{user.name}</strong>
                            <span>{user.email}</span>
                          </div>
                        </div>

                        <div>
                          {canManageRoles &&
                          membership.role !== "owner" ? (
                            <select
                              className="role-select"
                              value={membership.role}
                              onChange={(event) =>
                                handleRoleChange(
                                  user._id,
                                  event.target.value
                                )
                              }
                            >
                              <option value="admin">Admin</option>
                              <option value="member">Member</option>
                            </select>
                          ) : (
                            <span
                              className={`role-pill ${membership.role}`}
                            >
                              {membership.role}
                            </span>
                          )}
                        </div>

                        <span className="joined-date">
                          {new Date(
                            membership.joinedAt
                          ).toLocaleDateString()}
                        </span>

                        <div className="member-actions">
                          {canRemoveMembers &&
                            membership.role !== "owner" &&
                            (role === "owner" ||
                              membership.role === "member") && (
                              <button
                                className="danger-icon"
                                title="Remove member"
                                onClick={() =>
                                  handleRemoveMember(user._id)
                                }
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                        </div>
                      </div>
                    );
                  })}

                  {members.length === 0 && (
                    <p className="empty-table">
                      No members found.
                    </p>
                  )}
                </div>
              )}
            </section>

            {canInvite && (
              <section className="workspace-section">
                <div className="section-header">
                  <div>
                    <h2>Pending invitations</h2>
                    <p>Invitations waiting to be accepted.</p>
                  </div>
                </div>

                <div className="invitation-list">
                  {invitations.map((invitation) => (
                    <div
                      className="invitation-row"
                      key={invitation._id}
                    >
                      <div className="invitation-email">
                        <Mail size={18} />
                        <div>
                          <strong>{invitation.email}</strong>
                          <span>
                            Expires{" "}
                            {new Date(
                              invitation.expiresAt
                            ).toLocaleDateString()}
                          </span>
                        </div>
                      </div>

                      <span className={`role-pill ${invitation.role}`}>
                        {invitation.role}
                      </span>

                      <button
                        className="danger-text"
                        onClick={() =>
                          handleRevokeInvitation(invitation._id)
                        }
                      >
                        Revoke
                      </button>
                    </div>
                  ))}

                  {invitations.length === 0 && (
                    <p className="empty-table">
                      No pending invitations.
                    </p>
                  )}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {showCreate && (
        <div className="modal-backdrop">
          <form
            className="workspace-modal"
            onSubmit={handleCreateWorkspace}
          >
            <div className="modal-heading">
              <div>
                <h2>Create workspace</h2>
                <p>Set up a new space for your team.</p>
              </div>

              <button
                type="button"
                className="icon-button"
                onClick={() => setShowCreate(false)}
              >
                <X size={19} />
              </button>
            </div>

            <label>Workspace name</label>
            <input
              value={workspaceName}
              onChange={(event) =>
                setWorkspaceName(event.target.value)
              }
              placeholder="e.g. Engineering Team"
              minLength={2}
              maxLength={80}
              required
            />

            <label>Description</label>
            <textarea
              value={description}
              onChange={(event) =>
                setDescription(event.target.value)
              }
              placeholder="What is this workspace for?"
              maxLength={500}
              rows={3}
            />

            <button
              className="primary-button full-width"
              type="submit"
              disabled={saving}
            >
              {saving ? "Creating..." : "Create workspace"}
            </button>
          </form>
        </div>
      )}

      {showInvite && (
        <div className="modal-backdrop">
          <form className="workspace-modal" onSubmit={handleInvite}>
            <div className="modal-heading">
              <div>
                <h2>Invite a teammate</h2>
                <p>Send an invitation to join this workspace.</p>
              </div>

              <button
                type="button"
                className="icon-button"
                onClick={() => setShowInvite(false)}
              >
                <X size={19} />
              </button>
            </div>

            <label>Email address</label>
            <input
              type="email"
              value={inviteEmail}
              onChange={(event) =>
                setInviteEmail(event.target.value)
              }
              placeholder="teammate@example.com"
              required
            />

            <label>Workspace role</label>
            <select
              value={inviteRole}
              onChange={(event) =>
                setInviteRole(event.target.value)
              }
            >
              <option value="member">Member</option>

              {role === "owner" && (
                <option value="admin">Admin</option>
              )}
            </select>

            <button
              className="primary-button full-width"
              type="submit"
              disabled={saving}
            >
              {saving ? "Sending..." : "Send invitation"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}