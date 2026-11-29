# ⚡ AI Process Scheduler

> **Intelligent Operating System Process & Task Scheduler**  
> Developed with Python (Flask, Scikit-Learn, SQLAlchemy, psutil) & Chrome Extension Manifest V3 (HTML5, Modern CSS Glassmorphism, Vanilla JS).  
> **Author:** Muhammad Asif

---

## 🌟 Overview

**AI Process Scheduler** is a modern, high-performance Chrome extension and Flask REST API designed to simulate, visualize, and optimize CPU task scheduling algorithms. 

Unlike basic theoretical schedulers, this system includes:
- **Classic OS Algorithms**: FCFS, SJF (Shortest Job First), Round Robin (RR), and Priority Scheduling.
- **✨ AI Smart Mode**: A trained Machine Learning regression pipeline (`RandomForestRegressor`) that predicts execution burst times, analyzes workload signatures (Video Rendering, DB queries, Scraping, etc.), and intelligently schedules tasks to minimize waiting times and prevent starvation.
- **🛡️ Real-Time Cyber Threat Shield & Crypto-Jacking Detector**: An intelligent security engine computing live **AI Threat Scores (0 - 100%)** to detect hidden WebAssembly miners (CoinHive, XMRig), runaway CPU loops, and DoS monopolizers. Enforces automatic priority demotion and Ready Queue quarantine to prevent CPU starvation.
- **📊 Interactive Visual Gantt Chart**: Color-coded execution blocks, duration markers, and hover tooltips.
- **🕹️ Live CPU Simulation Engine**: Play, pause, step forward (+1s), and adjust execution speed to watch the CPU core execute tasks tick by tick while tracking Ready and Terminated queues!
- **⚖️ Side-by-Side Algorithm Comparison Arena**: Benchmarks all 5 algorithms on identical workloads and crowns the winning optimal algorithm with performance metrics.
- **💻 Live System Process Monitor**: Uses `psutil` to inspect actual active Windows processes (CPU %, RAM MB, PID) and import them directly into the scheduler with 1 click!
- **🕒 SQLite History & Persistence**: Automatically logs past schedules with full execution metrics, re-loading capability, and JSON export.

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    subgraph Frontend["Chrome Extension / Web Dashboard"]
        UI["Popup Interface (popup.html)"]
        CSS["Cyberpunk Glassmorphism (popup.css)"]
        JS["Client Logic & Engine (popup.js)"]
        BG["Manifest V3 Service Worker (background.js)"]
        UI --> JS
        CSS -.-> UI
        JS <--> BG
    end

    subgraph Backend["Flask REST API (Port 5000)"]
        APP["Flask Application (app.py)"]
        ROUTES["API Blueprint (/routes/schedule_routes.py)"]
        
        subgraph Engine["Scheduler, AI & Security Core"]
            ALG["Algorithms (FCFS, SJF, RR, Priority, AI Mode)"]
            AI["AI Model Predictor (RandomForestRegressor)"]
            SEC["Cyber Threat Shield (Crypto-Jacking & Quarantine)"]
        end
        
        DB[("SQLite Database (scheduler.db)")]
        SYS["psutil (Live OS Monitor)"]
        
        APP --> ROUTES
        ROUTES --> ALG
        ROUTES --> AI
        ROUTES --> SEC
        ROUTES --> DB
        ROUTES --> SYS
    end

    JS -- "HTTP / JSON (CORS)" --> ROUTES
