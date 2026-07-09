const STORAGE_KEY = "potato-clock-state-v1";

const defaults = {
  settings: {
    focus: 25,
    short: 5,
    long: 15,
    longEvery: 4,
    autoBreak: false,
    autoFocus: false,
    notify: false,
    sound: true,
    dark: false,
  },
  mode: "focus",
  remaining: 25 * 60,
  running: false,
  completedFocus: 0,
  todayFocusSeconds: 0,
  streak: 0,
  lastStatsDate: dateKey(),
  tasks: [],
  currentTaskId: null,
  history: [],
};

let state = loadState();
let intervalId = null;
let audioContext = null;

const modeMeta = {
  focus: { label: "专注", color: "--focus" },
  short: { label: "短休", color: "--short" },
  long: { label: "长休", color: "--long" },
};

const els = {
  body: document.body,
  timeReadout: document.getElementById("timeReadout"),
  modeTitle: document.getElementById("modeTitle"),
  sessionLabel: document.getElementById("sessionLabel"),
  progressCircle: document.getElementById("progressCircle"),
  startBtn: document.getElementById("startBtn"),
  resetBtn: document.getElementById("resetBtn"),
  skipBtn: document.getElementById("skipBtn"),
  modeTabs: Array.from(document.querySelectorAll(".mode-tab")),
  themeToggle: document.getElementById("themeToggle"),
  todayFocus: document.getElementById("todayFocus"),
  todayPomodoros: document.getElementById("todayPomodoros"),
  streakCount: document.getElementById("streakCount"),
  taskForm: document.getElementById("taskForm"),
  taskInput: document.getElementById("taskInput"),
  taskList: document.getElementById("taskList"),
  taskCount: document.getElementById("taskCount"),
  focusInput: document.getElementById("focusInput"),
  shortInput: document.getElementById("shortInput"),
  longInput: document.getElementById("longInput"),
  longEveryInput: document.getElementById("longEveryInput"),
  autoBreakInput: document.getElementById("autoBreakInput"),
  autoFocusInput: document.getElementById("autoFocusInput"),
  notifyInput: document.getElementById("notifyInput"),
  soundInput: document.getElementById("soundInput"),
  defaultsBtn: document.getElementById("defaultsBtn"),
  historyList: document.getElementById("historyList"),
  clearHistoryBtn: document.getElementById("clearHistoryBtn"),
};

