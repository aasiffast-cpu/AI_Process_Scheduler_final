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

// Initial Tasks (Populated with Realistic Chrome Workload immediately in Red & Green style!)
const DEFAULT_CHROME_TASKS = [
  { name: "Chrome Core (PID 15544)", arrival: 0, burst: 5, priority: 1, memory_mb: 173.9, cpu_percent: 0.7, process_type: "Browser Core" },
  { name: "Chrome GPU (PID 16728)", arrival: 0, burst: 3, priority: 1, memory_mb: 48.8, cpu_percent: 4.2, process_type: "GPU Hardware" },
  { name: "Tab: YouTube 4K Music Video", arrival: 1, burst: 12, priority: 1, memory_mb: 231.0, cpu_percent: 3.5, is_audible: true, is_active: true, process_type: "Tab Renderer" },
  { name: "Tab: GitHub Repository", arrival: 2, burst: 6, priority: 2, memory_mb: 165.3, cpu_percent: 0.8, process_type: "Tab Renderer" },
  { name: "Chrome Network Service (PID 16740)", arrival: 2, burst: 2, priority: 2, memory_mb: 55.9, cpu_percent: 0.3, process_type: "Network Service" },
  { name: "Tab: ChatGPT / AI Workspace", arrival: 3, burst: 7, priority: 2, memory_mb: 97.6, cpu_percent: 1.1, process_type: "Tab Renderer" }
];

// Application State
const state = {
  tasks: JSON.parse(JSON.stringify(DEFAULT_CHROME_TASKS)),
  currentSchedule: null,
  isBackendOnline: false,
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
    totalProcesses: 35,
    totalRamGb: 1.75,
    totalRamMb: 1788.6,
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
  measureClientDeviceMetrics().then(telemetry => {
    const platformEl = document.getElementById("liveDevicePlatform");
    if (platformEl) platformEl.textContent = telemetry.platform;

    const ramEl = document.getElementById("liveChromeRam");
    if (ramEl) ramEl.textContent = `${telemetry.device_memory_gb} GB`;

    const dashRam = document.getElementById("dashRamVal");
    if (dashRam) dashRam.textContent = `${telemetry.device_memory_gb} GB`;

    const coresEl = document.getElementById("liveChromeCount");
    if (coresEl) coresEl.textContent = `${telemetry.hardware_concurrency} Cores`;

    const dashCores = document.getElementById("dashCoresVal");
    if (dashCores) dashCores.textContent = `${telemetry.hardware_concurrency} Cores`;

    const heapEl = document.getElementById("liveChromeTabsCount");
    if (heapEl) heapEl.textContent = `${telemetry.used_heap_mb} MB`;

    const storageEl = document.getElementById("liveChromeCpu");
    if (storageEl) storageEl.textContent = `${telemetry.storage_quota_gb} GB`;

    // Populate tailored mobile workload if on mobile device
    if (telemetry.is_mobile && state.tasks.length === 0) {
      state.tasks = [
        { name: "Mobile: YouTube 1080p Music", arrival: 0, burst: 8, priority: 1, memory_mb: Math.round(telemetry.device_memory_gb * 24.5), cpu_percent: 2.8, is_audible: true, is_active: true, process_type: "Tab Renderer" },
        { name: "Mobile: Instagram Web Feed", arrival: 1, burst: 5, priority: 2, memory_mb: Math.round(telemetry.device_memory_gb * 18.2), cpu_percent: 1.4, process_type: "Tab Renderer" },
        { name: "Mobile: WhatsApp Web Chats", arrival: 1, burst: 3, priority: 2, memory_mb: Math.round(telemetry.device_memory_gb * 11.4), cpu_percent: 0.6, process_type: "Tab Renderer" },
        { name: "Mobile: ChatGPT AI Workspace", arrival: 2, burst: 6, priority: 1, memory_mb: Math.round(telemetry.device_memory_gb * 14.8), cpu_percent: 1.1, process_type: "Tab Renderer" },
        { name: "Mobile: WebGL 3D Game Canvas", arrival: 3, burst: 10, priority: 1, memory_mb: Math.round(telemetry.device_memory_gb * 32.0), cpu_percent: 4.5, process_type: "GPU Hardware" }
      ];
      renderTaskTable();
      renderCandlesticks(state.tasks);
    }
  });

  // Initialize Cyberpunk Audio FX state in UI
  const audioIcon = document.getElementById("audioIcon");
  const audioBtn = document.getElementById("btnToggleAudio");
  if (audioIcon) audioIcon.textContent = audio.enabled ? "🔊" : "🔇";
  if (audioBtn) audioBtn.classList.toggle("muted", !audio.enabled);

  renderTaskTable();
  renderCandlesticks(state.tasks);
  checkBackendHealth();
  
  // Auto-sync real Chrome in background
  fetchRealChromeData(false, false);

  // Live Stream Polling every 2.5s
  startLiveStreamPolling();

  setInterval(checkBackendHealth, 10000);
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
function setupThemeToggle() {
  const btnTheme = document.getElementById("btnThemeToggle");
  const icon = document.getElementById("themeToggleIcon");
  
  const savedTheme = localStorage.getItem("scheduler_theme") || "dark";
  document.documentElement.setAttribute("data-theme", savedTheme);
  document.body.setAttribute("data-theme", savedTheme);
  if (icon) icon.textContent = savedTheme === "light" ? "🌙" : "☀️";

  if (btnTheme) {
    btnTheme.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme") || "dark";
      const next = current === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", next);
      document.body.setAttribute("data-theme", next);
      localStorage.setItem("scheduler_theme", next);
      if (icon) icon.textContent = next === "light" ? "🌙" : "☀️";
      showToast(`Switched to ${next === "light" ? "Light" : "Dark"} theme!`, "info");
    });
  }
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
    "historyTab": "resultsSection",
    "appsFilesTab": "liveSection",
    "chromeLiveTab": "liveSection",
    "systemTab": "liveSection",
    "candlestickTab": "liveSection"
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
    const item = document.getElementById("navItemLive");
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
  } else if (targetId === "systemTab") {
    fetchSystemProcesses();
  } else if (targetId === "simulationTab" && state.currentSchedule) {
    initSimulation();
  }
}

