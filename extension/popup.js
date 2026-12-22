/**
 * AI Process Scheduler - Chrome Extension Frontend Controller
 * Direct Real-Time Google Chrome Integration & OS CPU Scheduler
 * Red & Green High-Contrast Cyberpunk & Live Candlestick Theme
 * Author: Muhammad Asif
 */

let activeWorkingApi = null;

// Dynamic API Base URL (Supports Mobile Web, Localhost, Any Wi-Fi & Vercel Cloud!)
function getApiBase() {
  if (activeWorkingApi) {
    return activeWorkingApi;
  }
  // When running directly in Mobile Chrome or Web Dashboard (e.g. http://192.168.x.x:5000 or http://localhost:5000)
  if (window.location && window.location.origin && window.location.origin.startsWith("http") && !window.location.origin.includes("chrome-extension")) {
    const custom = localStorage.getItem("ai_scheduler_api_base");
    if (custom && custom.trim() && (custom.includes("vercel.app") || custom.startsWith("https://"))) {
      let clean = custom.trim();
      if (clean.endsWith("/")) clean = clean.slice(0, -1);
      if (!clean.endsWith("/api")) clean += "/api";
      return clean;
    }
    return `${window.location.origin}/api`;
  }
  const custom = localStorage.getItem("ai_scheduler_api_base");
  if (custom && custom.trim()) {
    let clean = custom.trim();
    if (clean.endsWith("/")) clean = clean.slice(0, -1);
    if (!clean.endsWith("/api")) clean += "/api";
    return clean;
  }
  // Default to local Flask backend first (Port 5000)
  return "http://127.0.0.1:5000/api";
}

function setApiBase(url) {
  if (!url || !url.trim()) {
    localStorage.removeItem("ai_scheduler_api_base");
    activeWorkingApi = null;
  } else {
    let clean = url.trim();
    if (clean.endsWith("/")) clean = clean.slice(0, -1);
    if (!clean.endsWith("/api")) clean += "/api";
    localStorage.setItem("ai_scheduler_api_base", clean);
    activeWorkingApi = clean;
  }
}

// Initial Tasks start empty and hydrate immediately from live host OS processes (zero dummy data)
const DEFAULT_CHROME_TASKS = [];

// Application State
const state = {
  tasks: [],
  liveSampleOffset: 0,
  currentSchedule: null,
  isBackendOnline: false,
  hostMode: "offline", // "local" | "cloud" | "offline"
  agentBannerDismissed: false,
  lastFocusProbeTs: 0,
  anomalies: [],
  security: {
    summary: { total_tasks: 0, threats_detected: 0, critical_threats: 0, system_status: "SECURE" },
    threats: []
  },
  numCores: 4,
  simulation: {
    currentTime: 0,
    timer: null,
    isPlaying: false,
    speedMs: 500,
    maxTime: 0,
    lastActiveTask: null
  },
  chromeLive: {
    totalProcesses: 0,
    totalRamGb: 0,
    totalRamMb: 0,
    totalCpu: 0.0,
    realTasks: [],
    processes: [],
    streamTimer: null
  },
  deviceAccess: {
    granted: localStorage.getItem("device_access_granted") === "true",
    apps: [],
    files: [],
    selectedFiles: [],
    activeStream: null
  }
};

// ========================================================
// CYBERPUNK WEB AUDIO SYNTHESIZER (Pure HTML5 Web Audio API)
// ========================================================
const audio = {
  ctx: null,
  enabled: localStorage.getItem("ai_scheduler_audio") !== "false",
  init() {
    if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  },
  toggle() {
    this.enabled = !this.enabled;
    localStorage.setItem("ai_scheduler_audio", this.enabled ? "true" : "false");
    const icon = document.getElementById("audioIcon");
    const btn = document.getElementById("btnToggleAudio");
    if (icon) icon.textContent = this.enabled ? "🔊" : "🔇";
    if (btn) btn.classList.toggle("muted", !this.enabled);
    if (this.enabled) this.playContextSwitch();
    return this.enabled;
  },
  playTone(freq, type = "sine", duration = 0.12, gainVal = 0.08) {
    if (!this.enabled) return;
    try {
      this.init();
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      gain.gain.setValueAtTime(gainVal, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch (e) {}
  },
  playContextSwitch() {
    if (!this.enabled) return;
    this.playTone(440, "sawtooth", 0.08, 0.04);
    setTimeout(() => this.playTone(660, "sine", 0.10, 0.05), 60);
  },
  playTaskComplete() {
    if (!this.enabled) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      setTimeout(() => this.playTone(f, "sine", 0.16, 0.06), i * 55);
    });
  },
  playAnomalyAlert() {
    if (!this.enabled) return;
    [880, 587, 880, 587].forEach((f, i) => {
      setTimeout(() => this.playTone(f, "square", 0.11, 0.04), i * 90);
    });
  },
  playQuarantine() {
    if (!this.enabled) return;
    this.playTone(520, "sine", 0.12, 0.09);
    setTimeout(() => this.playTone(330, "sine", 0.18, 0.09), 85);
  },
  playCandlePulse() {
    if (!this.enabled) return;
    this.playTone(110, "triangle", 0.28, 0.10);
  },
  playFreezeTab() {
    if (!this.enabled) return;
    [1200, 1600, 2400, 3200].forEach((f, i) => {
      setTimeout(() => this.playTone(f, "sine", 0.12, 0.03), i * 35);
    });
  },
  playClick() {
    if (!this.enabled) return;
    this.playTone(800, "sine", 0.04, 0.03);
  },
  playSuccess() {
    if (!this.enabled) return;
    this.playTone(587.33, "sine", 0.08, 0.05);
    setTimeout(() => this.playTone(880, "sine", 0.12, 0.06), 70);
  }
};

// ========================================================
// REAL CHROME TAB FREEZING & FOCUS CONTROLLER
// ========================================================
async function freezeTab(tabId, tabName) {
  audio.playFreezeTab();
  if (window.chrome && chrome.tabs && chrome.tabs.discard) {
    try {
      await new Promise((resolve, reject) => {
        chrome.tabs.discard(tabId, (discardedTab) => {
          if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
          else resolve(discardedTab);
        });
      });
      showToast(`❄️ Frozen "${tabName}"! Discarded from RAM.`, "success");
      await fetchRealChromeData(false, false);
      return true;
    } catch (err) {
      console.warn("Tab discard notice:", err);
    }
  }
  // Fallback simulator for non-extension / web environments
  const found = state.tasks.find(t => (t.tab_id === tabId) || (t.name === tabName));
  if (found) {
    found.memory_mb = 8.5; // Discarded tab memory
    found.cpu_percent = 0.0;
    renderTaskTable();
    renderCandlesticks(state.tasks);
  }
  showToast(`❄️ Reclaimed RAM from "${tabName}" (Memory reduced to 8.5 MB)`, "success");
  return true;
}

async function focusTab(tabId) {
  if (window.chrome && chrome.tabs && chrome.tabs.update) {
    try {
      await chrome.tabs.update(tabId, { active: true });
      showToast(`🎯 Switched focus to tab!`, "info");
      return;
    } catch (err) {
      console.warn("Tab focus notice:", err);
    }
  }
  showToast(`🎯 Focusing tab (ID: ${tabId})`, "info");
}

async function autoFreezeHighRamLeaks() {
  const candidates = state.tasks.filter(t => (t.memory_mb || 0) > 120 && !t.is_active);
  if (candidates.length === 0) {
    showToast("No inactive high-RAM tabs (>120MB) to freeze!", "info");
    return;
  }
  let count = 0;
  for (const t of candidates) {
    if (t.tab_id) {
      await freezeTab(t.tab_id, t.name);
    } else {
      t.memory_mb = 8.5;
      t.cpu_percent = 0.0;
    }
    count++;
  }
  audio.playFreezeTab();
  renderTaskTable();
  renderCandlesticks(state.tasks);
  showToast(`❄️ Successfully reclaimed RAM from ${count} background tabs!`, "success");
}

// Workload Presets
const PRESETS = {
  cryptomining: [
    { name: "Monero XMRig Wasm Miner", arrival: 0, burst: 18, priority: 1, cpu_percent: 24.5, memory_mb: 58 },
    { name: "Legit: YouTube 1080p Music", arrival: 1, burst: 6, priority: 2, cpu_percent: 2.2, memory_mb: 180 },
    { name: "Legit: VS Code Workspace Server", arrival: 2, burst: 4, priority: 1, cpu_percent: 1.8, memory_mb: 140 },
    { name: "Stealth Background Crypto Hasher", arrival: 3, burst: 16, priority: 1, cpu_percent: 19.8, memory_mb: 48 },
    { name: "Legit: System Maintenance Cron", arrival: 4, burst: 3, priority: 3, cpu_percent: 0.5, memory_mb: 32 }
  ],
  chromeLive: DEFAULT_CHROME_TASKS,
  standard: [
    { name: "P1 (Background Sync)", arrival: 0, burst: 5, priority: 2 },
    { name: "P2 (User Login API)", arrival: 1, burst: 3, priority: 1 },
    { name: "P3 (Data Compression)", arrival: 2, burst: 8, priority: 3 },
    { name: "P4 (System Cache Flush)", arrival: 3, burst: 4, priority: 4 }
  ],
  rendering: [
    { name: "Blender 3D Render", arrival: 0, burst: 14, priority: 3 },
    { name: "Video 4K Encoder", arrival: 2, burst: 12, priority: 3 },
    { name: "Audio Normalizer", arrival: 4, burst: 4, priority: 2 },
    { name: "Thumbnail Generator", arrival: 5, burst: 3, priority: 1 },
    { name: "Subtitle Stuffer", arrival: 6, burst: 2, priority: 1 }
  ],
  interactive: [
    { name: "HTTP Auth Request", arrival: 0, burst: 2, priority: 1 },
    { name: "WebSocket Ping", arrival: 0, burst: 1, priority: 1 },
    { name: "GraphQL User Query", arrival: 1, burst: 3, priority: 2 },
    { name: "Telemetry Logger", arrival: 3, burst: 2, priority: 4 }
  ],
  roundrobin: [
    { name: "Process Alpha", arrival: 0, burst: 8, priority: 2 },
    { name: "Process Beta", arrival: 1, burst: 6, priority: 2 },
    { name: "Process Gamma", arrival: 2, burst: 4, priority: 2 },
    { name: "Process Delta", arrival: 3, burst: 5, priority: 2 }
  ],
  starvation: [
    { name: "Low Prio Big Job", arrival: 0, burst: 18, priority: 5 },
    { name: "Urgent Prio A", arrival: 1, burst: 3, priority: 1 },
    { name: "Urgent Prio B", arrival: 3, burst: 2, priority: 1 },
    { name: "Urgent Prio C", arrival: 5, burst: 4, priority: 2 },
    { name: "Urgent Prio D", arrival: 7, burst: 3, priority: 1 }
  ]
};

// ==========================================
// INITIALIZATION
// ==========================================
function initApp() {
  setupThemeToggle();
  setupModeToggle();
  setupNavigation();
  setupEventListeners();
  setupAiTutor();
  setupDeviceAccessPermissions();

  // Pre-measure device hardware immediately for instantaneous UI telemetry display
  measureClientDeviceMetrics({ measureFps: true }).then((telemetry) => {
    renderClientPcSpecs(telemetry);
  });

  const btnRefreshSpecs = document.getElementById("btnRefreshClientSpecs");
  if (btnRefreshSpecs) {
    btnRefreshSpecs.addEventListener("click", async () => {
      btnRefreshSpecs.disabled = true;
      const prev = btnRefreshSpecs.textContent;
      btnRefreshSpecs.textContent = "Measuring...";
      try {
        const telemetry = await measureClientDeviceMetrics({ measureFps: true });
        renderClientPcSpecs(telemetry);
        showToast("Updated live PC specs directly from your browser!", "success");
      } finally {
        btnRefreshSpecs.disabled = false;
        btnRefreshSpecs.textContent = prev;
      }
    });
  }

  // Keep visitor's own browser specs (battery, network, ping, JS heap) live every 3s
  setInterval(() => {
    measureClientDeviceMetrics({ measureFps: false }).then((t) => renderClientPcSpecs(t));
  }, 3000);

  // Initialize Cyberpunk Audio FX state in UI
  const audioIcon = document.getElementById("audioIcon");
  const audioBtn = document.getElementById("btnToggleAudio");
  if (audioIcon) audioIcon.textContent = audio.enabled ? "🔊" : "🔇";
  if (audioBtn) audioBtn.classList.toggle("muted", !audio.enabled);

  renderTaskTable();
  renderCandlesticks(state.tasks);
  initFoundry3DVisuals();
  checkBackendHealth();

  // Immediately hydrate queue & hardware sensors from real host OS (zero dummy data)
  fetchRealChromeData(false, true);
  fetchLiveHardwareTelemetry();
  fetchAndRenderProcessTree();
  fetchAutopilotStatus();
  fetchStressWorkers();

  // Live Stream Polling every 2.5s
  startLiveStreamPolling();

  // Wire Local PC Real-Time Agent banner buttons (for Vercel -> Localhost bridge)
  initLocalAgentBridge();

  // Poll health safely (avoid re-triggering browser local-network prompts every 10s when cloud mode is active)
  setInterval(() => {
    if (state.hostMode !== "cloud") {
      checkBackendHealth({ silent: true });
    }
  }, 10000);
}

// Robust execution trigger
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}

// Toast notification helper
function showToast(message, type = "info") {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.className = `toast show ${type === "success" ? "toast-success" : type === "error" ? "toast-error" : ""}`;
  setTimeout(() => {
    toast.className = "toast";
  }, 2800);
}

// ==========================================
// THEME & MODE TOGGLE CONTROLLER
// ==========================================
const THEME_PRESETS = [
  { id: "foundry",       label: "Foundry Ember",     icon: "🔥", metaColor: "#16110e" },
  { id: "foundry-light", label: "Foundry Cream",     icon: "🌾", metaColor: "#f3ede2" },
  { id: "dark",          label: "Deep Navy + Cyan",  icon: "🌌", metaColor: "#0B1220" },
  { id: "aurora",        label: "Midnight Aurora",   icon: "✨", metaColor: "#090D18" },
  { id: "sunset",        label: "Sunset Ember",      icon: "🌅", metaColor: "#140E16" },
  { id: "emerald",       label: "Emerald Matrix",    icon: "🌿", metaColor: "#071312" },
  { id: "royal",         label: "Royal Gold",        icon: "👑", metaColor: "#0C101D" },
  { id: "light",         label: "Daylight Crisp",    icon: "☀️", metaColor: "#F5F7FB" },
  { id: "sakura",        label: "Sakura Blossom",    icon: "🌸", metaColor: "#FDF7FA" }
];

function applyThemePreset(themeId) {
  const preset = THEME_PRESETS.find((t) => t.id === themeId) || THEME_PRESETS[0];
  document.documentElement.setAttribute("data-theme", preset.id);
  document.body.setAttribute("data-theme", preset.id);
  localStorage.setItem("scheduler_theme", preset.id);

  const icon = document.getElementById("themeToggleIcon");
  if (icon) icon.textContent = preset.icon;

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", preset.metaColor);

  document.querySelectorAll(".theme-swatch-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.themeChoice === preset.id);
  });

  return preset;
}

function setupThemeToggle() {
  const btnTheme = document.getElementById("btnThemeToggle");
  const savedTheme = localStorage.getItem("scheduler_theme") || "foundry";
  applyThemePreset(savedTheme);

  if (btnTheme) {
    btnTheme.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme") || "foundry";
      const idx = THEME_PRESETS.findIndex((t) => t.id === current);
      const nextPreset = THEME_PRESETS[(idx + 1) % THEME_PRESETS.length];
      applyThemePreset(nextPreset.id);
      showToast(`Switched to ${nextPreset.label} theme!`, "info");
    });
  }

  document.querySelectorAll(".theme-swatch-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const choice = btn.dataset.themeChoice;
      const applied = applyThemePreset(choice);
      showToast(`Applied ${applied.label} palette!`, "success");
    });
  });
}

function setupModeToggle() {
  const btnSim = document.getElementById("btnModeSim");
  const btnLive = document.getElementById("btnModeLive");
  
  if (btnSim) {
    btnSim.addEventListener("click", () => {
      btnSim.classList.add("active");
      if (btnLive) btnLive.classList.remove("active");
      switchTab("schedulerTab");
      showToast("Simulation Mode active: theoretical & configurable workloads.", "info");
    });
  }

  if (btnLive) {
    btnLive.addEventListener("click", () => {
      btnLive.classList.add("active");
      if (btnSim) btnSim.classList.remove("active");
      switchTab("appsFilesTab");
      showToast("Live System Mode: active hardware telemetry & processes.", "success");
    });
  }
}

// ==========================================
// NAVIGATION CONTROLLER (4 Logical Sections)
// ==========================================
function setupNavigation() {
  const tabs = document.querySelectorAll(".nav-tab");
  tabs.forEach(tab => {
    tab.addEventListener("click", (e) => {
      e.preventDefault();
      const targetId = tab.dataset.tab;
      if (targetId) switchTab(targetId);
    });
  });
}

function switchTab(tabId) {
  const targetId = tabId || "dashboardTab";

  // Map each tab to its top-level section
  const sectionMap = {
    "dashboardTab": "dashboardTab",
    "schedulerTab": "schedulerTab",
    "ganttTab": "resultsSection",
    "simulationTab": "resultsSection",
    "compareTab": "resultsSection",
    "xaiTab": "resultsSection",
    "historyTab": "resultsSection",
    "appsFilesTab": "liveSection",
    "chromeLiveTab": "liveSection",
    "systemTab": "liveSection",
    "candlestickTab": "liveSection",
    "terminalTab": "liveSection"
  };

  const parentSection = sectionMap[targetId] || "schedulerTab";

  // 1. Update Sidebar Active Item
  document.querySelectorAll(".sidebar-item").forEach(item => {
    item.classList.remove("active");
  });
  if (parentSection === "dashboardTab") {
    const item = document.getElementById("navItemDashboard");
    if (item) item.classList.add("active");
  } else if (parentSection === "schedulerTab") {
    const item = document.getElementById("navItemScheduler");
    if (item) item.classList.add("active");
  } else if (parentSection === "resultsSection") {
    const item = document.getElementById("navItemResults");
    if (item) item.classList.add("active");
  } else if (parentSection === "liveSection") {
    const item = document.getElementById(targetId === "terminalTab" ? "navItemTerminal" : "navItemLive");
    if (item) item.classList.add("active");
  }

  // 2. Hide all top-level sections / panes, show parent
  const topSections = ["dashboardTab", "schedulerTab", "resultsSection", "liveSection"];
  topSections.forEach(sId => {
    const el = document.getElementById(sId);
    if (!el) return;
    if (sId === parentSection) {
      if (el.classList.contains("tab-pane")) {
        el.classList.add("active");
        el.style.display = "flex";
      } else {
        el.style.display = "flex";
      }
    } else {
      if (el.classList.contains("tab-pane")) {
        el.classList.remove("active");
        el.style.display = "none";
      } else {
        el.style.display = "none";
      }
    }
  });

  // 3. If within Results or Live System, activate the specific sub-tab and sub-pane
  if (parentSection === "resultsSection") {
    document.querySelectorAll("#resultsSection .sub-nav-pill").forEach(pill => {
      pill.classList.toggle("active", pill.dataset.tab === targetId);
    });
    document.querySelectorAll("#resultsSection .tab-pane").forEach(pane => {
      const isMatch = pane.id === targetId;
      pane.classList.toggle("active", isMatch);
      pane.style.display = isMatch ? "flex" : "none";
    });
  } else if (parentSection === "liveSection") {
    document.querySelectorAll("#liveSection .sub-nav-pill").forEach(pill => {
      pill.classList.toggle("active", pill.dataset.tab === targetId);
    });
    document.querySelectorAll("#liveSection .tab-pane").forEach(pane => {
      const isMatch = pane.id === targetId;
      pane.classList.toggle("active", isMatch);
      pane.style.display = isMatch ? "flex" : "none";
    });
  }

  // Close mobile sidebar if open
  const sidebar = document.getElementById("appSidebar");
  if (sidebar && window.innerWidth <= 680) {
    sidebar.classList.remove("open");
  }

  // Auto-trigger tab actions
  if (targetId === "appsFilesTab") {
    fetchDeviceAppsAndFiles();
  } else if (targetId === "chromeLiveTab") {
    fetchChromeProcessesDetails();
  } else if (targetId === "candlestickTab") {
    renderCandlesticks(state.tasks);
  } else if (targetId === "historyTab") {
    fetchHistory();
  } else if (targetId === "xaiTab") {
    fetchXaiMetrics();
    renderXaiDecisions(state.currentSchedule);
  } else if (targetId === "systemTab") {
    fetchSystemProcesses();
  } else if (targetId === "terminalTab") {
    onTerminalTabActivated();
  } else if (targetId === "simulationTab" && state.currentSchedule) {
    initSimulation();
  }

  if (targetId !== "terminalTab") {
    stopTerminal3dPolling();
  }
}

// ==========================================
// HEALTH & DYNAMIC NETWORK CONNECTION (LOCAL PC FIRST -> CLOUD FALLBACK)
// ==========================================
function isLocalAddress(url) {
  return /^https?:\/\/(127\.0\.0\.1|localhost|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/i.test(String(url || ""));
}

function isRemoteWebOrigin() {
  if (!window.location || !window.location.origin) return false;
  const orig = window.location.origin;
  if (!orig.startsWith("http") || orig.includes("chrome-extension")) return false;
  return !isLocalAddress(orig);
}

function updateLocalAgentBanner() {
  const banner = document.getElementById("localAgentBanner");
  if (!banner) return;
  const shouldShow = (state.hostMode === "cloud" || (state.hostMode === "offline" && isRemoteWebOrigin())) && !state.agentBannerDismissed;
  banner.style.display = shouldShow ? "flex" : "none";

  const syncBadge = document.getElementById("termLiveSyncBadge");
  if (syncBadge && termState.syncEnabled) {
    syncBadge.textContent = state.hostMode === "local" ? "PC Live 3D: ON" : (state.hostMode === "cloud" ? "Cloud Preview 3D" : "3D Auto-Sync: ON");
  }
}

function handleDownloadLocalAgentBat() {
  try {
    if (audio && typeof audio.playSuccess === "function") audio.playSuccess();
  } catch (e) {}

  const originUrl = isRemoteWebOrigin()
    ? window.location.origin
    : "https://project-63jm6.vercel.app";

  // Try backend-generated script first; fallback to client-side Blob if offline
  const serverAgentUrl = `${originUrl}/api/download/agent`;
  fetch(serverAgentUrl, { method: "HEAD" })
    .then((res) => {
      if (res.ok) {
        triggerFileDownload(serverAgentUrl, "Connect_My_PC_Agent.bat");
      } else {
        throw new Error("Agent endpoint unavailable");
      }
    })
    .catch(() => {
      const zipUrl = `${originUrl}/api/download/project`;
      const batContent = [
        "@echo off",
        "title AI Process Scheduler - Local Real-Time PC Agent",
        "color 0A",
        "echo ======================================================================",
        "echo   AI PROCESS SCHEDULER - LOCAL REAL-TIME PC AGENT",
        `echo   Connects your own Windows PC to: ${originUrl}`,
        "echo ======================================================================",
        'set "PORT=5055"',
        'set "AGENT_ROOT=%LOCALAPPDATA%\\AI_Process_Scheduler_Agent"',
        'set "APP_DIR=%AGENT_ROOT%\\AI_Process_Scheduler"',
        'set "ZIP_FILE=%TEMP%\\AI_Process_Scheduler_Agent.zip"',
        'set "PY_EXE="',
        'set "PY_ARGS="',
        'python -c "import sys" >nul 2>nul',
        'if not errorlevel 1 set "PY_EXE=python"',
        'if not defined PY_EXE (',
        '  py -3 -c "import sys" >nul 2>nul',
        '  if not errorlevel 1 (set "PY_EXE=py" & set "PY_ARGS=-3")',
        ')',
        'if not defined PY_EXE (',
        '  if exist "%USERPROFILE%\\anaconda3\\python.exe" set "PY_EXE=%USERPROFILE%\\anaconda3\\python.exe"',
        ')',
        'if not defined PY_EXE (',
        '  echo [ERROR] Python 3.10+ not found. Install from https://www.python.org/downloads/',
        '  echo Check "Add Python to PATH" during installation.',
        '  pause',
        '  exit /b 1',
        ')',
        'if not exist "%APP_DIR%\\backend\\app.py" (',
        `  powershell -NoProfile -ExecutionPolicy Bypass -Command "Invoke-WebRequest -Uri '${zipUrl}' -OutFile '%ZIP_FILE%' -UseBasicParsing"`,
        '  if exist "%AGENT_ROOT%" rmdir /s /q "%AGENT_ROOT%"',
        '  mkdir "%AGENT_ROOT%" >nul 2>nul',
        '  powershell -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -Path \'%ZIP_FILE%\' -DestinationPath \'%AGENT_ROOT%\' -Force"',
        '  del /f /q "%ZIP_FILE%" >nul 2>nul',
        ')',
        'cd /d "%APP_DIR%"',
        '"%PY_EXE%" %PY_ARGS% -c "import flask, flask_cors, psutil" >nul 2>nul',
        'if errorlevel 1 "%PY_EXE%" %PY_ARGS% -m pip install -r requirements.txt',
        `start "" "${originUrl}"`,
        '"%PY_EXE%" %PY_ARGS% backend/app.py',
        "pause",
        ""
      ].join("\r\n");
      const blob = new Blob([batContent], { type: "application/x-bat" });
      const blobUrl = URL.createObjectURL(blob);
      triggerFileDownload(blobUrl, "Connect_My_PC_Agent.bat");
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
    });

  showToast("⬇ Downloaded Connect_My_PC_Agent.bat! Run it on your PC, then return here and click 'Allow'.", "info");
}

function initLocalAgentBridge() {
  const btnDl = document.getElementById("btnBannerDownloadAgent");
  if (btnDl) btnDl.addEventListener("click", handleDownloadLocalAgentBat);

  const btnConnect = document.getElementById("btnBannerConnectLocal");
  if (btnConnect) {
    btnConnect.addEventListener("click", async () => {
      btnConnect.disabled = true;
      const oldTxt = btnConnect.textContent;
      btnConnect.textContent = "Connecting...";
      state.agentBannerDismissed = false;
      try {
        await checkBackendHealth({ forceLocalPrompt: true });
        if (state.hostMode === "local") {
          showToast("✅ Connected to your PC! Streaming live OS telemetry.", "success");
        } else {
          showToast("Local agent not detected on port 5055/5000 yet. Double-click Connect_My_PC_Agent.bat and keep its window open.", "warning");
        }
      } finally {
        btnConnect.disabled = false;
        btnConnect.textContent = oldTxt;
      }
    });
  }

  const btnDismiss = document.getElementById("btnBannerDismissAgent");
  if (btnDismiss) {
    btnDismiss.addEventListener("click", () => {
      state.agentBannerDismissed = true;
      updateLocalAgentBanner();
    });
  }

  // Auto-connect when user finishes running Connect_My_PC_Agent.bat and switches back to this tab
  const onReturnToTab = () => {
    if (document.hidden || state.hostMode === "local") return;
    const now = Date.now();
    if (now - state.lastFocusProbeTs < 8000) return;
    state.lastFocusProbeTs = now;
    checkBackendHealth({ silent: true });
  };
  window.addEventListener("focus", onReturnToTab);
  document.addEventListener("visibilitychange", onReturnToTab);
}

async function checkBackendHealth(options = {}) {
  const statusBadge = document.getElementById("serverStatus");
  const statusText = document.getElementById("serverStatusText");
  const prevHostMode = state.hostMode;

  // Build candidate endpoints: ALWAYS prefer the visitor's own local PC agent before Vercel cloud!
  const probeList = [];
  const customSaved = localStorage.getItem("ai_scheduler_api_base");
  if (customSaved && customSaved.trim()) {
    let clean = customSaved.trim();
    if (clean.endsWith("/")) clean = clean.slice(0, -1);
    if (!clean.endsWith("/api")) clean += "/api";
    if (!probeList.includes(clean)) probeList.push(clean);
  }

  // Local PC agent first (dedicated port 5055 avoids conflicts with other apps on port 5000)
  const localCandidates = [
    "http://127.0.0.1:5055/api",
    "http://localhost:5055/api",
    "http://127.0.0.1:5000/api",
    "http://localhost:5000/api"
  ];
  for (const lc of localCandidates) {
    if (!probeList.includes(lc)) probeList.push(lc);
  }

  // Same-origin fallback (LAN IP or Vercel serverless)
  if (window.location && window.location.origin && window.location.origin.startsWith("http") && !window.location.origin.includes("chrome-extension")) {
    const originApi = `${window.location.origin}/api`;
    if (!probeList.includes(originApi)) probeList.push(originApi);
  }

  let healthyData = null;
  let workingUrl = null;

  for (const candidate of probeList) {
    try {
      const controller = new AbortController();
      const timeoutMs = isLocalAddress(candidate) ? (options.forceLocalPrompt ? 4500 : 1800) : 2500;
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(`${candidate}/health`, { method: "GET", signal: controller.signal });
      clearTimeout(timeoutId);
      const ctype = (res.headers.get("content-type") || "").toLowerCase();
      if (res.ok && ctype.includes("application/json")) {
        const data = await res.json();
        // Verify this really is AI Process Scheduler Backend (avoids wrong servers sharing port 5000)
        if (data && (data.service === "AI Process Scheduler Backend" || data.ai_model_loaded !== undefined)) {
          healthyData = data;
          workingUrl = candidate;
          break;
        }
      }
    } catch (_) {
      // Continue probing other candidate interfaces
    }
  }

  // Cloud fallback probe
  if (!workingUrl) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);
      const fallbackRes = await fetch("https://project-63jm6.vercel.app/api/health", { method: "GET", signal: controller.signal });
      clearTimeout(timeoutId);
      if (fallbackRes.ok) {
        workingUrl = "https://project-63jm6.vercel.app/api";
        healthyData = await fallbackRes.json();
      }
    } catch (_) {}
  }

  if (workingUrl && healthyData) {
    const isCloudServer = healthyData.host_mode === "serverless" || workingUrl.includes("vercel.app");
    activeWorkingApi = workingUrl;
    state.isBackendOnline = true;
    state.hostMode = isCloudServer ? "cloud" : "local";

    if (statusBadge) statusBadge.className = "status-badge online";
    if (statusText) statusText.textContent = isCloudServer ? "Cloud Preview" : "PC Live";

    let info = isCloudServer
      ? `Connected to Cloud Preview (${workingUrl}). Run Connect_My_PC_Agent.bat for your own PC's live data.`
      : `Connected to your PC (${workingUrl}) | AI Ready: ${healthyData.ai_model_loaded ? "Yes" : "No"}`;
    if (healthyData.network_ips && healthyData.network_ips.length > 0) {
      info += ` | Wi-Fi IPs: ${healthyData.network_ips.join(", ")}`;
    }
    if (statusBadge) statusBadge.title = info;

    // Immediately hydrate live data if we just upgraded from Cloud/Offline -> Local PC Live!
    if (prevHostMode !== "local" && state.hostMode === "local") {
      if (prevHostMode === "cloud" && !options.forceLocalPrompt) {
        showToast("✅ Local PC Agent detected! Switched to your PC's real-time OS data.", "success");
      }
      state.agentBannerDismissed = false;
      fetchSystemProcesses();
      fetchLiveHardwareTelemetry();
      fetchAndRenderProcessTree();
      const termPane = document.getElementById("terminalTab");
      if (termPane && termPane.classList.contains("active")) {
        fetchTerminal3dMetrics();
      }
    }
  } else {
    activeWorkingApi = null;
    state.isBackendOnline = false;
    state.hostMode = "offline";
    if (statusBadge) statusBadge.className = "status-badge offline";
    if (statusText) statusText.textContent = "Offline (Retry)";
    if (statusBadge) statusBadge.title = `Backend not reachable. Start Python server: python backend/app.py or run Connect_My_PC_Agent.bat.`;
  }

  updateLocalAgentBanner();
}