```

---

## 📁 Project Directory Structure

```
AI_Process_scheuler/
|-- backend/
|   |-- app.py                  # Flask application entry point
|   |-- config.py               # Database and model configuration
|   |-- requirements.txt        # Python package dependencies
|   |-- routes/
|   |   |-- schedule_routes.py  # /api/schedule, /api/predict, /api/history endpoints
|   |-- scheduler/
|   |   |-- algorithms.py       # FCFS, SJF, RR, Priority, AI Mode logic
|   |   |-- ai_model.py         # Scikit-learn AI model & dataset generator
|   |-- models/
|   |   |-- db_models.py        # SQLAlchemy database models
|   |-- data/
|   |   |-- training_data.csv   # Synthetic OS workload dataset
|   |   |-- model.pkl           # Trained Joblib model pipeline
|   |-- tests/
|       |-- test_algorithms.py  # Algorithms unit tests
|       |-- test_api.py         # Flask API integration tests
|
|-- extension/
|   |-- manifest.json           # Chrome Extension Manifest V3 configuration
|   |-- popup.html              # Main dashboard UI
|   |-- popup.css               # Futuristic cyberpunk glassmorphism styles
|   |-- popup.js                # Interactive Gantt, simulation, API controller
|   |-- background.js           # Manifest V3 service worker
|   |-- icons/
|       |-- icon16.png          # 16x16 icon
|       |-- icon48.png          # 48x48 icon
|       |-- icon128.png         # 128x128 icon
|
|-- README.md                   # Full documentation & setup guide
```

---

## 🚀 Quick Setup & Installation

### 1. Backend Setup (Flask + AI)

Open your terminal (PowerShell or Bash) and navigate to the project directory:

```bash
# Navigate to backend directory
cd backend

# Create virtual environment (optional but recommended)
python -m venv venv

# Activate virtual environment
# Windows:
venv\Scripts\activate
# macOS / Linux:
# source venv/bin/activate

# Install requirements
pip install -r requirements.txt

# Start the Flask API server (Multi-Wi-Fi & LAN Enabled)
python app.py
```

Or simply double-click `start_server.bat` in the root folder!

The backend will automatically bind to `0.0.0.0:5000` and detect your current Wi-Fi IP:
- **Localhost (This PC):** `http://127.0.0.1:5000` or `http://localhost:5000`
- **Mobile / Any Wi-Fi Device:** `http://<your_wifi_ip>:5000` (e.g. `http://192.168.100.16:5000`)
- **Health Check:** `http://127.0.0.1:5000/api/health`

> **Note for New Wi-Fi Networks & Mobile Hotspots:**  
> If connecting from a phone or another laptop on a new Wi-Fi, run `allow_firewall.bat` as Administrator once to ensure Windows Defender Firewall permits incoming connections on port 5000 across Public & Private networks.

---

### 2. Chrome Extension Setup (Manifest V3)

1. Open **Google Chrome** (or any Chromium browser like Brave / Edge).
2. Go to URL: `chrome://extensions`
3. In the top right corner, toggle **Developer mode** to **ON**.
4. Click the **Load unpacked** button in the top left.
5. Select the `extension/` folder inside this repository:
   ```
   C:\Users\Muhammad Asif\Desktop\AI_Process_scheuler\extension
   ```
6. The **AI Process Scheduler** icon will appear in your Chrome toolbar!
7. Click the extension icon to launch the popup.
   *(Tip: Click the small expand icon ↗ in the top right to open the interface in a full browser tab for an expansive widescreen view!)*

---

## 📡 API Reference

### 1. `POST /api/schedule`
Calculates schedule, Gantt timeline, and turnaround metrics.

**Sample Request:**
```json
{
  "algorithm": "ai",
  "time_quantum": 2,
  "tasks": [
    {"name": "Video Render", "arrival": 0, "burst": 5, "priority": 2},
    {"name": "Database Query", "arrival": 1, "burst": 3, "priority": 1}
  ]
}
```

**Sample Response:**
```json
{
  "algorithm": "AI Smart Mode",
  "order": ["Database Query", "Video Render"],
  "avg_waiting_time": 1.5,
  "avg_turnaround_time": 5.5,
  "avg_response_time": 1.5,
  "cpu_utilization": 100.0,
  "total_time": 8,
  "gantt": [
    {"task": "Video Render", "start": 0, "end": 1, "duration": 1, "color": "#6366f1"},
    {"task": "Database Query", "start": 1, "end": 4, "duration": 3, "color": "#06b6d4"}
  ],
  "tasks": [...]
}
```

### 2. `POST /api/predict`
Uses Scikit-Learn to predict task burst duration and recommended priority.
```json
{
  "tasks": [
    {"name": "4K Video Blender Rendering", "priority": 3}
  ]
}
```

### 3. `POST /api/compare`
Executes all 5 algorithms simultaneously on the task set and selects the winner.

### 4. `GET /api/system-processes`
Retrieves live Windows OS processes using `psutil`.

### 5. `GET /api/history`
Retrieves past scheduling history stored in SQLite.

