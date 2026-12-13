import { test, expect } from "@playwright/test";

function uniqueEmail(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
}

const API_URL = "http://localhost:5001";

test("register, login, and open workspace dashboard", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const email = uniqueEmail("teamos");
  const password = "Test123456!";

  page.on("requestfailed", (request) => {
    console.log(`[request-failed] ${request.url()} ${request.failure()?.errorText || ""}`);
  });

  await page.goto("/register");
  await page.getByLabel("Full name").fill("Test Leader");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.locator('input[name="acceptedTerms"]').check();

  page.on("console", (message) => console.log(`[browser:${message.type()}] ${message.text()}`));
  const registerResponsePromise = page.waitForResponse(
    (response) => response.url().includes("/api/auth/register"),
    { timeout: 20_000 }
  );
  await page.getByRole("button", { name: "Create account" }).click();
  const registerResponse = await registerResponsePromise;
  console.log(`[register] ${registerResponse.status()} ${await registerResponse.text()}`);

  // Registration establishes a session, so the app goes straight to the
  // dashboard instead of asking the new account to sign in again.
  await expect(page).toHaveURL(/\/app\/dashboard$/);
  await expect(page.getByText("Good to see you")).toBeVisible();

  const workspaceSessionPromise = page.waitForResponse(
    (response) => response.url().includes("/api/auth/me") && response.request().method() === "GET",
    { timeout: 20_000 }
  );
  await page.goto("/app/workspaces");
  const workspaceSession = await workspaceSessionPromise;
  expect(workspaceSession.status()).toBe(200);
  await expect(page.getByText("Create your first workspace")).toBeVisible();

  await page.getByRole("main").getByRole("button", { name: "Create workspace", exact: true }).click();
  await page.locator('.workspace-modal input[placeholder="e.g. Engineering Team"]').fill("Test Workspace");
  await page.locator('.workspace-modal textarea[placeholder="What is this workspace for?"]').fill("Playwright workspace test");
  await page.locator(".workspace-modal").getByRole("button", { name: "Create workspace", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Test Workspace", exact: true })).toBeVisible();

  await page.goto("/app/dashboard");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Create project" }).click();
  await page.locator('input[placeholder="e.g. Customer portal"]').fill("Playwright Project");
  await page.locator('textarea[placeholder="What is this project about?"]').fill("Automated browser project");
  const projectResponsePromise = page.waitForResponse(
    (response) => response.url().includes("/projects") && response.request().method() === "POST",
    { timeout: 20_000 }
  );
  await page.locator("form").filter({ hasText: "Create a project" }).getByRole("button", { name: "Create project" }).click();
  const projectResponse = await projectResponsePromise;
  expect(projectResponse.status()).toBe(201);
  const projectResponseBody = await projectResponse.json();
  const workspaceId = projectResponseBody.project.workspaceId;
  await expect(page.getByText("Playwright Project", { exact: true }).first()).toBeVisible();

  await page.getByRole("button", { name: "Add task", exact: true }).first().click();
  await page.locator('#task-title').fill("Playwright browser task");
  await page.getByRole("button", { name: "Create task", exact: true }).click();
  await expect(page.getByText("Playwright browser task", { exact: true }).first()).toBeVisible();

  await page.getByRole("button", { name: "Add task", exact: true }).first().click();
  await page.locator('#task-title').fill("Playwright dependent task");
  await page.locator("#task-dependencies").selectOption({ label: "Playwright browser task" });
  const dependentTaskResponsePromise = page.waitForResponse(
    (response) => response.url().includes("/tasks") && response.request().method() === "POST",
    { timeout: 20_000 }
  );
  await page.getByRole("button", { name: "Create task", exact: true }).click();
  const dependentTaskResponse = await dependentTaskResponsePromise;
  expect(dependentTaskResponse.status()).toBe(201);
  await expect(page.getByText("Playwright dependent task", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Edit Playwright dependent task" }).click();
  await page.getByRole("listbox", { name: "Task dependencies" }).selectOption({ label: "Playwright browser task" });
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await page.getByRole("button", { name: "Add task", exact: true }).first().click();
  await page.locator('#task-title').fill("Disposable browser task");
  await page.getByRole("button", { name: "Create task", exact: true }).click();
  await expect(page.getByText("Disposable browser task", { exact: true }).first()).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete Disposable browser task" }).click();
  await expect(page.getByText("Disposable browser task", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: /AI Assistant/ }).click();
  await page.getByRole("button", { name: "Generate plan" }).click();
  await expect(page.getByRole("button", { name: "Approve" }).first()).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Approve" }).first().click();

  await page.getByRole("button", { name: "Delay analysis" }).click();
  await expect(page.getByText(/Delay risk:/)).toBeVisible();

  await page.locator("select[aria-label='Select task']").selectOption({ label: "Playwright browser task" });
  await page.getByRole("button", { name: "Recommend", exact: true }).click();
  await expect(page.getByText(/Score/).first()).toBeVisible();

  await page.getByLabel("Owner").fill("octocat");
  await page.getByLabel("Repository").fill("Hello-World");
  const githubConnectionResponsePromise = page.waitForResponse(
    (response) => response.url().includes("/github/connect") && response.request().method() === "PUT",
    { timeout: 20_000 }
  );
  await page.getByRole("button", { name: "Connect project" }).click();
  const githubConnectionResponse = await githubConnectionResponsePromise;
  console.log(`[github-connect] ${githubConnectionResponse.status()} ${await githubConnectionResponse.text()}`);
  await expect(page.getByText(/Synced \d+ commit\(s\) and \d+ pull request\(s\)\./)).toBeVisible({ timeout: 20_000 });

  // Issue creation must be refused for repositories that are not connected,
  // so the server token cannot be pointed at arbitrary repositories.
  const unconnectedIssueStatus = await page.evaluate(
    async ({ apiUrl, workspaceId }) => {
      const response = await fetch(
        `${apiUrl}/api/workspaces/${workspaceId}/github/repos/microsoft/playwright/issues`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "E2E guard check - do not create" }),
        }
      );
      return response.status;
    },
    { apiUrl: API_URL, workspaceId }
  );
  expect(unconnectedIssueStatus).toBe(403);

  await page.getByLabel("Owner").fill("microsoft");
  await page.getByLabel("Repository").fill("playwright");
  await page.getByLabel("Pull request").fill("44692");
  const reviewResponsePromise = page.waitForResponse(
    (response) => response.url().includes("/code-review") && response.request().method() === "POST",
    { timeout: 30_000 }
  );
  await page.getByRole("button", { name: "Review PR" }).click();
  const reviewResponse = await reviewResponsePromise;
  expect(reviewResponse.status()).toBe(200);
  const reviewResult = await reviewResponse.json();
  expect(reviewResult.diffRetrieved).toBe(true);
  expect(reviewResult.filesReviewed).toBeGreaterThan(0);
  await expect(page.getByText(/AI review/)).toBeVisible({ timeout: 10_000 });

  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Create project" }).click();
  await page.locator('input[placeholder="e.g. Customer portal"]').fill("Isolation Project");
  await page.locator('textarea[placeholder="What is this project about?"]').fill("Project room isolation test");
  await page.locator("form").filter({ hasText: "Create a project" }).getByRole("button", { name: "Create project" }).click();
  await expect(page.getByText("Isolation Project", { exact: true }).first()).toBeVisible();

  await page.getByRole("button", { name: "Create project" }).click();
  await page.locator('input[placeholder="e.g. Customer portal"]').fill("Disposable project");
  await page.locator('textarea[placeholder="What is this project about?"]').fill("Project CRUD verification");
  await page.locator("form").filter({ hasText: "Create a project" }).getByRole("button", { name: "Create project" }).click();
  await expect(page.getByText("Disposable project", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Edit Disposable project" }).click();
  await page.locator(".inline-edit-row input").fill("Disposable project updated");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Disposable project updated" })).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete Disposable project updated" }).click();
  await expect(page.getByRole("heading", { name: "Disposable project updated" })).toHaveCount(0);

  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const secondPage = await page.context().newPage();
  await secondPage.goto("/app/dashboard");
  await secondPage.getByRole("button", { name: "Chat", exact: true }).click();
  await secondPage.getByRole("combobox", { name: "Chat project" }).selectOption({ label: "Playwright Project" });
  const chatMessage = `Playwright live chat ${Date.now()}`;
  await page.getByPlaceholder("Write a message...").fill(chatMessage);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(secondPage.getByText(chatMessage)).toHaveCount(0);
  await secondPage.getByRole("combobox", { name: "Chat project" }).selectOption({ label: "Isolation Project" });
  await expect(secondPage.getByText(chatMessage)).toBeVisible({ timeout: 10_000 });

  const invalidInvitationResponse = await page.evaluate(async (apiUrl) => {
    const response = await fetch(`${apiUrl}/api/workspaces/accept`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "x".repeat(64) }),
    });
    return response.status;
  }, API_URL);
  expect(invalidInvitationResponse).toBe(400);

  const inviteeEmail = uniqueEmail("invitee");
  const invitationResult = await page.evaluate(async ({ workspaceId, email, apiUrl }) => {
    const response = await fetch(`${apiUrl}/api/workspaces/${workspaceId}/invitations`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, role: "member" }),
    });
    return { status: response.status, body: await response.json() };
  }, { workspaceId, email: inviteeEmail, apiUrl: API_URL });
  expect(invitationResult.status).toBe(201);
  expect(invitationResult.body.testInvitationUrl).toBeTruthy();

  const inviteeRegistration = await page.evaluate(async ({ email, password, apiUrl }) => {
    const response = await fetch(`${apiUrl}/api/auth/register`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Invited Member", email, password }),
    });
    return response.status;
  }, { email: inviteeEmail, password, apiUrl: API_URL });
  expect(inviteeRegistration).toBe(201);

  await page.goto(invitationResult.body.testInvitationUrl);
  await page.getByRole("button", { name: "Accept invitation" }).click();
  await expect(page.getByRole("heading", { name: "Welcome to the team!" })).toBeVisible();
  await secondPage.close();

  await page.goto("/app/dashboard");
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("combobox", { name: "Chat project" }).selectOption({ label: "Isolation Project" });

  const ownerContext = await browser.newContext();
  const ownerPage = await ownerContext.newPage();
  await ownerPage.goto("/login");
  await ownerPage.getByLabel("Email address").fill(email);
  await ownerPage.getByLabel("Password", { exact: true }).fill(password);
  await ownerPage.getByRole("button", { name: "Sign in" }).click();
  await expect(ownerPage).toHaveURL(/\/app\/dashboard$/);
  await ownerPage.getByRole("button", { name: "Chat", exact: true }).click();
  await ownerPage.getByRole("combobox", { name: "Chat project" }).selectOption({ label: "Isolation Project" });

  const crossAccountMessage = `Cross-account chat ${Date.now()}`;
  await ownerPage.getByPlaceholder("Write a message...").fill(crossAccountMessage);
  await ownerPage.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(crossAccountMessage)).toBeVisible({ timeout: 10_000 });
  await ownerContext.close();
});