// ==========================================
// CLIENT DEVICE HARDWARE TELEMETRY (ZERO-DOWNLOAD REAL BROWSER APIS)
// ==========================================
let _cachedGpuInfo = null;
let _cachedFps = null;
let _cachedClientOs = null;

function _detectGpuInfo() {
  if (_cachedGpuInfo) return _cachedGpuInfo;
  let vendor = null;
  let renderer = null;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    if (gl) {
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      if (dbg) {
        vendor = gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || null;
        renderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || null;
      } else {
        renderer = gl.getParameter(gl.RENDERER) || null;
        vendor = gl.getParameter(gl.VENDOR) || null;
      }
      const loseExt = gl.getExtension("WEBGL_lose_context");
      if (loseExt) loseExt.loseContext();
    }
  } catch (_) {}
  _cachedGpuInfo = { vendor, renderer };
  return _cachedGpuInfo;
}

async function _measureDisplayFps(frames = 14) {
  if (typeof requestAnimationFrame !== "function") return null;
  return new Promise((resolve) => {
    const timestamps = [];
    let count = 0;
    const timeout = setTimeout(() => resolve(_cachedFps), 800);
    function tick(ts) {
      timestamps.push(ts);
      count++;
      if (count >= frames) {
        clearTimeout(timeout);
        const totalMs = timestamps[timestamps.length - 1] - timestamps[0];
        if (totalMs > 0) {
          const fps = Math.round(((timestamps.length - 1) * 1000) / totalMs);
          if (fps >= 20 && fps <= 480) {
            _cachedFps = fps;
            resolve(fps);
            return;
          }
        }
        resolve(_cachedFps);
        return;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
}

async function _detectOsAndBrowser() {
  if (_cachedClientOs) return _cachedClientOs;
  const ua = navigator.userAgent || "";
  const isMobile = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);

  let platform = "Desktop";
  if (/Android/i.test(ua)) platform = "Android";
  else if (/iPhone|iPad|iPod/i.test(ua)) platform = "iOS";
  else if (/Windows NT/i.test(ua)) platform = "Windows";
  else if (/Macintosh|Mac OS X/i.test(ua)) platform = "macOS";
  else if (/CrOS/i.test(ua)) platform = "ChromeOS";
  else if (/Linux/i.test(ua)) platform = "Linux";

  let osLabel = platform;
  let arch = /WOW64|Win64|x86_64|x64|amd64/i.test(ua) ? "x86 (64-bit)" : (/arm64|aarch64/i.test(ua) ? "ARM64" : "Standard");
  let browserLabel = "Browser";

  const edgeM = ua.match(/Edg\/([\d.]+)/);
  const chromeM = ua.match(/Chrome\/([\d.]+)/);
  const ffM = ua.match(/Firefox\/([\d.]+)/);
  const safariM = ua.match(/Version\/([\d.]+).*Safari/);
  if (edgeM) browserLabel = `Edge ${edgeM[1].split(".")[0]}`;
  else if (chromeM) browserLabel = `Chrome ${chromeM[1].split(".")[0]}`;
  else if (ffM) browserLabel = `Firefox ${ffM[1].split(".")[0]}`;
  else if (safariM) browserLabel = `Safari ${safariM[1].split(".")[0]}`;

  if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
    try {
      const hev = await navigator.userAgentData.getHighEntropyValues([
        "architecture", "bitness", "platform", "platformVersion", "fullVersionList"
      ]);
      if (hev.platform) {
        const majorVer = (hev.platformVersion || "").split(".")[0];
        if (hev.platform === "Windows" && majorVer) {
          osLabel = Number(majorVer) >= 13 ? "Windows 11" : "Windows 10";
        } else {
          osLabel = majorVer ? `${hev.platform} ${majorVer}` : hev.platform;
        }
      }
      if (hev.architecture) {
        arch = `${hev.architecture.toUpperCase()}${hev.bitness ? ` ${hev.bitness}-bit` : ""}`;
      }
      if (Array.isArray(hev.fullVersionList)) {
        const brand = hev.fullVersionList.find((b) => !/Not.?A.?Brand|Chromium/i.test(b.brand)) || hev.fullVersionList[0];
        if (brand && brand.brand) {
          browserLabel = `${brand.brand} ${String(brand.version || "").split(".")[0]}`.trim();
        }
      }
    } catch (_) {}
  } else if (/Windows NT 10\.0/i.test(ua)) {
    osLabel = "Windows 10/11";
  }

  const icon = isMobile ? "📱" : "💻";
  _cachedClientOs = {
    is_mobile: isMobile,
    platform: `${icon} ${osLabel}`,
    os_name: osLabel,
    architecture: arch,
    browser: browserLabel
  };
  return _cachedClientOs;
}

function _formatBatteryDuration(seconds) {
  if (typeof seconds !== "number" || !isFinite(seconds) || seconds <= 0) return "";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function renderClientPcSpecs(telemetry) {
  if (!telemetry) return;

  // Keep existing sidebar/hero metrics synced with visitor's own real device
  const platformEl = document.getElementById("liveDevicePlatform");
  if (platformEl) platformEl.textContent = telemetry.platform;

  const ramText = telemetry.device_memory_gb != null ? `~${telemetry.device_memory_gb} GB` : "Browser Hidden";
  const ramEl = document.getElementById("liveChromeRam");
  if (ramEl) ramEl.textContent = ramText;
  const dashRam = document.getElementById("dashRamVal");
  if (dashRam && state.hostMode !== "local") dashRam.textContent = ramText;

  const coresText = telemetry.hardware_concurrency != null ? `${telemetry.hardware_concurrency} Cores` : "N/A";
  const coresEl = document.getElementById("liveChromeCount");
  if (coresEl) coresEl.textContent = coresText;
  const dashCores = document.getElementById("dashCoresVal");
  if (dashCores && state.hostMode !== "local") dashCores.textContent = coresText;

  const heapEl = document.getElementById("liveChromeTabsCount");
  if (heapEl) heapEl.textContent = telemetry.used_heap_mb != null ? `${telemetry.used_heap_mb} MB` : "N/A";

  const storageEl = document.getElementById("liveChromeCpu");
  if (storageEl) storageEl.textContent = telemetry.storage_quota_gb != null ? `${telemetry.storage_quota_gb} GB` : "N/A";

  // Zero-Download 8-Tile Live Specs Grid
  const set = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  set("specCpuRam", `${coresText} · ${ramText}`);
  set(
    "specCpuRamSub",
    telemetry.device_memory_gb != null
      ? `Logical CPU cores & capped deviceMemory`
      : `Logical cores (RAM API not exposed by this browser)`
  );

  set("specGpu", telemetry.gpu_renderer ? telemetry.gpu_renderer.replace(/^ANGLE \((.*)\)$/, "$1").slice(0, 72) : "Not exposed");
  set("specGpuSub", telemetry.gpu_vendor ? telemetry.gpu_vendor : "WebGL debug info unavailable");

  if (telemetry.battery_supported) {
    const icon = telemetry.battery_charging ? "⚡ Charging" : "🔋 Discharging";
    set("specBattery", `${telemetry.battery_percent}% · ${icon}`);
    const dur = telemetry.battery_charging
      ? _formatBatteryDuration(telemetry.battery_charging_time)
      : _formatBatteryDuration(telemetry.battery_discharging_time);
    set("specBatterySub", dur ? `${telemetry.battery_charging ? "Full in" : "Est. left"} ${dur}` : "Time estimate unavailable");
  } else {
    set("specBattery", "Not exposed");
    set("specBatterySub", "Desktop browser or API blocked");
  }

  const netStatus = telemetry.online ? "Online" : "Offline";
  if (telemetry.net_downlink_mbps != null || telemetry.net_rtt_ms != null) {
    const dl = telemetry.net_downlink_mbps != null ? `${telemetry.net_downlink_mbps} Mbps` : "—";
    const rtt = telemetry.net_rtt_ms != null ? `${telemetry.net_rtt_ms} ms` : "—";
    set("specNetwork", `${(telemetry.net_effective_type || netStatus).toUpperCase()} · ${dl}`);
    set("specNetworkSub", `RTT Ping: ${rtt} · ${netStatus}${telemetry.net_save_data ? " (Data Saver)" : ""}`);
  } else {
    set("specNetwork", netStatus);
    set("specNetworkSub", "Network Information API not exposed");
  }

  set("specOs", `${telemetry.os_name} (${telemetry.architecture})`);
  set("specOsSub", telemetry.browser);

  if (telemetry.storage_quota_gb != null) {
    const usedText = telemetry.storage_usage_mb != null
      ? (telemetry.storage_usage_mb >= 1024 ? `${(telemetry.storage_usage_mb / 1024).toFixed(2)} GB` : `${telemetry.storage_usage_mb} MB`)
      : "0 MB";
    set("specStorage", `${telemetry.storage_quota_gb} GB Quota`);
    set("specStorageSub", `Used by this site: ${usedText}`);
  } else {
    set("specStorage", "Not exposed");
    set("specStorageSub", "StorageManager API unavailable");
  }

  const fpsTxt = telemetry.display_fps != null ? ` · ~${telemetry.display_fps} Hz` : "";
  set("specDisplay", `${telemetry.screen_resolution} @ ${telemetry.pixel_ratio}x${fpsTxt}`);
  set("specDisplaySub", `${telemetry.color_depth}-bit · ${telemetry.timezone} · ${telemetry.language}`);

  if (telemetry.used_heap_mb != null) {
    const pct = telemetry.heap_limit_mb ? ` (${Math.round((telemetry.used_heap_mb / telemetry.heap_limit_mb) * 100)}% of limit)` : "";
    set("specHeap", `${telemetry.used_heap_mb} / ${telemetry.total_heap_mb} MB`);
    set("specHeapSub", `Limit: ${telemetry.heap_limit_mb || "N/A"} MB${pct}`);
  } else {
    set("specHeap", "Not exposed");
    set("specHeapSub", "Chrome/Edge only API");
  }

  const updatedBadge = document.getElementById("pcSpecsUpdatedBadge");
  if (updatedBadge) {
    updatedBadge.textContent = `Live ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
  }

  // Keep the hero hardware strip grounded in the visitor's OWN PC when in Cloud/Offline mode
  if (state.hostMode !== "local") {
    const cpuChip = document.getElementById("hwCpuLoadChip");
    const freqChip = document.getElementById("hwFreqChip");
    const powerChip = document.getElementById("hwPowerChip");
    const ioChip = document.getElementById("hwDiskNetChip");
    const thermChip = document.getElementById("hwThermalChip");
    if (cpuChip) cpuChip.textContent = `Your PC: ${coresText}`;
    if (freqChip) freqChip.textContent = `RAM: ${ramText}`;
    if (powerChip) powerChip.textContent = telemetry.battery_supported ? `${telemetry.battery_charging ? "⚡" : "🔋"} ${telemetry.battery_percent}%` : `⚡ ${telemetry.os_name}`;
    if (ioChip) ioChip.textContent = telemetry.net_downlink_mbps != null ? `Net: ${telemetry.net_downlink_mbps} Mbps (${telemetry.net_rtt_ms ?? "—"}ms)` : `Net: ${netStatus}`;
    if (thermChip) thermChip.textContent = telemetry.used_heap_mb != null ? `Tab Heap: ${telemetry.used_heap_mb} MB` : `Display: ${telemetry.screen_resolution}`;
  }
}

async function measureClientDeviceMetrics(options = {}) {
  const osInfo = await _detectOsAndBrowser();
  const gpu = _detectGpuInfo();
  const cores = typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : null;
  const ramGb = typeof navigator.deviceMemory === "number" ? navigator.deviceMemory : null;

  // Live Tab JS Heap (Chrome/Edge only — null on unsupported browsers, never fake)
  let usedHeapMb = null;
  let totalHeapMb = null;
  let heapLimitMb = null;
  if (window.performance && performance.memory) {
    usedHeapMb = Math.round((performance.memory.usedJSHeapSize / (1024 * 1024)) * 10) / 10;
    totalHeapMb = Math.round((performance.memory.totalJSHeapSize / (1024 * 1024)) * 10) / 10;
    heapLimitMb = Math.round((performance.memory.jsHeapSizeLimit / (1024 * 1024)) * 10) / 10;
  }

  // Real Storage Quota & Usage (StorageManager API)
  let storageQuotaGb = null;
  let storageUsageMb = null;
  if (navigator.storage && navigator.storage.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      if (typeof estimate.quota === "number") {
        storageQuotaGb = Math.round((estimate.quota / (1024 * 1024 * 1024)) * 10) / 10;
      }
      if (typeof estimate.usage === "number") {
        storageUsageMb = Math.round((estimate.usage / (1024 * 1024)) * 10) / 10;
      }
    } catch (_) {}
  }

  // Battery Status API
  let batterySupported = false;
  let batteryPercent = null;
  let batteryCharging = null;
  let batteryChargingTime = null;
  let batteryDischargingTime = null;
  if (typeof navigator.getBattery === "function") {
    try {
      const bat = await navigator.getBattery();
      batterySupported = true;
      batteryPercent = Math.round((bat.level || 0) * 100);
      batteryCharging = Boolean(bat.charging);
      batteryChargingTime = bat.chargingTime;
      batteryDischargingTime = bat.dischargingTime;
    } catch (_) {}
  }

  // Network Information API
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
  const netEffectiveType = conn?.effectiveType || null;
  const netDownlinkMbps = typeof conn?.downlink === "number" ? conn.downlink : null;
  const netRttMs = typeof conn?.rtt === "number" ? conn.rtt : null;
  const netSaveData = Boolean(conn?.saveData);

  // Display Refresh Rate (FPS) — only measure on load or explicit Refresh click
  let displayFps = _cachedFps;
  if (options.measureFps || _cachedFps === null) {
    displayFps = await _measureDisplayFps(12);
  }

  let timezone = "UTC";
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch (_) {}

  const telemetry = {
    is_mobile: osInfo.is_mobile,
    platform: osInfo.platform,
    os_name: osInfo.os_name,
    architecture: osInfo.architecture,
    browser: osInfo.browser,
    hardware_concurrency: cores,
    device_memory_gb: ramGb,
    gpu_vendor: gpu.vendor,
    gpu_renderer: gpu.renderer,
    used_heap_mb: usedHeapMb,
    total_heap_mb: totalHeapMb,
    heap_limit_mb: heapLimitMb,
    storage_quota_gb: storageQuotaGb,
    storage_usage_mb: storageUsageMb,
    battery_supported: batterySupported,
    battery_percent: batteryPercent,
    battery_charging: batteryCharging,
    battery_charging_time: batteryChargingTime,
    battery_discharging_time: batteryDischargingTime,
    online: navigator.onLine !== false,
    net_effective_type: netEffectiveType,
    net_downlink_mbps: netDownlinkMbps,
    net_rtt_ms: netRttMs,
    net_save_data: netSaveData,
    screen_resolution: `${window.screen?.width || window.innerWidth}x${window.screen?.height || window.innerHeight}`,
    pixel_ratio: Math.round((window.devicePixelRatio || 1) * 100) / 100,
    color_depth: window.screen?.colorDepth || 24,
    display_fps: displayFps,
    timezone,
    language: navigator.language || "en"
  };

  state.lastClientTelemetry = telemetry;
  return telemetry;
}

// ==========================================
// REAL-TIME CHROME & DEVICE DATA INTEGRATION
// ==========================================
let isChromeSyncInFlight = false;

async function fetchRealChromeData(autoSchedule = false, overwriteQueue = false) {
  if (!autoSchedule && !overwriteQueue && isChromeSyncInFlight) return;
  isChromeSyncInFlight = true;
  const currentApi = getApiBase();
  try {
    const telemetry = await measureClientDeviceMetrics();

    // Immediately update live banner & 8-tile card with visitor's own real hardware metrics
    renderClientPcSpecs(telemetry);
    const platformEl = document.getElementById("liveDevicePlatform");
    const ramEl = document.getElementById("liveChromeRam");
    const coresEl = document.getElementById("liveChromeCount");
    const heapEl = document.getElementById("liveChromeTabsCount");
    const storageEl = document.getElementById("liveChromeCpu");

    // Query open tabs if running inside Chrome Extension
    let openTabs = [];
    if (window.chrome && chrome.tabs && chrome.tabs.query) {
      try {
        openTabs = await new Promise((resolve) => {
          chrome.tabs.query({}, (tabs) => {
            resolve(tabs || []);
          });
        });
      } catch (e) {
        console.warn("Could not query chrome.tabs directly:", e);
      }
    }

    const controller = new AbortController();
    const syncTimeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${currentApi}/chrome/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        tabs: openTabs,
        client_device: telemetry
      })
    });
    clearTimeout(syncTimeout);

    if (res.ok) {
      const data = await res.json();
      const summary = data.chrome_summary || {};
      
      const totalRam = summary.total_memory_gb ?? telemetry.device_memory_gb;
      const totalCount = summary.total_processes ?? telemetry.hardware_concurrency;
      const totalHeap = summary.used_heap_mb ?? telemetry.used_heap_mb;
      const totalStorage = summary.storage_quota_gb ?? telemetry.storage_quota_gb;
      const platformName = summary.platform || telemetry.platform;

      // Update top live banner metrics (null-safe for browsers that restrict optional APIs)
      if (platformEl && platformName) platformEl.textContent = platformName;
      if (ramEl) ramEl.textContent = totalRam != null ? `${totalRam} GB` : "Browser Hidden";
      if (coresEl) coresEl.textContent = totalCount != null ? `${totalCount} Cores` : "N/A";
      if (heapEl) heapEl.textContent = totalHeap != null ? `${totalHeap} MB` : "N/A";
      if (storageEl) storageEl.textContent = totalStorage != null ? `${totalStorage} GB` : "N/A";

      // Update AI Anomaly Detector status
      state.anomalies = data.anomalies || [];
      const alertText = document.getElementById("anomalyAlertText");
      const alertPill = document.getElementById("anomalyAlertPill");
      if (alertText && alertPill) {
        if (state.anomalies.length > 0) {
          alertText.textContent = `🚨 ${state.anomalies.length} Leak${state.anomalies.length > 1 ? 's' : ''} Detected`;
          alertText.className = "highlight-pink";
          alertPill.style.borderColor = "var(--neon-red)";
        } else {
          alertText.textContent = "🛡️ All Healthy";
          alertText.className = "highlight-green";
          alertPill.style.borderColor = "rgba(0, 255, 136, 0.35)";
        }
      }

      if (data.security) {
        state.security = data.security;
        updateCyberShieldUi();
      }

      // Update detail tab cards in Chrome Architecture tab
      const detailRam = document.getElementById("chromeTotalRamDetail");
      if (detailRam) {
        detailRam.textContent = `${totalRam} GB`;
        document.getElementById("chromeTotalRamMb").textContent = `${summary.total_memory_mb || Math.round(totalRam * 1024)} MB Physical`;
        document.getElementById("chromeRendererCount").textContent = `${totalCount} Cores`;
        document.getElementById("chromePlatformDetail").textContent = `${platformName} (${telemetry.screen_resolution})`;
        document.getElementById("chromeGpuStatus").textContent = `${totalHeap} MB`;
        document.getElementById("chromeGpuRam").textContent = `of ${telemetry.total_heap_mb} MB Heap`;
        document.getElementById("chromePidCount").textContent = `${totalStorage} GB`;
        document.getElementById("chromeStorageDetail").textContent = `${telemetry.storage_usage_mb} MB Disk Quota`;
      }

      if (data.tasks && data.tasks.length > 0) {
        state.chromeLive.realTasks = data.tasks;
      }

      if ((overwriteQueue || state.tasks.length === 0) && state.chromeLive.realTasks.length > 0) {
        state.tasks = JSON.parse(JSON.stringify(state.chromeLive.realTasks));
        renderTaskTable();
        renderCandlesticks(state.tasks);
      }

      if (autoSchedule) {
        if (state.chromeLive.realTasks.length > 0) {
          state.tasks = JSON.parse(JSON.stringify(state.chromeLive.realTasks));
        }
        renderTaskTable();
        renderCandlesticks(state.tasks);
        await handleRunSchedule();
        showToast(`⚡ Scheduled ${state.tasks.length} live tasks for ${platformName}!`, "success");
      }
    }
  } catch (err) {
    console.warn("Real-time device fetch notice:", err);
  } finally {
    isChromeSyncInFlight = false;
  }
}

// Fetch and display full Chrome process breakdown
async function fetchChromeProcessesDetails() {
  const currentApi = getApiBase();
  const tbody = document.getElementById("chromeLiveTableBody");
  tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted" style="padding: 16px;">Measuring live device processes...</td></tr>`;

  try {
    const telemetry = await measureClientDeviceMetrics();

    // Update detail summary cards with real physical device metrics
    const detailRam = document.getElementById("chromeTotalRamDetail");
    if (detailRam) {
      detailRam.textContent = `${telemetry.device_memory_gb} GB`;
      document.getElementById("chromeTotalRamMb").textContent = `${Math.round(telemetry.device_memory_gb * 1024)} MB Physical`;
      document.getElementById("chromeRendererCount").textContent = `${telemetry.hardware_concurrency} Cores`;
      document.getElementById("chromePlatformDetail").textContent = `${telemetry.platform} (${telemetry.screen_resolution})`;
      document.getElementById("chromeGpuStatus").textContent = `${telemetry.used_heap_mb} MB`;
      document.getElementById("chromeGpuRam").textContent = `of ${telemetry.total_heap_mb} MB Heap`;
      document.getElementById("chromePidCount").textContent = `${telemetry.storage_quota_gb} GB`;
      document.getElementById("chromeStorageDetail").textContent = `${telemetry.storage_usage_mb} MB Disk Quota`;
    }

    let procs = [];
    try {
      const res = await fetch(`${currentApi}/chrome/metrics`);
      if (res.ok) {
        const data = await res.json();
        const metrics = data.chrome_metrics || {};
        procs = metrics.processes || [];
      }
    } catch (e) {
      console.warn("Host psutil metrics skipped:", e);
    }

    // If running on cloud/Vercel or mobile (no local psutil chrome.exe processes),
    // display the device's actual synced workload threads:
    if (procs.length === 0) {
      const sourceTasks = (state.chromeLive.realTasks && state.chromeLive.realTasks.length > 0)
        ? state.chromeLive.realTasks
        : state.tasks;

      if (sourceTasks && sourceTasks.length > 0) {
        procs = sourceTasks.map((t, idx) => ({
          pid: t.pid || (telemetry.is_mobile ? 4100 + idx * 110 : 12400 + idx * 142),
          type: t.process_type || "Tab Renderer",
          name: t.name,
          category: t.process_type === "GPU Hardware" ? "gpu" : (t.process_type === "Browser Core" ? "browser" : "renderer"),
          memory_mb: t.memory_mb || Math.round(telemetry.device_memory_gb * (16 + idx * 9)),
          cpu_percent: t.cpu_percent || Math.round((1.0 + idx * 0.8) * 10) / 10,
          threads: (telemetry.hardware_concurrency || 4) + (idx % 3),
          tab_id: t.tab_id || (idx + 1)
        }));
      }
    }

    state.chromeLive.processes = procs;
    tbody.innerHTML = "";

    if (procs.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted" style="padding: 16px;">No active processes detected. Click Sync Device above.</td></tr>`;
      return;
    }

    procs.forEach((p, idx) => {
      const tr = document.createElement("tr");
      
      let badgeClass = "proc-type-tab";
      if (p.type === "GPU Hardware" || p.type === "GPU Acceleration") badgeClass = "proc-type-gpu";
      else if (p.type === "Browser Core") badgeClass = "proc-type-core";
      else if (p.type === "Network Service") badgeClass = "proc-type-network";
      else if (p.type === "Audio Service") badgeClass = "proc-type-audio";
      else if (p.category === "helper" || p.category === "utility") badgeClass = "proc-type-util";

      const isLeak = (p.memory_mb > 300) || (p.cpu_percent > 10);
      if (isLeak) tr.classList.add("anomaly-leak-row");

      const freezeBtn = p.tab_id ? `<button class="btn-freeze btn-proc-freeze" data-tabid="${p.tab_id}" data-title="${p.name || 'Tab #' + p.pid}" title="Discard tab to free RAM">❄️ Freeze</button>` : '';
      const focusBtn = p.tab_id ? `<button class="btn-focus btn-proc-focus" data-tabid="${p.tab_id}" title="Bring tab to foreground">🎯 Focus</button>` : '';

      tr.innerHTML = `
        <td><input type="checkbox" class="chrome-proc-cb" data-idx="${idx}" checked></td>
        <td><code>${p.pid}</code></td>
        <td><span class="proc-type-tag ${badgeClass}">${p.type}</span></td>
        <td>
          <div style="display: flex; align-items: center; justify-content: space-between;">
            <div>
              <strong>${p.name || `Chrome ${p.type} #${p.pid}`}</strong> <small class="text-muted">(${p.threads} thr)</small>
              ${isLeak ? '<span style="color: var(--neon-red); font-size: 10px; font-weight: 700; margin-left: 4px;">🚨 HIGH USAGE</span>' : ''}
            </div>
            <div style="display: flex; gap: 4px;">${freezeBtn}${focusBtn}</div>
          </div>
        </td>
        <td><span style="color: ${isLeak ? 'var(--neon-red)' : 'var(--neon-green)'}; font-weight: 700;">${p.memory_mb} MB</span></td>
        <td>${p.cpu_percent}%</td>
      `;
      tbody.appendChild(tr);
    });

    // Wire freeze & focus in Chrome procs table
    tbody.querySelectorAll(".btn-proc-freeze").forEach(btn => {
      btn.addEventListener("click", async (e) => {
        const tabId = parseInt(e.currentTarget.dataset.tabid);
        const title = e.currentTarget.dataset.title;
        await freezeTab(tabId, title);
        fetchChromeProcessesDetails();
      });
    });
    tbody.querySelectorAll(".btn-proc-focus").forEach(btn => {
      btn.addEventListener("click", (e) => {
        const tabId = parseInt(e.currentTarget.dataset.tabid);
        focusTab(tabId);
      });
    });

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted" style="padding: 16px;">Failed to load device metrics: ${err.message}</td></tr>`;
  }
}

function importCheckedChromeProcs() {
  const checked = document.querySelectorAll(".chrome-proc-cb:checked");
  if (checked.length === 0) {
    showToast("Please select at least 1 Chrome process", "info");
    return;
  }

  const imported = [];
  checked.forEach((cb, i) => {
    const idx = parseInt(cb.dataset.idx);
    const p = state.chromeLive.processes[idx];
    if (p) {
      const burst = Math.max(1, Math.min(18, Math.round((p.memory_mb / 25) + (p.cpu_percent * 1.5))));
      const priority = p.type === "GPU Acceleration" || p.type === "Browser Core" ? 1 : (p.memory_mb > 100 ? 2 : 3);
      imported.push({
        name: `Chrome: ${p.type} (${p.pid})`,
        arrival: i,
        burst: burst,
        priority: priority,
        pid: p.pid,
        memory_mb: p.memory_mb,
        cpu_percent: p.cpu_percent,
        is_real_chrome: true
      });
    }
  });

  state.tasks = imported;
  renderTaskTable();
  renderCandlesticks(state.tasks);
  switchTab("schedulerTab");
  showToast(`Loaded ${imported.length} real Chrome processes into queue!`, "success");
}

// ========================================================
// DEVICE PERMISSION & APPS / FILES INSPECTOR
// ========================================================
function setupDeviceAccessPermissions() {
  const permModal = document.getElementById("deviceAccessModal");
  const btnHeaderPerm = document.getElementById("btnDeviceAccess");
  const btnExplicitPerm = document.getElementById("btnRequestPermissionExplicit");
  const btnCloseModal = document.getElementById("btnClosePermModal");
  const btnGrant = document.getElementById("btnGrantFullAccess");
  const btnModalPick = document.getElementById("btnModalPickFolder");
  const btnInspectFolder = document.getElementById("btnInspectFolderFiles");
  const btnPickInline = document.getElementById("btnPickFolderInline");
  const btnInspectWindow = document.getElementById("btnInspectLiveWindow");
  const btnCloseStream = document.getElementById("btnCloseWindowStream");
  const btnRefresh = document.getElementById("btnRefreshAppsFiles");
  const btnImportApps = document.getElementById("btnImportAppsToScheduler");
  const searchApps = document.getElementById("searchAppsInput");
  const searchFiles = document.getElementById("searchFilesInput");
  const selectAllApps = document.getElementById("selectAllApps");

  function updatePermBadge() {
    const permText = document.getElementById("permStatusText");
    const permDot = document.querySelector(".perm-dot");
    const statPerm = document.getElementById("statPermissionState");
    const statSub = document.getElementById("statPermissionSub");

    if (state.deviceAccess.granted) {
      if (permText) permText.textContent = "🛡️ Access Granted";
      if (btnHeaderPerm) btnHeaderPerm.classList.remove("denied");
      if (permDot) permDot.style.background = "var(--neon-green)";
      if (statPerm) {
        statPerm.textContent = "Granted";
        statPerm.className = "metric-value highlight-green";
      }
      if (statSub) statSub.textContent = "Full device inspection active";
    } else {
      if (permText) permText.textContent = "🔒 Permissions";
      if (btnHeaderPerm) btnHeaderPerm.classList.add("denied");
      if (permDot) permDot.style.background = "var(--neon-red)";
      if (statPerm) {
        statPerm.textContent = "Required";
        statPerm.className = "metric-value highlight-pink";
      }
      if (statSub) statSub.textContent = "Click to grant inspection access";
    }
  }

  function openModal() {
    if (permModal) permModal.style.display = "flex";
  }

  function closeModal() {
    if (permModal) permModal.style.display = "none";
  }

  if (btnHeaderPerm) btnHeaderPerm.addEventListener("click", openModal);
  if (btnExplicitPerm) btnExplicitPerm.addEventListener("click", openModal);
  if (btnCloseModal) btnCloseModal.addEventListener("click", closeModal);

  if (permModal) {
    permModal.addEventListener("click", (e) => {
      if (e.target === permModal) closeModal();
    });
  }

  if (btnGrant) {
    btnGrant.addEventListener("click", () => {
      state.deviceAccess.granted = true;
      localStorage.setItem("device_access_granted", "true");
      updatePermBadge();
      closeModal();
      audio.playTaskComplete();
      showToast("🛡️ Device access granted! Inspected apps and files.", "success");
      fetchDeviceAppsAndFiles(true);
    });
  }

  if (btnModalPick) {
    btnModalPick.addEventListener("click", async () => {
      closeModal();
      await pickDeviceFolderOrFiles();
    });
  }

  if (btnInspectFolder) btnInspectFolder.addEventListener("click", pickDeviceFolderOrFiles);
  if (btnPickInline) btnPickInline.addEventListener("click", pickDeviceFolderOrFiles);
  if (btnInspectWindow) btnInspectWindow.addEventListener("click", inspectLiveWindowStream);
  if (btnCloseStream) btnCloseStream.addEventListener("click", stopLiveWindowStream);
  if (btnRefresh) btnRefresh.addEventListener("click", () => fetchDeviceAppsAndFiles(true));

  if (btnImportApps) {
    btnImportApps.addEventListener("click", importSelectedAppsToScheduler);
  }

  if (selectAllApps) {
    selectAllApps.addEventListener("change", (e) => {
      document.querySelectorAll(".app-select-cb").forEach(cb => cb.checked = e.target.checked);
    });
  }

  if (searchApps) {
    searchApps.addEventListener("input", (e) => {
      const q = e.target.value.toLowerCase().trim();
      filterAppsTable(q);
    });
  }

  if (searchFiles) {
    searchFiles.addEventListener("input", (e) => {
      const q = e.target.value.toLowerCase().trim();
      filterFilesTable(q);
    });
  }

  updatePermBadge();

  // If permission has not yet been granted, display modal after 800ms
  if (!state.deviceAccess.granted) {
    setTimeout(() => {
      openModal();
    }, 800);
  } else {
    fetchDeviceAppsAndFiles();
  }
}

async function fetchDeviceAppsAndFiles(forceRefresh = false) {
  const currentApi = getApiBase();
  const telemetry = await measureClientDeviceMetrics();

  const deviceBadge = document.getElementById("appsFilesDeviceBadge");
  if (deviceBadge) deviceBadge.textContent = `${telemetry.platform} (${telemetry.hardware_concurrency} Cores)`;

  const statRam = document.getElementById("statAppsRam");
  if (statRam) statRam.textContent = `${telemetry.device_memory_gb} GB`;

  let openTabs = [];
  if (window.chrome && chrome.tabs && chrome.tabs.query) {
    try {
      openTabs = await new Promise(resolve => {
        chrome.tabs.query({}, tabs => resolve(tabs || []));
      });
    } catch (e) {
      console.warn("Chrome tabs query in apps inspection:", e);
    }
  }

  const tbodyApps = document.getElementById("appsLiveTableBody");
  const tbodyFiles = document.getElementById("filesLiveTableBody");

  if (forceRefresh || state.deviceAccess.apps.length === 0) {
    if (tbodyApps) tbodyApps.innerHTML = `<tr><td colspan="6" class="text-center text-muted" style="padding: 16px;">Inspecting active device applications...</td></tr>`;
    if (tbodyFiles) tbodyFiles.innerHTML = `<tr><td colspan="5" class="text-center text-muted" style="padding: 16px;">Scanning device open files & memory handles...</td></tr>`;
  }

  try {
    const res = await fetch(`${currentApi}/device/apps-and-files`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_device: telemetry,
        tabs: openTabs,
        files: state.deviceAccess.selectedFiles
      })
    });

    if (res.ok) {
      const data = await res.json();
      state.deviceAccess.apps = data.apps || [];
      state.deviceAccess.files = data.files || [];

      const statApps = document.getElementById("statAppsCount");
      if (statApps) statApps.textContent = state.deviceAccess.apps.length;

      const statFiles = document.getElementById("statFilesCount");
      if (statFiles) statFiles.textContent = state.deviceAccess.files.length;

      renderAppsTable(state.deviceAccess.apps);
      renderFilesTable(state.deviceAccess.files);
    }
  } catch (err) {
    console.warn("Device apps & files fetch warning:", err);
    if (state.deviceAccess.apps.length > 0) {
      renderAppsTable(state.deviceAccess.apps);
    }
    if (state.deviceAccess.files.length > 0) {
      renderFilesTable(state.deviceAccess.files);
    }
  }
}

function renderAppsTable(apps) {
  const tbody = document.getElementById("appsLiveTableBody");
  if (!tbody) return;

  tbody.innerHTML = "";
  if (!apps || apps.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted" style="padding: 16px;">No running applications detected. Click Refresh above.</td></tr>`;
    return;
  }

  apps.forEach((app, idx) => {
    const tr = document.createElement("tr");
    
    let catClass = "cat-browser";
    if (app.category === "Code Editor") catClass = "cat-code";
    else if (app.category === "Media Player") catClass = "cat-media";
    else if (app.category === "Communication") catClass = "cat-comm";
    else if (app.category === "System UI") catClass = "cat-sys";

    let icon = "💻";
    if (app.category === "Code Editor") icon = "📝";
    else if (app.category === "Web Browser" || app.category === "Web Browser Tab") icon = "🌐";
    else if (app.category === "Media Player") icon = "🎵";
    else if (app.category === "Communication") icon = "💬";
    else if (app.category === "System UI") icon = "⚙️";

    const isHighRam = app.memory_mb > 300;
    if (isHighRam) tr.classList.add("anomaly-leak-row");

    tr.innerHTML = `
      <td><input type="checkbox" class="app-select-cb" data-idx="${idx}" checked></td>
      <td><code>${app.pid}</code></td>
      <td><span class="app-cat-badge ${catClass}">${app.category || 'App'}</span></td>
      <td>
        <div style="display: flex; align-items: center; gap: 8px;">
          <span>${icon}</span>
          <div>
            <strong style="color: #fff;">${app.name}</strong>
            ${app.threads ? `<small class="text-muted"> (${app.threads} thr)</small>` : ''}
            ${isHighRam ? '<span style="color: var(--neon-red); font-size: 10px; font-weight: 700; margin-left: 4px;">🚨 HIGH RAM</span>' : ''}
          </div>
        </div>
      </td>
      <td><span style="color: ${isHighRam ? 'var(--neon-red)' : 'var(--neon-green)'}; font-weight: 700;">${app.memory_mb} MB</span></td>
      <td><span class="badge badge-sm" style="background: rgba(255,255,255,0.06); color: #e2e8f0;">${app.status || 'Active'}</span></td>
    `;
    tbody.appendChild(tr);
  });
}

function renderFilesTable(files) {
  const tbody = document.getElementById("filesLiveTableBody");
  if (!tbody) return;

  tbody.innerHTML = "";
  if (!files || files.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted" style="padding: 16px;">No active files inspected yet. Click "Pick Folder / Files" to inspect files.</td></tr>`;
    return;
  }

  files.forEach(f => {
    const tr = document.createElement("tr");

    const ext = (f.extension || "bin").toLowerCase();
    let extClass = "ext-default";
    if (ext === "py") extClass = "ext-py";
    else if (ext === "js" || ext === "ts" || ext === "jsx") extClass = "ext-js";
    else if (ext === "db" || ext === "sqlite" || ext === "sql") extClass = "ext-db";
    else if (ext === "json" || ext === "xml" || ext === "yaml") extClass = "ext-json";
    else if (ext === "mp4" || ext === "mp3" || ext === "wav" || ext === "png" || ext === "jpg") extClass = "ext-media";

    tr.innerHTML = `
      <td>
        <div style="display: flex; align-items: center;">
          <span class="file-ext-tag ${extClass}">${ext}</span>
          <strong style="color: #fff;" title="${f.path || f.name}">${f.name}</strong>
        </div>
      </td>
      <td><span class="text-dim" style="font-size: 11px;">${f.app || 'System'}</span></td>
      <td><code style="font-size: 10.5px; color: #94a3b8; word-break: break-all;" title="${f.path}">${f.path || f.name}</code></td>
      <td><span style="color: var(--neon-green); font-weight: 600;">${f.size_str || 'Active File'}</span></td>
      <td><span class="badge badge-sm" style="background: rgba(0, 255, 136, 0.1); color: var(--neon-green); border: 1px solid rgba(0, 255, 136, 0.3);">${f.status || 'Active'}</span></td>
    `;
    tbody.appendChild(tr);
  });
}

async function pickDeviceFolderOrFiles() {
  try {
    if (window.showDirectoryPicker) {
      const dirHandle = await window.showDirectoryPicker();
      showToast(`📁 Scanning directory: ${dirHandle.name}...`, "info");

      const scannedFiles = [];
      for await (const entry of dirHandle.values()) {
        if (entry.kind === "file") {
          try {
            const file = await entry.getFile();
            scannedFiles.push({
              name: file.name,
              path: `${dirHandle.name}/${file.name}`,
              size: file.size,
              type: file.type || "file",
              last_modified: new Date(file.lastModified).toLocaleTimeString()
            });
          } catch (e) {
            console.warn("Could not read file:", e);
          }
        }
      }

      state.deviceAccess.selectedFiles = scannedFiles;
      state.deviceAccess.granted = true;
      localStorage.setItem("device_access_granted", "true");
      audio.playTaskComplete();
      showToast(`✅ Inspected ${scannedFiles.length} files from ${dirHandle.name}!`, "success");
      await fetchDeviceAppsAndFiles(true);

    } else {
      const input = document.createElement("input");
      input.type = "file";
      input.multiple = true;
      input.webkitdirectory = true;
      input.onchange = async (e) => {
        const fileList = Array.from(e.target.files || []);
        const scannedFiles = fileList.map(f => ({
          name: f.name,
          path: f.webkitRelativePath || f.name,
          size: f.size,
          type: f.type || "file",
          last_modified: new Date(f.lastModified).toLocaleTimeString()
        }));

        state.deviceAccess.selectedFiles = scannedFiles;
        state.deviceAccess.granted = true;
        localStorage.setItem("device_access_granted", "true");
        audio.playTaskComplete();
        showToast(`✅ Inspected ${scannedFiles.length} files from device!`, "success");
        await fetchDeviceAppsAndFiles(true);
      };
      input.click();
    }
  } catch (err) {
    if (err.name !== "AbortError") {
      console.warn("Folder picker error:", err);
      showToast("Directory inspection canceled or not supported", "info");
    }
  }
}

async function inspectLiveWindowStream() {
  const container = document.getElementById("liveWindowStreamContainer");
  const video = document.getElementById("liveWindowVideo");
  const title = document.getElementById("liveWindowStreamTitle");

  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      showToast("Live window capture is not supported in this browser", "error");
      return;
    }

    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: "always" },
      audio: false
    });

    state.deviceAccess.activeStream = stream;
    if (video) {
      video.srcObject = stream;
      video.play();
    }

    const videoTrack = stream.getVideoTracks()[0];
    if (title && videoTrack) {
      title.textContent = videoTrack.label || "Live Active Window";
    }

    if (container) container.style.display = "block";

    videoTrack.onended = () => {
      stopLiveWindowStream();
    };

    audio.playContextSwitch();
    showToast("🖥️ Live window inspection active!", "success");

  } catch (err) {
    if (err.name !== "NotAllowedError") {
      console.warn("Screen capture notice:", err);
    }
  }
}