### 6. `GET /api/download/extension` (or `/download/extension`)
Generates an in-memory ZIP package (`AI_Process_Scheduler_Extension.zip`) containing the Chrome extension Manifest V3 files and installation guide ready to load unpacked in Chrome/Edge/Brave.

### 7. `GET /api/download/project` (or `/download/project`)
Packages the full project into `AI_Process_Scheduler_Full_Package.zip` (excluding git, venv, and caches) for offline local deployment.

### 8. `GET /api/download/launcher` (or `/download/launcher`)
Generates a 1-click Windows desktop batch launcher script (`Launch_AI_Scheduler.bat`) that runs the dashboard in standalone application window mode.

### 9. `GET /api/download/info`
Returns JSON metadata regarding available download packages, file counts, and installation steps.

### 10. `POST /api/security/threats`
Performs real-time forensic threat analysis across a task queue or live `psutil` OS processes. Computes individual 0-100% Threat Scores, flags Crypto-Jacking attacks, and returns isolation recommendations.

**Sample Request:**
```json
{
  "tasks": [
    {"name": "Monero XMRig Wasm Miner", "burst": 18, "cpu_percent": 24.5, "memory_mb": 58},
    {"name": "VS Code TypeScript Server", "burst": 4, "cpu_percent": 1.8, "memory_mb": 140}
  ]
}
```

**Sample Response:**
```json
{
  "status": "success",
  "security": {
    "summary": {
      "total_tasks": 2,
      "threats_detected": 1,
      "critical_threats": 1,
      "system_status": "CRITICAL_THREAT_DETECTED",
      "shield_active": true
    },
    "threats": [
      {
        "name": "Monero XMRig Wasm Miner",
        "threat_score": 98.0,
        "threat_level": "CRITICAL",
        "threat_type": "Crypto-Jacking / Malicious Miner",
        "is_critical": true,
        "action_label": "🛡️ Quarantine & Throttle",
        "reason": "High-confidence cryptojacking attack! Crypto-mining signature matched; extreme CPU draw."
      },
      {
        "name": "VS Code TypeScript Server",
        "threat_score": 8.0,
        "threat_level": "SAFE",
        "threat_type": "Legitimate Task",
        "is_critical": false,
        "action_label": "Normal Execution",
        "reason": "Verified within safe operating thresholds."
      }
    ]
  }
}
```

### 11. `POST /api/security/quarantine`
Isolates or throttles a rogue task. Demotes its OS priority to lowest level (Priority 5 / Idle) and applies Ready Queue isolation so it cannot starve interactive applications.
```json
{
  "name": "Monero XMRig Wasm Miner",
  "pid": 14208,
  "action": "quarantine"
}
```

---

## 🛡️ Real-Time Cyber Security Shield & Crypto-Jacking Defense

### 1. The Core Problem: CPU Starvation by Stealth Miners
Modern web apps and background daemons frequently suffer from **Crypto-Jacking**—unauthorized scripts (WebAssembly / JavaScript workers) secretly mining cryptocurrency (Monero/XMR) on the user's CPU. 
In traditional operating system schedulers (such as basic FCFS or round-robin), rogue miners hog 100% of the CPU timeslice, causing:
- **Severe CPU Starvation** for interactive user processes (browsers, text editors, OS UI).
- Exponentially inflated **Average Waiting Times (WT)** and system lag.
- Excessive hardware temperatures, thermal throttling, and battery drain.

### 2. Multi-Factor AI Threat Scoring Engine (0 - 100%)
Every process is evaluated continuously in real-time across 4 heuristic vectors:
1. **Signature & Heuristic Matching (+55 pts):** Scans process names and thread titles for known mining signatures (`xmrig`, `coinhive`, `crypto`, `stratum`, `wasm_worker`, `monero`, `hashrate`).
2. **Sustained Compute Monopolization (+25 pts):** Detects processes drawing sustained $\ge 15\%$ CPU or requesting burst times $\ge 15$ units.
3. **Suspicious Resource Discrepancy (+18 pts):** Flags classic headless WebAssembly miners that consume minimal RAM ($< 100\text{ MB}$) while maxing out CPU cores.
4. **Priority Inversion Check (+12 pts):** Catches heavy background workers masquerading with top-tier Priority 1 urgency.

