const DEFAULT_TASK_COLOR = "#2563eb";
const USERS_TABLE = "users";

/** Represents a user who can be assigned to tasks. */
class User {
  constructor({ id = null, name }) {
    this.id = id;
    this.name = typeof name === "string" ? name.trim() : "";
  }
}

/** Represents a task record with its display color and optional assigned user. */
class Task {
  constructor({ id = null, title, description = null, completed = false, color = DEFAULT_TASK_COLOR, user_id = null }) {
    this.id = id;
    this.title = title;
    this.description = description;
    this.completed = Boolean(completed);
    this.color = Task.normalizeColor(color);
    this.user_id = user_id !== null && user_id !== undefined && user_id !== "" ? Number(user_id) : null;
  }

  static normalizeColor(value) {
    return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim())
      ? value.trim()
      : DEFAULT_TASK_COLOR;
  }
}

let config = null;
let allUsers = [];
let allTasks = [];

// DOM Elements
const userForm = document.getElementById("user-form");
const userNameInput = document.getElementById("user-name");
const userList = document.getElementById("user-list");

const taskForm = document.getElementById("task-form");
const taskTitleInput = document.getElementById("task-title");
const taskDescInput = document.getElementById("task-description");
const taskColorInput = document.getElementById("task-color");
const taskUserSelect = document.getElementById("task-user");
const taskSubmitBtn = document.getElementById("task-submit");
const cancelEditBtn = document.getElementById("cancel-edit");
const editTaskIdInput = document.getElementById("edit-task-id");

const filterUserSelect = document.getElementById("filter-user");
const taskList = document.getElementById("task-list");
const statusMessage = document.getElementById("status-message");

// Helper to show status/error notifications
function showStatus(message, isError = false) {
  if (!statusMessage) return;
  statusMessage.textContent = message;
  statusMessage.className = "status-msg " + (isError ? "error" : "success");
  if (!isError) {
    setTimeout(() => {
      if (statusMessage.textContent === message) {
        statusMessage.textContent = "";
        statusMessage.className = "status-msg";
      }
    }, 4000);
  }
}

// Get API Headers for Supabase REST
function getHeaders() {
  return {
    "apikey": config.supabasePublishableKey,
    "Authorization": `Bearer ${config.supabasePublishableKey}`,
    "Content-Type": "application/json",
    "Prefer": "return=representation"
  };
}