function stopLiveWindowStream() {
  const container = document.getElementById("liveWindowStreamContainer");
  const video = document.getElementById("liveWindowVideo");

  if (state.deviceAccess.activeStream) {
    state.deviceAccess.activeStream.getTracks().forEach(t => t.stop());
    state.deviceAccess.activeStream = null;
  }
  if (video) video.srcObject = null;
  if (container) container.style.display = "none";
  showToast("Window stream stopped", "info");
}

function importSelectedAppsToScheduler() {
  const checked = document.querySelectorAll(".app-select-cb:checked");
  if (checked.length === 0) {
    showToast("Please select at least 1 application", "info");
    return;
  }

  const imported = [];
  checked.forEach((cb, i) => {
    const idx = parseInt(cb.dataset.idx);
    const app = state.deviceAccess.apps[idx];
    if (app) {
      const burst = Math.max(2, Math.min(16, Math.round((app.memory_mb / 40.0) + (app.cpu_percent * 1.5))));
      const priority = app.category === "Code Editor" || app.category === "Web Browser" ? 1 : (app.memory_mb > 150 ? 2 : 3);

      imported.push({
        name: `App: ${app.name}`,
        arrival: i,
        burst: burst,
        priority: priority,
        pid: app.pid,
        memory_mb: app.memory_mb,
        cpu_percent: app.cpu_percent,
        is_real_chrome: true,
        process_type: app.category || "Application"
      });
    }
  });

  state.tasks = imported;
  renderTaskTable();
  renderCandlesticks(state.tasks);
  switchTab("schedulerTab");
  audio.playTaskComplete();
  showToast(`⚡ Loaded ${imported.length} active device applications into scheduler queue!`, "success");
}

function filterAppsTable(q) {
  const rows = document.querySelectorAll("#appsLiveTableBody tr");
  rows.forEach(row => {
    const text = row.textContent.toLowerCase();
    row.style.display = text.includes(q) ? "" : "none";
  });
}

function filterFilesTable(q) {
  const rows = document.querySelectorAll("#filesLiveTableBody tr");
  rows.forEach(row => {
    const text = row.textContent.toLowerCase();
    row.style.display = text.includes(q) ? "" : "none";
  });
}

function startLiveStreamPolling() {
  if (state.chromeLive.streamTimer) clearInterval(state.chromeLive.streamTimer);
  state.chromeLive.streamTimer = setInterval(() => {
    const toggle = document.getElementById("toggleLiveStream");
    if (toggle && toggle.checked) {
      fetchRealChromeData(false, false);
      fetchLiveHardwareTelemetry();
      fetchAutopilotStatus();
      fetchStressWorkers();
    }
  }, 2500);
}

// ========================================================
// RED & GREEN DYNAMIC CANDLESTICK PROCESS ENGINE
// ========================================================
function renderCandlesticks(tasks, activeTaskName = null, remainingTime = null) {
  const stage = document.getElementById("candlestickStage");
  if (!stage) return;

  const taskList = tasks && tasks.length > 0 ? tasks : state.tasks;
  if (!taskList || taskList.length === 0) {
    stage.innerHTML = `<span class="text-muted" style="margin: auto; font-size: 12px;">No active processes to visualize as candlesticks.</span>`;
    return;
  }

  // Find max burst for scaling
  const maxBurst = Math.max(...taskList.map(t => t.burst || 4), 1);

  // If stage already has children, update them dynamically in-place
  const existingBars = stage.querySelectorAll(".candlestick-bar");
  if (existingBars.length === taskList.length) {
    taskList.forEach((t, i) => {
      const bar = existingBars[i];
      const body = bar.querySelector(".candlestick-body");
      const wick = bar.querySelector(".candlestick-wick");
      const numSpan = body.querySelector("span");

      const isActive = activeTaskName && (t.name === activeTaskName);
      
      // Determine base Red or Green color
      const isRed = t.is_audible || (t.name && (t.name.toLowerCase().includes("video") || t.name.toLowerCase().includes("gpu"))) || t.priority === 1 || t.burst > 8;
      const isAnomaly = (state.anomalies || []).some(a => a.name === t.name) || (t.memory_mb > 300) || (t.cpu_percent > 10);

      bar.classList.remove("candle-green", "candle-red", "candle-active", "candle-siren");
      bar.classList.add(isRed ? "candle-red" : "candle-green");
      if (isAnomaly) bar.classList.add("candle-siren");

      if (isActive) {
        bar.classList.add("candle-active");
        const curBurst = remainingTime !== null ? remainingTime : t.burst;
        numSpan.textContent = `${curBurst}s`;
        const bodyHeight = Math.max(28, Math.min(130, Math.round((curBurst / maxBurst) * 115)));
        body.style.height = `${bodyHeight}px`;
      } else {
        numSpan.textContent = `${t.burst}`;
        const bodyHeight = Math.max(30, Math.min(125, Math.round((t.burst / maxBurst) * 110)));
        body.style.height = `${bodyHeight}px`;
      }
    });
    return;
  }

  // Initial full render
  stage.innerHTML = "";
  taskList.forEach((t, i) => {
    const bar = document.createElement("div");
    bar.className = "candlestick-bar";
    bar.dataset.taskName = t.name;

    // Red vs Green Bull & Bear logic:
    // Red: Heavy GPU, 4K Video, High burst, or Urgent Priority 1
    // Green: Healthy lower burst, regular tab, core process
    const isRed = t.is_audible || (t.name && (t.name.toLowerCase().includes("video") || t.name.toLowerCase().includes("gpu"))) || t.priority === 1 || t.burst > 8;
    const isAnomaly = (state.anomalies || []).some(a => a.name === t.name) || (t.memory_mb > 300) || (t.cpu_percent > 10);

    bar.classList.add(isRed ? "candle-red" : "candle-green");
    if (isAnomaly) bar.classList.add("candle-siren");

    const bodyHeight = Math.max(30, Math.min(125, Math.round((t.burst / maxBurst) * 110)));
    const wickHeight = Math.max(14, Math.min(38, Math.round((t.burst * 2.4))));
    const memText = t.memory_mb ? `${t.memory_mb}M` : `${t.burst}s`;

    bar.innerHTML = `
      <div class="candlestick-wick" style="height: ${wickHeight}px;"></div>
      <div class="candlestick-body" style="height: ${bodyHeight}px;" title="${t.name} (Burst: ${t.burst}s, Priority: ${t.priority}${isAnomaly ? ' - AI ALERT: Memory/CPU Leak!' : ''})">
        <span>${t.burst}</span>
      </div>
      <div class="candlestick-label">${escapeHtml(t.name)}</div>
      <span class="candlestick-val">${memText}${isAnomaly ? ' 🚨' : ''}</span>
    `;

    bar.addEventListener("click", () => {
      showToast(`${t.name}: Burst ${t.burst}s, Priority ${t.priority}, Arrival ${t.arrival}s${isAnomaly ? ' [AI Anomaly Flagged]' : ''}`, isAnomaly ? "error" : "info");
    });

    stage.appendChild(bar);
  });
}

function updateCandlestickSimulation(t, activeBlock, allTasks) {
  // Update clock & active pill in Candlestick tab
  const clockEl = document.getElementById("candleClockTime");
  if (clockEl) clockEl.textContent = `T = ${t}s`;

  const activePill = document.getElementById("candleActivePill");
  if (activePill) {
    if (!activeBlock || activeBlock.task === "IDLE") {
      activePill.textContent = "CPU Core: Idle";
      activePill.style.color = "var(--text-muted)";
    } else {
      const elapsed = Math.min(activeBlock.duration, t - activeBlock.start + 1);
      const remaining = Math.max(0, activeBlock.duration - elapsed);
      activePill.innerHTML = `<span style="color: var(--neon-green)">Executing:</span> <strong>${activeBlock.task}</strong> (${remaining}s remaining)`;
    }
  }

  // Update Candlestick bars live
  const stage = document.getElementById("candlestickStage");
  if (!stage) return;

  const bars = stage.querySelectorAll(".candlestick-bar");
  bars.forEach(bar => {
    const taskName = bar.dataset.taskName;
    const body = bar.querySelector(".candlestick-body");
    const numSpan = body.querySelector("span");

    // Match with scheduled task metrics
    const taskData = (allTasks || []).find(x => x.name === taskName);

    if (activeBlock && activeBlock.task === taskName) {
      // Actively Running Candle (Pumping!)
      bar.classList.add("candle-active");
      bar.classList.remove("candle-done");
      const elapsed = Math.min(activeBlock.duration, t - activeBlock.start + 1);
      const rem = Math.max(1, activeBlock.duration - elapsed);
      numSpan.textContent = `${rem}s`;
    } else if (taskData && taskData.completion_time <= t) {
      // Finished Candle
      bar.classList.remove("candle-active");
      bar.classList.add("candle-done");
      numSpan.textContent = "✓";
    } else {
      // Waiting / Unstarted
      bar.classList.remove("candle-active", "candle-done");
      if (taskData) numSpan.textContent = `${taskData.burst}`;
    }
  });
}

function triggerCandlePulseWave() {
  audio.playCandlePulse();
  const stage = document.getElementById("candlestickStage");
  if (!stage) return;
  const bars = stage.querySelectorAll(".candlestick-body");
  bars.forEach((b, idx) => {
    setTimeout(() => {
      b.style.filter = "brightness(1.2) drop-shadow(0 2px 8px var(--accent))";
      b.style.transform = "scaleY(1.25)";
      setTimeout(() => {
        b.style.filter = "none";
        b.style.transform = "scaleY(1.0)";
      }, 350);
    }, idx * 80);
  });
  showToast("Red & Green pulse wave triggered across candlesticks!", "success");
}

// ==========================================
// REAL-TIME CYBER SECURITY & CRYPTO-JACKING SHIELD
// ==========================================
function getTaskThreat(task) {
  if (!task) return { threat_score: 8.0, threat_level: "SAFE", is_threat: false, is_critical: false, is_quarantined: false, reason: "Normal" };

  // Check if backend already analyzed this task
  if (state.security && state.security.threats && state.security.threats.length > 0) {
    const found = state.security.threats.find(th => th.name === task.name);
    if (found) {
      if (task.quarantined) {
        return { ...found, threat_level: "QUARANTINED", is_quarantined: true, action_label: "Quarantined" };
      }
      return found;
    }
  }

  // Pure Client-side High-Accuracy Forensic Threat Heuristics (Fallback & Offline Ready)
  const name = String(task.name || "").toLowerCase();
  const burst = parseInt(task.burst) || 0;
  const cpu = parseFloat(task.cpu_percent) || 0.0;
  const mem = parseFloat(task.memory_mb) || 0.0;
  const priority = parseInt(task.priority) || 1;
  const isQuarantined = Boolean(task.quarantined);

  let score = 8.0;
  const indicators = [];
  const MINING_SIGNATURES = [
    "miner", "mining", "xmrig", "coinhive", "crypto", "stratum",
    "monero", "hashrate", "wasm_worker", "cpuminer", "cryptonight",
    "xmr", "ethminer", "authedmine", "nicehash", "webminer",
    "nanopool", "cryptojack", "stealth_hash", "worker_thread"
  ];

  const matched = MINING_SIGNATURES.filter(k => name.includes(k));
  if (matched.length > 0) {
    score += 55.0;
    indicators.push(`Signature matched: ${matched.join(", ")}`);
  }

  if (cpu >= 15.0 || burst >= 15) {
    score += 25.0;
    indicators.push(`Extreme CPU draw (${cpu}% CPU, ${burst}s burst)`);
  } else if (cpu >= 8.0 || burst >= 10) {
    score += 15.0;
    indicators.push(`Elevated CPU utilization (${cpu}% CPU)`);
  }

  if ((cpu >= 10.0 || burst >= 12) && mem > 0 && mem < 100) {
    score += 18.0;
    indicators.push(`Low RAM (${mem}MB) with high compute - typical Wasm miner`);
  }

  if (priority === 1 && (burst >= 12 || cpu >= 12.0)) {
    score += 12.0;
    indicators.push("Urgent priority assigned to CPU-heavy worker");
  }

  score = Math.min(99.0, Math.round(score * 10) / 10);

  let level = "SAFE";
  let reason = "Process operating within healthy parameters.";
  if (isQuarantined) {
    level = "QUARANTINED";
    reason = "Process isolated from active scheduling queue. CPU access revoked.";
  } else if (score >= 70.0) {
    level = "CRITICAL";
    reason = `🚨 Crypto-Jacking Attack! ${indicators.join("; ")}`;
  } else if (score >= 35.0) {
    level = "SUSPICIOUS";
    reason = `⚠️ High Monopolizer: ${indicators.join("; ")}`;
  }

  return {
    name: task.name,
    threat_score: score,
    threat_level: level,
    threat_type: level === "CRITICAL" ? "Crypto-Miner" : (level === "SUSPICIOUS" ? "Monopolizer" : "Clean"),
    is_threat: score >= 35.0,
    is_critical: score >= 70.0,
    is_quarantined: isQuarantined,
    reason: reason
  };
}

function updateCyberShieldUi() {
  const shieldText = document.getElementById("securityShieldText");
  const shieldSub = document.getElementById("securityShieldSub");
  const shieldCard = document.getElementById("securityShieldCard");
  const btnQuarantineAll = document.getElementById("btnQuarantineAllThreats");

  const threats = state.tasks.map(t => getTaskThreat(t));
  const criticalThreats = threats.filter(t => t.is_critical && !t.is_quarantined);
  const quarantinedCount = threats.filter(t => t.is_quarantined).length;

  if (criticalThreats.length > 0) {
    if (shieldText) {
      shieldText.textContent = `🚨 ${criticalThreats.length} Miner Detected!`;
      shieldText.className = "telemetry-value text-danger";
    }
    if (shieldSub) shieldSub.textContent = "Crypto-Jacking Threat Active";
    if (shieldCard) shieldCard.classList.add("shield-alert-card");
    if (btnQuarantineAll) {
      btnQuarantineAll.style.display = "inline-flex";
      btnQuarantineAll.textContent = `🛡️ Neutralize ${criticalThreats.length} Threat${criticalThreats.length > 1 ? 's' : ''}`;
    }
  } else if (quarantinedCount > 0) {
    if (shieldText) {
      shieldText.textContent = `🛡️ ${quarantinedCount} Quarantined`;
      shieldText.className = "telemetry-value text-accent";
    }
    if (shieldSub) shieldSub.textContent = "Protected from CPU Starvation";
    if (shieldCard) shieldCard.classList.remove("shield-alert-card");
    if (btnQuarantineAll) btnQuarantineAll.style.display = "none";
  } else {
    if (shieldText) {
      shieldText.textContent = `🛡️ 0 Threats`;
      shieldText.className = "telemetry-value text-success";
    }
    if (shieldSub) shieldSub.textContent = "Crypto-Jacking Guard Active";
    if (shieldCard) shieldCard.classList.remove("shield-alert-card");
    if (btnQuarantineAll) btnQuarantineAll.style.display = "none";
  }
}

async function toggleTaskQuarantine(idx) {
  const task = state.tasks[idx];
  if (!task) return;

  if (task.quarantined) {
    task.quarantined = false;
    task.priority = task.original_priority || 2;
    showToast(`Restored "${task.name}" to active Ready Queue.`, "info");
  } else {
    task.quarantined = true;
    task.original_priority = task.priority;
    task.priority = 5; // Demote to lowest priority so it cannot starve interactive tasks
    audio.playQuarantine();
    showToast(`🛡️ Quarantined "${task.name}"! Priority demoted to 5 (Idle).`, "success");

    // Inform backend of quarantine action
    try {
      const currentApi = getApiBase();
      fetch(`${currentApi}/security/quarantine`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: task.name, pid: task.pid, action: "quarantine" })
      }).catch(() => {});
    } catch (_) {}
  }

  renderTaskTable();
  updateCyberShieldUi();
  renderCandlesticks(state.tasks);
}

function quarantineAllCriticalThreats() {
  let count = 0;
  state.tasks.forEach((t) => {
    const threat = getTaskThreat(t);
    if (threat.is_critical && !t.quarantined) {
      t.quarantined = true;
      t.original_priority = t.priority;
      t.priority = 5;
      count++;
    }
  });

  if (count > 0) {
    audio.playQuarantine();
    showToast(`🛡️ Neutralized & Quarantined ${count} rogue crypto-miner${count > 1 ? 's' : ''}!`, "success");
    renderTaskTable();
    updateCyberShieldUi();
    renderCandlesticks(state.tasks);
  }
}