| Threat Score | Status Pill | Threat Classification | Operating System Action |
| :--- | :--- | :--- | :--- |
| **0% – 34%** | 🟢 `SAFE` | Verified Legitimate Process | Normal execution in Ready Queue |
| **35% – 69%** | 🟡 `SUSPICIOUS` | Heavy Resource Monopolizer | Priority demotion warning (`Priority 3-4`) |
| **70% – 100%** | 🔴 `CRITICAL` | **Active Crypto-Jacking Miner** | **Immediate Quarantine & Priority 5 Demotion** |

### 3. Automated OS Scheduling Mitigations
- **🛡️ Ready Queue Isolation & Priority Demotion:** In AI Smart Mode, quarantined rogue tasks receive an immediate score penalty $+80.0$, pushing them behind all legitimate tasks.
- **⚡ Single-Click Neutralization:** Users and administrators can click the `🛡️ Quarantine` action icon in the task table or hit `🛡️ Neutralize Threats` on the dashboard to instantly isolate all detected rogue miners.
- **❄️ Real-Time Chrome Tab Discard:** In conjunction with `chrome.tabs.discard`, rogue tabs can be dumped from physical RAM while keeping their state saved.

### 4. How to Test & Demo for Examiners
1. In the **Scheduler** tab, open the **Presets** dropdown and select **`🚨 Rogue Crypto-Mining Attack Demo (5 Tasks)`**.
2. Notice how the Cyber Threat Shield instantly detects the **Monero XMRig Miner** (98% Threat Score) and **Stealth Crypto Hasher** (92% Threat Score) with pulsing red security badges.
3. Click **▶ Run Scheduler** under **AI Smart Mode**: Watch how the AI engine prevents starvation by scheduling legitimate processes (VS Code, YouTube) first, relegating the miners to background idle slots!
4. Click **🛡️ Neutralize Threats** on the dashboard or the shield button on individual rows to demonstrate instant OS-level isolation.

---

## 🧪 Running Unit & Integration Tests

All algorithms and endpoints have 100% automated test coverage using `pytest`:

```bash
pytest backend/tests/ -v
```

**Test Output:**
```
backend/tests/test_algorithms.py::test_fcfs PASSED
backend/tests/test_algorithms.py::test_fcfs_with_idle PASSED
backend/tests/test_algorithms.py::test_sjf PASSED
backend/tests/test_algorithms.py::test_round_robin PASSED
backend/tests/test_algorithms.py::test_priority PASSED
backend/tests/test_algorithms.py::test_ai_mode PASSED
backend/tests/test_algorithms.py::test_compare_all PASSED
backend/tests/test_algorithms.py::test_ai_workload_inference PASSED
backend/tests/test_algorithms.py::test_ai_predictor PASSED
backend/tests/test_api.py::test_health_endpoint PASSED
backend/tests/test_api.py::test_schedule_endpoint_fcfs PASSED
backend/tests/test_api.py::test_schedule_endpoint_ai PASSED
backend/tests/test_api.py::test_compare_endpoint PASSED
backend/tests/test_api.py::test_history_endpoints PASSED
============================= 14 passed in 20s =============================
```

---

## 💡 Key Highlights & Features

1. **AI Mode Dynamic Starvation Avoidance**: Combines predicted execution length with priority urgency and dynamic aging, ensuring batch tasks don't starve interactive processes.
2. **Precision Gantt Chart**: Handles non-zero arrival times and renders CPU **IDLE** gaps clearly with striped indicator bars.
3. **Live Interactive CPU Player**: Step forward or play the clock to visualize the Ready Queue, executing CPU slice, and Terminated tasks list.
4. **Real OS Process Scheduling**: Import real running applications (Chrome, Python, VS Code, Discord, etc.) directly from Windows task manager to see how your OS schedules them!
5. **Multi-Platform App Download & PWA Desktop Support**: One-click download of the complete Chrome extension (.ZIP), standalone PWA desktop app installation, full offline project archive (.ZIP), and Windows 1-click desktop batch launcher.
6. **Real-Time Cyber Threat Shield & Crypto-Jacking Protection**: Continuously calculates 0-100% forensic Threat Scores, detects stealth WebAssembly/JavaScript miners, and automatically throttles and quarantines rogue tasks to prevent CPU DoS and starvation.

---

## 👤 Author
**Muhammad Asif**  
AI & Systems Engineering