// Shared Supabase REST request helper
async function requestSupabase(table, { method = "GET", query = "", body = null, actionLabel = "request" } = {}) {
  const endpoint = `${config.supabaseUrl}/rest/v1/${table}${query ? `?${query}` : ""}`;
  const options = { method, headers: getHeaders() };
  if (body !== null) {
    options.body = JSON.stringify(body);
  }

  const res = await fetch(endpoint, options);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to ${actionLabel}: ${res.status} ${errText}`);
  }

  const text = await res.text();
  return text ? JSON.parse(text) : [];
}

// Load Supabase configuration from config.json
async function loadConfig() {
  try {
    const res = await fetch("config.json");
    if (!res.ok) throw new Error("Failed to load config.json");
    config = await res.json();
    if (!config.supabaseUrl || !config.supabasePublishableKey || !config.tableName) {
      throw new Error("Invalid config.json: check supabaseUrl, supabasePublishableKey, and tableName.");
    }
    await Promise.all([fetchUsers(), fetchTasks()]);
  } catch (err) {
    showStatus("Configuration error: " + err.message, true);
  }
}

// Fetch all users (GET /users?select=*)
async function fetchUsers() {
  try {
    const rows = await requestSupabase(USERS_TABLE, {
      query: "select=*&order=id.asc",
      actionLabel: "fetch users"
    });
    allUsers = rows.map((row) => new User(row));
    renderUsers();
    syncUserSelects();
    renderTasks();
  } catch (err) {
    allUsers = [];
    renderUsers();
    syncUserSelects();
    showStatus(err.message, true);
  }
}

// Render user chips with delete controls
function renderUsers() {
  if (!userList) return;
  userList.innerHTML = "";

  if (allUsers.length === 0) {
    userList.innerHTML = "<p class=\"task-description\">No users yet. Add one above.</p>";
    return;
  }

  allUsers.forEach((user) => {
    const chip = document.createElement("span");
    chip.className = "user-chip";
    chip.setAttribute("data-user-id", user.id);

    const nameSpan = document.createElement("span");
    nameSpan.textContent = user.name;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "delete-user";
    removeBtn.textContent = "×";
    removeBtn.title = `Delete ${user.name}`;
    removeBtn.addEventListener("click", () => deleteUser(user.id));

    chip.appendChild(nameSpan);
    chip.appendChild(removeBtn);
    userList.appendChild(chip);
  });
}

// Populate task assignment and filter user dropdowns while preserving selections
function syncUserSelects() {
  if (taskUserSelect) {
    const currentTaskUser = taskUserSelect.value;
    taskUserSelect.innerHTML = '<option value="">Unassigned</option>';
    allUsers.forEach((user) => {
      const opt = document.createElement("option");
      opt.value = String(user.id);
      opt.textContent = user.name;
      taskUserSelect.appendChild(opt);
    });
    if (allUsers.some((u) => String(u.id) === currentTaskUser)) {
      taskUserSelect.value = currentTaskUser;
    }
  }

  if (filterUserSelect) {
    const currentFilter = filterUserSelect.value || "all";
    filterUserSelect.innerHTML = '<option value="all">All Users</option><option value="unassigned">Unassigned</option>';
    allUsers.forEach((user) => {
      const opt = document.createElement("option");
      opt.value = String(user.id);
      opt.textContent = user.name;
      filterUserSelect.appendChild(opt);
    });
    const validFilters = ["all", "unassigned", ...allUsers.map((u) => String(u.id))];
    filterUserSelect.value = validFilters.includes(currentFilter) ? currentFilter : "all";
  }
}

// Handle creating a new user
if (userForm) {
  userForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = userNameInput.value.trim();
    if (!name) {
      showStatus("User name is required", true);
      return;
    }

    try {
      await requestSupabase(USERS_TABLE, {
        method: "POST",
        body: { name },
        actionLabel: "add user"
      });
      userForm.reset();
      showStatus("User added successfully!");
      await fetchUsers();
    } catch (err) {
      showStatus(err.message, true);
    }
  });
}

// Delete a user (tasks keep existing data with user_id set to null)
async function deleteUser(id) {
  try {
    await requestSupabase(USERS_TABLE, {
      method: "DELETE",
      query: `id=eq.${id}`,
      actionLabel: "delete user"
    });
    showStatus("User deleted!");
    await Promise.all([fetchUsers(), fetchTasks()]);
  } catch (err) {
    showStatus(err.message, true);
  }
}

// Fetch all tasks (GET /tasks?select=*)
async function fetchTasks() {
  try {
    const rows = await requestSupabase(config.tableName, {
      query: "select=*&order=id.asc",
      actionLabel: "fetch tasks"
    });
    allTasks = rows.map((row) => new Task(row));
    renderTasks();
  } catch (err) {
    showStatus(err.message, true);
  }
}

// Render tasks matching exact class and data-id specifications
function renderTasks() {
  taskList.innerHTML = "";

  const filterValue = filterUserSelect ? filterUserSelect.value : "all";
  const visibleTasks = allTasks.filter((task) => {
    if (filterValue === "all") return true;
    if (filterValue === "unassigned") return task.user_id === null;
    return String(task.user_id) === filterValue;
  });

  if (visibleTasks.length === 0) {
    taskList.innerHTML = "<p>No tasks found. Add a task above!</p>";
    return;
  }

  const userNamesById = new Map(allUsers.map((u) => [u.id, u.name]));

  visibleTasks.forEach((task) => {
    const item = document.createElement("div");
    item.className = "task-item" + (task.completed ? " completed" : "");
    item.setAttribute("data-id", task.id);
    item.setAttribute("data-color", task.color);
    item.style.borderLeftColor = task.color;

    const headerEl = document.createElement("div");
    headerEl.className = "task-header";

    const colorDotEl = document.createElement("span");
    colorDotEl.className = "task-color";
    colorDotEl.style.backgroundColor = task.color;
    colorDotEl.title = `Color: ${task.color}`;

    const titleEl = document.createElement("h3");
    titleEl.className = "task-title";
    titleEl.textContent = task.title;

    headerEl.appendChild(colorDotEl);
    headerEl.appendChild(titleEl);

    const descEl = document.createElement("p");
    descEl.className = "task-description";
    descEl.textContent = task.description || "";

    const metaEl = document.createElement("div");
    metaEl.className = "task-meta";

    const statusEl = document.createElement("span");
    statusEl.className = "task-status";
    statusEl.textContent = task.completed ? "Completed" : "Incomplete";

    const userEl = document.createElement("span");
    userEl.className = "task-user";
    const assignedName = task.user_id !== null ? userNamesById.get(task.user_id) : null;
    userEl.textContent = assignedName ? `User: ${assignedName}` : "Unassigned";

    metaEl.appendChild(statusEl);
    metaEl.appendChild(userEl);

    const actions = document.createElement("div");
    actions.className = "task-actions";

    const toggleBtn = document.createElement("button");
    toggleBtn.className = "toggle-task";
    toggleBtn.textContent = task.completed ? "Mark Incomplete" : "Mark Complete";
    toggleBtn.addEventListener("click", () => toggleTaskStatus(task.id, !task.completed));

    const editBtn = document.createElement("button");
    editBtn.className = "edit-task";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => startEditTask(task));

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "delete-task";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", () => deleteTask(task.id));

    actions.appendChild(toggleBtn);
    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);

    item.appendChild(headerEl);
    item.appendChild(descEl);
    item.appendChild(metaEl);
    item.appendChild(actions);

    taskList.appendChild(item);
  });
}

if (filterUserSelect) {
  filterUserSelect.addEventListener("change", renderTasks);
}

// Handle Form Submission: Create or Update Task
taskForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const title = taskTitleInput.value.trim();
  const description = taskDescInput.value.trim();
  const color = Task.normalizeColor(taskColorInput ? taskColorInput.value : DEFAULT_TASK_COLOR);
  const user_id = taskUserSelect && taskUserSelect.value ? Number(taskUserSelect.value) : null;
  const editId = editTaskIdInput.value;

  if (!title) {
    showStatus("Task title is required", true);
    return;
  }

  try {
    if (editId) {
      await requestSupabase(config.tableName, {
        method: "PATCH",
        query: `id=eq.${editId}`,
        body: { title, description, color, user_id },
        actionLabel: "update task"
      });
      showStatus("Task updated successfully!");
    } else {
      await requestSupabase(config.tableName, {
        method: "POST",
        body: {
          title,
          description: description || null,
          completed: false,
          color,
          user_id
        },
        actionLabel: "add task"
      });
      showStatus("Task added successfully!");
    }

    resetForm();
    await fetchTasks();
  } catch (err) {
    showStatus(err.message, true);
  }
});

// Toggle Task Status
async function toggleTaskStatus(id, newStatus) {
  try {
    await requestSupabase(config.tableName, {
      method: "PATCH",
      query: `id=eq.${id}`,
      body: { completed: newStatus },
      actionLabel: "toggle status"
    });
    showStatus("Task status updated!");
    await fetchTasks();
  } catch (err) {
    showStatus(err.message, true);
  }
}

// Delete Task (DELETE /tasks?id=eq.X)
async function deleteTask(id) {
  try {
    await requestSupabase(config.tableName, {
      method: "DELETE",
      query: `id=eq.${id}`,
      actionLabel: "delete task"
    });
    showStatus("Task deleted!");
    await fetchTasks();
  } catch (err) {
    showStatus(err.message, true);
  }
}

// Start Edit Mode
function startEditTask(task) {
  editTaskIdInput.value = task.id;
  taskTitleInput.value = task.title;
  taskDescInput.value = task.description || "";
  if (taskColorInput) {
    taskColorInput.value = Task.normalizeColor(task.color);
  }
  if (taskUserSelect) {
    taskUserSelect.value = task.user_id !== null ? String(task.user_id) : "";
  }
  taskSubmitBtn.textContent = "Save Changes";
  cancelEditBtn.style.display = "inline-block";
  taskTitleInput.focus();
}

// Cancel Edit Mode
cancelEditBtn.addEventListener("click", () => {
  resetForm();
});

function resetForm() {
  taskForm.reset();
  editTaskIdInput.value = "";
  if (taskColorInput) {
    taskColorInput.value = DEFAULT_TASK_COLOR;
  }
  if (taskUserSelect) {
    taskUserSelect.value = "";
  }
  taskSubmitBtn.textContent = "Add Task";
  cancelEditBtn.style.display = "none";
}

// Initialize on page load
document.addEventListener("DOMContentLoaded", loadConfig);