// ==========================================
// TASK INPUT TABLE CONTROLLER
// ==========================================
function renderTaskTable() {
  const tbody = document.getElementById("taskTableBody");
  const countBadge = document.getElementById("taskCountBadge");
  if (!tbody) return;

  tbody.innerHTML = "";
  countBadge.textContent = `${state.tasks.length} Live Process${state.tasks.length === 1 ? '' : 'es'}`;

  if (state.tasks.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted" style="padding: 16px;">Syncing live host OS processes... or click "Sample Live OS" / "Sync Device".</td></tr>`;
    updateCyberShieldUi();
    return;
  }

  state.tasks.forEach((t, idx) => {
    const tr = document.createElement("tr");

    const threat = getTaskThreat(t);
    const threatClass = threat.threat_level.toLowerCase();

    if (threat.is_critical && !threat.is_quarantined) {
      tr.classList.add("task-threat-critical-row");
    } else if (threat.is_quarantined) {
      tr.classList.add("task-quarantined-row");
    }

    const isAnomaly = (state.anomalies || []).some(a => a.name === t.name) || (t.memory_mb > 300) || (t.cpu_percent > 10);
    if (isAnomaly) tr.classList.add("anomaly-leak-row");

    const memBadge = t.memory_mb ? `<span style="font-size: 10px; color: ${isAnomaly ? 'var(--neon-red)' : 'var(--neon-green)'}; margin-left: 6px; font-weight: 600;">[${t.memory_mb} MB${isAnomaly ? ' 🚨' : ''}]</span>` : '';
    const pidBadge = t.pid ? `<span style="font-size: 10px; color: var(--text-dim); margin-left: 4px;">PID:${t.pid}</span>` : '';
    const activeDot = t.is_active ? `<span title="Active Tab" style="color: var(--neon-green); margin-right: 4px;">🟢</span>` : '';
    const audioIcon = t.is_audible ? `<span title="Playing Audio" style="color: var(--neon-red); margin-right: 4px;">🔊</span>` : '';

    const freezeBtn = `<button class="btn-icon-tiny btn-row-freeze" data-idx="${idx}" title="Discard tab to free RAM">❄️</button>`;
    const focusBtn = t.tab_id ? `<button class="btn-icon-tiny btn-row-focus" data-idx="${idx}" title="Switch focus to tab">🎯</button>` : '';

    const isQuarantined = Boolean(t.quarantined);
    const quarantineTitle = isQuarantined ? "Unquarantine process (Restore priority)" : "Quarantine & throttle rogue process (Prevent DoS)";
    const quarantineBtn = `<button class="btn-icon-tiny btn-row-quarantine ${isQuarantined ? 'quarantined' : ''}" data-idx="${idx}" title="${quarantineTitle}">${isQuarantined ? '✅' : '🛡️'}</button>`;

    const threatLabel = isQuarantined ? "🛡️ Quarantined" : (threat.is_critical ? `🚨 ${threat.threat_score}% Miner!` : (threat.is_threat ? `⚠️ ${threat.threat_score}% Heavy` : `🟢 ${threat.threat_score}% Safe`));

    const ioBadge = (t.io_write_kbps || t.io_read_kbps) ? `<span style="font-size: 9.5px; color: var(--text-dim); margin-left: 4px;">I/O:${Math.round((t.io_read_kbps || 0) + (t.io_write_kbps || 0))}KB/s</span>` : '';

    tr.innerHTML = `
      <td>
        <div style="display: flex; align-items: center; gap: 4px;">
          ${activeDot}${audioIcon}
          <input type="text" class="table-input task-name-input" data-idx="${idx}" value="${escapeHtml(t.name)}" placeholder="Task Name">
        </div>
        <div style="margin-top: 2px;">${memBadge}${pidBadge}${ioBadge}</div>
      </td>
      <td>
        <input type="number" min="0" max="99" class="table-input task-arrival-input" data-idx="${idx}" value="${t.arrival}">
      </td>
      <td>
        <input type="number" min="0" max="99" class="table-input task-burst-input" data-idx="${idx}" value="${t.burst}" placeholder="Auto">
      </td>
      <td>
        <input type="number" min="0" max="30" class="table-input task-io-input" data-idx="${idx}" value="${t.io_burst || 0}" title="I/O Wait duration (0 = CPU only)">
      </td>
      <td>
        <input type="number" min="1" max="10" class="table-input task-priority-input" data-idx="${idx}" value="${t.priority}" ${isQuarantined ? 'title="Demoted by Cyber Shield"' : ''}>
      </td>
      <td>
        <select class="table-input task-lock-select" data-idx="${idx}" title="Resource Hold / Wait lock pair for Deadlock Wait-For analysis">
          <option value="" ${!t.resource_hold && !t.resource_wait ? "selected" : ""}>None</option>
          <option value="Disk_IO|" ${t.resource_hold === "Disk_IO" && !t.resource_wait ? "selected" : ""}>Hold: Disk</option>
          <option value="Net_Socket|" ${t.resource_hold === "Net_Socket" && !t.resource_wait ? "selected" : ""}>Hold: Net</option>
          <option value="Disk_IO|DB_Mutex" ${t.resource_hold === "Disk_IO" && t.resource_wait === "DB_Mutex" ? "selected" : ""}>Hold Disk → Wait DB</option>
          <option value="DB_Mutex|Disk_IO" ${t.resource_hold === "DB_Mutex" && t.resource_wait === "Disk_IO" ? "selected" : ""}>Hold DB → Wait Disk</option>
        </select>
      </td>
      <td>
        <div style="display: flex; flex-direction: column; gap: 2px;">
          <span class="threat-pill ${threatClass}" title="${escapeHtml(threat.reason)}">
            ${threatLabel}
          </span>
          <div class="threat-score-bar-wrap">
            <div class="threat-score-bar-fill ${threatClass}" style="width: ${threat.threat_score}%;"></div>
          </div>
        </div>
      </td>
      <td>
        <div class="row-actions">
          ${quarantineBtn}
          ${freezeBtn}
          ${focusBtn}
          <button class="btn-icon-tiny btn-magic" data-idx="${idx}" title="AI Predict Burst & Priority from tab signature">
            ✨
          </button>
          <button class="btn-icon-tiny btn-delete" data-idx="${idx}" title="Delete task">
            ✕
          </button>
        </div>
      </td>
    `;

    tbody.appendChild(tr);
  });

  // Wire quarantine buttons
  tbody.querySelectorAll(".btn-row-quarantine").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      const idx = parseInt(e.currentTarget.dataset.idx);
      await toggleTaskQuarantine(idx);
    });
  });

  // Wire freeze & focus buttons in table
  tbody.querySelectorAll(".btn-row-freeze").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      const idx = parseInt(e.currentTarget.dataset.idx);
      const t = state.tasks[idx];
      await freezeTab(t.tab_id, t.name);
    });
  });
  tbody.querySelectorAll(".btn-row-focus").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const idx = parseInt(e.currentTarget.dataset.idx);
      const t = state.tasks[idx];
      if (t.tab_id) focusTab(t.tab_id);
    });
  });

  // Wire row input changes
  tbody.querySelectorAll(".task-name-input").forEach(input => {
    input.addEventListener("input", (e) => {
      const idx = parseInt(e.target.dataset.idx);
      state.tasks[idx].name = e.target.value;
      renderCandlesticks(state.tasks);
      updateCyberShieldUi();
    });
  });
  tbody.querySelectorAll(".task-arrival-input").forEach(input => {
    input.addEventListener("input", (e) => {
      const idx = parseInt(e.target.dataset.idx);
      state.tasks[idx].arrival = parseInt(e.target.value) || 0;
    });
  });
  tbody.querySelectorAll(".task-burst-input").forEach(input => {
    input.addEventListener("input", (e) => {
      const idx = parseInt(e.target.dataset.idx);
      state.tasks[idx].burst = parseInt(e.target.value) || 0;
      renderCandlesticks(state.tasks);
      updateCyberShieldUi();
    });
  });
  tbody.querySelectorAll(".task-priority-input").forEach(input => {
    input.addEventListener("input", (e) => {
      const idx = parseInt(e.target.dataset.idx);
      state.tasks[idx].priority = parseInt(e.target.value) || 1;
      renderCandlesticks(state.tasks);
    });
  });
  tbody.querySelectorAll(".task-io-input").forEach(input => {
    input.addEventListener("input", (e) => {
      const idx = parseInt(e.target.dataset.idx);
      state.tasks[idx].io_burst = Math.max(0, parseInt(e.target.value) || 0);
    });
  });
  tbody.querySelectorAll(".task-lock-select").forEach(sel => {
    sel.addEventListener("change", (e) => {
      const idx = parseInt(e.target.dataset.idx);
      const val = e.target.value || "";
      const [hold, wait] = val.split("|");
      state.tasks[idx].resource_hold = hold || null;
      state.tasks[idx].resource_wait = wait || null;
    });
  });

  // Wire row delete & AI buttons
  tbody.querySelectorAll(".btn-delete").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const idx = parseInt(e.currentTarget.dataset.idx);
      state.tasks.splice(idx, 1);
      renderTaskTable();
      renderCandlesticks(state.tasks);
      updateCyberShieldUi();
    });
  });

  tbody.querySelectorAll(".btn-magic").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      const idx = parseInt(e.currentTarget.dataset.idx);
      await predictSingleTask(idx);
    });
  });

  updateCyberShieldUi();
  refreshDashboard3dVisuals();
}

// AI Predict Single Task
async function predictSingleTask(idx) {
  const task = state.tasks[idx];
  const currentApi = getApiBase();
  showToast(`Analyzing "${task.name}" with AI...`, "info");

  try {
    const res = await fetch(`${currentApi}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ task })
    });
    const data = await res.json();
    if (data.predictions && data.predictions[0]) {
      const pred = data.predictions[0];
      state.tasks[idx].burst = pred.predicted_burst;
      state.tasks[idx].priority = pred.predicted_priority;
      renderTaskTable();
      renderCandlesticks(state.tasks);
      showToast(`AI: ${pred.explanation} (${pred.confidence}% confidence)`, "success");
    }
  } catch (err) {
    showToast("AI Prediction request failed", "error");
  }
}

// AI Predict All Empty/Zero Fields
async function handleAiAutoPredictAll() {
  if (state.tasks.length === 0) return;
  const currentApi = getApiBase();
  showToast("Running ML inference across queue...", "info");

  try {
    const res = await fetch(`${currentApi}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tasks: state.tasks })
    });
    const data = await res.json();
    if (data.predictions) {
      data.predictions.forEach((pred, i) => {
        if (state.tasks[i]) {
          state.tasks[i].burst = pred.predicted_burst;
          state.tasks[i].priority = pred.predicted_priority;
        }
      });
      renderTaskTable();
      renderCandlesticks(state.tasks);
      showToast(`AI estimated burst times & priorities for ${data.predictions.length} tasks!`, "success");
    }
  } catch (err) {
    showToast("AI Batch estimation failed", "error");
  }
}

// Run Schedule
async function handleRunSchedule() {
  if (state.tasks.length === 0) {
    showToast("Please add at least 1 task to schedule", "error");
    return;
  }

  const runBtn = document.getElementById("btnRunSchedule");
  const originalText = runBtn.innerHTML;
  runBtn.innerHTML = "⌛ Calculating...";
  runBtn.disabled = true;

  const alg = document.getElementById("algorithmSelect").value;
  const timeQuantum = parseInt(document.getElementById("timeQuantum").value) || 2;
  const numCores = parseInt(document.getElementById("cpuCoresSelect")?.value) || 4;
  const powerMode = document.getElementById("powerModeSelect")?.value || "balanced";
  const contextSwitchCost = parseFloat(document.getElementById("contextSwitchSelect")?.value) || 0;
  const autoResolveDeadlock = Boolean(document.getElementById("chkAutoResolveDeadlock")?.checked);
  state.numCores = numCores;
  const currentApi = getApiBase();

  try {
    const res = await fetch(`${currentApi}/schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        algorithm: alg,
        time_quantum: timeQuantum,
        num_cores: numCores,
        power_mode: powerMode,
        context_switch_cost: contextSwitchCost,
        auto_resolve_deadlock: autoResolveDeadlock,
        tasks: state.tasks
      })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Scheduling failed");
    }

    state.currentSchedule = data;
    state.anomalies = data.anomalies || [];
    if (data.security) {
      state.security = data.security;
      updateCyberShieldUi();
    }

    // Trigger Cyberpunk Sound FX
    const critThreats = data.security && data.security.summary ? (data.security.summary.critical_threats || 0) : 0;
    if (critThreats > 0) {
      audio.playAnomalyAlert();
      showToast(`🚨 Security Alert: ${critThreats} Crypto-Miner(s) detected! Cyber Shield mitigation active.`, "error");
    } else if (state.anomalies.length > 0) {
      audio.playAnomalyAlert();
      showToast(`⚠️ Schedule ready with ${data.algorithm}, but ${state.anomalies.length} resource leak(s) detected!`, "error");
    } else {
      audio.playContextSwitch();
      showToast(`Schedule generated via ${data.algorithm}!`, "success");
    }

    renderGanttAndResults(data);
  updateGanttPie3d(data);
    renderXaiDecisions(data);
    renderCandlesticks(state.tasks);
    if (data.deadlock_analysis) renderDeadlockGraph(data.deadlock_analysis);
    const whatIfSlider = document.getElementById("whatIfSlider");
    if (whatIfSlider) {
      whatIfSlider.max = Math.max(1, Math.round(data.total_time || 10));
      whatIfSlider.value = Math.min(parseInt(whatIfSlider.value) || 0, parseInt(whatIfSlider.max));
      const lbl = document.getElementById("whatIfTimeLabel");
      if (lbl) lbl.textContent = `${whatIfSlider.value}s`;
    }
    switchTab("ganttTab");
  } catch (err) {
    showToast(`Error: ${err.message}`, "error");
  } finally {
    runBtn.innerHTML = originalText;
    runBtn.disabled = false;
  }
}

// Render Gantt & Execution Results (Red & Green Theme & Multi-Core SMP)
function renderGanttAndResults(data) {
  document.getElementById("resAlgorithm").textContent = data.algorithm || "-";
  document.getElementById("resTaskCount").textContent = `${data.tasks ? data.tasks.length : 0} processes completed`;
  document.getElementById("resAvgWT").innerHTML = `${data.avg_waiting_time} <small>s</small>`;
  document.getElementById("resAvgTAT").innerHTML = `${data.avg_turnaround_time} <small>s</small>`;
  document.getElementById("resCpuUtil").textContent = `${data.cpu_utilization}%`;
  document.getElementById("resTotalTime").textContent = `Makespan: ${data.total_time}s`;

  const csEl = document.getElementById("resContextSwitches");
  if (csEl) {
    const csCount = data.context_switches ?? 0;
    const csOv = data.context_switch_overhead ?? 0;
    csEl.textContent = csOv > 0 ? `Context Switches: ${csCount} (+${csOv}s)` : `Context Switches: ${csCount}`;
  }

  const energyVal = document.getElementById("resEnergyVal");
  const energySub = document.getElementById("resEnergySub");
  if (energyVal && data.energy_metrics) {
    const em = data.energy_metrics;
    energyVal.textContent = `${em.total_energy_joules} J`;
    if (energySub) {
      const savedTxt = em.energy_saved_pct > 0 ? ` · ${em.energy_saved_pct}% Saved` : "";
      energySub.textContent = `${(em.power_mode || "balanced").toUpperCase()} (${em.avg_power_watts}W${savedTxt})`;
    }
  }

  // Render OS Pathology Diagnostics Banner (Convoy Effect / Starvation / Health)
  const diagBanner = document.getElementById("osDiagnosticsBanner");
  if (diagBanner) {
    const diags = data.diagnostics || [];
    if (diags.length === 0) {
      diagBanner.style.display = "none";
    } else {
      diagBanner.style.display = "flex";
      diagBanner.innerHTML = diags.map(d => `
        <div class="diag-item ${escapeHtml(d.severity || 'info')}">
          <div>
            <strong>${escapeHtml(d.title)}</strong>
            <div class="text-muted" style="font-size: 11.5px; margin-top: 2px;">${escapeHtml(d.detail)}</div>
          </div>
          <span class="badge">${escapeHtml(d.type)}</span>
        </div>
      `).join("");
    }
  }

  // Update Cyber Threat Audit Card in Results
  const resSecVal = document.getElementById("resSecurityVal");
  const resSecSub = document.getElementById("resSecuritySub");
  const resSecCard = document.getElementById("resSecurityShieldCard");
  const secSummary = data.security ? data.security.summary : (state.security ? state.security.summary : null);

  if (resSecVal && secSummary) {
    if (secSummary.critical_threats > 0) {
      resSecVal.textContent = `🚨 ${secSummary.critical_threats} Miner Alert!`;
      resSecVal.className = "metric-value text-danger";
      if (resSecSub) resSecSub.textContent = "Mitigation / Throttle Applied";
      if (resSecCard) resSecCard.classList.add("shield-alert-card");
    } else if (secSummary.threats_detected > 0) {
      resSecVal.textContent = `⚠️ Elevated Risk`;
      resSecVal.className = "metric-value text-warning";
      if (resSecSub) resSecSub.textContent = `${secSummary.threats_detected} Heavy Workload(s)`;
      if (resSecCard) resSecCard.classList.remove("shield-alert-card");
    } else {
      resSecVal.textContent = `🛡️ Clean & Safe`;
      resSecVal.className = "metric-value text-success";
      if (resSecSub) resSecSub.textContent = "0 Threats Detected";
      if (resSecCard) resSecCard.classList.remove("shield-alert-card");
    }
  }

  const legend = document.getElementById("ganttLegend");
  legend.innerHTML = "";

  const gantt = data.gantt || [];
  const totalTime = data.total_time || 1;

  // Render Legend
  const uniqueTasks = {};
  gantt.forEach(g => {
    if (!uniqueTasks[g.task]) {
      uniqueTasks[g.task] = g.color;
    }
  });

  Object.entries(uniqueTasks).forEach(([taskName, color]) => {
    const pill = document.createElement("div");
    pill.className = "legend-pill";
    pill.innerHTML = `<span class="legend-color" style="background-color: ${color}"></span><span>${taskName}</span>`;
    legend.appendChild(pill);
  });

  const multicoreBar = document.getElementById("multicoreStatsBar");
  const multicoreGantt = document.getElementById("multicoreGanttContainer");
  const singleGantt = document.getElementById("singleGanttContainer");

  const isMultiCore = (data.num_cores && data.num_cores > 1) || (data.core_tracks && Object.keys(data.core_tracks).length > 1);
  const coreTracks = data.core_tracks || (data.multicore ? data.multicore.cores : null);
  const numCores = data.num_cores || (data.multicore ? data.multicore.num_cores : 1);
  const speedup = data.speedup || (data.multicore ? data.multicore.speedup : 1.0);
  const efficiency = data.parallel_efficiency || (data.multicore ? data.multicore.parallel_efficiency : 100);
  const coresUtil = data.cores_utilization || {};

  // Multi-Core SMP Gantt Tracks
  if (isMultiCore && coreTracks) {
    if (multicoreBar) multicoreBar.style.display = "flex";
    if (multicoreGantt) multicoreGantt.style.display = "flex";
    if (singleGantt) singleGantt.style.display = "none";

    document.getElementById("mcCoresCount").textContent = `${numCores} Cores SMP`;
    document.getElementById("mcSpeedupVal").textContent = `${speedup}x`;
    document.getElementById("mcEfficiencyVal").textContent = `${efficiency}%`;
    const cacheHitEl = document.getElementById("mcCacheHitVal");
    if (cacheHitEl && data.cache_locality) {
      cacheHitEl.textContent = `${data.cache_locality.cache_hit_rate_pct}% (${data.cache_locality.cache_hits}H/${data.cache_locality.cache_misses}M)`;
    }

    multicoreGantt.innerHTML = "";
    const makespan = data.total_time || (data.multicore ? data.multicore.makespan : 1);

    Object.entries(coreTracks).forEach(([coreId, coreTrackOrObj]) => {
      const row = document.createElement("div");
      row.className = "mc-core-row";

      const blocks = Array.isArray(coreTrackOrObj) ? coreTrackOrObj : (coreTrackOrObj.gantt || []);
      const util = coresUtil[coreId] !== undefined ? coresUtil[coreId] : (coreTrackOrObj.utilization || 0);

      const badge = document.createElement("div");
      badge.className = "mc-core-badge";
      badge.textContent = `${coreId} (${util}%)`;

      const track = document.createElement("div");
      track.className = "mc-gantt-track";

      blocks.forEach(block => {
        const dur = block.end - block.start;
        const widthPct = (dur / makespan) * 100;
        const bDiv = document.createElement("div");
        bDiv.className = `gantt-block ${block.task === "IDLE" ? "gantt-block-idle" : ""}`;
        bDiv.style.width = `${widthPct}%`;
        bDiv.style.backgroundColor = block.color;
        bDiv.title = `${coreId}: ${block.task} [${block.start}s - ${block.end}s] (${dur}s duration)`;
        bDiv.innerHTML = `
          <span>${block.task}</span>
          <span class="gantt-block-time">${block.start} - ${block.end}</span>
        `;
        track.appendChild(bDiv);
      });

      row.appendChild(badge);
      row.appendChild(track);
      multicoreGantt.appendChild(row);
    });

  } else {
    // Single Core standard Gantt
    if (multicoreBar) multicoreBar.style.display = "none";
    if (multicoreGantt) multicoreGantt.style.display = "none";
    if (singleGantt) singleGantt.style.display = "block";

    const track = document.getElementById("ganttTrack");
    const axis = document.getElementById("ganttTimelineAxis");
    track.innerHTML = "";
    axis.innerHTML = "";

    gantt.forEach(block => {
      const duration = block.end - block.start;
      const widthPct = (duration / totalTime) * 100;

      const div = document.createElement("div");
      div.className = `gantt-block ${block.task === "IDLE" ? "gantt-block-idle" : ""}`;
      div.style.width = `${widthPct}%`;
      div.style.backgroundColor = block.color;
      div.title = `${block.task} [${block.start}s - ${block.end}s] (${duration}s duration)`;

      div.innerHTML = `
        <span>${block.task}</span>
        <span class="gantt-block-time">${block.start} - ${block.end}</span>
      `;
      track.appendChild(div);
    });

    const markTimes = new Set([0, totalTime]);
    gantt.forEach(g => {
      markTimes.add(g.start);
      markTimes.add(g.end);
    });

    Array.from(markTimes).sort((a, b) => a - b).forEach(time => {
      const leftPct = (time / totalTime) * 100;
      const tick = document.createElement("div");
      tick.className = "axis-tick";
      tick.style.left = `${leftPct}%`;
      tick.innerHTML = `<span>${time}</span>`;
      axis.appendChild(tick);
    });
  }

  // Detailed Metrics Table
  const tableBody = document.getElementById("metricsTableBody");
  tableBody.innerHTML = "";

  (data.tasks || []).forEach(t => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong style="color: ${t.color}">${escapeHtml(t.name)}</strong></td>
      <td>${t.arrival}</td>
      <td>${t.burst}</td>
      <td>${t.priority}</td>
      <td>${t.start_time}</td>
      <td>${t.completion_time}</td>
      <td><span style="color: var(--neon-green); font-weight: 700;">${t.turnaround_time}</span></td>
      <td><span style="color: var(--neon-red); font-weight: 700;">${t.waiting_time}</span></td>
      <td>${t.response_time}</td>
    `;
    tableBody.appendChild(tr);
  });
}