const circumference = 2 * Math.PI * 104;
els.progressCircle.style.strokeDasharray = `${circumference}`;

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    const merged = {
      ...defaults,
      ...saved,
      settings: { ...defaults.settings, ...saved?.settings },
    };
    if (merged.lastStatsDate !== dateKey()) {
      merged.todayFocusSeconds = 0;
      merged.completedFocus = 0;
      merged.streak = 0;
      merged.lastStatsDate = dateKey();
    }
    merged.running = false;
    merged.remaining = Number.isFinite(merged.remaining)
      ? merged.remaining
      : merged.settings[merged.mode] * 60;
    return merged;
  } catch {
    return structuredClone(defaults);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function dateKey() {
  return new Date().toISOString().slice(0, 10);
}

function modeDuration(mode = state.mode) {
  return Math.max(1, Number(state.settings[mode] || defaults.settings[mode])) * 60;
}

function render() {
  document.documentElement.style.setProperty(
    "--accent",
    `var(${modeMeta[state.mode].color})`,
  );
  els.body.classList.toggle("dark", state.settings.dark);
  els.themeToggle.innerHTML = `<span aria-hidden="true">${state.settings.dark ? "☼" : "◐"}</span>`;

  const mins = Math.floor(state.remaining / 60).toString().padStart(2, "0");
  const secs = Math.floor(state.remaining % 60).toString().padStart(2, "0");
  els.timeReadout.textContent = `${mins}:${secs}`;
  els.modeTitle.textContent = `${modeMeta[state.mode].label}计时`;
  document.title = `${mins}:${secs} · ${modeMeta[state.mode].label}`;

  const total = modeDuration();
  const progress = total ? 1 - state.remaining / total : 0;
  els.progressCircle.style.strokeDashoffset = `${circumference * (1 - progress)}`;

  els.startBtn.textContent = state.running ? "暂停" : "开始";
  els.sessionLabel.textContent =
    state.mode === "focus"
      ? `第 ${state.completedFocus + 1} 个专注周期`
      : state.mode === "short"
        ? "短休息"
        : "长休息";

  els.modeTabs.forEach((tab) => {
    const active = tab.dataset.mode === state.mode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });

  els.todayFocus.textContent = Math.floor(state.todayFocusSeconds / 60);
  els.todayPomodoros.textContent = state.completedFocus;
  els.streakCount.textContent = state.streak;

  els.focusInput.value = state.settings.focus;
  els.shortInput.value = state.settings.short;
  els.longInput.value = state.settings.long;
  els.longEveryInput.value = state.settings.longEvery;
  els.autoBreakInput.checked = state.settings.autoBreak;
  els.autoFocusInput.checked = state.settings.autoFocus;
  els.notifyInput.checked = state.settings.notify;
  els.soundInput.checked = state.settings.sound;

  renderTasks();
  renderHistory();
}

function renderTasks() {
  const activeTasks = state.tasks.filter((task) => !task.done);
  els.taskCount.textContent = activeTasks.length;
  els.taskList.innerHTML = "";

  if (!state.tasks.length) {
    const li = document.createElement("li");
    li.className = "empty-state";
    li.textContent = "暂无任务";
    els.taskList.appendChild(li);
    return;
  }

  state.tasks.forEach((task) => {
    const li = document.createElement("li");
    li.className = `task-item${task.done ? " done" : ""}${task.id === state.currentTaskId ? " current" : ""}`;

    const check = document.createElement("button");
    check.className = "task-check";
    check.type = "button";
    check.title = task.done ? "恢复" : "完成";
    check.textContent = task.done ? "✓" : "";
    check.addEventListener("click", () => toggleTask(task.id));

    const copy = document.createElement("button");
    copy.className = "task-copy text-button";
    copy.type = "button";
    copy.title = "设为当前任务";
    copy.innerHTML = `<span class="task-title"></span><small>${task.pomodoros} 个番茄</small>`;
    copy.querySelector(".task-title").textContent = task.title;
    copy.addEventListener("click", () => setCurrentTask(task.id));

    const del = document.createElement("button");
    del.className = "task-delete";
    del.type = "button";
    del.title = "删除";
    del.textContent = "×";
    del.addEventListener("click", () => deleteTask(task.id));

    li.append(check, copy, del);
    els.taskList.appendChild(li);
  });
}

function renderHistory() {
  els.historyList.innerHTML = "";
  if (!state.history.length) {
    const li = document.createElement("li");
    li.className = "empty-state";
    li.textContent = "暂无记录";
    els.historyList.appendChild(li);
    return;
  }

  state.history.slice(0, 8).forEach((item) => {
    const li = document.createElement("li");
    const task = item.taskTitle || "未指定任务";
    li.innerHTML = `<span></span><time></time>`;
    li.querySelector("span").textContent = `${item.modeLabel} · ${task}`;
    li.querySelector("time").textContent = new Date(item.finishedAt).toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
    });
    els.historyList.appendChild(li);
  });
}

function startTimer() {
  if (state.running) return;
  state.running = true;
  intervalId = window.setInterval(tick, 1000);
  render();
  saveState();
}

function pauseTimer() {
  state.running = false;
  clearInterval(intervalId);
  intervalId = null;
  render();
  saveState();
}

function tick() {
  state.remaining = Math.max(0, state.remaining - 1);
  if (state.mode === "focus") {
    state.todayFocusSeconds += 1;
  }

  if (state.remaining === 0) {
    completeSession();
  } else {
    render();
    saveState();
  }
}

function completeSession(options = { completed: true }) {
  clearInterval(intervalId);
  intervalId = null;
  const finishedMode = state.mode;
  const currentTask = state.tasks.find((task) => task.id === state.currentTaskId);

  if (options.completed && finishedMode === "focus") {
    state.completedFocus += 1;
    state.streak += 1;
    if (currentTask) currentTask.pomodoros += 1;
  } else if (options.completed) {
    state.streak = 0;
  }

  if (options.completed) {
    state.history.unshift({
      id: crypto.randomUUID(),
      modeLabel: modeMeta[finishedMode].label,
      taskTitle: currentTask?.title || "",
      finishedAt: new Date().toISOString(),
    });
    state.history = state.history.slice(0, 40);

    playChime();
    sendNotification(finishedMode);
  }

  const next = nextMode(finishedMode);
  state.mode = next;
  state.remaining = modeDuration(next);
  state.running = false;
  render();
  saveState();

  const shouldAutoStart =
    (finishedMode === "focus" && state.settings.autoBreak) ||
    (finishedMode !== "focus" && state.settings.autoFocus);
  if (shouldAutoStart) startTimer();
}

function nextMode(finishedMode) {
  if (finishedMode !== "focus") return "focus";
  return state.completedFocus > 0 && state.completedFocus % state.settings.longEvery === 0
    ? "long"
    : "short";
}

function switchMode(mode) {
  pauseTimer();
  state.mode = mode;
  state.remaining = modeDuration(mode);
  render();
  saveState();
}

function resetCurrent() {
  pauseTimer();
  state.remaining = modeDuration();
  render();
  saveState();
}