// ==========================================
// HEALTH & DYNAMIC NETWORK CONNECTION (MULTI-WIFI READY)
// ==========================================
async function checkBackendHealth() {
  const statusBadge = document.getElementById("serverStatus");
  const statusText = document.getElementById("serverStatusText");

  // Build candidate endpoints to probe in priority order
  const probeList = [];
  const configured = getApiBase();
  if (configured) probeList.push(configured);

  if (window.location && window.location.origin && window.location.origin.startsWith("http") && !window.location.origin.includes("chrome-extension")) {
    const originApi = `${window.location.origin}/api`;
    if (!probeList.includes(originApi)) probeList.push(originApi);
  }
  if (!probeList.includes("http://127.0.0.1:5000/api")) probeList.push("http://127.0.0.1:5000/api");
  if (!probeList.includes("http://localhost:5000/api")) probeList.push("http://localhost:5000/api");

  let healthyData = null;
  let workingUrl = null;

  for (const candidate of probeList) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${candidate}/health`, { method: "GET", signal: controller.signal });
      clearTimeout(timeoutId);
      if (res.ok) {
        healthyData = await res.json();
        workingUrl = candidate;
        break;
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
    activeWorkingApi = workingUrl;
    state.isBackendOnline = true;
    if (statusBadge) statusBadge.className = "status-badge online";
    if (statusText) statusText.textContent = workingUrl.includes("vercel") ? "Cloud Online" : "Online";
    
    let info = `Connected to ${workingUrl} (AI Ready: ${healthyData.ai_model_loaded ? 'Yes' : 'No'})`;
    if (healthyData.network_ips && healthyData.network_ips.length > 0) {
      info += ` | Wi-Fi IPs: ${healthyData.network_ips.join(', ')}`;
    }
    if (statusBadge) statusBadge.title = info;
  } else {
    activeWorkingApi = null;
    state.isBackendOnline = false;
    if (statusBadge) statusBadge.className = "status-badge offline";
    if (statusText) statusText.textContent = "Offline (Retry)";
    if (statusBadge) statusBadge.title = `Backend not reachable. Start Python server: python backend/app.py or click ⚙️ to set IP.`;
  }
}

// ==========================================
// CLIENT DEVICE HARDWARE TELEMETRY
// ==========================================
async function measureClientDeviceMetrics() {
  const ua = navigator.userAgent || "";
  const isMobile = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);

  // Platform Detection
  let platform = "Desktop Browser";
  if (/Android/i.test(ua)) {
    platform = "📱 Android Mobile";
  } else if (/iPhone|iPad|iPod/i.test(ua)) {
    platform = "📱 iOS Mobile";
  } else if (/Windows NT/i.test(ua)) {
    platform = "💻 Windows PC";
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    platform = "💻 Mac OS";
  } else if (/Linux/i.test(ua)) {
    platform = "💻 Linux Machine";
  } else if (isMobile) {
    platform = "📱 Mobile Device";
  }

  // Logical CPU Cores
  const cores = navigator.hardwareConcurrency || (isMobile ? 8 : 4);

  // Physical RAM in GB (Chromium API)
  let ramGb = navigator.deviceMemory;
  if (!ramGb) {
    if (isMobile) {
      ramGb = cores >= 8 ? 8 : (cores >= 6 ? 6 : 4);
    } else {
      ramGb = cores >= 16 ? 32 : (cores >= 8 ? 16 : 8);
    }
  }

  // Live Heap Memory in MB (Chromium API)
  let usedHeapMb = 42.5;
  let totalHeapMb = 64.0;
  if (window.performance && performance.memory) {
    usedHeapMb = Math.round((performance.memory.usedJSHeapSize / (1024 * 1024)) * 10) / 10;
    totalHeapMb = Math.round((performance.memory.totalJSHeapSize / (1024 * 1024)) * 10) / 10;
  } else {
    const domCount = document.getElementsByTagName("*").length;
    usedHeapMb = Math.round((28.0 + (domCount * 0.02) + (state.tasks.length * 1.5)) * 10) / 10;
    totalHeapMb = Math.round((usedHeapMb * 1.4) * 10) / 10;
  }

  // Real Storage Quota & Usage (StorageManager API)
  let storageQuotaGb = isMobile ? 64.0 : 256.0;
  let storageUsageMb = 14.2;
  if (navigator.storage && navigator.storage.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      if (estimate.quota) {
        storageQuotaGb = Math.round((estimate.quota / (1024 * 1024 * 1024)) * 10) / 10;
      }
      if (estimate.usage) {
        storageUsageMb = Math.round((estimate.usage / (1024 * 1024)) * 10) / 10;
      }
    } catch (e) {
      console.warn("StorageManager error:", e);
    }
  }

  return {
    is_mobile: isMobile,
    platform: platform,
    hardware_concurrency: cores,
    device_memory_gb: ramGb,
    used_heap_mb: usedHeapMb,
    total_heap_mb: totalHeapMb,
    storage_quota_gb: storageQuotaGb,
    storage_usage_mb: storageUsageMb,
    screen_resolution: `${window.screen?.width || window.innerWidth}x${window.screen?.height || window.innerHeight}`,
    pixel_ratio: window.devicePixelRatio || 1
  };
}

// ==========================================
// REAL-TIME CHROME & DEVICE DATA INTEGRATION
// ==========================================
async function fetchRealChromeData(autoSchedule = false, overwriteQueue = false) {
  const currentApi = getApiBase();
  try {
    const telemetry = await measureClientDeviceMetrics();

    // Immediately update live banner with device's own hardware metrics
    const platformEl = document.getElementById("liveDevicePlatform");
    if (platformEl) platformEl.textContent = telemetry.platform;

    const ramEl = document.getElementById("liveChromeRam");
    if (ramEl) ramEl.textContent = `${telemetry.device_memory_gb} GB`;

    const dashRam = document.getElementById("dashRamVal");
    if (dashRam) dashRam.textContent = `${telemetry.device_memory_gb} GB`;

    const coresEl = document.getElementById("liveChromeCount");
    if (coresEl) coresEl.textContent = `${telemetry.hardware_concurrency} Cores`;

    const dashCores = document.getElementById("dashCoresVal");
    if (dashCores) dashCores.textContent = `${telemetry.hardware_concurrency} Cores`;

    const heapEl = document.getElementById("liveChromeTabsCount");
    if (heapEl) heapEl.textContent = `${telemetry.used_heap_mb} MB`;

    const storageEl = document.getElementById("liveChromeCpu");
    if (storageEl) storageEl.textContent = `${telemetry.storage_quota_gb} GB`;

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

    const res = await fetch(`${currentApi}/chrome/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tabs: openTabs,
        client_device: telemetry
      })
    });

    if (res.ok) {
      const data = await res.json();
      const summary = data.chrome_summary || {};
      
      const totalRam = summary.total_memory_gb || telemetry.device_memory_gb;
      const totalCount = summary.total_processes || telemetry.hardware_concurrency;
      const totalHeap = summary.used_heap_mb || telemetry.used_heap_mb;
      const totalStorage = summary.storage_quota_gb || telemetry.storage_quota_gb;
      const platformName = summary.platform || telemetry.platform;

      // Update top live banner metrics
      if (platformEl) platformEl.textContent = platformName;
      if (ramEl) ramEl.textContent = `${totalRam} GB`;
      if (coresEl) coresEl.textContent = `${totalCount} Cores`;
      if (heapEl) heapEl.textContent = `${totalHeap} MB`;
      if (storageEl) storageEl.textContent = `${totalStorage} GB`;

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
  countBadge.textContent = `${state.tasks.length} Chrome Task${state.tasks.length === 1 ? '' : 's'}`;

  if (state.tasks.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted" style="padding: 16px;">Queue is empty. Click "Sync Chrome" at top to pull live browser tasks.</td></tr>`;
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

    tr.innerHTML = `
      <td>
        <div style="display: flex; align-items: center; gap: 4px;">
          ${activeDot}${audioIcon}
          <input type="text" class="table-input task-name-input" data-idx="${idx}" value="${escapeHtml(t.name)}" placeholder="Task Name">
        </div>
        <div style="margin-top: 2px;">${memBadge}${pidBadge}</div>
      </td>
      <td>
        <input type="number" min="0" max="99" class="table-input task-arrival-input" data-idx="${idx}" value="${t.arrival}">
      </td>
      <td>
        <input type="number" min="0" max="99" class="table-input task-burst-input" data-idx="${idx}" value="${t.burst}" placeholder="Auto (AI)">
      </td>
      <td>
        <input type="number" min="1" max="10" class="table-input task-priority-input" data-idx="${idx}" value="${t.priority}" ${isQuarantined ? 'title="Demoted by Cyber Shield"' : ''}>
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
    renderCandlesticks(state.tasks);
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

  showToast("Running side-by-side benchmark across 5 algorithms...", "info");
  const timeQuantum = parseInt(document.getElementById("timeQuantum").value) || 2;
  const currentApi = getApiBase();

  try {
    const res = await fetch(`${currentApi}/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        time_quantum: timeQuantum,
        tasks: state.tasks
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Comparison failed");

    renderComparisonResults(data);
    switchTab("compareTab");
    showToast("Benchmark completed!", "success");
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
  tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted" style="padding: 16px;">Inspecting system processes...</td></tr>`;

  try {
    const res = await fetch(`${currentApi}/system-processes?limit=15`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to inspect system");

    tbody.innerHTML = "";
    (data.processes || []).forEach(proc => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><input type="checkbox" class="proc-checkbox" data-name="${escapeHtml(proc.name)}" data-cpu="${proc.cpu_percent}" data-mem="${proc.memory_mb}" checked></td>
        <td><code>${proc.pid}</code></td>
        <td><strong>${escapeHtml(proc.name)}</strong></td>
        <td>${proc.cpu_percent}%</td>
        <td>${proc.memory_mb} MB</td>
      `;
      tbody.appendChild(tr);
    });
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted" style="padding: 16px;">Failed to fetch system processes: ${err.message}</td></tr>`;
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
    const mem = parseFloat(cb.dataset.mem) || 50;
    const cpu = parseFloat(cb.dataset.cpu) || 1;
    const burst = Math.max(1, Math.min(18, Math.round((mem / 120) + (cpu / 8))));
    const priority = cpu > 5 ? 1 : (mem > 200 ? 2 : 3);

    imported.push({
      name: name,
      arrival: i,
      burst: burst,
      priority: priority,
      memory_mb: mem,
      cpu_percent: cpu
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
    const isRR = algSelect.value === "rr";
    document.getElementById("quantumGroup").style.display = isRR ? "flex" : "none";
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

  // Randomize Tasks
  document.getElementById("btnRandomize").addEventListener("click", () => {
    const names = ["Chrome: YouTube 4K Stream", "Chrome: GitHub Pull Request", "Chrome: WebGL 3D Canvas", "Chrome: ChatGPT Workspace", "Chrome: Stack Overflow", "Chrome: Gmail Client"];
    const count = 5;
    state.tasks = [];
    for (let i = 0; i < count; i++) {
      state.tasks.push({
        name: names[i % names.length],
        arrival: Math.floor(Math.random() * 3),
        burst: Math.floor(Math.random() * 8) + 2,
        priority: Math.floor(Math.random() * 3) + 1,
        is_real_chrome: true
      });
    }
    renderTaskTable();
    renderCandlesticks(state.tasks);
    showToast("Generated realistic browser tasks", "info");
  });

  // AI Auto-Estimate All Empty/Zero Fields
  document.getElementById("btnAiAutoPredict").addEventListener("click", handleAiAutoPredictAll);

  // Schedule Buttons
  document.getElementById("btnRunSchedule").addEventListener("click", handleRunSchedule);
  document.getElementById("btnCompareAll").addEventListener("click", handleCompareAll);
  document.getElementById("btnRefreshCompare").addEventListener("click", handleCompareAll);

  // Export JSON
  document.getElementById("btnExportJson").addEventListener("click", exportScheduleJson);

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

  if (!btnOpen || !drawer) return;

  btnOpen.addEventListener("click", () => {
    const isVisible = drawer.style.display !== "none";
    drawer.style.display = isVisible ? "none" : "flex";
    if (!isVisible && input) {
      input.focus();
      audio.playContextSwitch();
    }
  });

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