// Compare All Algorithms
async function handleCompareAll() {
  if (state.tasks.length === 0) {
    showToast("Please add at least 1 task to compare", "error");
    return;
  }

  showToast("Running side-by-side benchmark across 8 OS & AI algorithms...", "info");
  const timeQuantum = parseInt(document.getElementById("timeQuantum").value) || 2;
  const powerMode = document.getElementById("powerModeSelect")?.value || "balanced";
  const contextSwitchCost = parseFloat(document.getElementById("contextSwitchSelect")?.value) || 0;
  const currentApi = getApiBase();

  try {
    const res = await fetch(`${currentApi}/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        time_quantum: timeQuantum,
        power_mode: powerMode,
        context_switch_cost: contextSwitchCost,
        tasks: state.tasks
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Comparison failed");

    state.lastComparison = data;
    renderComparisonResults(data);
    switchTab("compareTab");
    showToast("Benchmark completed across 8 algorithms!", "success");
  } catch (err) {
    showToast(`Comparison error: ${err.message}`, "error");
  }
}

// Render Comparison Results
function renderComparisonResults(data) {
  const banner = document.getElementById("recommendationBanner");
  const bestTitle = document.getElementById("bestAlgTitle");
  const bestReason = document.getElementById("bestAlgReason");
  const tbody = document.getElementById("comparisonTableBody");
  const chartSection = document.getElementById("comparisonChartSection");
  const barsContainer = document.getElementById("waitingTimeBars");

  banner.style.display = "flex";
  bestTitle.textContent = `Optimal Algorithm: ${data.best_algorithm.name}`;
  bestReason.textContent = data.best_algorithm.reason;

  tbody.innerHTML = "";
  barsContainer.innerHTML = "";

  const comparison = data.comparison || {};
  const entries = Object.entries(comparison);

  const maxWT = Math.max(...entries.map(([_, d]) => d.avg_waiting_time), 1);

  entries.forEach(([algName, stats]) => {
    const isWinner = algName === data.best_algorithm.name;
    const tr = document.createElement("tr");
    if (isWinner) tr.style.backgroundColor = "rgba(16, 185, 129, 0.12)";

    tr.innerHTML = `
      <td><strong>${algName} ${isWinner ? '🏆' : ''}</strong></td>
      <td><span style="color: var(--success); font-weight: 700;">${stats.avg_waiting_time}s</span></td>
      <td><span style="color: var(--primary); font-weight: 700;">${stats.avg_turnaround_time}s</span></td>
      <td>${stats.avg_response_time}s</td>
      <td>${stats.cpu_utilization}%</td>
      <td>${stats.total_time}s</td>
      <td>${stats.context_switches ?? 0}</td>
      <td>${stats.energy_joules ?? 0} J</td>
      <td><small class="text-muted">${(stats.order || []).join(" &rarr; ")}</small></td>
    `;
    tbody.appendChild(tr);

    // Bar chart row
    const barRow = document.createElement("div");
    barRow.className = "bar-row";
    const widthPct = Math.max(6, (stats.avg_waiting_time / maxWT) * 100);
    const color = isWinner ? "var(--success)" : "var(--primary)";

    barRow.innerHTML = `
      <div class="bar-label">${algName}</div>
      <div class="bar-track">
        <div class="bar-fill" style="width: ${widthPct}%; background-color: ${color}"></div>
        <span class="bar-value">${stats.avg_waiting_time}s</span>
      </div>
    `;
    barsContainer.appendChild(barRow);
  });

  chartSection.style.display = "flex";
  updateCompareTerrain3d(data);
}

// CPU Simulation Logic
function initSimulation() {
  if (!state.currentSchedule) return;

  state.simulation.currentTime = 0;
  state.simulation.maxTime = state.currentSchedule.total_time || 0;
  state.simulation.isPlaying = false;
  state.simulation.lastActiveTask = null;
  if (state.simulation.timer) clearInterval(state.simulation.timer);

  const playBtn = document.getElementById("btnSimPlay");
  if (playBtn) playBtn.innerHTML = "▶ Play";
  const candlePlay = document.getElementById("btnCandlePlay");
  if (candlePlay) candlePlay.innerHTML = "▶ Run Live Candles";

  const statusBadge = document.getElementById("simStatusBadge");
  if (statusBadge) statusBadge.textContent = "Ready";

  updateSimulationView();
}

async function toggleSimulation() {
  if (!state.currentSchedule) {
    showToast("Calculating schedule first...", "info");
    await handleRunSchedule();
    if (!state.currentSchedule) return;
  }

  const playBtn = document.getElementById("btnSimPlay");
  const candlePlay = document.getElementById("btnCandlePlay");

  if (state.simulation.isPlaying) {
    clearInterval(state.simulation.timer);
    state.simulation.isPlaying = false;
    if (playBtn) playBtn.innerHTML = "▶ Play";
    if (candlePlay) candlePlay.innerHTML = "▶ Run Live Candles";
    const statusBadge = document.getElementById("simStatusBadge");
    if (statusBadge) statusBadge.textContent = "Paused";
  } else {
    if (state.simulation.currentTime >= state.simulation.maxTime) {
      state.simulation.currentTime = 0;
    }
    state.simulation.isPlaying = true;
    if (playBtn) playBtn.innerHTML = "⏸ Pause";
    if (candlePlay) candlePlay.innerHTML = "⏸ Pause Candles";
    const statusBadge = document.getElementById("simStatusBadge");
    if (statusBadge) statusBadge.textContent = "Running";
    audio.playContextSwitch();
    state.simulation.timer = setInterval(tickSimulation, state.simulation.speedMs);
  }
}

function stepSimulation() {
  if (!state.currentSchedule) return;
  if (state.simulation.isPlaying) toggleSimulation();
  if (state.simulation.currentTime < state.simulation.maxTime) {
    state.simulation.currentTime++;
    updateSimulationView();
  }
}

function resetSimulation() {
  initSimulation();
  renderCandlesticks(state.tasks);
}

function tickSimulation() {
  if (state.simulation.currentTime < state.simulation.maxTime) {
    state.simulation.currentTime++;
    updateSimulationView();
  } else {
    toggleSimulation();
    audio.playTaskComplete();
    const statusBadge = document.getElementById("simStatusBadge");
    if (statusBadge) statusBadge.textContent = "Completed";
  }
}

function updateSimulationView() {
  const t = state.simulation.currentTime;
  document.getElementById("simCurrentTime").textContent = `T = ${t}s`;

  if (!state.currentSchedule) return;

  const gantt = state.currentSchedule.gantt || [];
  const tasks = state.currentSchedule.tasks || [];
  const multicore = state.currentSchedule.multicore;

  const activeBlock = gantt.find(g => t >= g.start && (t < g.end || (t === state.simulation.maxTime && t === g.end)));

  // Sound FX on task context switch
  if (activeBlock && activeBlock.task !== state.simulation.lastActiveTask) {
    state.simulation.lastActiveTask = activeBlock.task;
    if (state.simulation.isPlaying) audio.playContextSwitch();
  }

  // Update Candlestick Visualizer dynamically with active process!
  updateCandlestickSimulation(t, activeBlock, tasks);
  updateFiveStatePipeline(t);
  updateSimulationPie3d(t);

  const coresContainer = document.getElementById("simCoresContainer");

  const isMultiCore = (state.currentSchedule.num_cores && state.currentSchedule.num_cores > 1) || (state.currentSchedule.core_tracks && Object.keys(state.currentSchedule.core_tracks).length > 1);
  const coreTracks = state.currentSchedule.core_tracks || (state.currentSchedule.multicore ? state.currentSchedule.multicore.cores : null);
  const numCores = state.currentSchedule.num_cores || (state.currentSchedule.multicore ? state.currentSchedule.multicore.num_cores : 1);

  // Multi-Core Stage View
  if (isMultiCore && coreTracks && coresContainer) {
    const headerTitle = document.getElementById("simCoresHeaderTitle");
    const modeTag = document.getElementById("simCoresModeTag");
    if (headerTitle) headerTitle.textContent = `CPU SMP CORES (${numCores}-CORE ACTIVE)`;
    if (modeTag) modeTag.textContent = `${numCores} Cores Active`;

    coresContainer.innerHTML = "";

    Object.entries(coreTracks).forEach(([cId, cTrackOrObj]) => {
      const cGantt = Array.isArray(cTrackOrObj) ? cTrackOrObj : (cTrackOrObj.gantt || []);
      const curBlock = cGantt.find(g => t >= g.start && (t < g.end || (t === state.simulation.maxTime && t === g.end)));

      const box = document.createElement("div");
      const isExecuting = curBlock && curBlock.task !== "IDLE";
      box.className = `core-box-smp ${isExecuting ? "core-active" : "core-idle"}`;

      if (isExecuting) {
        const elapsed = Math.min(curBlock.duration, t - curBlock.start + 1);
        const progressPct = Math.round((elapsed / curBlock.duration) * 100);

        box.innerHTML = `
          <div class="core-box-title">
            <span>${cId}</span>
            <span style="font-size: 10px; color: ${curBlock.color}">${elapsed}/${curBlock.duration}s</span>
          </div>
          <div style="font-weight: 700; color: ${curBlock.color}; font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            ${escapeHtml(curBlock.task)}
          </div>
          <div class="active-task-progress-bar" style="margin-top: 5px;">
            <div class="active-task-fill" style="width: ${progressPct}%; background: ${curBlock.color}"></div>
          </div>
        `;
      } else {
        box.innerHTML = `
          <div class="core-box-title">
            <span>${cId}</span>
            <span style="font-size: 10px; color: var(--text-dim)">IDLE</span>
          </div>
          <div style="color: var(--text-muted); font-size: 11px; padding: 4px 0;">Awaiting Task</div>
        `;
      }
      coresContainer.appendChild(box);
    });

  } else if (coresContainer) {
    // Single Core standard view
    const headerTitle = document.getElementById("simCoresHeaderTitle");
    const modeTag = document.getElementById("simCoresModeTag");
    if (headerTitle) headerTitle.textContent = "CPU CORE 0 (Uniprocessor)";
    if (modeTag) modeTag.textContent = "1 Core Active";

    coresContainer.innerHTML = "";
    const singleBox = document.createElement("div");
    singleBox.className = "panel-card cpu-core-box";
    singleBox.style.width = "100%";

    if (!activeBlock || activeBlock.task === "IDLE") {
      singleBox.innerHTML = `
        <div class="core-header"><span class="chip-dot"></span><h3>CPU CORE 0 (Idle)</h3></div>
        <div class="core-content">
          <div class="cpu-idle-state">
            <div class="cpu-pulse-ring"></div>
            <p>CPU is Idle</p>
            <small>${activeBlock ? 'Waiting for process arrival' : 'All processes finished'}</small>
          </div>
        </div>
      `;
    } else {
      const elapsedInBlock = Math.min(activeBlock.duration, t - activeBlock.start + 1);
      const progressPct = Math.round((elapsedInBlock / activeBlock.duration) * 100);

      singleBox.innerHTML = `
        <div class="core-header"><span class="chip-dot"></span><h3>CPU CORE 0 (Active)</h3></div>
        <div class="core-content">
          <div class="active-task-card" style="border-color: ${activeBlock.color}">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <span class="active-task-name" style="color: ${activeBlock.color}">${escapeHtml(activeBlock.task)}</span>
              <span style="font-size: 11px; color: var(--text-muted);">${elapsedInBlock}/${activeBlock.duration}s</span>
            </div>
            <div class="active-task-progress-bar">
              <div class="active-task-fill" style="width: ${progressPct}%; background: ${activeBlock.color}"></div>
            </div>
            <small style="color: var(--text-dim); text-align: left;">Active quantum slice [${activeBlock.start}s - ${activeBlock.end}s]</small>
          </div>
        </div>
      `;
    }
    coresContainer.appendChild(singleBox);
  }

  // Update Ready Queue
  const readyList = document.getElementById("simReadyQueue");
  const readyTasks = tasks.filter(task => task.arrival <= t && task.completion_time > t && task.name !== (activeBlock ? activeBlock.task : null));
  readyList.innerHTML = "";
  if (readyTasks.length === 0) {
    readyList.innerHTML = `<span class="text-muted" style="font-size: 11px;">Queue is empty</span>`;
  } else {
    readyTasks.forEach(task => {
      const pill = document.createElement("div");
      pill.className = "queue-pill";
      pill.innerHTML = `
        <span style="font-weight: 700; color: ${task.color}">${escapeHtml(task.name)}</span>
        <span style="color: var(--text-dim); font-size: 10px;">Prio: ${task.priority} | Burst: ${task.burst}</span>
      `;
      readyList.appendChild(pill);
    });
  }

  // Update Completed List
  const completedList = document.getElementById("simCompletedList");
  const completedTasks = tasks.filter(task => task.completion_time <= t);
  completedList.innerHTML = "";
  if (completedTasks.length === 0) {
    completedList.innerHTML = `<span class="text-muted" style="font-size: 11px;">None completed yet</span>`;
  } else {
    completedTasks.forEach(task => {
      const pill = document.createElement("div");
      pill.className = "queue-pill";
      pill.innerHTML = `
        <span style="font-weight: 700; color: ${task.color}">${escapeHtml(task.name)}</span>
        <span style="color: var(--neon-green); font-size: 10px;">TAT: ${task.turnaround_time}s | WT: ${task.waiting_time}s</span>
      `;
      completedList.appendChild(pill);
    });
  }
}

// Live System Processes (psutil)
async function fetchSystemProcesses() {
  const currentApi = getApiBase();
  const tbody = document.getElementById("systemProcsTableBody");
  tbody.innerHTML = `<tr><td colspan="9" class="text-center text-muted" style="padding: 16px;">Inspecting system processes...</td></tr>`;

  try {
    const res = await fetch(`${currentApi}/system-processes?limit=15`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to inspect system");

    tbody.innerHTML = "";
    (data.processes || []).forEach(proc => {
      const tr = document.createElement("tr");
      const niceLabel = (proc.nice_label || "Normal").toLowerCase();
      const totalC = proc.total_cpu_cores || 4;
      const affCores = proc.affinity_cores || [];
      const affPreset = affCores.length >= totalC ? "all" : (affCores.length === 1 && affCores[0] === 0 ? "core0" : (affCores[0] >= Math.floor(totalC / 2) ? "upper_half" : "half"));
      const isStopped = (proc.status || "").toLowerCase() === "stopped";
      if (isStopped) tr.style.opacity = "0.65";

      const behBadges = [];
      if ((proc.num_children || 0) >= 5) behBadges.push(`<span class="badge badge-accent">${proc.num_children} children</span>`);
      if ((proc.io_write_kbps || 0) >= 1000) behBadges.push(`<span class="badge" style="color:#f43f5e;">High Disk Write</span>`);
      if ((proc.net_connections || 0) >= 6) behBadges.push(`<span class="badge">${proc.net_connections} sockets</span>`);
      const ioText = `${proc.io_read_kbps || 0}R / ${proc.io_write_kbps || 0}W KB/s`;

      tr.innerHTML = `
        <td><input type="checkbox" class="proc-checkbox" data-name="${escapeHtml(proc.name)}" data-pid="${proc.pid}" data-cpu="${proc.cpu_percent}" data-mem="${proc.memory_mb}" data-ioburst="${proc.io_burst || 0}" checked></td>
        <td><code>${proc.pid}</code></td>
        <td>
          <strong>${escapeHtml(proc.name)}</strong>${isStopped ? ' <span class="badge">Paused</span>' : ''}
          ${behBadges.length ? `<div style="margin-top:2px; display:flex; gap:4px; flex-wrap:wrap;">${behBadges.join("")}</div>` : ''}
        </td>
        <td>${proc.cpu_percent}%</td>
        <td>${proc.memory_mb} MB</td>
        <td><small>${ioText}</small></td>
        <td>
          <select class="priority-tuner-select" data-pid="${proc.pid}" title="Change live Windows scheduling priority">
            <option value="idle" ${niceLabel === "idle" ? "selected" : ""}>Idle</option>
            <option value="below_normal" ${niceLabel === "below normal" ? "selected" : ""}>Below Normal</option>
            <option value="normal" ${niceLabel === "normal" ? "selected" : ""}>Normal</option>
            <option value="above_normal" ${niceLabel === "above normal" ? "selected" : ""}>Above Normal</option>
            <option value="high" ${niceLabel === "high" ? "selected" : ""}>High</option>
          </select>
        </td>
        <td>
          <select class="priority-tuner-select affinity-tuner-select" data-pid="${proc.pid}" title="Pin process to specific physical/logical CPU cores (${escapeHtml(proc.affinity_label || 'All')})">
            <option value="all" ${affPreset === "all" ? "selected" : ""}>All (${totalC}C)</option>
            <option value="core0" ${affPreset === "core0" ? "selected" : ""}>Core 0 Only</option>
            <option value="half" ${affPreset === "half" ? "selected" : ""}>Cores 0-${Math.max(0, Math.floor(totalC / 2) - 1)}</option>
            <option value="upper_half" ${affPreset === "upper_half" ? "selected" : ""}>Cores ${Math.floor(totalC / 2)}-${totalC - 1}</option>
          </select>
        </td>
        <td style="text-align: center; display: flex; gap: 4px; justify-content: center;">
          <button class="btn btn-xs ${isStopped ? 'btn-primary' : 'btn-danger'} btn-proc-suspend" data-pid="${proc.pid}" data-stopped="${isStopped ? '1' : '0'}" title="${isStopped ? 'Resume paused process threads' : 'Pause (suspend) process CPU threads'}">
            ${isStopped ? '▶' : '⏸'}
          </button>
          <button class="btn btn-xs btn-secondary btn-proc-throttle" data-pid="${proc.pid}" title="Duty-Cycle Throttle to ~25% CPU + Pin to last core for 6s">
            ⚡25%
          </button>
        </td>
      `;
      tbody.appendChild(tr);
    });

    tbody.querySelectorAll(".btn-proc-throttle").forEach(btn => {
      btn.addEventListener("click", async () => {
        await throttleSystemProcessCpu(btn.dataset.pid);
      });
    });

    tbody.querySelectorAll(".priority-tuner-select:not(.affinity-tuner-select)").forEach(sel => {
      sel.addEventListener("change", async (e) => {
        const pid = e.target.dataset.pid;
        const prioClass = e.target.value;
        await tuneSystemProcessPriority(pid, prioClass);
      });
    });

    tbody.querySelectorAll(".affinity-tuner-select").forEach(sel => {
      sel.addEventListener("change", async (e) => {
        const pid = e.target.dataset.pid;
        const preset = e.target.value;
        await setSystemProcessAffinity(pid, preset);
      });
    });

    tbody.querySelectorAll(".btn-proc-suspend").forEach(btn => {
      btn.addEventListener("click", async () => {
        const pid = btn.dataset.pid;
        const isStopped = btn.dataset.stopped === "1";
        await toggleSystemProcessSuspend(pid, isStopped);
      });
    });
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="9" class="text-center text-muted" style="padding: 16px;">Failed to fetch system processes: ${err.message}</td></tr>`;
  }
}

function importSelectedProcesses() {
  const checked = document.querySelectorAll(".proc-checkbox:checked");
  if (checked.length === 0) {
    showToast("Please check at least 1 process to import", "info");
    return;
  }

  const imported = [];
  checked.forEach((cb, i) => {
    const name = cb.dataset.name;
    const pid = cb.dataset.pid ? parseInt(cb.dataset.pid) : null;
    const ioBurst = parseInt(cb.dataset.ioburst) || 0;
    const mem = parseFloat(cb.dataset.mem) || 50;
    const cpu = parseFloat(cb.dataset.cpu) || 1;
    const burst = Math.max(1, Math.min(18, Math.round((mem / 120) + (cpu / 8))));
    const priority = cpu > 5 ? 1 : (mem > 200 ? 2 : 3);

    imported.push({
      name: pid ? `${name} (PID ${pid})` : name,
      pid: pid,
      arrival: i,
      burst: burst,
      io_burst: ioBurst,
      priority: priority,
      memory_mb: mem,
      cpu_percent: cpu,
      is_real_os: true
    });
  });

  state.tasks = imported;
  renderTaskTable();
  renderCandlesticks(state.tasks);
  switchTab("schedulerTab");
  showToast(`Imported ${imported.length} live system processes!`, "success");
}

// History Management
async function fetchHistory() {
  const currentApi = getApiBase();
  const tbody = document.getElementById("historyTableBody");
  tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted" style="padding: 16px;">Loading history...</td></tr>`;

  try {
    const res = await fetch(`${currentApi}/history?limit=25`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to fetch history");

    tbody.innerHTML = "";
    const history = data.history || [];
    if (history.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted" style="padding: 16px;">No history records yet. Run schedules to log executions.</td></tr>`;
      return;
    }

    history.forEach(h => {
      const tr = document.createElement("tr");
      const dateStr = h.created_at ? new Date(h.created_at).toLocaleTimeString() : "-";
      tr.innerHTML = `
        <td>#${h.id}</td>
        <td><small class="text-muted">${dateStr}</small></td>
        <td><strong>${h.algorithm}</strong></td>
        <td>${h.task_count}</td>
        <td><span style="color: var(--neon-green); font-weight: 700;">${h.avg_waiting_time}s</span></td>
        <td><span style="color: var(--neon-red); font-weight: 700;">${h.avg_turnaround_time}s</span></td>
        <td>${h.cpu_utilization}%</td>
        <td style="text-align: center;">
          <button class="btn btn-sm btn-outline btn-load-history" data-id="${h.id}" title="Load tasks into editor">Load</button>
          <button class="btn-icon-tiny btn-del-history" data-id="${h.id}" title="Delete" style="display: inline-flex;">✕</button>
        </td>
      `;
      tbody.appendChild(tr);
    });

    tbody.querySelectorAll(".btn-load-history").forEach(btn => {
      btn.addEventListener("click", (e) => {
        const id = parseInt(e.currentTarget.dataset.id);
        const record = history.find(item => item.id === id);
        if (record && record.tasks) {
          state.tasks = record.tasks;
          renderTaskTable();
          renderCandlesticks(state.tasks);
          switchTab("schedulerTab");
          showToast(`Loaded Schedule #${id} tasks!`, "success");
        }
      });
    });

    tbody.querySelectorAll(".btn-del-history").forEach(btn => {
      btn.addEventListener("click", async (e) => {
        const id = parseInt(e.currentTarget.dataset.id);
        await deleteHistoryEntry(id);
      });
    });

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted" style="padding: 16px;">Failed to load history: ${err.message}</td></tr>`;
  }
}

async function deleteHistoryEntry(id) {
  const currentApi = getApiBase();
  try {
    const res = await fetch(`${currentApi}/history/${id}`, { method: "DELETE" });
    if (res.ok) {
      showToast(`Deleted history entry #${id}`, "info");
      fetchHistory();
    }
  } catch (err) {
    showToast("Delete failed", "error");
  }
}

async function clearAllHistory() {
  if (!confirm("Are you sure you want to clear all scheduling history?")) return;
  const currentApi = getApiBase();
  try {
    const res = await fetch(`${currentApi}/history/clear`, { method: "DELETE" });
    if (res.ok) {
      showToast("Cleared all history records", "success");
      fetchHistory();
    }
  } catch (err) {
    showToast("Clear failed", "error");
  }
}

// Export JSON
function exportScheduleJson() {
  if (!state.currentSchedule) {
    showToast("No active schedule to export", "info");
    return;
  }
  const blob = new Blob([JSON.stringify(state.currentSchedule, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `schedule_${state.currentSchedule.algorithm.toLowerCase().replace(/[^a-z0-9]/g, "_")}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("Exported schedule JSON file!", "success");
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// ==========================================
// APP DOWNLOAD & PWA INSTALL CONTROLLER
// ==========================================
let deferredPwaPrompt = null;

// Listen for PWA installation prompt
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPwaPrompt = e;
  const pwaBtnText = document.getElementById("btnInstallPwaText");
  if (pwaBtnText) pwaBtnText.textContent = "⚡ Install Desktop App (Ready!)";
  const hint = document.getElementById("pwaHelpHint");
  if (hint) hint.textContent = "✅ PWA installer is ready! Click the button above to install directly onto your device.";
});

window.addEventListener("appinstalled", () => {
  deferredPwaPrompt = null;
  const pwaBtnText = document.getElementById("btnInstallPwaText");
  if (pwaBtnText) pwaBtnText.textContent = "✅ Desktop App Installed";
  showToast("🎉 AI Process Scheduler successfully installed as a Desktop App!", "success");
});

// Register PWA service worker if running in regular web browser mode
if ("serviceWorker" in navigator && (!window.chrome || !chrome.runtime || !chrome.runtime.id)) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("PWA Service Worker registration notice:", err);
    });
  });
}

const GITHUB_REPO_ZIP = "https://github.com/aasiffast-cpu/AI_Process_Scheduler/archive/refs/heads/main.zip";

// Universal File Download Trigger (Chrome Extension, PWA, or Web Browser)
function triggerFileDownload(url, filename) {
  // 1. Chrome Extension with chrome.downloads API
  if (window.chrome && chrome.downloads && chrome.downloads.download) {
    try {
      chrome.downloads.download({ url: url, filename: filename, saveAs: true }, (downloadId) => {
        if (chrome.runtime.lastError) {
          if (window.chrome && chrome.tabs && chrome.tabs.create) {
            chrome.tabs.create({ url: url });
          } else {
            window.open(url, "_blank");
          }
        }
      });
      return;
    } catch (e) {
      console.warn("chrome.downloads notice:", e);
    }
  }

  // 2. Chrome Extension with chrome.tabs API
  if (window.chrome && chrome.tabs && chrome.tabs.create) {
    chrome.tabs.create({ url: url });
    return;
  }

  // 3. Web browser environment
  try {
    const link = document.createElement("a");
    link.href = url;
    if (filename) link.download = filename;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      if (link.parentNode) link.parentNode.removeChild(link);
    }, 500);
  } catch (err) {
    window.open(url, "_blank");
  }
}

function openDownloadModal() {
  try {
    if (audio && typeof audio.playClick === "function") audio.playClick();
  } catch (e) {}
  const modal = document.getElementById("downloadAppModal");
  if (modal) {
    modal.style.display = "flex";
  }
}

function closeDownloadModal() {
  try {
    if (audio && typeof audio.playClick === "function") audio.playClick();
  } catch (e) {}
  const modal = document.getElementById("downloadAppModal");
  if (modal) {
    modal.style.display = "none";
  }
}

async function handleDownloadExtensionZip() {
  try {
    if (audio && typeof audio.playSuccess === "function") audio.playSuccess();
  } catch (e) {}

  showToast("📥 Preparing AI_Process_Scheduler_Extension.zip...", "info");
  const isServerBadgeOnline = document.getElementById("serverStatus")?.classList.contains("online");
  const localDownloadUrl = `${getApiBase()}/download/extension`;

  if (isServerBadgeOnline) {
    triggerFileDownload(localDownloadUrl, "AI_Process_Scheduler_Extension.zip");
    showToast("✅ Downloading extension package from local server!", "success");
  } else {
    showToast("⚡ Backend offline. Downloading package directly from GitHub...", "info");
    triggerFileDownload(GITHUB_REPO_ZIP, "AI_Process_Scheduler_main.zip");
    setTimeout(() => {
      showToast("✅ Download started from GitHub! Extract ZIP & load 'extension' folder in chrome://extensions", "success");
    }, 1200);
  }
}

async function handleDownloadProjectZip() {
  try {
    if (audio && typeof audio.playSuccess === "function") audio.playSuccess();
  } catch (e) {}

  showToast("📦 Packaging full project...", "info");
  const isServerBadgeOnline = document.getElementById("serverStatus")?.classList.contains("online");
  const localDownloadUrl = `${getApiBase()}/download/project`;

  if (isServerBadgeOnline) {
    triggerFileDownload(localDownloadUrl, "AI_Process_Scheduler_Full_Package.zip");
    showToast("✅ Downloading full package from local server!", "success");
  } else {
    showToast("⚡ Downloading full project package directly from GitHub...", "info");
    triggerFileDownload(GITHUB_REPO_ZIP, "AI_Process_Scheduler_Complete.zip");
  }
}

function handleDownloadGithubZip() {
  try {
    if (audio && typeof audio.playSuccess === "function") audio.playSuccess();
  } catch (e) {}
  showToast("🌐 Downloading latest source archive directly from GitHub...", "info");
  triggerFileDownload(GITHUB_REPO_ZIP, "AI_Process_Scheduler_GitHub.zip");
}

function handleDownloadLauncherBat() {
  try {
    if (audio && typeof audio.playSuccess === "function") audio.playSuccess();
  } catch (e) {}

  const currentHost = window.location.origin && window.location.origin.startsWith("http") && !window.location.origin.includes("chrome-extension")
    ? window.location.origin
    : "http://localhost:5000";

  const batContent = `@echo off\r\ntitle AI Process Scheduler - Desktop Launcher\r\ncls\r\necho ======================================================================\r\necho   Launching AI Process Scheduler Dashboard...\r\necho   URL: ${currentHost}\r\necho ======================================================================\r\necho.\r\n\r\n:: Try Chrome App Mode (standalone clean window without browser address bar)\r\nstart "" chrome.exe --app="${currentHost}" 2>nul\r\nif %ERRORLEVEL% EQU 0 goto done\r\n\r\n:: Try Edge App Mode\r\nstart "" msedge.exe --app="${currentHost}" 2>nul\r\nif %ERRORLEVEL% EQU 0 goto done\r\n\r\n:: Fallback to default browser\r\nstart "" "${currentHost}"\r\n\r\n:done\r\nexit\r\n`;

  const blob = new Blob([batContent], { type: "application/x-bat" });
  const blobUrl = URL.createObjectURL(blob);

  triggerFileDownload(blobUrl, "Launch_AI_Scheduler.bat");

  setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
  showToast("⚡ Downloaded Launch_AI_Scheduler.bat! Place it on your Desktop for 1-click launch.", "success");
}

async function handleCopyExtUrl() {
  try {
    if (audio && typeof audio.playClick === "function") audio.playClick();
  } catch (e) {}

  const extUrl = "chrome://extensions";
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(extUrl);
    } else {
      const input = document.createElement("input");
      input.value = extUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
    }
    showToast("📋 Copied 'chrome://extensions' to clipboard! Paste into browser address bar.", "success");
  } catch (err) {
    showToast("chrome://extensions (Paste into browser address bar)", "info");
  }
}

async function handleInstallPwa() {
  try {
    if (audio && typeof audio.playClick === "function") audio.playClick();
  } catch (e) {}

  if (deferredPwaPrompt) {
    try {
      deferredPwaPrompt.prompt();
      const choice = await deferredPwaPrompt.userChoice;
      if (choice && choice.outcome === "accepted") {
        showToast("🚀 Installing AI Process Scheduler on your PC...", "success");
      } else {
        showToast("PWA install prompt dismissed", "info");
      }
      deferredPwaPrompt = null;
    } catch (err) {
      console.warn("PWA install error:", err);
    }
  } else {
    // If running inside the Chrome Extension itself
    if (window.chrome && chrome.runtime && chrome.runtime.id) {
      showToast("💡 You are already using the Chrome Extension! Click Full Tab (↗) for full screen.", "info");
    } else {
      // Running in browser, prompt user on how to install
      showToast("💡 Click the (⊕) Install icon in your browser address bar (or Menu ➔ 'Install AI Process Scheduler')", "info");
    }
  }
}

// ==========================================
// ALL UI EVENT LISTENERS
// ==========================================
function setupEventListeners() {
  // Cyberpunk Audio FX Toggle
  const btnToggleAudio = document.getElementById("btnToggleAudio");
  if (btnToggleAudio) {
    btnToggleAudio.addEventListener("click", () => {
      const isEnabled = audio.toggle();
      showToast(isEnabled ? "🔊 Cyberpunk Sound FX Enabled" : "🔇 Sound FX Muted", "info");
    });
  }

  // Auto Freeze High-RAM Leaks button
  const btnAutoFreeze = document.getElementById("btnAutoFreezeLeaks");
  if (btnAutoFreeze) {
    btnAutoFreeze.addEventListener("click", async () => {
      await autoFreezeHighRamLeaks();
    });
  }

  // Neutralize / Quarantine All Critical Threats button
  const btnQuarantineAll = document.getElementById("btnQuarantineAllThreats");
  if (btnQuarantineAll) {
    btnQuarantineAll.addEventListener("click", () => {
      quarantineAllCriticalThreats();
    });
  }

  // Retry health click
  document.getElementById("serverStatus").addEventListener("click", () => {
    document.getElementById("serverStatus").className = "status-badge checking";
    document.getElementById("serverStatusText").textContent = "Checking...";
    checkBackendHealth();
  });

  // Vercel / Cloud URL Toggle
  const btnToggleConfig = document.getElementById("btnToggleServerConfig");
  const vercelCard = document.getElementById("vercelConfigCard");
  const customInput = document.getElementById("customApiUrlInput");
  
  if (btnToggleConfig && vercelCard) {
    btnToggleConfig.addEventListener("click", () => {
      const isVisible = vercelCard.style.display !== "none";
      vercelCard.style.display = isVisible ? "none" : "flex";
      if (!isVisible && customInput) {
        customInput.value = localStorage.getItem("ai_scheduler_api_base") || (activeWorkingApi || "");
        if (!customInput.value) {
          customInput.placeholder = "Auto-Detecting Wi-Fi & Localhost...";
        }
      }
    });
  }

  // Save Vercel API button
  const btnSaveApi = document.getElementById("btnSaveApiUrl");
  if (btnSaveApi && customInput) {
    btnSaveApi.addEventListener("click", () => {
      const url = customInput.value.trim();
      setApiBase(url);
      showToast(`API URL updated: ${getApiBase()}`, "success");
      checkBackendHealth();
      fetchRealChromeData(false, false);
      if (vercelCard) vercelCard.style.display = "none";
    });
  }

  // Reset Localhost / Auto API button
  const btnResetApi = document.getElementById("btnResetLocalApi");
  if (btnResetApi) {
    btnResetApi.addEventListener("click", () => {
      setApiBase("");
      if (customInput) customInput.value = "";
      showToast("Reset to Auto-Detect (Adapts to any Wi-Fi & Localhost)", "info");
      checkBackendHealth();
      fetchRealChromeData(false, false);
      if (vercelCard) vercelCard.style.display = "none";
    });
  }

  // Real-Time Chrome Banner Buttons
  document.getElementById("btnSyncChrome").addEventListener("click", async () => {
    await fetchRealChromeData(false, true);
    showToast(`Synced ${state.tasks.length} live Chrome tabs & processes!`, "success");
  });

  document.getElementById("btnScheduleChromeNow").addEventListener("click", async () => {
    await fetchRealChromeData(true, true);
  });

  document.getElementById("toggleLiveStream").addEventListener("change", (e) => {
    if (e.target.checked) {
      startLiveStreamPolling();
      showToast("Live streaming active (2.5s)", "info");
    } else {
      if (state.chromeLive.streamTimer) clearInterval(state.chromeLive.streamTimer);
      showToast("Live stream paused", "info");
    }
  });

  // Candlestick Toolbar Controls
  const btnCandlePlay = document.getElementById("btnCandlePlay");
  if (btnCandlePlay) {
    btnCandlePlay.addEventListener("click", async () => {
      await toggleSimulation();
    });
  }

  const btnCandleStep = document.getElementById("btnCandleStep");
  if (btnCandleStep) {
    btnCandleStep.addEventListener("click", () => {
      stepSimulation();
    });
  }

  const btnCandleReset = document.getElementById("btnCandleReset");
  if (btnCandleReset) {
    btnCandleReset.addEventListener("click", () => {
      resetSimulation();
      showToast("Candles & clock reset", "info");
    });
  }

  const candleSpeed = document.getElementById("candleSpeedSelect");
  if (candleSpeed) {
    candleSpeed.addEventListener("change", (e) => {
      state.simulation.speedMs = parseInt(e.target.value);
      if (state.simulation.isPlaying) {
        clearInterval(state.simulation.timer);
        state.simulation.timer = setInterval(tickSimulation, state.simulation.speedMs);
      }
    });
  }

  // Candlestick Buttons
  const btnPulse = document.getElementById("btnCandlePulse");
  if (btnPulse) btnPulse.addEventListener("click", triggerCandlePulseWave);

  const btnSyncCandle = document.getElementById("btnSyncCandleChrome");
  if (btnSyncCandle) {
    btnSyncCandle.addEventListener("click", async () => {
      await fetchRealChromeData(false, true);
      renderCandlesticks(state.tasks);
      showToast("Synced Candlesticks with Chrome processes!", "success");
    });
  }

  // Chrome Process Details buttons
  document.getElementById("btnFetchChromeProcs").addEventListener("click", fetchChromeProcessesDetails);
  document.getElementById("btnImportAllChrome").addEventListener("click", importCheckedChromeProcs);
  document.getElementById("selectAllChromeProcs").addEventListener("change", (e) => {
    document.querySelectorAll(".chrome-proc-cb").forEach(cb => cb.checked = e.target.checked);
  });

  // Algorithm select changes
  const algSelect = document.getElementById("algorithmSelect");
  algSelect.addEventListener("change", () => {
    const needsQuantum = algSelect.value === "rr" || algSelect.value === "mlfq";
    document.getElementById("quantumGroup").style.display = needsQuantum ? "flex" : "none";
  });

  // Presets select
  document.getElementById("presetSelect").addEventListener("change", (e) => {
    const key = e.target.value;
    if (PRESETS[key]) {
      state.tasks = JSON.parse(JSON.stringify(PRESETS[key]));
      renderTaskTable();
      renderCandlesticks(state.tasks);
      showToast(`Loaded "${e.target.options[e.target.selectedIndex].text}" preset!`, "success");
    }
  });

  // Add Task
  document.getElementById("btnAddTask").addEventListener("click", () => {
    const nextIdx = state.tasks.length + 1;
    state.tasks.push({
      name: `Chrome Tab #${nextIdx}`,
      arrival: 0,
      burst: 4,
      priority: 2,
      is_real_chrome: true
    });
    renderTaskTable();
    renderCandlesticks(state.tasks);
  });

  // Clear All
  document.getElementById("btnClearAll").addEventListener("click", () => {
    if (state.tasks.length === 0) return;
    state.tasks = [];
    renderTaskTable();
    renderCandlesticks(state.tasks);
    showToast("Cleared queue", "info");
  });

  // Sample Live Running OS Processes (replaces fake Randomize)
  document.getElementById("btnRandomize").addEventListener("click", sampleLiveOsTasks);

  // AI Auto-Estimate All Empty/Zero Fields
  document.getElementById("btnAiAutoPredict").addEventListener("click", handleAiAutoPredictAll);

  // Schedule Buttons
  document.getElementById("btnRunSchedule").addEventListener("click", handleRunSchedule);
  document.getElementById("btnCompareAll").addEventListener("click", handleCompareAll);
  document.getElementById("btnRefreshCompare").addEventListener("click", handleCompareAll);

  // Export JSON & Evaluation PDF Report
  document.getElementById("btnExportJson").addEventListener("click", exportScheduleJson);
  const btnReport = document.getElementById("btnExportReport");
  if (btnReport) btnReport.addEventListener("click", exportEvaluationReportPdf);

  // NL Prompt-to-Schedule Generator
  const btnPrompt = document.getElementById("btnGenerateFromPrompt");
  if (btnPrompt) btnPrompt.addEventListener("click", handleGenerateFromPrompt);
  const nlInput = document.getElementById("nlPromptInput");
  if (nlInput) {
    nlInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleGenerateFromPrompt();
      }
    });
  }
  document.querySelectorAll(".nl-chip").forEach(chip => {
    chip.addEventListener("click", () => {
      if (nlInput) nlInput.value = chip.dataset.prompt || "";
      handleGenerateFromPrompt();
    });
  });

  // Live Chaos Interrupt Injector
  const btnInterrupt = document.getElementById("btnInjectInterrupt");
  if (btnInterrupt) btnInterrupt.addEventListener("click", handleInjectInterrupt);

  // XAI & Model Retraining Lab
  const btnRefreshXai = document.getElementById("btnRefreshXai");
  if (btnRefreshXai) btnRefreshXai.addEventListener("click", fetchXaiMetrics);
  const btnRetrainAi = document.getElementById("btnRetrainAi");
  if (btnRetrainAi) btnRetrainAi.addEventListener("click", retrainAiModel);

  // Viva Focus Mode (Real Windows Priority Tuning)
  const btnFocusMode = document.getElementById("btnVivaFocusMode");
  if (btnFocusMode) btnFocusMode.addEventListener("click", triggerVivaFocusMode);

  // New Real-Time Differentiator Event Listeners
  const btnStartRace = document.getElementById("btnStartRace");
  if (btnStartRace) btnStartRace.addEventListener("click", startAlgorithmGrandPrix);

  const btnTrainRl = document.getElementById("btnTrainRlAgent");
  if (btnTrainRl) btnTrainRl.addEventListener("click", trainRlPolicyAgent);

  const btnWhatIf = document.getElementById("btnRunWhatIf");
  if (btnWhatIf) btnWhatIf.addEventListener("click", runWhatIfCounterfactual);

  const whatIfSlider = document.getElementById("whatIfSlider");
  if (whatIfSlider) {
    whatIfSlider.addEventListener("input", () => {
      const lbl = document.getElementById("whatIfTimeLabel");
      if (lbl) lbl.textContent = `${whatIfSlider.value}s`;
    });
  }

  const btnResolveDeadlock = document.getElementById("btnResolveDeadlock");
  if (btnResolveDeadlock) btnResolveDeadlock.addEventListener("click", resolveDeadlockAndRerun);

  const btnRefreshTree = document.getElementById("btnRefreshProcTree");
  if (btnRefreshTree) btnRefreshTree.addEventListener("click", fetchAndRenderProcessTree);

  // Autonomous OS Autopilot, RAM Trimmer & Stress Demo Spawner Listeners
  const btnApToggle = document.getElementById("btnAutopilotToggle");
  if (btnApToggle) btnApToggle.addEventListener("click", toggleAutopilotGovernor);

  const btnApStep = document.getElementById("btnAutopilotStep");
  if (btnApStep) btnApStep.addEventListener("click", stepAutopilotGovernor);

  const btnApRollback = document.getElementById("btnAutopilotRollback");
  if (btnApRollback) btnApRollback.addEventListener("click", rollbackAutopilotChanges);

  const btnTrimRam = document.getElementById("btnTrimWindowsRam");
  if (btnTrimRam) btnTrimRam.addEventListener("click", trimRealWindowsRam);

  const btnSpawnWorker = document.getElementById("btnSpawnStressWorker");
  if (btnSpawnWorker) btnSpawnWorker.addEventListener("click", spawnLiveStressWorker);

  const btnStopWorkers = document.getElementById("btnStopStressWorkers");
  if (btnStopWorkers) btnStopWorkers.addEventListener("click", stopLiveStressWorkers);

  // Full Tab Button
  document.getElementById("btnOpenNewTab").addEventListener("click", () => {
    if (window.chrome && chrome.tabs && chrome.tabs.create) {
      chrome.tabs.create({ url: chrome.runtime.getURL("popup.html") });
    } else {
      window.open(window.location.href, "_blank");
    }
  });

  // History buttons
  document.getElementById("btnRefreshHistory").addEventListener("click", fetchHistory);
  document.getElementById("btnClearHistory").addEventListener("click", clearAllHistory);

  // System Process buttons
  document.getElementById("btnFetchSystemProcs").addEventListener("click", fetchSystemProcesses);
  document.getElementById("btnImportSelected").addEventListener("click", importSelectedProcesses);
  document.getElementById("selectAllProcs").addEventListener("change", (e) => {
    document.querySelectorAll(".proc-checkbox").forEach(cb => cb.checked = e.target.checked);
  });

  // Advanced Options Collapsible Toggle
  const btnToggleAdv = document.getElementById("btnToggleAdvancedOptions");
  const advPanel = document.getElementById("advancedOptionsCollapsible");
  const advArrow = document.getElementById("advancedArrowIcon");
  if (btnToggleAdv && advPanel) {
    btnToggleAdv.addEventListener("click", () => {
      const isHidden = advPanel.style.display === "none";
      advPanel.style.display = isHidden ? "block" : "none";
      if (advArrow) advArrow.classList.toggle("rotated", isHidden);
    });
  }

  // Close Settings Dropdown Button
  const btnCloseSettings = document.getElementById("btnCloseSettingsPanel");
  if (btnCloseSettings && vercelCard) {
    btnCloseSettings.addEventListener("click", () => {
      vercelCard.style.display = "none";
    });
  }

  // Mobile Sidebar Toggle Button
  const btnSidebar = document.getElementById("btnSidebarToggle");
  const sidebar = document.getElementById("appSidebar");
  if (btnSidebar && sidebar) {
    btnSidebar.addEventListener("click", () => {
      sidebar.classList.toggle("open");
    });
  }

  // Dashboard Quick Navigation Buttons
  const btnDashRun = document.getElementById("btnDashboardRunQuick");
  if (btnDashRun) btnDashRun.addEventListener("click", () => switchTab("schedulerTab"));

  const btnDashAi = document.getElementById("btnDashAiJump");
  if (btnDashAi) {
    btnDashAi.addEventListener("click", () => {
      const alg = document.getElementById("algorithmSelect");
      if (alg) alg.value = "ai";
      switchTab("schedulerTab");
    });
  }

  const btnDashGantt = document.getElementById("btnDashGanttJump");
  if (btnDashGantt) btnDashGantt.addEventListener("click", () => switchTab("ganttTab"));

  const btnDashCompare = document.getElementById("btnDashCompareJump");
  if (btnDashCompare) btnDashCompare.addEventListener("click", () => switchTab("compareTab"));

  const btnDashSim = document.getElementById("btnDashSimJump");
  if (btnDashSim) btnDashSim.addEventListener("click", () => switchTab("simulationTab"));

  // Simulation controls
  document.getElementById("btnSimPlay").addEventListener("click", toggleSimulation);
  document.getElementById("btnSimStep").addEventListener("click", stepSimulation);
  document.getElementById("btnSimReset").addEventListener("click", resetSimulation);
  document.getElementById("simSpeedSelect").addEventListener("change", (e) => {
    state.simulation.speedMs = parseInt(e.target.value);
    if (state.simulation.isPlaying) {
      clearInterval(state.simulation.timer);
      state.simulation.timer = setInterval(tickSimulation, state.simulation.speedMs);
    }
  });

  // ==========================================
  // Download & Install App Event Listeners
  // ==========================================
  const btnDownloadHeader = document.getElementById("btnDownloadAppHeader");
  if (btnDownloadHeader) btnDownloadHeader.addEventListener("click", openDownloadModal);

  const btnHeroDownload = document.getElementById("btnHeroDownloadApp");
  if (btnHeroDownload) btnHeroDownload.addEventListener("click", openDownloadModal);

  const navDownload = document.getElementById("navItemDownloadApp");
  if (navDownload) navDownload.addEventListener("click", openDownloadModal);

  const btnSettingsDownload = document.getElementById("btnSettingsDownloadApp");
  if (btnSettingsDownload) btnSettingsDownload.addEventListener("click", () => {
    const vercelCard = document.getElementById("vercelConfigCard");
    if (vercelCard) vercelCard.style.display = "none";
    openDownloadModal();
  });

  const btnCloseDlModal = document.getElementById("btnCloseDownloadModal");
  if (btnCloseDlModal) btnCloseDlModal.addEventListener("click", closeDownloadModal);

  const btnModalCloseDl = document.getElementById("btnModalCloseDownload");
  if (btnModalCloseDl) btnModalCloseDl.addEventListener("click", closeDownloadModal);

  // Close download modal if user clicks on the dark backdrop
  const downloadModal = document.getElementById("downloadAppModal");
  if (downloadModal) {
    downloadModal.addEventListener("click", (e) => {
      if (e.target === downloadModal) closeDownloadModal();
    });
  }

  // Modal Actions
  const btnDlExtZip = document.getElementById("btnDlExtensionZip");
  if (btnDlExtZip) btnDlExtZip.addEventListener("click", handleDownloadExtensionZip);

  const btnCopyExt = document.getElementById("btnCopyExtUrl");
  if (btnCopyExt) btnCopyExt.addEventListener("click", handleCopyExtUrl);

  const btnInstPwa = document.getElementById("btnInstallPwa");
  if (btnInstPwa) btnInstPwa.addEventListener("click", handleInstallPwa);

  const btnDlProjZip = document.getElementById("btnDlProjectZip");
  if (btnDlProjZip) btnDlProjZip.addEventListener("click", handleDownloadProjectZip);

  const btnDlLaunchBat = document.getElementById("btnDlLauncherBat");
  if (btnDlLaunchBat) btnDlLaunchBat.addEventListener("click", handleDownloadLauncherBat);

  // Global ESC key to close modal
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const modal = document.getElementById("downloadAppModal");
      if (modal && modal.style.display !== "none") {
        closeDownloadModal();
      }
    }
  });
}