function skipCurrent() {
  completeSession({ completed: false });
}

function addTask(title) {
  const cleanTitle = title.trim();
  if (!cleanTitle) return;
  const task = {
    id: crypto.randomUUID(),
    title: cleanTitle,
    done: false,
    pomodoros: 0,
  };
  state.tasks.unshift(task);
  state.currentTaskId = task.id;
  els.taskInput.value = "";
  render();
  saveState();
}

function toggleTask(id) {
  const task = state.tasks.find((item) => item.id === id);
  if (!task) return;
  task.done = !task.done;
  if (task.done && state.currentTaskId === id) {
    state.currentTaskId = state.tasks.find((item) => !item.done && item.id !== id)?.id || null;
  }
  render();
  saveState();
}

function setCurrentTask(id) {
  const task = state.tasks.find((item) => item.id === id);
  if (!task || task.done) return;
  state.currentTaskId = id;
  render();
  saveState();
}

function deleteTask(id) {
  state.tasks = state.tasks.filter((task) => task.id !== id);
  if (state.currentTaskId === id) {
    state.currentTaskId = state.tasks.find((task) => !task.done)?.id || null;
  }
  render();
  saveState();
}

function updateNumberSetting(key, rawValue) {
  const input = Number(rawValue);
  const bounds = {
    focus: [1, 180],
    short: [1, 60],
    long: [1, 120],
    longEvery: [2, 12],
  };
  const [min, max] = bounds[key];
  const nextValue = Math.min(max, Math.max(min, Math.round(input || defaults.settings[key])));
  const oldDuration = modeDuration();
  state.settings[key] = nextValue;
  if (key === state.mode && !state.running && state.remaining === oldDuration) {
    state.remaining = modeDuration();
  }
  render();
  saveState();
}

async function updateNotifySetting(checked) {
  if (checked && "Notification" in window && Notification.permission === "default") {
    const permission = await Notification.requestPermission();
    state.settings.notify = permission === "granted";
  } else {
    state.settings.notify = checked;
  }
  render();
  saveState();
}

function sendNotification(finishedMode) {
  if (!state.settings.notify || !("Notification" in window) || Notification.permission !== "granted") {
    return;
  }
  const next = nextMode(finishedMode);
  const title = finishedMode === "focus" ? "专注完成" : "休息结束";
  new Notification(title, { body: `下一段：${modeMeta[next].label}` });
}

function playChime() {
  if (!state.settings.sound) return;
  audioContext ||= new AudioContext();
  const now = audioContext.currentTime;
  [0, 0.16, 0.32].forEach((offset, index) => {
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    osc.frequency.value = [660, 880, 990][index];
    gain.gain.setValueAtTime(0.001, now + offset);
    gain.gain.exponentialRampToValueAtTime(0.22, now + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
    osc.connect(gain).connect(audioContext.destination);
    osc.start(now + offset);
    osc.stop(now + offset + 0.16);
  });
}

els.startBtn.addEventListener("click", () => {
  if (state.running) pauseTimer();
  else startTimer();
});
els.resetBtn.addEventListener("click", resetCurrent);
els.skipBtn.addEventListener("click", skipCurrent);
els.modeTabs.forEach((tab) => tab.addEventListener("click", () => switchMode(tab.dataset.mode)));
els.themeToggle.addEventListener("click", () => {
  state.settings.dark = !state.settings.dark;
  render();
  saveState();
});

els.taskForm.addEventListener("submit", (event) => {
  event.preventDefault();
  addTask(els.taskInput.value);
});

els.focusInput.addEventListener("input", (event) => updateNumberSetting("focus", event.target.value));
els.shortInput.addEventListener("input", (event) => updateNumberSetting("short", event.target.value));
els.longInput.addEventListener("input", (event) => updateNumberSetting("long", event.target.value));
els.longEveryInput.addEventListener("input", (event) =>
  updateNumberSetting("longEvery", event.target.value),
);

els.autoBreakInput.addEventListener("change", (event) => {
  state.settings.autoBreak = event.target.checked;
  saveState();
});
els.autoFocusInput.addEventListener("change", (event) => {
  state.settings.autoFocus = event.target.checked;
  saveState();
});
els.notifyInput.addEventListener("change", (event) => updateNotifySetting(event.target.checked));
els.soundInput.addEventListener("change", (event) => {
  state.settings.sound = event.target.checked;
  saveState();
});

els.defaultsBtn.addEventListener("click", () => {
  state.settings = { ...defaults.settings, dark: state.settings.dark };
  state.remaining = modeDuration();
  render();
  saveState();
});

els.clearHistoryBtn.addEventListener("click", () => {
  state.history = [];
  render();
  saveState();
});

window.addEventListener("beforeunload", saveState);

render();