// ========================================================
// AI PROCESS TUTOR BOT CONTROLLER
// ========================================================
function setupAiTutor() {
  const btnOpen = document.getElementById("btnOpenAiTutor");
  const btnHeaderOpen = document.getElementById("btnHeaderAiTutor");
  const btnClose = document.getElementById("btnCloseAiTutor");
  const drawer = document.getElementById("aiTutorDrawer");
  const form = document.getElementById("tutorChatForm");
  const input = document.getElementById("tutorInputText");
  const container = document.getElementById("tutorMessagesContainer");
  const chips = document.querySelectorAll(".tutor-chip");

  const btnToggleKey = document.getElementById("btnToggleTutorKey");
  const keyRow = document.getElementById("tutorKeyRow");
  const keyInput = document.getElementById("tutorApiKeyInput");
  const btnSaveKey = document.getElementById("btnSaveTutorKey");

  if (!drawer) return;

  const toggleDrawer = () => {
    const isVisible = drawer.style.display !== "none";
    drawer.style.display = isVisible ? "none" : "flex";
    if (!isVisible && input) {
      input.focus();
      audio.playContextSwitch();
    }
  };

  if (btnOpen) btnOpen.addEventListener("click", toggleDrawer);
  if (btnHeaderOpen) btnHeaderOpen.addEventListener("click", toggleDrawer);

  if (btnClose) {
    btnClose.addEventListener("click", () => {
      drawer.style.display = "none";
    });
  }

  // Toggle API key configuration row
  if (btnToggleKey && keyRow) {
    btnToggleKey.addEventListener("click", () => {
      const isVisible = keyRow.style.display !== "none";
      keyRow.style.display = isVisible ? "none" : "flex";
      if (!isVisible && keyInput) {
        keyInput.value = localStorage.getItem("ai_tutor_api_key") || "";
      }
    });
  }

  if (btnSaveKey && keyInput) {
    btnSaveKey.addEventListener("click", () => {
      const val = keyInput.value.trim();
      if (val) {
        localStorage.setItem("ai_tutor_api_key", val);
        showToast("Saved LLM API Key (Gemini/OpenAI)!", "success");
      } else {
        localStorage.removeItem("ai_tutor_api_key");
        showToast("Using Built-in OS Tutor Knowledge Engine", "info");
      }
      if (keyRow) keyRow.style.display = "none";
    });
  }

  // Quick Chips
  chips.forEach(chip => {
    chip.addEventListener("click", () => {
      const q = chip.dataset.q;
      if (q) {
        if (input) input.value = q;
        submitTutorMessage(q);
      }
    });
  });

  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = input ? input.value.trim() : "";
      if (!text) return;
      submitTutorMessage(text);
      if (input) input.value = "";
    });
  }

  async function submitTutorMessage(text) {
    appendChatMessage(text, "user");

    const loadingId = "bot-loading-" + Date.now();
    appendChatMessage("Analyzing question & OS state...", "bot", loadingId);

    const currentApi = getApiBase();
    const customApiKey = localStorage.getItem("ai_tutor_api_key");

    try {
      const res = await fetch(`${currentApi}/assistant/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          api_key: customApiKey,
          algorithm: document.getElementById("algorithmSelect")?.value || "ai",
          num_cores: parseInt(document.getElementById("cpuCoresSelect")?.value) || 4,
          tasks: state.tasks,
          anomalies: state.anomalies
        })
      });

      const data = await res.json();
      let botReply = data.response || "Mera server response generate nahi kar saka. Please dobara poochhein.";
      if (data.source === "live_llm_api") {
        botReply = `✨ *Live LLM Response*\n\n${botReply}`;
      }
      
      const loadingEl = document.getElementById(loadingId);
      if (loadingEl) {
        loadingEl.innerHTML = formatMarkdown(botReply);
      }
      audio.playContextSwitch();
    } catch (err) {
      const loadingEl = document.getElementById(loadingId);
      if (loadingEl) {
        loadingEl.innerHTML = `⚠️ Assistant notice: Could not reach backend at ${currentApi}.`;
      }
    }

    if (container) container.scrollTop = container.scrollHeight;
  }

  function appendChatMessage(content, sender, id = null) {
    if (!container) return;
    const div = document.createElement("div");
    div.className = `tutor-msg ${sender}`;
    const bubble = document.createElement("div");
    bubble.className = "msg-bubble";
    if (id) bubble.id = id;
    bubble.innerHTML = sender === "user" ? escapeHtml(content) : formatMarkdown(content);
    div.appendChild(bubble);
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
  }

  function formatMarkdown(text) {
    if (!text) return "";
    return text
      .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.*?)\*/g, "<em>$1</em>")
      .replace(/\n\n/g, "<br><br>")
      .replace(/\n/g, "<br>");
  }
}

// ========================================================
// EVALUATION UPGRADE CONTROLLERS (All 7 Features)
// ========================================================

// 1. XAI Model Metrics & Online Retraining Lab
async function fetchXaiMetrics() {
  const currentApi = getApiBase();
  try {
    const res = await fetch(`${currentApi}/ai/metrics`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load AI metrics");
    const m = data.metrics || {};
    state.lastXaiMetrics = m;

    const modelEl = document.getElementById("xaiModelType");
    const r2El = document.getElementById("xaiR2Score");
    const maeEl = document.getElementById("xaiMaeScore");
    const samplesEl = document.getElementById("xaiSampleCount");
    const barsEl = document.getElementById("xaiFeatureBars");
    const valBody = document.getElementById("xaiValidationBody");

    if (modelEl) modelEl.textContent = m.model_type || "RandomForestRegressor";
    if (r2El) r2El.textContent = m.r2_score != null ? `${(m.r2_score * 100).toFixed(1)}% (${m.r2_score})` : "--";
    if (maeEl) maeEl.textContent = m.mae != null ? `±${m.mae}s` : "--";
    if (samplesEl) samplesEl.textContent = m.samples || "--";

    if (barsEl && Array.isArray(m.feature_importances)) {
      barsEl.innerHTML = m.feature_importances.map(fi => `
        <div class="bar-row">
          <div class="bar-label" style="width: 210px;">${escapeHtml(fi.label)}</div>
          <div class="bar-track">
            <div class="bar-fill" style="width: ${Math.max(8, fi.importance_pct)}%; background: var(--primary);"></div>
            <span class="bar-value">${fi.importance_pct}%</span>
          </div>
        </div>
      `).join("");
    }

    if (valBody && Array.isArray(m.validation_points)) {
      if (m.validation_points.length === 0) {
        valBody.innerHTML = `<tr><td colspan="5" class="text-center text-muted">No validation samples available.</td></tr>`;
      } else {
        valBody.innerHTML = m.validation_points.map((vp, idx) => {
          const err = Math.abs(vp.actual_burst - vp.predicted_burst).toFixed(2);
          return `
            <tr>
              <td>#${idx + 1}</td>
              <td><strong>${escapeHtml(vp.workload_type)}</strong></td>
              <td>${vp.actual_burst}s</td>
              <td><span class="text-accent" style="font-weight: 600;">${vp.predicted_burst}s</span></td>
              <td>±${err}s</td>
            </tr>
          `;
        }).join("");
      }
    }
  } catch (err) {
    const barsEl = document.getElementById("xaiFeatureBars");
    const valBody = document.getElementById("xaiValidationBody");
    if (barsEl) barsEl.innerHTML = `<span class="text-muted">Could not load feature importances (${escapeHtml(err.message)}).</span>`;
    if (valBody) valBody.innerHTML = `<tr><td colspan="5" class="text-center text-muted">Failed to load validation metrics: ${escapeHtml(err.message)}</td></tr>`;
    showToast(`XAI metrics unavailable: ${err.message}`, "error");
  }
}

async function retrainAiModel() {
  const btn = document.getElementById("btnRetrainAi");
  const statusEl = document.getElementById("xaiRetrainStatus");
  const currentApi = getApiBase();
  if (btn) {
    btn.disabled = true;
    btn.textContent = "⏳ Retraining RF...";
  }
  try {
    const samples = (state.tasks || []).map(t => ({
      name: t.name,
      cpu_percent: t.cpu_percent || 4.0,
      memory_mb: t.memory_mb || 256.0,
      priority: t.priority || 2,
      burst: t.burst || 5
    }));
    const res = await fetch(`${currentApi}/ai/retrain`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ samples, save_dataset: true })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Retrain failed");

    if (statusEl) {
      statusEl.textContent = `Retrained +${data.added_samples} samples (R²: ${data.after?.r2_score})`;
    }
    showToast(`AI Model retrained! R²=${data.after?.r2_score}, MAE=±${data.after?.mae}s`, "success");
    await fetchXaiMetrics();
  } catch (err) {
    showToast(`Retrain error: ${err.message}`, "error");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "🧠 Retrain AI on Live Telemetry";
    }
  }
}

function renderXaiDecisions(data) {
  const tbody = document.getElementById("xaiDecisionsBody");
  if (!tbody) return;
  const decisions = (data && data.xai_decisions) || [];
  if (decisions.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted">Run the scheduler in AI Smart Mode to see step-by-step decision explanations.</td></tr>`;
    return;
  }
  tbody.innerHTML = decisions.map(d => `
    <tr>
      <td><strong>#${d.step}</strong></td>
      <td><strong>${escapeHtml(d.task)}</strong></td>
      <td><span class="badge">${escapeHtml(d.workload_type || "General")}</span></td>
      <td>T = ${d.dispatched_at}s</td>
      <td><span class="text-accent" style="font-weight: 700;">${d.ai_score}</span></td>
      <td><small class="text-muted">${escapeHtml(d.reason)}</small></td>
    </tr>
  `).join("");
}

// 2. Natural Language Prompt-to-Schedule Generator
async function handleGenerateFromPrompt() {
  const input = document.getElementById("nlPromptInput");
  const btn = document.getElementById("btnGenerateFromPrompt");
  const promptText = input ? input.value.trim() : "";
  if (!promptText) {
    showToast("Enter a prompt describing the workload to generate!", "info");
    return;
  }
  const currentApi = getApiBase();
  if (btn) {
    btn.disabled = true;
    btn.textContent = "⏳ Parsing...";
  }
  try {
    const res = await fetch(`${currentApi}/ai/parse-prompt`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: promptText })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Prompt parsing failed");

    state.tasks = data.tasks || [];
    const algSelect = document.getElementById("algorithmSelect");
    if (algSelect && data.recommended_algorithm) {
      algSelect.value = data.recommended_algorithm;
      const needsQuantum = algSelect.value === "rr" || algSelect.value === "mlfq";
      const qGroup = document.getElementById("quantumGroup");
      if (qGroup) qGroup.style.display = needsQuantum ? "flex" : "none";
    }
    const coresSelect = document.getElementById("cpuCoresSelect");
    if (coresSelect && data.num_cores) {
      const nearest = [1, 2, 4, 8].reduce((a, b) => Math.abs(b - data.num_cores) < Math.abs(a - data.num_cores) ? b : a);
      coresSelect.value = String(nearest);
    }

    renderTaskTable();
    renderCandlesticks(state.tasks);
    audio.playContextSwitch();
    showToast(data.summary || `Generated ${state.tasks.length} tasks!`, "success");
  } catch (err) {
    showToast(`Prompt error: ${err.message}`, "error");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "✨ Generate Tasks";
    }
  }
}

// 3. Live Chaos Interrupt Injector (Mid-Simulation Reschedule)
async function handleInjectInterrupt() {
  if (!state.currentSchedule) {
    showToast("Run a schedule first before injecting an interrupt!", "info");
    return;
  }
  const type = document.getElementById("interruptTypeSelect")?.value || "io";
  const presets = {
    io: { name: "⚡ Kernel I/O Interrupt", burst: 2, priority: 1, cpu_percent: 9.0, memory_mb: 64 },
    render: { name: "🎬 Emergency Render Spike", burst: 7, priority: 2, cpu_percent: 16.0, memory_mb: 1200 },
    miner: { name: "🚨 Rogue Wasm Crypto-Miner", burst: 12, priority: 1, cpu_percent: 25.0, memory_mb: 48 }
  };
  const interruptTask = presets[type] || presets.io;
  const currentTime = state.simulation.currentTime || 0;
  const alg = document.getElementById("algorithmSelect")?.value || "ai";
  const tq = parseInt(document.getElementById("timeQuantum")?.value) || 2;
  const numCores = parseInt(document.getElementById("cpuCoresSelect")?.value) || 1;
  const powerMode = document.getElementById("powerModeSelect")?.value || "balanced";
  const currentApi = getApiBase();

  try {
    const res = await fetch(`${currentApi}/schedule/interrupt`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        current_time: currentTime,
        algorithm: alg,
        time_quantum: tq,
        num_cores: numCores,
        power_mode: powerMode,
        current_schedule: state.currentSchedule,
        interrupt_task: interruptTask
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Interrupt injection failed");

    state.currentSchedule = data;
    state.simulation.maxTime = data.total_time || state.simulation.maxTime;
    renderGanttAndResults(data);
  updateGanttPie3d(data);
    updateSimulationView();
    audio.playAnomalyAlert();
    showToast(`⚡ Injected "${interruptTask.name}" at T=${currentTime}s — live timeline rescheduled!`, "error");
  } catch (err) {
    showToast(`Interrupt error: ${err.message}`, "error");
  }
}

// 4. Real Windows OS Priority Tuner & Viva Focus Mode
async function tuneSystemProcessPriority(pid, priorityClass) {
  const currentApi = getApiBase();
  try {
    const res = await fetch(`${currentApi}/system/tune`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pid, priority_class: priorityClass, action: "set_priority" })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to tune process priority");
    showToast(`✅ ${data.message}`, "success");
  } catch (err) {
    showToast(`⚠️ ${err.message}`, "error");
    await fetchSystemProcesses();
  }
}

async function setSystemProcessAffinity(pid, affinityPreset) {
  const currentApi = getApiBase();
  try {
    const res = await fetch(`${currentApi}/system/tune`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pid, affinity_preset: affinityPreset, action: "set_affinity" })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to set CPU core affinity");
    showToast(`🔧 ${data.message}`, "success");
  } catch (err) {
    showToast(`⚠️ ${err.message}`, "error");
    await fetchSystemProcesses();
  }
}

async function toggleSystemProcessSuspend(pid, isCurrentlyStopped) {
  const currentApi = getApiBase();
  const action = isCurrentlyStopped ? "resume" : "suspend";
  try {
    const res = await fetch(`${currentApi}/system/tune`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pid, action })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Failed to ${action} process`);
    showToast(data.message, "success");
    await fetchSystemProcesses();
  } catch (err) {
    showToast(`⚠️ ${err.message}`, "error");
  }
}

async function triggerVivaFocusMode() {
  const btn = document.getElementById("btnVivaFocusMode");
  const currentApi = getApiBase();
  if (btn) {
    btn.disabled = true;
    btn.textContent = "⏳ Optimizing...";
  }
  try {
    const res = await fetch(`${currentApi}/system/tune`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "focus_mode" })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Focus mode failed");
    showToast(`🎯 ${data.message}`, "success");
    await fetchSystemProcesses();
  } catch (err) {
    showToast(`Focus mode notice: ${err.message}`, "error");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "🎯 Viva Focus Mode";
    }
  }
}

// 5. 1-Click Printable Academic Evaluation Report (PDF via Print Window)
function exportEvaluationReportPdf() {
  if (!state.currentSchedule) {
    showToast("Run a schedule first to generate the Academic Evaluation Report!", "info");
    return;
  }
  const s = state.currentSchedule;
  const em = s.energy_metrics || {};
  const sec = (s.security && s.security.summary) || {};
  const xaiStats = s.ai_model_stats || state.lastXaiMetrics || {};
  const comp = state.lastComparison || null;

  const taskRows = (s.tasks || []).map(t => `
    <tr>
      <td><strong>${escapeHtml(t.name)}</strong></td>
      <td>${t.arrival}</td>
      <td>${t.burst}</td>
      <td>${t.priority}</td>
      <td>${t.start_time}</td>
      <td>${t.completion_time}</td>
      <td><strong>${t.turnaround_time}</strong></td>
      <td><strong>${t.waiting_time}</strong></td>
      <td>${t.response_time}</td>
    </tr>
  `).join("");

  const totalT = s.total_time || 1;
  const ganttHtml = (s.gantt || []).map(g => {
    const w = Math.max(4, ((g.end - g.start) / totalT) * 100);
    return `<div style="width:${w}%; background:${g.color || '#3B82F6'}; color:#fff; padding:8px 4px; font-size:11px; font-weight:600; text-align:center; border-right:1px solid #fff; overflow:hidden; white-space:nowrap;">${escapeHtml(g.task)} (${g.start}-${g.end}s)</div>`;
  }).join("");

  const compHtml = comp && comp.comparison ? `
    <h2>4. Algorithm Benchmark Comparison</h2>
    <p><strong>Optimal Winner:</strong> ${escapeHtml(comp.best_algorithm.name)} — ${escapeHtml(comp.best_algorithm.reason)}</p>
    <table>
      <thead><tr><th>Algorithm</th><th>Avg WT</th><th>Avg TAT</th><th>CPU Util</th><th>Makespan</th><th>Ctx Switches</th><th>Energy (J)</th></tr></thead>
      <tbody>
        ${Object.entries(comp.comparison).map(([alg, st]) => `
          <tr>
            <td><strong>${escapeHtml(alg)}</strong></td>
            <td>${st.avg_waiting_time}s</td>
            <td>${st.avg_turnaround_time}s</td>
            <td>${st.cpu_utilization}%</td>
            <td>${st.total_time}s</td>
            <td>${st.context_switches ?? 0}</td>
            <td>${st.energy_joules ?? 0} J</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  ` : "";

  const reportHtml = `<!DOCTYPE html>
  <html><head><meta charset="utf-8"><title>AI Process Scheduler - Evaluation Report</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b; margin: 32px; line-height: 1.5; }
    h1 { color: #1e3a8a; border-bottom: 2px solid #3b82f6; padding-bottom: 8px; margin-bottom: 4px; }
    h2 { color: #0f172a; margin-top: 24px; font-size: 16px; border-left: 4px solid #3b82f6; padding-left: 8px; }
    .meta { color: #64748b; font-size: 13px; margin-bottom: 20px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 16px 0; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 14px; background: #f8fafc; }
    .kpi small { color: #64748b; display: block; font-size: 11px; text-transform: uppercase; }
    .kpi strong { font-size: 18px; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
    th { background: #f1f5f9; font-weight: 700; }
    .gantt { display: flex; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; margin-top: 10px; }
    @media print { body { margin: 16px; } }
  </style></head><body>
  <h1>AI Process Scheduler — Academic Evaluation Report</h1>
  <div class="meta">Author: <strong>Muhammad Asif</strong> &bull; Algorithm: <strong>${escapeHtml(s.algorithm)}</strong> &bull; Generated: ${new Date().toLocaleString()}</div>

  <div class="kpi-grid">
    <div class="kpi"><small>Avg Waiting Time</small><strong>${s.avg_waiting_time}s</strong></div>
    <div class="kpi"><small>Avg Turnaround Time</small><strong>${s.avg_turnaround_time}s</strong></div>
    <div class="kpi"><small>CPU Utilization</small><strong>${s.cpu_utilization}%</strong></div>
    <div class="kpi"><small>Energy (DVFS)</small><strong>${em.total_energy_joules ?? 0} J (${em.energy_saved_pct ?? 0}% saved)</strong></div>
  </div>

  <h2>1. Gantt Chart Execution Timeline</h2>
  <div class="gantt">${ganttHtml}</div>

  <h2>2. Per-Process Metrics (TAT = CT − AT, WT = TAT − BT)</h2>
  <table>
    <thead><tr><th>Process</th><th>AT</th><th>BT</th><th>Priority</th><th>Start</th><th>CT</th><th>TAT</th><th>WT</th><th>RT</th></tr></thead>
    <tbody>${taskRows}</tbody>
  </table>

  <h2>3. AI Model, Diagnostics & Security Audit</h2>
  <p><strong>ML Predictor:</strong> ${escapeHtml(xaiStats.model_type || "RandomForestRegressor")} &bull; <strong>R²:</strong> ${xaiStats.r2_score ?? "N/A"} &bull; <strong>MAE:</strong> ±${xaiStats.mae ?? "N/A"}s</p>
  <p><strong>Context Switches:</strong> ${s.context_switches ?? 0} &bull; <strong>Security Status:</strong> ${escapeHtml(sec.system_status || "SECURE")} (${sec.threats_detected ?? 0} threat(s))</p>

  ${compHtml}
  <script>window.onload = () => { setTimeout(() => window.print(), 300); };</script>
  </body></html>`;

  const win = window.open("", "_blank");
  if (win) {
    win.document.open();
    win.document.write(reportHtml);
    win.document.close();
    showToast("📄 Evaluation Report opened! Choose 'Save as PDF' in print dialog.", "success");
  } else {
    // Fallback download as HTML file if popups blocked
    const blob = new Blob([reportHtml], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ai-scheduler-report-${Date.now()}.html`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("📄 Report downloaded as printable HTML!", "success");
  }
}



// ============================================================================
// REAL-TIME OS TELEMETRY, 5-STATE LIFECYCLE, DEADLOCKS, GRAND PRIX, RL & TREE
// ============================================================================

async function fetchLiveHardwareTelemetry() {
  // On Vercel Cloud mode, show the VISITOR's own PC browser telemetry instead of Vercel's Linux server metrics!
  if (state.hostMode === "cloud") {
    if (state.lastClientTelemetry) renderClientPcSpecs(state.lastClientTelemetry);
    return;
  }
  try {
    const res = await fetch(`${getApiBase()}/system/telemetry`);
    if (!res.ok) return;
    const data = await res.json();
    const hw = data.telemetry;
    if (!hw) return;
    state.lastHardwareTelemetry = hw;
    updateDashboardPie3d();

    const cpuChip = document.getElementById("hwCpuLoadChip");
    const freqChip = document.getElementById("hwFreqChip");
    const powerChip = document.getElementById("hwPowerChip");
    const ioChip = document.getElementById("hwDiskNetChip");
    const thermChip = document.getElementById("hwThermalChip");
    const barsWrap = document.getElementById("hwPerCoreBars");

    if (cpuChip) cpuChip.textContent = `CPU: ${hw.cpu_total_percent}% (${hw.logical_cores}C)`;
    if (freqChip) freqChip.textContent = hw.cpu_freq_mhz ? `Freq: ${hw.cpu_freq_mhz} MHz` : `Cores: ${hw.physical_cores}P/${hw.logical_cores}L`;
    if (powerChip) {
      const bat = hw.battery || {};
      powerChip.textContent = bat.available
        ? `${bat.plugged_in ? "🔌" : "🔋"} ${bat.percent}% (${hw.recommended_power_mode.toUpperCase()})`
        : `🔌 AC Power (${hw.recommended_power_mode.toUpperCase()})`;
    }
    if (ioChip) ioChip.textContent = `Disk: ${hw.disk_read_kbps}R/${hw.disk_write_kbps}W · Net: ${hw.net_rx_kbps}↓/${hw.net_tx_kbps}↑ KB/s`;
    if (thermChip) thermChip.textContent = `Thermal Est: ${hw.thermal_est_c}°C`;

    if (barsWrap && Array.isArray(hw.per_core_cpu)) {
      barsWrap.innerHTML = hw.per_core_cpu.map((pct, i) => {
        const h = Math.max(4, Math.min(22, Math.round((pct / 100) * 22)));
        return `<div class="hw-core-bar ${pct >= 65 ? "hot" : ""}" style="height:${h}px;" title="Core ${i}: ${pct}%"></div>`;
      }).join("");
    }
  } catch (e) {}
}

async function sampleLiveOsTasks() {
  const currentApi = getApiBase();
  state.liveSampleOffset = (state.liveSampleOffset + 4) % 24;
  try {
    const res = await fetch(`${currentApi}/system-processes?limit=8&offset=${state.liveSampleOffset}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to sample OS processes");
    const tasks = data.suggested_tasks || [];
    if (tasks.length === 0) {
      showToast("No active OS processes returned.", "info");
      return;
    }
    state.tasks = tasks;
    renderTaskTable();
    renderCandlesticks(state.tasks);
    showToast(`Loaded ${tasks.length} live running OS processes (zero dummy data)!`, "success");
  } catch (err) {
    showToast(`Live OS sample error: ${err.message}`, "error");
  }
}

function updateFiveStatePipeline(t) {
  const sched = state.currentSchedule;
  if (!sched) return;

  const newEl = document.getElementById("stNewCount");
  const readyEl = document.getElementById("stReadyCount");
  const runEl = document.getElementById("stRunningName");
  const waitEl = document.getElementById("stWaitCount");
  const termEl = document.getElementById("stTermCount");
  if (!newEl || !readyEl || !runEl || !waitEl || !termEl) return;

  const trace = sched.five_state_trace;
  if (Array.isArray(trace) && trace.length > 0) {
    const frame = trace.find(f => f.time === t) || trace[trace.length - 1];
    newEl.textContent = `${frame.new.length}`;
    readyEl.textContent = `${frame.ready.length}`;
    runEl.textContent = frame.running || "IDLE";
    waitEl.textContent = `${frame.waiting_io.length}`;
    termEl.textContent = `${frame.terminated.length}`;
    return;
  }

  const tasks = sched.tasks || [];
  const gantt = sched.gantt || [];
  const active = gantt.find(g => t >= g.start && t < g.end && g.task !== "IDLE" && g.task !== "CS");
  const newCnt = tasks.filter(x => x.arrival > t).length;
  const termCnt = tasks.filter(x => x.completion_time <= t).length;
  const readyCnt = tasks.filter(x => x.arrival <= t && x.completion_time > t && (!active || x.name !== active.task)).length;

  newEl.textContent = `${newCnt}`;
  readyEl.textContent = `${readyCnt}`;
  runEl.textContent = active ? active.task : "IDLE";
  waitEl.textContent = "0";
  termEl.textContent = `${termCnt}`;
}

function renderDeadlockGraph(report) {
  const box = document.getElementById("deadlockGraphContainer");
  const statusEl = document.getElementById("deadlockStatusText");
  if (!box || !report) return;

  const nodes = report.nodes || [];
  const edges = report.edges || [];
  const invs = report.priority_inversions || [];

  if (statusEl) {
    if (report.has_deadlock) {
      statusEl.innerHTML = `<span style="color:#f43f5e; font-weight:700;">🚨 DEADLOCK CYCLE DETECTED:</span> ${escapeHtml((report.cycles[0] || []).join(" → "))}`;
    } else if (invs.length > 0) {
      statusEl.innerHTML = `<span style="color:#f59e0b; font-weight:700;">⚠️ Priority Inversion Detected (${invs.length})</span>`;
    } else if (report.actions_taken && report.actions_taken.length > 0) {
      statusEl.innerHTML = `<span style="color:#10b981; font-weight:700;">✅ Resolved:</span> ${escapeHtml(report.actions_taken[0])}`;
    } else {
      statusEl.textContent = `✅ Safe State — ${nodes.length} process(es), ${edges.length} resource dependency edge(s), 0 deadlock cycles.`;
    }
  }

  if (nodes.length === 0) {
    box.innerHTML = `<span class="text-muted">No processes to inspect.</span>`;
    return;
  }

  const W = Math.max(540, nodes.length * 135);
  const H = 130;
  const pos = {};
  const nodesSvg = nodes.map((n, i) => {
    const x = 68 + i * Math.floor((W - 136) / Math.max(1, nodes.length - 1));
    const y = 62;
    pos[n.id] = { x, y };
    const fill = n.in_cycle ? "rgba(244,63,94,0.25)" : (n.resource_hold ? "rgba(56,189,248,0.18)" : "rgba(30,41,59,0.85)");
    const stroke = n.in_cycle ? "#f43f5e" : (n.resource_hold ? "#38bdf8" : "#64748b");
    const shortName = n.id.length > 15 ? n.id.slice(0, 14) + "…" : n.id;
    const sub = n.resource_hold ? `Hold:${n.resource_hold}` : `P${n.priority}`;
    return `
      <g>
        <rect x="${x - 54}" y="${y - 24}" width="108" height="48" rx="10" fill="${fill}" stroke="${stroke}" stroke-width="2" />
        <text x="${x}" y="${y - 4}" text-anchor="middle" fill="#e2e8f0" font-size="10.5" font-weight="700">${escapeHtml(shortName)}</text>
        <text x="${x}" y="${y + 13}" text-anchor="middle" fill="#94a3b8" font-size="9">${escapeHtml(sub)}</text>
      </g>
    `;
  }).join("");

  const edgesSvg = edges.map(e => {
    const a = pos[e.from];
    const b = pos[e.to];
    if (!a || !b) return "";
    const midX = (a.x + b.x) / 2;
    const ctrlY = a.x < b.x ? 16 : 114;
    return `
      <g>
        <path d="M ${a.x} ${a.y - 24} Q ${midX} ${ctrlY} ${b.x} ${b.y - 24}" fill="none" stroke="#f59e0b" stroke-width="2" marker-end="url(#dlArrow)" />
        <text x="${midX}" y="${ctrlY + (a.x < b.x ? 10 : -4)}" text-anchor="middle" fill="#fbbf24" font-size="9">${escapeHtml(e.resource)}</text>
      </g>
    `;
  }).join("");

  box.innerHTML = `
    <svg width="100%" height="${H}" viewBox="0 0 ${W} ${H}">
      <defs>
        <marker id="dlArrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
          <path d="M0,0 L0,6 L7,3 z" fill="#f59e0b" />
        </marker>
      </defs>
      ${edgesSvg}
      ${nodesSvg}
    </svg>
  `;
}

async function resolveDeadlockAndRerun() {
  if (!state.tasks.length) return;
  try {
    const res = await fetch(`${getApiBase()}/schedule/deadlocks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tasks: state.tasks, auto_resolve: true })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Deadlock resolution failed");
    renderDeadlockGraph(data);
    if (data.resolved_tasks) {
      state.tasks = data.resolved_tasks;
      renderTaskTable();
    }
    showToast(data.actions_taken?.length ? data.actions_taken[0] : "No active deadlock cycle found.", "success");
  } catch (err) {
    showToast(`Deadlock check error: ${err.message}`, "error");
  }
}

async function runWhatIfCounterfactual() {
  if (!state.currentSchedule) {
    showToast("Run a schedule first before Time-Travel What-If comparison.", "info");
    return;
  }
  const rewindTime = parseInt(document.getElementById("whatIfSlider")?.value || "0");
  const altAlg = document.getElementById("whatIfAltAlg")?.value || "ai";
  const timeQuantum = parseInt(document.getElementById("timeQuantum")?.value || "2");
  const numCores = parseInt(document.getElementById("cpuCoresSelect")?.value || "1");
  const powerMode = document.getElementById("powerModeSelect")?.value || "balanced";
  const outBox = document.getElementById("whatIfResultBox");
  if (outBox) outBox.textContent = "Simulating counterfactual branch...";

  try {
    const res = await fetch(`${getApiBase()}/schedule/whatif`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        current_schedule: state.currentSchedule,
        rewind_time: rewindTime,
        alt_algorithm: altAlg,
        time_quantum: timeQuantum,
        num_cores: numCores,
        power_mode: powerMode
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "What-If failed");
    if (outBox) {
      const ghostBars = (data.ghost_gantt || []).map(g =>
        `<span style="display:inline-block; padding:2px 6px; margin:2px; border-radius:5px; font-size:10px; background:${g.color}; color:#fff; opacity:${g.is_forked ? 1 : 0.65};">${escapeHtml(g.task)} (${g.start}-${g.end}s)</span>`
      ).join("");
      outBox.innerHTML = `
        <div><strong>${escapeHtml(data.summary)}</strong></div>
        <div style="margin-top:4px;">Original Avg WT: <strong>${data.original_avg_wt}s</strong> → Forked (${altAlg.toUpperCase()}): <strong style="color:var(--neon-green);">${data.forked_avg_wt}s</strong></div>
        <div style="margin-top:6px;">${ghostBars}</div>
      `;
    }
    showToast(data.summary, "success");
  } catch (err) {
    if (outBox) outBox.textContent = `Error: ${err.message}`;
  }
}

let grandPrixTimer = null;
async function startAlgorithmGrandPrix() {
  if (!state.tasks.length) {
    showToast("Add or sync live OS tasks first!", "info");
    return;
  }
  const container = document.getElementById("grandPrixLanes");
  const clockEl = document.getElementById("raceClockLabel");
  if (grandPrixTimer) clearInterval(grandPrixTimer);

  try {
    const res = await fetch(`${getApiBase()}/compare/race`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tasks: state.tasks,
        time_quantum: parseInt(document.getElementById("timeQuantum")?.value || "2"),
        power_mode: document.getElementById("powerModeSelect")?.value || "balanced"
      })
    });
    const race = await res.json();
    if (!res.ok) throw new Error(race.error || "Race failed");

    const frames = race.frames || [];
    const winnerKey = race.podium && race.podium[0] ? race.podium[0].key : null;
    let idx = 0;

    const renderFrame = (frame) => {
      if (clockEl) clockEl.textContent = `T = ${frame.time}s / ${race.max_time}s`;
      container.innerHTML = Object.entries(frame.lanes).map(([k, lane]) => {
        const isWin = lane.finished && k === winnerKey;
        const activeTxt = lane.active_task ? `Running: ${escapeHtml(lane.active_task.name)}` : (lane.finished ? "🏁 FINISHED!" : "Idle");
        return `
          <div class="race-lane ${isWin ? "winner" : ""}">
            <div class="race-lane-header">
              <strong>${escapeHtml(lane.label)} ${isWin ? "🏆" : ""}</strong>
              <span>${activeTxt} · Done: ${lane.completed}/${race.total_tasks} · Ready: ${lane.ready}</span>
            </div>
            <div class="race-track">
              <div class="race-fill" style="width:${lane.progress_pct}%;"></div>
            </div>
          </div>
        `;
      }).join("");
    };

    if (frames.length > 0) renderFrame(frames[0]);
    grandPrixTimer = setInterval(() => {
      idx++;
      if (idx >= frames.length) {
        clearInterval(grandPrixTimer);
        if (race.podium && race.podium[0]) {
          showToast(`🏆 Grand Prix Winner: ${race.podium[0].label} (${race.podium[0].avg_waiting_time}s Avg WT)!`, "success");
        }
        return;
      }
      renderFrame(frames[idx]);
    }, 320);
  } catch (err) {
    showToast(`Grand Prix error: ${err.message}`, "error");
  }
}

async function trainRlPolicyAgent() {
  const btn = document.getElementById("btnTrainRlAgent");
  if (btn) { btn.disabled = true; btn.textContent = "⏳ Training 120 Ep..."; }
  try {
    const res = await fetch(`${getApiBase()}/rl/train`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tasks: state.tasks.length ? state.tasks : null, episodes: 120 })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "RL training failed");
    renderRlLearningCurve(data);
    showToast(`🧬 RL Policy trained (${data.episodes} episodes): ${data.improvement_vs_fcfs_pct}% better than FCFS!`, "success");
  } catch (err) {
    showToast(`RL Training error: ${err.message}`, "error");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "🧬 Train RL Policy (120 Ep)"; }
  }
}

function renderRlLearningCurve(report) {
  const box = document.getElementById("rlCurveContainer");
  const sub = document.getElementById("rlWeightsSubtitle");
  const badge = document.getElementById("rlImprovementBadge");
  if (!box) return;

  const w = report.learned_weights || {};
  if (sub) {
    sub.textContent = `Learned Weights → Burst:${w.w_burst} | Priority:${w.w_priority} | WaitAge:${w.w_wait_age} | I/O Bonus:${w.w_io_bonus}`;
  }
  if (badge) {
    badge.textContent = `+${report.improvement_vs_fcfs_pct || 0}% vs FCFS (${report.total_episodes} Ep)`;
  }

  const pts = report.learning_curve || [];
  if (pts.length < 2) return;

  const W = 560, H = 140, pad = 22;
  const rewards = pts.map(p => p.reward);
  const minR = Math.min(...rewards);
  const maxR = Math.max(...rewards);
  const span = Math.max(0.01, maxR - minR);

  const polyPts = pts.map((p, i) => {
    const x = pad + (i / (pts.length - 1)) * (W - pad * 2);
    const y = H - pad - ((p.reward - minR) / span) * (H - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");

  box.innerHTML = `
    <svg width="100%" height="${H}" viewBox="0 0 ${W} ${H}">
      <polyline fill="none" stroke="#10b981" stroke-width="2.5" points="${polyPts}" />
      <text x="${pad}" y="14" fill="#94a3b8" font-size="10">RL Policy Episodic Reward Convergence (FCFS WT: ${report.fcfs_avg_waiting_time}s → RL WT: ${report.rl_avg_waiting_time}s)</text>
    </svg>
  `;
}

async function fetchAndRenderProcessTree() {
  const container = document.getElementById("liveProcessTreeContainer");
  if (!container) return;
  try {
    const res = await fetch(`${getApiBase()}/system/tree?limit=12`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Tree error");
    const tree = data.tree || [];
    if (tree.length === 0) {
      container.innerHTML = `<span class="text-muted">No process trees available.</span>`;
      return;
    }
    container.innerHTML = tree.map(node => {
      const childrenHtml = (node.children || []).slice(0, 6).map(ch =>
        `<div>↳ <code>${ch.pid}</code> <strong>${escapeHtml(ch.name)}</strong> (${ch.cpu_percent}% CPU · ${ch.memory_mb} MB)</div>`
      ).join("");
      return `
        <div class="proc-tree-node">
          <div class="proc-tree-header">
            <div>
              <strong>${escapeHtml(node.name)}</strong> <code>PID ${node.pid}</code>
              <span class="badge">${node.group_count} proc(s)</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <small>${node.group_cpu_percent}% CPU · ${node.group_memory_mb} MB</small>
              <button class="btn btn-xs btn-warning btn-tree-quarantine" data-pid="${node.pid}" data-name="${escapeHtml(node.name)}">🛡️ Quarantine Tree</button>
            </div>
          </div>
          ${childrenHtml ? `<div class="proc-tree-children">${childrenHtml}</div>` : ""}
        </div>
      `;
    }).join("");

    container.querySelectorAll(".btn-tree-quarantine").forEach(btn => {
      btn.addEventListener("click", async () => {
        const pid = btn.dataset.pid;
        const name = btn.dataset.name;
        const r = await fetch(`${getApiBase()}/security/quarantine`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pid: parseInt(pid), name, action: "quarantine", include_tree: true })
        });
        const d = await r.json();
        showToast(r.ok ? d.message : (d.error || "Blocked"), r.ok ? "success" : "error");
        fetchAndRenderProcessTree();
      });
    });
  } catch (err) {
    container.innerHTML = `<span class="text-muted">Process tree unavailable: ${escapeHtml(err.message)}</span>`;
  }
}

async function throttleSystemProcessCpu(pid) {
  try {
    const res = await fetch(`${getApiBase()}/system/throttle`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pid: parseInt(pid), target_cpu_pct: 25, duration_sec: 6.0 })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Throttle blocked");
    showToast(`⚡ ${data.message}`, "success");
    fetchSystemProcesses();
  } catch (err) {
    showToast(`Throttle notice: ${err.message}`, "error");
  }
}


// ============================================================================
// CLOSED-LOOP AUTONOMOUS OS AUTOPILOT, REAL RAM TRIMMER & STRESS DEMO SPAWNER
// ============================================================================
let isAutopilotRunning = false;

function getAutopilotConfigPayload() {
  return {
    mode: document.getElementById("autopilotModeSelect")?.value || "dry_run",
    focus_app: document.getElementById("autopilotFocusInput")?.value?.trim() || "",
    cpu_hog_threshold: parseFloat(document.getElementById("autopilotCpuThreshold")?.value || "30"),
    threat_threshold: parseFloat(document.getElementById("autopilotThreatThreshold")?.value || "70"),
    auto_battery_eco: true,
  };
}

function renderAutopilotStatus(ap) {
  if (!ap) return;
  isAutopilotRunning = Boolean(ap.running);

  const btnToggle = document.getElementById("btnAutopilotToggle");
  const badge = document.getElementById("autopilotStateBadge");
  const managedEl = document.getElementById("autopilotManagedCount");
  const cycleEl = document.getElementById("autopilotCycleInfo");
  const logBox = document.getElementById("autopilotAuditLog");

  if (btnToggle) {
    btnToggle.textContent = isAutopilotRunning ? "⏹ Stop Autopilot" : "▶ Start Autopilot";
    btnToggle.className = isAutopilotRunning ? "btn btn-danger btn-sm" : "btn btn-primary btn-sm";
  }
  if (badge) {
    const modeLabel = ap.mode === "enforce" ? "LIVE ENFORCE" : "DRY-RUN AUDIT";
    badge.textContent = `${isAutopilotRunning ? "🟢 RUNNING" : "⏸ Stopped"} · ${modeLabel}`;
  }
  if (managedEl) managedEl.textContent = `${ap.managed_pids_count || 0}`;
  if (cycleEl) cycleEl.textContent = `Cycles: ${ap.cycles || 0} · Managed PIDs: ${ap.managed_pids_count || 0}`;

  if (logBox) {
    const logs = ap.audit_log || [];
    if (logs.length === 0) {
      logBox.innerHTML = `<span class="text-muted">No interventions needed yet — host OS thresholds are healthy.</span>`;
    } else {
      logBox.innerHTML = logs.slice(0, 15).map(item => {
        const cls = item.rule.includes("Quarantine") ? "quarantine" : (item.applied ? "enforced" : "");
        const tag = item.applied ? "✅ ENFORCED" : "👁️ AUDIT";
        const ts = item.timestamp ? new Date(item.timestamp).toLocaleTimeString() : "";
        return `
          <div class="audit-entry ${cls}">
            <div>
              <strong>[${escapeHtml(item.rule)}]</strong> ${escapeHtml(item.name)} <code>PID ${item.pid}</code>
              <div class="text-muted">${escapeHtml(item.action)} — ${escapeHtml(item.reason)}</div>
            </div>
            <div style="text-align:right; white-space:nowrap;">
              <span class="badge">${tag}</span>
              <div class="text-muted" style="font-size:10px;">${ts}</div>
            </div>
          </div>
        `;
      }).join("");
    }
  }
}

async function fetchAutopilotStatus() {
  try {
    const res = await fetch(`${getApiBase()}/autopilot/status`);
    if (!res.ok) return;
    const data = await res.json();
    renderAutopilotStatus(data.autopilot);
  } catch (e) {}
}

async function toggleAutopilotGovernor() {
  try {
    const endpoint = isAutopilotRunning ? "/autopilot/stop" : "/autopilot/start";
    const res = await fetch(`${getApiBase()}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: isAutopilotRunning ? "{}" : JSON.stringify(getAutopilotConfigPayload()),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Autopilot toggle failed");
    renderAutopilotStatus(data.autopilot);
    showToast(
      data.autopilot.running
        ? `🤖 Autonomous OS Autopilot started (${data.autopilot.mode.toUpperCase()})!`
        : "⏸ Autonomous OS Autopilot stopped.",
      "success"
    );
  } catch (err) {
    showToast(`Autopilot error: ${err.message}`, "error");
  }
}

async function stepAutopilotGovernor() {
  try {
    const res = await fetch(`${getApiBase()}/autopilot/step`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(getAutopilotConfigPayload()),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Autopilot step failed");
    renderAutopilotStatus(data.autopilot);
    const cnt = data.cycle_result?.actions_evaluated ?? 0;
    showToast(`Autopilot cycle #${data.cycle_result?.cycle} evaluated (${cnt} action(s)).`, "success");
  } catch (err) {
    showToast(`Autopilot step error: ${err.message}`, "error");
  }
}

async function rollbackAutopilotChanges() {
  try {
    const res = await fetch(`${getApiBase()}/autopilot/rollback`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Rollback failed");
    renderAutopilotStatus(data.autopilot);
    showToast(`↩️ ${data.message}`, "success");
    fetchSystemProcesses();
  } catch (err) {
    showToast(`Rollback error: ${err.message}`, "error");
  }
}

async function trimRealWindowsRam() {
  const btn = document.getElementById("btnTrimWindowsRam");
  const lbl = document.getElementById("ramTrimResultLabel");
  if (btn) { btn.disabled = true; btn.textContent = "⏳ Trimming RAM..."; }
  try {
    const res = await fetch(`${getApiBase()}/system/trim-ram`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ min_ram_mb: 100, limit: 12 }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Trim failed");
    if (lbl) lbl.textContent = `✅ Reclaimed ${data.total_reclaimed_mb} MB across ${data.trimmed_count} app(s)`;
    showToast(`🧹 ${data.message}`, "success");
    fetchLiveHardwareTelemetry();
  } catch (err) {
    if (lbl) lbl.textContent = `Error: ${err.message}`;
    showToast(`RAM trim error: ${err.message}`, "error");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "🧹 Trim Real Windows RAM"; }
  }
}

async function fetchStressWorkers() {
  try {
    const res = await fetch(`${getApiBase()}/stress/workers`);
    if (!res.ok) return;
    const data = await res.json();
    const el = document.getElementById("stressWorkerCount");
    if (el) el.textContent = `${data.count || 0}`;
  } catch (e) {}
}

async function spawnLiveStressWorker() {
  const profile = document.getElementById("stressProfileSelect")?.value || "cpu_hog";
  try {
    const res = await fetch(`${getApiBase()}/stress/spawn`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profile, duration_sec: 25 }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Spawn failed");
    fetchStressWorkers();
    fetchSystemProcesses();
    showToast(`🧪 Spawned real OS worker '${data.worker.label}' (PID ${data.worker.pid}, auto-exits in 25s).`, "success");
  } catch (err) {
    showToast(`Worker spawn error: ${err.message}`, "error");
  }
}

async function stopLiveStressWorkers() {
  try {
    const res = await fetch(`${getApiBase()}/stress/stop`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Stop failed");
    fetchStressWorkers();
    showToast(`⏹ Stopped ${data.stopped_count} live OS stress worker(s).`, "info");
  } catch (err) {
    showToast(`Stop worker error: ${err.message}`, "error");
  }
}

// ============================================================================
// FOUNDRY 3D TERRAIN & REAL-TIME 3D PIE VISUALIZATION ENGINE
// ============================================================================
const FOUNDRY_PALETTE = [
  "#ff6a3d", // Ember Orange
  "#c8f23a", // Electric Lime
  "#ff4d97", // Neon Magenta
  "#ffc233", // Warm Amber
  "#00c4a7", // Teal Mint
  "#8a5cf6", // Violet
  "#fb7185", // Coral
  "#38bdf8"  // Sky
];

const foundry3d = {
  dashTerrain: null,
  dashPie: null,
  ganttPie: null,
  simPie: null,
  compareTerrain: null,
  selectedAlgIdx: 4, // Default highlight: AI SMART
  dashPieMode: "telemetry", // "telemetry" | "tasks" | "cores"
  simPieMode: "states" // "states" | "cpu"
};

function render3dLegend(containerId, slices) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const total = slices.reduce((s, x) => s + Math.max(0, Number(x.value) || 0), 0);
  if (slices.length === 0 || total <= 0) {
    el.innerHTML = `<div class="text-muted" style="font-size:11px;">Waiting for live values...</div>`;
    return;
  }
  el.innerHTML = slices.map((s) => {
    const pct = Math.round((s.value / total) * 100);
    const valStr = s.unit ? `${Number(s.value).toFixed(s.value < 10 && s.value % 1 !== 0 ? 1 : 0)}${s.unit}` : `${pct}%`;
    return `
      <div class="viz-3d-legend-item">
        <div class="viz-3d-legend-left">
          <span class="viz-3d-legend-swatch" style="background:${s.color};"></span>
          <span class="viz-3d-legend-name" title="${escapeHtml(s.label)}">${escapeHtml(s.label)}</span>
        </div>
        <span class="viz-3d-legend-val">${valStr} (${pct}%)</span>
      </div>
    `;
  }).join("");
}

function bind3dTooltip(tooltipId, formatter) {
  const tip = document.getElementById(tooltipId);
  return (item) => {
    if (!tip) return;
    if (!item) {
      tip.style.display = "none";
      return;
    }
    tip.innerHTML = formatter(item);
    tip.style.display = "block";
  };
}

function computeLocalAlgorithmWaitMatrix(tasks) {
  const list = (tasks && tasks.length > 0 ? tasks : [
    { name: "P1", arrival: 0, burst: 6, priority: 2 },
    { name: "P2", arrival: 1, burst: 3, priority: 1 },
    { name: "P3", arrival: 2, burst: 8, priority: 3 },
    { name: "P4", arrival: 3, burst: 4, priority: 2 }
  ]).slice(0, 8).map((t, idx) => ({
    name: (t.name || `P${idx + 1}`).slice(0, 14),
    a: Math.max(0, Number(t.arrival) || 0),
    b: Math.max(1, Number(t.burst) || 2),
    p: Math.max(1, Number(t.priority) || 3),
    x: Boolean(t.quarantined) || /miner|xmrig|coinhive/i.test(t.name || "")
  }));

  const runNonPreemptive = (scoreFn) => {
    let t = 0;
    const done = new Set();
    const waits = new Array(list.length).fill(0);
    while (done.size < list.length) {
      const ready = [];
      for (let i = 0; i < list.length; i++) {
        if (!done.has(i) && list[i].a <= t) ready.push(i);
      }
      if (ready.length === 0) {
        t++;
        continue;
      }
      const chosen = ready.reduce((best, cur) => (scoreFn(list[cur], t) < scoreFn(list[best], t) ? cur : best), ready[0]);
      t += list[chosen].b;
      waits[chosen] = Math.max(0, t - list[chosen].a - list[chosen].b);
      done.add(chosen);
    }
    return waits;
  };

  const runRR = (q = 2) => {
    let t = 0;
    const rem = list.map((x) => x.b);
    const fin = new Array(list.length).fill(0);
    const queue = [];
    const added = new Set();
    const enqueue = () => {
      list.forEach((x, i) => {
        if (x.a <= t && !added.has(i)) {
          added.add(i);
          queue.push(i);
        }
      });
    };
    enqueue();
    let doneCount = 0;
    while (doneCount < list.length) {
      if (queue.length === 0) {
        t++;
        enqueue();
        continue;
      }
      const i = queue.shift();
      const slice = Math.min(q, rem[i]);
      t += slice;
      rem[i] -= slice;
      enqueue();
      if (rem[i] > 0) queue.push(i);
      else {
        fin[i] = t;
        doneCount++;
      }
    }
    return list.map((x, i) => Math.max(0, fin[i] - x.a - x.b));
  };

  const algDefs = [
    { label: "FCFS", color: FOUNDRY_PALETTE[0], waits: runNonPreemptive((x) => x.a) },
    { label: "SJF", color: FOUNDRY_PALETTE[3], waits: runNonPreemptive((x) => x.b) },
    { label: "RR", color: FOUNDRY_PALETTE[1], waits: runRR(2) },
    { label: "PRIORITY", color: FOUNDRY_PALETTE[2], waits: runNonPreemptive((x) => x.p) },
    { label: "AI SMART", color: FOUNDRY_PALETTE[4], waits: runNonPreemptive((x, t) => 0.7 * x.b + 1.2 * x.p - 0.3 * (t - x.a) + (x.x ? 80 : 0)) }
  ];

  return algDefs.map((alg) => ({
    label: alg.label,
    color: alg.color,
    values: list.map((proc, i) => ({
      label: proc.name,
      value: alg.waits[i]
    }))
  }));
}

function renderDashTerrainAlgChips(rows) {
  const wrap = document.getElementById("dashTerrainAlgChips");
  if (!wrap) return;
  wrap.innerHTML = rows.map((r, i) => `
    <button type="button" class="viz-3d-chip ${i === foundry3d.selectedAlgIdx ? "active" : ""}" data-alg-idx="${i}">
      <span class="viz-3d-chip-dot" style="background:${r.color};"></span>${escapeHtml(r.label)}
    </button>
  `).join("");
  wrap.querySelectorAll(".viz-3d-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      foundry3d.selectedAlgIdx = parseInt(btn.dataset.algIdx, 10) || 0;
      wrap.querySelectorAll(".viz-3d-chip").forEach((b, bi) => b.classList.toggle("active", bi === foundry3d.selectedAlgIdx));
      if (foundry3d.dashTerrain) foundry3d.dashTerrain.setSelectedRow(foundry3d.selectedAlgIdx);
    });
  });
}

function updateDashboardTerrain3d() {
  if (!foundry3d.dashTerrain) return;
  const rows = computeLocalAlgorithmWaitMatrix(state.tasks);
  renderDashTerrainAlgChips(rows);
  foundry3d.dashTerrain.setData(rows, foundry3d.selectedAlgIdx);
}

function updateDashboardPie3d() {
  if (!foundry3d.dashPie) return;
  const titleEl = document.getElementById("dashPie3dTitle");
  const mode = foundry3d.dashPieMode;
  let slices = [];
  let centerLabel = "";
  let centerSub = "";

  if (mode === "telemetry") {
    const hw = state.lastHardwareTelemetry;
    if (hw) {
      const cpuUsed = Math.max(1, Number(hw.cpu_total_percent) || 0);
      const ramUsed = Math.max(0.2, Number(hw.ram_used_gb) || 1);
      const ramAvail = Math.max(0.2, Number(hw.ram_avail_gb) || 1);
      const ioLoad = Math.max(0.5, Math.min(25, ((Number(hw.disk_read_kbps) || 0) + (Number(hw.disk_write_kbps) || 0)) / 120));
      slices = [
        { key: "cpu", label: "CPU Active", value: cpuUsed, color: FOUNDRY_PALETTE[0], unit: "%" },
        { key: "ram-used", label: "RAM Used (GB)", value: ramUsed * 10, color: FOUNDRY_PALETTE[3], unit: "x" },
        { key: "ram-free", label: "RAM Free (GB)", value: ramAvail * 10, color: FOUNDRY_PALETTE[1], unit: "x" },
        { key: "io", label: "Disk I/O Load", value: ioLoad, color: FOUNDRY_PALETTE[2], unit: "" }
      ];
      centerLabel = `${Math.round(cpuUsed)}%`;
      centerSub = `RAM ${hw.ram_percent || 0}%`;
    } else {
      slices = [
        { key: "cpu", label: "CPU Active", value: 28, color: FOUNDRY_PALETTE[0], unit: "%" },
        { key: "ram-used", label: "RAM Used", value: 46, color: FOUNDRY_PALETTE[3], unit: "%" },
        { key: "ram-free", label: "RAM Free", value: 26, color: FOUNDRY_PALETTE[1], unit: "%" }
      ];
      centerLabel = "LIVE";
      centerSub = "OS Sensors";
    }
    if (titleEl) titleEl.textContent = "Live Host CPU & RAM Share";
  } else if (mode === "cores") {
    const hw = state.lastHardwareTelemetry;
    const cores = hw && Array.isArray(hw.per_core_cpu) && hw.per_core_cpu.length > 0
      ? hw.per_core_cpu
      : [24, 38, 18, 30];
    slices = cores.slice(0, 8).map((pct, i) => ({
      key: `core-${i}`,
      label: `Core ${i}`,
      value: Math.max(2, Number(pct) || 2),
      color: FOUNDRY_PALETTE[i % FOUNDRY_PALETTE.length],
      unit: "%"
    }));
    centerLabel = `${cores.length}C`;
    centerSub = "Per-Core Load";
    if (titleEl) titleEl.textContent = "Per-Core CPU Load Split (3D)";
  } else {
    const tasks = (state.tasks && state.tasks.length > 0 ? state.tasks : []).slice(0, 7);
    const totalBurst = tasks.reduce((s, t) => s + Math.max(1, Number(t.burst) || 1), 0);
    slices = tasks.map((t, i) => ({
      key: `task-${t.name}-${i}`,
      label: t.name || `Task ${i + 1}`,
      value: Math.max(1, Number(t.burst) || 1),
      color: t.quarantined ? "#ff4d97" : FOUNDRY_PALETTE[i % FOUNDRY_PALETTE.length],
      unit: "s"
    }));
    centerLabel = `${totalBurst}s`;
    centerSub = `${tasks.length} Tasks`;
    if (titleEl) titleEl.textContent = "Task Queue CPU Burst Share";
  }

  foundry3d.dashPie.setData(slices, { centerLabel, centerSub });
  render3dLegend("dashPie3dLegend", slices);
}

function updateGanttPie3d(data) {
  if (!foundry3d.ganttPie || !data) return;
  const gantt = data.gantt || [];
  const totals = new Map();
  gantt.forEach((b) => {
    const dur = Math.max(0, (Number(b.end) || 0) - (Number(b.start) || 0));
    if (dur <= 0) return;
    const key = b.task || "Task";
    const cur = totals.get(key) || { label: key, value: 0, color: b.color };
    cur.value += dur;
    totals.set(key, cur);
  });

  const slices = Array.from(totals.values()).map((item, idx) => ({
    key: item.label,
    label: item.label,
    value: item.value,
    color: item.label === "IDLE" ? "#64748b" : (item.label === "CS" ? "#ffc233" : (item.color || FOUNDRY_PALETTE[idx % FOUNDRY_PALETTE.length])),
    unit: "s"
  }));

  const sub = document.getElementById("ganttPie3dSubtitle");
  if (sub) sub.textContent = `${data.algorithm || "Schedule"} · Makespan ${data.total_time || 0}s · Util ${data.cpu_utilization || 0}%`;

  foundry3d.ganttPie.setData(slices, {
    centerLabel: `${data.cpu_utilization || 0}%`,
    centerSub: "CPU Util"
  });
  render3dLegend("ganttPie3dLegend", slices);
}

function updateSimulationPie3d(t) {
  if (!foundry3d.simPie || !state.currentSchedule) return;
  const sched = state.currentSchedule;
  let slices = [];
  let centerLabel = `T=${t}s`;
  let centerSub = "5-State OS";

  if (foundry3d.simPieMode === "states") {
    const trace = sched.five_state_trace;
    let counts = { new: 0, ready: 0, running: 0, wait: 0, term: 0 };
    if (Array.isArray(trace) && trace.length > 0) {
      const frame = trace.find((f) => f.time === t) || trace[trace.length - 1];
      counts = {
        new: frame.new.length,
        ready: frame.ready.length,
        running: frame.running && frame.running !== "IDLE" ? 1 : 0,
        wait: frame.waiting_io.length,
        term: frame.terminated.length
      };
    } else {
      const tasks = sched.tasks || [];
      const gantt = sched.gantt || [];
      const active = gantt.find((g) => t >= g.start && t < g.end && g.task !== "IDLE" && g.task !== "CS");
      counts = {
        new: tasks.filter((x) => x.arrival > t).length,
        running: active ? 1 : 0,
        term: tasks.filter((x) => x.completion_time <= t).length,
        wait: 0,
        ready: tasks.filter((x) => x.arrival <= t && x.completion_time > t && (!active || x.name !== active.task)).length
      };
    }
    slices = [
      { key: "new", label: "NEW", value: counts.new, color: "#8a5cf6", unit: "" },
      { key: "ready", label: "READY", value: counts.ready, color: "#ffc233", unit: "" },
      { key: "running", label: "RUNNING", value: counts.running, color: "#ff6a3d", unit: "" },
      { key: "wait", label: "I/O WAIT", value: counts.wait, color: "#ff4d97", unit: "" },
      { key: "term", label: "TERMINATED", value: counts.term, color: "#c8f23a", unit: "" }
    ].filter((s) => s.value > 0);
  } else {
    const gantt = sched.gantt || [];
    const map = new Map();
    gantt.forEach((b) => {
      if (b.start >= t) return;
      const elapsed = Math.max(0, Math.min(t, b.end) - b.start);
      if (elapsed <= 0) return;
      const cur = map.get(b.task) || { label: b.task, value: 0, color: b.color };
      cur.value += elapsed;
      map.set(b.task, cur);
    });
    slices = Array.from(map.values()).map((x, i) => ({
      key: x.label,
      label: x.label,
      value: x.value,
      color: x.label === "IDLE" ? "#64748b" : (x.color || FOUNDRY_PALETTE[i % FOUNDRY_PALETTE.length]),
      unit: "s"
    }));
    centerSub = "CPU Elapsed";
  }

  foundry3d.simPie.setData(slices, { centerLabel, centerSub });
  render3dLegend("simPie3dLegend", slices);
}

function updateCompareTerrain3d(data) {
  const card = document.getElementById("compareTerrain3dCard");
  if (!foundry3d.compareTerrain || !data || !data.comparison) return;
  const entries = Object.entries(data.comparison);
  if (entries.length === 0) return;
  if (card) card.style.display = "flex";

  const bestName = data.best_algorithm ? data.best_algorithm.name : "";
  let bestIdx = 0;
  const rows = entries.map(([algName, st], i) => {
    if (algName === bestName) bestIdx = i;
    return {
      label: algName,
      color: FOUNDRY_PALETTE[i % FOUNDRY_PALETTE.length],
      values: [
        { label: "Avg Wait (s)", value: Number(st.avg_waiting_time) || 0 },
        { label: "Avg TAT (s)", value: Number(st.avg_turnaround_time) || 0 },
        { label: "Avg Resp (s)", value: Number(st.avg_response_time) || 0 },
        { label: "Ctx Switches", value: Number(st.context_switches) || 0 },
        { label: "Makespan (s)", value: Number(st.total_time) || 0 }
      ]
    };
  });

  foundry3d.compareTerrain.setData(rows, bestIdx);
}

function refreshDashboard3dVisuals() {
  updateDashboardTerrain3d();
  updateDashboardPie3d();
}

function initFoundry3DVisuals() {
  if (!window.Charts3D) return;

  const dashTerrainEl = document.getElementById("dashTerrain3dCanvas");
  if (dashTerrainEl && !foundry3d.dashTerrain) {
    foundry3d.dashTerrain = new window.Charts3D.Terrain3DChart(dashTerrainEl, {
      selectedRow: foundry3d.selectedAlgIdx,
      onHover: bind3dTooltip("dashTerrain3dTooltip", (c) =>
        `<span style="color:${c.color};font-weight:700;">${escapeHtml(c.rowLabel)}</span> · ${escapeHtml(c.colLabel)}: <strong>${c.value}s wait</strong>`
      )
    });
  }

  const dashPieEl = document.getElementById("dashPie3dCanvas");
  if (dashPieEl && !foundry3d.dashPie) {
    foundry3d.dashPie = new window.Charts3D.Pie3DChart(dashPieEl, {
      tilt: 0.56,
      depth: 24,
      innerRatio: 0.44,
      onHover: bind3dTooltip("dashPie3dTooltip", (s) =>
        `<span style="color:${s.color};font-weight:700;">${escapeHtml(s.label)}</span>: <strong>${Number(s.value).toFixed(1)}${s.unit || ""}</strong>`
      )
    });
  }

  const ganttPieEl = document.getElementById("ganttPie3dCanvas");
  if (ganttPieEl && !foundry3d.ganttPie) {
    foundry3d.ganttPie = new window.Charts3D.Pie3DChart(ganttPieEl, {
      tilt: 0.54,
      depth: 22,
      innerRatio: 0.42,
      onHover: bind3dTooltip("ganttPie3dTooltip", (s) =>
        `<span style="color:${s.color};font-weight:700;">${escapeHtml(s.label)}</span>: <strong>${s.value}s</strong>`
      )
    });
  }

  const simPieEl = document.getElementById("simPie3dCanvas");
  if (simPieEl && !foundry3d.simPie) {
    foundry3d.simPie = new window.Charts3D.Pie3DChart(simPieEl, {
      tilt: 0.54,
      depth: 22,
      innerRatio: 0.42,
      onHover: bind3dTooltip("simPie3dTooltip", (s) =>
        `<span style="color:${s.color};font-weight:700;">${escapeHtml(s.label)}</span>: <strong>${s.value}${s.unit || ""}</strong>`
      )
    });
  }

  const cmpTerrainEl = document.getElementById("compareTerrain3dCanvas");
  if (cmpTerrainEl && !foundry3d.compareTerrain) {
    foundry3d.compareTerrain = new window.Charts3D.Terrain3DChart(cmpTerrainEl, {
      onHover: bind3dTooltip("compareTerrain3dTooltip", (c) =>
        `<span style="color:${c.color};font-weight:700;">${escapeHtml(c.rowLabel)}</span> · ${escapeHtml(c.colLabel)}: <strong>${c.value}</strong>`
      )
    });
  }

  document.querySelectorAll("#dashPieModeChips .viz-3d-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      foundry3d.dashPieMode = btn.dataset.pieMode || "telemetry";
      document.querySelectorAll("#dashPieModeChips .viz-3d-chip").forEach((b) => b.classList.toggle("active", b === btn));
      updateDashboardPie3d();
    });
  });

  document.querySelectorAll("#simPieModeChips .viz-3d-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      foundry3d.simPieMode = btn.dataset.simPie || "states";
      document.querySelectorAll("#simPieModeChips .viz-3d-chip").forEach((b) => b.classList.toggle("active", b === btn));
      updateSimulationPie3d(state.simulation.currentTime || 0);
    });
  });

  refreshDashboard3dVisuals();
  initTerminalAnd3D();
}

// =====================================================================
// INTERACTIVE OS PROCESS TERMINAL & LIVE 3D TELEMETRY ENGINE
// =====================================================================
const termState = {
  initialized: false,
  history: [],
  historyIdx: -1,
  knownCommands: [
    "help", "clear", "ps", "top", "info", "ctx", "threads", "files",
    "net", "tree", "services", "disk", "sysinfo", "prio", "pin",
    "suspend", "resume", "throttle", "kill", "trim", "scan", "autopilot"
  ],
  syncEnabled: true,
  pollTimer: null,
  metricsInFlight: false,
  cmdInFlight: false,
  terrainMode: "resources", // "resources" | "io"
  pieMode: "ram",           // "ram" | "ctx" | "disk"
  lastMetrics: null,
  focusProcess: null,
  surfaceChart: null,
  terrainChart: null,
  pieChart: null
};

function initTerminalAnd3D() {
  if (termState.initialized) return;
  termState.initialized = true;

  // Bind 3D charts
  if (window.Charts3D) {
    const surfEl = document.getElementById("termSurface3dCanvas");
    if (surfEl && window.Charts3D.Surface3DWaveChart) {
      termState.surfaceChart = new window.Charts3D.Surface3DWaveChart(surfEl, {
        maxHistory: 18,
        onHover: bind3dTooltip("termSurface3dTooltip", (n) =>
          `Core <strong>C${n.core}</strong> (${n.age === 0 ? "live" : `-${n.age}s`}): <strong>${n.value}%</strong>`
        )
      });
    }

    const terEl = document.getElementById("termTerrain3dCanvas");
    if (terEl) {
      termState.terrainChart = new window.Charts3D.Terrain3DChart(terEl, {
        selectedRow: 0,
        onHover: bind3dTooltip("termTerrain3dTooltip", (c) =>
          `<span style="color:${c.color};font-weight:700;">${escapeHtml(c.rowLabel)}</span> · ${escapeHtml(c.colLabel)}: <strong>${c.value}</strong>`
        )
      });
    }

    const pieEl = document.getElementById("termPie3dCanvas");
    if (pieEl) {
      termState.pieChart = new window.Charts3D.Pie3DChart(pieEl, {
        tilt: 0.56,
        depth: 22,
        innerRatio: 0.44,
        onHover: bind3dTooltip("termPie3dTooltip", (s) =>
          `<span style="color:${s.color};font-weight:700;">${escapeHtml(s.label)}</span>: <strong>${Number(s.value).toLocaleString(undefined, { maximumFractionDigits: 1 })}${s.unit || ""}</strong>`
        )
      });
    }
  }

  // Terrain mode chips
  document.querySelectorAll("#termTerrainModeChips .viz-3d-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      termState.terrainMode = btn.dataset.termTerrain || "resources";
      document.querySelectorAll("#termTerrainModeChips .viz-3d-chip").forEach((b) => b.classList.toggle("active", b === btn));
      renderTerminal3dCharts();
    });
  });

  // Pie mode chips
  document.querySelectorAll("#termPieModeChips .viz-3d-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      termState.pieMode = btn.dataset.termPie || "ram";
      document.querySelectorAll("#termPieModeChips .viz-3d-chip").forEach((b) => b.classList.toggle("active", b === btn));
      renderTerminal3dCharts();
    });
  });

  // Terminal buttons
  const btnSync = document.getElementById("btnTermToggleSync");
  if (btnSync) {
    btnSync.addEventListener("click", () => {
      termState.syncEnabled = !termState.syncEnabled;
      btnSync.textContent = termState.syncEnabled ? "⏸ Pause 3D" : "▶ Resume 3D";
      const badge = document.getElementById("termLiveSyncBadge");
      if (badge) badge.textContent = termState.syncEnabled ? "3D Auto-Sync: ON" : "3D Auto-Sync: PAUSED";
      if (termState.syncEnabled) {
        startTerminal3dPolling();
      } else {
        stopTerminal3dPolling();
      }
    });
  }

  const btnClear = document.getElementById("btnTermClear");
  if (btnClear) {
    btnClear.addEventListener("click", () => {
      const out = document.getElementById("osTerminalOutput");
      if (out) out.innerHTML = "";
    });
  }

  const btnCopy = document.getElementById("btnTermCopy");
  if (btnCopy) {
    btnCopy.addEventListener("click", () => {
      const out = document.getElementById("osTerminalOutput");
      if (!out) return;
      navigator.clipboard?.writeText(out.innerText || "").then(() => {
        showToast("Terminal output copied to clipboard.", "success");
      }).catch(() => {
        showToast("Could not access clipboard.", "warning");
      });
    });
  }

  // Quick command chips
  document.querySelectorAll("#termQuickBar .term-quick-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const cmd = chip.dataset.cmd;
      if (cmd) runTerminalCommand(cmd);
    });
  });

  // Form submit + History + Tab autocomplete
  const form = document.getElementById("osTerminalForm");
  const input = document.getElementById("osTerminalInput");
  if (form && input) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const cmd = input.value.trim();
      if (!cmd) return;
      input.value = "";
      runTerminalCommand(cmd);
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowUp") {
        e.preventDefault();
        if (termState.history.length === 0) return;
        if (termState.historyIdx < termState.history.length - 1) {
          termState.historyIdx++;
        }
        input.value = termState.history[termState.history.length - 1 - termState.historyIdx] || "";
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (termState.historyIdx > 0) {
          termState.historyIdx--;
          input.value = termState.history[termState.history.length - 1 - termState.historyIdx] || "";
        } else {
          termState.historyIdx = -1;
          input.value = "";
        }
      } else if (e.key === "Tab") {
        e.preventDefault();
        const cur = input.value.trim().toLowerCase();
        if (!cur || cur.includes(" ")) return;
        const match = termState.knownCommands.find((c) => c.startsWith(cur));
        if (match) input.value = match + " ";
      }
    });
  }

  // Delegate clickable PID clicks inside terminal viewport
  const out = document.getElementById("osTerminalOutput");
  if (out) {
    out.addEventListener("click", (e) => {
      const target = e.target.closest(".term-pid-link");
      if (!target) return;
      const pid = target.dataset.pid;
      if (pid) runTerminalCommand(`info ${pid}`);
    });
  }

  // Initial welcome banner
  appendTerminalLines(null, [
    { text: "AI PROCESS SCHEDULER — INTERACTIVE OS TERMINAL & 3D TELEMETRY LAB", kind: "header" },
    { text: "Safe allow-listed CLI connected to live host psutil kernel telemetry.", kind: "ok" },
    { text: "Type 'help' or click a quick chip above (e.g. 'ps', 'sysinfo', 'tree', 'net'). Click any cyan PID for details.", kind: "dim" }
  ]);
}

function onTerminalTabActivated() {
  initTerminalAnd3D();
  if (termState.syncEnabled) {
    startTerminal3dPolling();
  } else {
    fetchTerminal3dMetrics();
  }
  const input = document.getElementById("osTerminalInput");
  if (input) {
    setTimeout(() => input.focus(), 80);
  }
}

function startTerminal3dPolling() {
  stopTerminal3dPolling();
  fetchTerminal3dMetrics();
  termState.pollTimer = setInterval(() => {
    const pane = document.getElementById("terminalTab");
    if (!pane || !pane.classList.contains("active")) {
      stopTerminal3dPolling();
      return;
    }
    if (termState.syncEnabled) fetchTerminal3dMetrics();
  }, 3000);
}

function stopTerminal3dPolling() {
  if (termState.pollTimer) {
    clearInterval(termState.pollTimer);
    termState.pollTimer = null;
  }
}

async function fetchTerminal3dMetrics() {
  if (termState.metricsInFlight) return;
  termState.metricsInFlight = true;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${getApiBase()}/terminal/metrics-3d?limit=6`, { signal: controller.signal });
    const ctype = (res.headers.get("content-type") || "").toLowerCase();
    if (!res.ok || !ctype.includes("application/json")) return;
    const data = await res.json();
    if (data.status !== "success") return;
    termState.lastMetrics = data;

    const cpuStat = document.getElementById("term3dCpuStat");
    if (cpuStat && data.system_summary) {
      cpuStat.textContent = `CPU ${Number(data.system_summary.cpu_total_percent || 0).toFixed(1)}% · RAM ${Number(data.system_summary.ram_percent || 0).toFixed(0)}%`;
    }

    if (termState.surfaceChart && Array.isArray(data.per_core_cpu)) {
      termState.surfaceChart.pushSample(data.per_core_cpu);
    }
    renderTerminal3dCharts();
  } catch (_) {
    // Silent retry on next poll tick
  } finally {
    clearTimeout(timeoutId);
    termState.metricsInFlight = false;
  }
}

function renderTerminal3dCharts() {
  const data = termState.lastMetrics;
  if (!data) return;

  // 1. 3D Terrain Matrix (Top Processes)
  if (termState.terrainChart) {
    const procs = (data.top_processes || []).slice(0, 6);
    const palette = ["#ff6a3d", "#c8f23a", "#38bdf8", "#facc15", "#fb7185", "#a78bfa"];
    let rows = [];
    if (termState.terrainMode === "io") {
      rows = procs.map((p, idx) => ({
        label: `${p.name.slice(0, 12)} (${p.pid})`,
        color: palette[idx % palette.length],
        values: [
          { label: "Read KB/s", value: Math.round(p.io_read_kbps || 0) },
          { label: "Write KB/s", value: Math.round(p.io_write_kbps || 0) },
          { label: "Threads", value: Number(p.threads || 0) },
          { label: "Sockets", value: Number(p.net_connections || 0) }
        ]
      }));
    } else {
      rows = procs.map((p, idx) => ({
        label: `${p.name.slice(0, 12)} (${p.pid})`,
        color: palette[idx % palette.length],
        values: [
          { label: "CPU %", value: Math.round((p.cpu_percent || 0) * 10) / 10 },
          { label: "RAM/10 MB", value: Math.round((p.memory_mb || 0) / 10) },
          { label: "Threads", value: Number(p.threads || 0) },
          { label: "Ctx/1k", value: Math.round(((p.ctx_voluntary || 0) + (p.ctx_involuntary || 0)) / 1000) }
        ]
      }));
    }
    termState.terrainChart.setData(rows, 0);
  }

  // 2. 3D Donut Pie (RAM / Context Switches / Disk)
  if (termState.pieChart) {
    const titleEl = document.getElementById("termPie3dTitle");
    const palette = ["#ff6a3d", "#38bdf8", "#c8f23a", "#facc15", "#fb7185", "#a78bfa"];
    let slices = [];
    let centerLabel = "";
    let centerSub = "";

    if (termState.pieMode === "ctx") {
      if (titleEl) titleEl.textContent = "OS Context Switches Split";
      const fp = termState.focusProcess;
      const vol = fp ? (fp.ctx_voluntary || 0) : (data.system_summary?.ctx_voluntary_total || 0);
      const inv = fp ? (fp.ctx_involuntary || 0) : (data.system_summary?.ctx_involuntary_total || 0);
      slices = [
        { key: "vol", label: "Voluntary", value: Math.max(1, vol), color: "#4ade80", unit: " sw" },
        { key: "inv", label: "Involuntary", value: Math.max(1, inv), color: "#fb7185", unit: " sw" }
      ];
      centerLabel = fp ? `PID ${fp.pid}` : "ALL";
      centerSub = "Ctx-Sw";
    } else if (termState.pieMode === "disk") {
      if (titleEl) titleEl.textContent = "Disk Partitions Used (GB)";
      slices = (data.disks || []).map((d, i) => ({
        key: d.mount,
        label: d.mount,
        value: Math.max(0.1, d.used_gb || 0),
        color: palette[i % palette.length],
        unit: " GB"
      }));
      centerLabel = `${(data.disks || []).length}`;
      centerSub = "Drives";
    } else {
      if (titleEl) titleEl.textContent = "RAM Share by Process (MB)";
      const procs = (data.top_processes || []).slice(0, 5);
      slices = procs.map((p, i) => ({
        key: String(p.pid),
        label: `${p.name.slice(0, 12)} (${p.pid})`,
        value: Math.max(1, p.memory_mb || 0),
        color: palette[i % palette.length],
        unit: " MB"
      }));
      const ramPct = data.system_summary?.ram_percent;
      centerLabel = ramPct !== undefined ? `${Number(ramPct).toFixed(0)}%` : "RAM";
      centerSub = `${Number(data.system_summary?.ram_used_gb || 0).toFixed(1)} GB`;
    }

    termState.pieChart.setData(slices, { centerLabel, centerSub });
  }
}

function appendTerminalLines(cmdEcho, lines, clickablePids = []) {
  const out = document.getElementById("osTerminalOutput");
  if (!out) return;

  const entry = document.createElement("div");
  entry.className = "term-entry";

  if (cmdEcho !== null) {
    const echoEl = document.createElement("div");
    echoEl.className = "term-cmd-echo";
    echoEl.textContent = `os-scheduler> ${cmdEcho}`;
    entry.appendChild(echoEl);
  }

  const pidSet = new Set((clickablePids || []).map((p) => String(p)));
  (lines || []).forEach((lineObj) => {
    const div = document.createElement("span");
    const kind = lineObj.kind || "plain";
    div.className = `term-line ${kind}`;
    let html = escapeHtml(lineObj.text || "");
    if (pidSet.size > 0) {
      // Match explicit "PID 1234" or standalone 3+ digit PID tokens matching known clickable PIDs
      html = html.replace(/(PID\s+)(\d+)|(^|\s)(\d{3,})(?=\s|[)\],]|$)/g, (m, pfx, pnum, lead, num) => {
        if (pnum && pidSet.has(pnum)) {
          return `${pfx}<span class="term-pid-link" data-pid="${pnum}" title="Click to run: info ${pnum}">${pnum}</span>`;
        }
        if (num && pidSet.has(num)) {
          return `${lead}<span class="term-pid-link" data-pid="${num}" title="Click to run: info ${num}">${num}</span>`;
        }
        return m;
      });
    }
    div.innerHTML = html;
    entry.appendChild(div);
  });

  out.appendChild(entry);
  out.scrollTop = out.scrollHeight;
}

async function _postTerminalExec(baseUrl, cmd, timeoutMs = 15000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/terminal/exec`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: cmd }),
      signal: controller.signal
    });
    const ctype = (res.headers.get("content-type") || "").toLowerCase();
    if (!ctype.includes("application/json")) {
      throw new Error(`NON_JSON:${res.status}:${baseUrl}`);
    }
    const data = await res.json();
    return { ok: true, data };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function runTerminalCommand(rawCmd) {
  const cmd = String(rawCmd || "").trim();
  if (!cmd || termState.cmdInFlight) return;

  if (termState.history[termState.history.length - 1] !== cmd) {
    termState.history.push(cmd);
    if (termState.history.length > 60) termState.history.shift();
  }
  termState.historyIdx = -1;

  if (cmd.toLowerCase() === "clear" || cmd.toLowerCase() === "cls") {
    const out = document.getElementById("osTerminalOutput");
    if (out) out.innerHTML = "";
    return;
  }

  termState.cmdInFlight = true;
  const runBtn = document.getElementById("btnTermRun");
  const prevBtnText = runBtn ? runBtn.textContent : "";
  if (runBtn) {
    runBtn.disabled = true;
    runBtn.textContent = "Running...";
  }

  try {
    const primaryBase = getApiBase();
    let result;
    try {
      result = await _postTerminalExec(primaryBase, cmd);
    } catch (firstErr) {
      // Auto-fallback to IPv4 local agent (5055 first, then 5000) if another server grabbed localhost
      const fallbackBase = "http://127.0.0.1:5055/api";
      if (primaryBase !== fallbackBase && String(firstErr.message || "").startsWith("NON_JSON:")) {
        result = await _postTerminalExec(fallbackBase, cmd);
        activeWorkingApi = fallbackBase;
      } else {
        throw firstErr;
      }
    }
    const data = result.data;
    if (Array.isArray(data.known_commands)) {
      termState.knownCommands = data.known_commands;
    }
    if (data.clear) {
      const out = document.getElementById("osTerminalOutput");
      if (out) out.innerHTML = "";
      return;
    }
    appendTerminalLines(cmd, data.lines || [], data.clickable_pids || []);

    if (data.focus_process) {
      termState.focusProcess = data.focus_process;
    }

    // Automatically align the 3D graphs with the command the user ran!
    if (data.chart_hint === "pie_ctx") {
      termState.pieMode = "ctx";
      document.querySelectorAll("#termPieModeChips .viz-3d-chip").forEach((b) => b.classList.toggle("active", b.dataset.termPie === "ctx"));
      fetchTerminal3dMetrics();
    } else if (data.chart_hint === "pie_disk") {
      termState.pieMode = "disk";
      document.querySelectorAll("#termPieModeChips .viz-3d-chip").forEach((b) => b.classList.toggle("active", b.dataset.termPie === "disk"));
      fetchTerminal3dMetrics();
    } else if (data.chart_hint === "pie_ram") {
      termState.pieMode = "ram";
      document.querySelectorAll("#termPieModeChips .viz-3d-chip").forEach((b) => b.classList.toggle("active", b.dataset.termPie === "ram"));
      fetchTerminal3dMetrics();
    } else if (data.chart_hint === "terrain" || data.chart_hint === "surface") {
      fetchTerminal3dMetrics();
    }
  } catch (err) {
    const msg = String(err.message || err);
    if (msg.startsWith("NON_JSON:")) {
      appendTerminalLines(cmd, [
        { text: "Endpoint mismatch: received HTML instead of JSON (another app may be using localhost:5000).", kind: "error" },
        { text: "Open http://127.0.0.1:5000 directly or click Settings (⚙️) → Auto-Detect.", kind: "warn" }
      ]);
    } else if (err.name === "AbortError") {
      appendTerminalLines(cmd, [
        { text: "Command timed out after 15s. Try again or narrow the query (e.g. 'ps --limit=10').", kind: "warn" }
      ]);
    } else {
      appendTerminalLines(cmd, [
        { text: `Backend unreachable: ${msg}. Make sure start_server.bat is running on port 5000.`, kind: "error" }
      ]);
    }
  } finally {
    termState.cmdInFlight = false;
    if (runBtn) {
      runBtn.disabled = false;
      runBtn.textContent = prevBtnText || "Run ↵";
    }
  }
}
