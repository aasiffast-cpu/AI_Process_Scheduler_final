# ⚡ AI Process Scheduler — Complete Features Reference

> **Intelligent Operating System Process & Task Scheduler**  
> **Author:** Muhammad Asif  
> **Stack:** Python (Flask, Scikit-Learn, SQLAlchemy, psutil) + Chrome Extension Manifest V3 / Web Dashboard / PWA

---

## 1. CPU Scheduling & Multi-Core Engine
*Implemented in `backend/scheduler/algorithms.py` and `backend/scheduler/rl_agent.py`*

- **9 Supported Scheduling Algorithms:**
  1. **AI Smart Mode (`schedule_ai_mode`):** Combines `RandomForestRegressor` burst predictions, priority urgency, anti-starvation wait-time aging, and Cyber Shield quarantine penalties (`Score = 0.7×Burst + 1.2×Priority − 0.3×WaitAge + CyberPenalty`).
  2. **RL Policy Agent (`RLSchedulerAgent`):** Contextual Q-Learning / policy-search scheduler that optimizes scheduling weights (`w_burst`, `w_priority`, `w_wait_age`, `w_io_bonus`, `w_cache_penalty`) through episodic reward optimization on live OS queues (`POST /api/rl/train`, `GET /api/rl/status`).
  3. **Multi-Level Feedback Queue (`schedule_mlfq`):** 3-tier dynamic feedback queue scheduling.
  4. **Shortest Remaining Time First (`schedule_srtf`):** Preemptive shortest-remaining-time scheduler.
  5. **Shortest Job First (`schedule_sjf_non_preemptive`):** Non-preemptive minimum-burst scheduler.
  6. **Round Robin (`schedule_round_robin`):** Time-sliced scheduling with configurable Time Quantum (`q`).
  7. **Priority Scheduling — Preemptive (`schedule_priority_preemptive`):** Preempts running tasks immediately when higher-priority tasks arrive.
  8. **Priority Scheduling — Non-Preemptive (`schedule_priority_non_preemptive`):** Priority-ordered execution.
  9. **First Come First Served (`schedule_fcfs`):** Classic arrival-order scheduling with `IDLE` interval tracking.
- **Multi-Core SMP & L1/L2 Cache Locality (`schedule_multicore`):**
  - Load-balanced parallel execution across **1, 2, 4, or 8 CPU cores**.
  - Calculates Amdahl's Law **Speedup**, **Parallel Efficiency**, and per-core utilization.
  - Models **Cache Affinity (`WARM_HIT` vs. `COLD_MIGRATION`)** and reports overall Cache Hit Rate (`cache_hit_rate_pct`).
- **True 5-State OS Process Lifecycle (`schedule_with_io_lifecycle`):**
  - Simulates `NEW → READY → RUNNING → I/O WAIT → TERMINATED`.
  - Splits tasks with `io_burst > 0` into `CPU-1 → Disk/Net I/O Wait → CPU-2`, overlapping I/O wait with other tasks' CPU execution.
- **Context-Switch Overhead & Pathology Diagnostics:**
  - Configurable kernel context-switch delay (`0s`, `0.5s`, `1.0s`, `2.0s`).
  - Automatic detection (`detect_scheduling_anomalies`) of **Convoy Effect**, **Starvation Risk**, and **Context-Switch Churn**.
- **Green Computing DVFS & Auto Battery-Adaptive Mode (`calculate_energy_metrics`, `auto_green`):**
  - Supports `Balanced`, `Eco / Battery Saver (Core Parking)`, `Max Performance`, and `Auto Green OS`.
  - Uses live `psutil.sensors_battery()` and CPU load to dynamically recommend power mode and estimate energy (Joules), average power (Watts), energy saved %, and carbon footprint (mg CO₂).

---

## 2. Real-Time Host OS Telemetry & Hardware Control
*Implemented in `backend/scheduler/os_telemetry.py` and `backend/routes/schedule_routes.py`*

- **Stateful `LiveOSMonitor` (`GET /api/system/telemetry`):**
  - Real-time **per-core CPU%**, **CPU frequency (MHz)**, **RAM usage (GB & %)**, **Battery % & AC power status**, **Disk Read/Write KB/s deltas**, **Network Rx/Tx KB/s deltas**, and thermal estimate.
  - Polled live every 2.5s in the dashboard header strip with zero dummy fallback queues.
- **Live Windows Process Inspector (`GET /api/system-processes`):**
  - Lists active host OS processes via `psutil` with PID, CPU%, RAM (MB), Disk I/O (KB/s), thread count, network socket count, child process count, priority class, and CPU core affinity.
  - 1-click **Sample Live OS** (`sampleLiveOsTasks`) and **Import Selected** directly into the scheduler queue.
- **Real OS Priority Tuner, Core-Pinning & Duty-Cycle Throttler (`POST /api/system/tune`, `POST /api/system/throttle`):**
  - Change live Windows scheduling priority (`Idle`, `Below Normal`, `Normal`, `Above Normal`, `High`).
  - Pin processes to specific logical cores (`All Cores`, `Core 0 Only`, `Half`, `Upper Half`).
  - Pause/Resume (`suspend()` / `resume()`) process threads and run **Viva Focus Mode** to lower heavy background updaters.
  - **Duty-Cycle CPU Throttler (`⚡25%`):** Pins target PID to the last logical core, lowers priority, and applies timed suspend/resume duty cycles (critical kernel and backend PIDs are protected).
- **Live Parent → Child Process Tree & Group Quarantine (`GET /api/system/tree`):**
  - Builds live `ppid` process family trees with aggregated group CPU%, RAM, and I/O, plus 1-click **Quarantine Tree** across a parent process and all its descendants.
- **Closed-Loop Autonomous AI OS Autopilot (`OSAutopilotGovernor`, `/api/autopilot/*`):**
  - Continuous background **Observe → Decide → Act → Verify** governor with `Dry-Run Audit` vs `Live Enforce` modes, **Focus App Boost** (performance cores + `Above Normal`), **CPU Hog Auto-Throttle**, **Zero-Click Cyber Auto-Quarantine**, **Battery/Thermal Eco Parking**, live audit log, and **1-Click Full Rollback** (`/api/autopilot/rollback`).
- **Real Windows RAM Working-Set Trimmer (`POST /api/system/trim-ram`):**
  - Calls Windows `Kernel32.OpenProcess` + `Psapi.EmptyWorkingSet` to flush unused physical RAM working sets of heavy background apps and reports exact MB reclaimed.
- **Safe Live OS Stress-Test Demo Spawner (`POST /api/stress/spawn`, `GET /api/stress/workers`, `POST /api/stress/stop`):**
  - Spawns real, self-terminating OS worker subprocesses (`cpu_hog`, `io_burst`, `interactive`) for live viva/benchmark testing without risking real user applications.

---

## 3. Interactive Visualizations, Deadlocks & Time-Travel Debugging
*Implemented in `extension/popup.html`, `extension/popup.css`, and `extension/popup.js`*

- **Algorithm Grand Prix — Live 5-Lane Race (`build_algorithm_race`, `POST /api/compare/race`):**
  - Races **FCFS, SJF, Round Robin, MLFQ, and AI Smart Mode** side by side tick-by-tick on the active task queue and crowns the winning algorithm on the podium.
- **Deadlock Wait-For Graph & Priority Inheritance (`analyze_and_resolve_deadlocks`, `POST /api/schedule/deadlocks`):**
  - Inspects `resource_hold` and `resource_wait` locks (`Disk_IO`, `Net_Socket`, `DB_Mutex`) across tasks.
  - Detects circular deadlock cycles and **Priority Inversion**, renders a live SVG Wait-For Graph, and supports 1-click **Priority Inheritance + Cycle Breaking** resolution.
- **Time-Travel "What-If" Counterfactual Scrubber (`simulate_what_if`, `POST /api/schedule/whatif`):**
  - Scrubs to any timestamp `T` in the executed schedule and forks the remaining queue onto an alternative algorithm, displaying a ghost Gantt overlay and exact waiting-time savings.
- **Interactive Gantt Chart & Tick-by-Tick CPU Player:**
  - Single-core and parallel multi-core Gantt tracks with `IDLE` and `CS` blocks and hover tooltips.
  - Live CPU player with **Play / Pause / Step (`+1s`) / Reset** and variable speeds (`0.5x`, `1x`, `2x`, `5x`) showing active cores, Ready Queue, Terminated list, and the **5-State Pipeline** (`NEW → READY → RUNNING → I/O WAIT → TERMINATED`).
- **Chaos / Live Interrupt Injector (`POST /api/schedule/interrupt`):**
  - Injects a `Kernel I/O Interrupt`, `Video Render Spike`, or `Crypto-Miner Attack` mid-simulation and dynamically reschedules remaining bursts from `current_time`.
- **Live Process Candlestick Visualizer:**
  - Bull (green), Bear (red), Pulsing (active CPU), and Siren (anomaly) candlestick bars that burn down in real time during execution.
- **Side-by-Side Benchmark & Academic Export:**
  - Evaluates all algorithms on identical workloads (`POST /api/compare`) with comparative bar charts, JSON export, and printable **PDF Evaluation Report**.

---

## 4. Machine Learning, Explainable AI & AI Help Desk
*Implemented in `backend/scheduler/ai_model.py` and `backend/routes/schedule_routes.py`*

- **Random Forest Burst & Priority Predictor (`AIPredictor`, `POST /api/predict`):**
  - Trained Scikit-Learn `RandomForestRegressor` pipeline (`backend/data/model.pkl`) with workload category inference (`infer_workload_type`).
- **Natural Language Prompt-to-Schedule (`POST /api/ai/parse-prompt`):**
  - Converts plain English / Roman Urdu prompts (e.g., *"2 heavy video renders at t=0 + 3 urgent API calls at t=2 on 4 cores using MLFQ"*) into structured tasks, core count, and recommended algorithm.
- **Explainable AI (XAI) & Model Evaluation Lab (`GET /api/ai/metrics`, `POST /api/ai/retrain`):**
  - Displays $R^2$ score, Mean Absolute Error (MAE), training sample count, Random Forest feature importances, validation table (predicted vs. actual burst), and step-by-step AI decision score breakdowns.
  - **Online Learning Loop:** Retrains the model on live `psutil` OS telemetry (`collect_live_os_samples`) or submitted feedback samples.
  - **RL Policy Convergence Curve:** Plots episodic reward improvement vs. FCFS in the XAI Lab.
- **AI Help Desk / Schedulo AI Tutor (`POST /api/assistant/chat`):**
  - Accessible from both the **Top-Right Header (`🤖 AI Help Desk`)** and the **Bottom-Right Floating Button**.
  - Context-aware assistant (knows active algorithm, core count, task queue, and detected anomalies) supporting custom **Google Gemini (`gemini-2.5-flash` / `gemini-2.0-flash`)** or **OpenAI (`gpt-3.5-turbo`)** API keys via the `🔑` button, with an instant built-in OS Knowledge Engine fallback.

---

## 5. Behavioral Cyber Security Shield & Chrome/App Integration
- **Behavioral Cyber Threat Shield (`detect_security_threats`, `POST /api/security/threats`, `POST /api/security/quarantine`):**
  - Computes 0–100% Threat Scores (`SAFE`, `SUSPICIOUS`, `CRITICAL`, `QUARANTINED`).
  - **4 Signature & Resource Vectors:** Crypto-mining signatures (`xmrig`, `coinhive`, `monero`, etc.), sustained CPU monopolization, low-RAM/high-CPU Wasm miner profile, and priority inversion.
  - **3 Real-Time Behavioral Vectors:** **Fork-Bomb Guard** (`num_children`), **Ransomware Disk Write Spike** (`io_write_kbps`), and **Network C2 Beacon Check** (`net_connections`).
  - Ready Queue isolation (+80.0 score penalty in AI Smart Mode), OS priority/core demotion, process-tree quarantine, and a `Rogue Crypto-Mining Attack Demo` preset.
- **Chrome Architecture, Anomaly Detection & RAM Reclaimer (`GET /api/chrome/metrics`, `POST /api/chrome/sync`, `POST /api/anomalies`):**
  - Syncs live Chrome tabs and host `chrome.exe` processes (Renderer, GPU, Network, Core), detects memory leaks (`>300 MB`) and runaway CPU loops, and hibernates background tabs (`chrome.tabs.discard`).
- **Active Apps & Open Files Inspector (`GET/POST /api/device/apps-and-files`):**
  - Inspects live running host applications, open OS file handles, user-selected workspace folders, and live window inspection.
- **Persistence, Multi-Wi-Fi & Distribution (`backend/app.py`, `backend/models/db_models.py`):**
  - SQLite execution history (`ScheduleHistory` — `GET/DELETE /api/history`, `/api/history/clear`).
  - 7 UI color themes (`Deep Navy`, `Midnight Aurora`, `Sunset Ember`, `Emerald Matrix`, `Royal Gold`, `Daylight Crisp`, `Sakura Blossom`) + HTML5 Web Audio Cyberpunk FX.
  - Multi-Wi-Fi/LAN auto-detection (`0.0.0.0`), PWA offline manifest + service worker (`sw.js`), and Vercel support (`api/index.py`, `vercel.json`).
  - Built-in package downloads: Chrome Extension ZIP (`/api/download/extension`), Full Project ZIP (`/api/download/project`), 1-Click Windows Launcher `.bat` (`/api/download/launcher`), and package info (`/api/download/info`).

---

## 6. Complete Backend REST API Endpoints (`/api/*`)

| Category | Method & Endpoint | Purpose |
| :--- | :--- | :--- |
| **Core** | `GET /api/health` | Server health, AI model status, hostname & LAN IPs |
| **Scheduling** | `POST /api/schedule` | Run any of the 9 algorithms (single/multi-core, 5-state I/O, deadlocks, DVFS) |
| **Scheduling** | `POST /api/compare` | Benchmark algorithms side-by-side and select winner |
| **Scheduling** | `POST /api/compare/race` | Algorithm Grand Prix 5-lane synchronized race frames |
| **Scheduling** | `POST /api/schedule/interrupt` | Inject live interrupt mid-simulation and reschedule |
| **Scheduling** | `POST /api/schedule/deadlocks` | Analyze Wait-For Graph deadlocks & apply Priority Inheritance |
| **Scheduling** | `POST /api/schedule/whatif` | Time-Travel counterfactual timeline fork from `rewind_time` |
| **AI & RL** | `POST /api/predict` | Random Forest burst-time & priority prediction |
| **AI & RL** | `GET /api/ai/metrics` | Model $R^2$, MAE, feature importances & validation points |
| **AI & RL** | `POST /api/ai/retrain` | Online retraining on live `psutil` telemetry or feedback |
| **AI & RL** | `POST /api/ai/parse-prompt` | Natural language Prompt-to-Schedule task generator |
| **AI & RL** | `GET /api/rl/status` | Current RL Policy Agent weights & training history |
| **AI & RL** | `POST /api/rl/train` | Train RL Policy Agent over live or submitted tasks |
| **AI & RL** | `POST /api/assistant/chat` | Schedulo AI Help Desk (Gemini/OpenAI API + OS Knowledge Engine) |
| **Security** | `GET/POST /api/security/threats` | Behavioral & signature cyber threat scoring (0–100%) |
| **Security** | `POST /api/security/quarantine` | Quarantine, throttle, suspend, resume, or terminate process/tree |
| **Security** | `POST /api/anomalies` | Memory leak & runaway CPU anomaly detector |
| **OS & Chrome** | `GET /api/system/telemetry` | Live host hardware sensors (CPU, freq, RAM, battery, Disk/Net KB/s) |
| **OS & Chrome** | `GET /api/system-processes` | Live `psutil` OS processes + suggested scheduler tasks |
| **OS & Chrome** | `GET /api/system/tree` | Live `ppid` parent-child OS process hierarchy |
| **OS & Chrome** | `POST /api/system/tune` | Windows priority class, core affinity pinning, suspend/resume & Focus Mode |
| **OS & Chrome** | `POST /api/system/throttle` | Duty-cycle CPU throttler + core pinning |
| **OS & Chrome** | `POST /api/system/trim-ram` | Windows `EmptyWorkingSet` RAM trimmer & MB reclaimed |
| **Autopilot** | `GET /api/autopilot/status` | Live OS Autopilot status, managed PIDs & audit log |
| **Autopilot** | `POST /api/autopilot/start` | Start closed-loop OS Autopilot (`dry_run` / `enforce`) |
| **Autopilot** | `POST /api/autopilot/stop` | Stop OS Autopilot background loop |
| **Autopilot** | `POST /api/autopilot/step` | Run 1 immediate Observe → Decide → Act cycle |
| **Autopilot** | `POST /api/autopilot/rollback` | 1-click restore all modified PIDs to original OS state |
| **Stress Lab** | `GET /api/stress/workers` | List active self-terminating OS demo workers |
| **Stress Lab** | `POST /api/stress/spawn` | Spawn real OS demo worker (`cpu_hog`, `io_burst`, `interactive`) |
| **Stress Lab** | `POST /api/stress/stop` | Terminate all active OS demo workers |
| **OS & Chrome** | `GET /api/chrome/metrics` | Live `chrome.exe` process breakdown |
| **OS & Chrome** | `POST /api/chrome/sync` | Sync open Chrome tabs with host processes |
| **OS & Chrome** | `GET/POST /api/device/apps-and-files` | Inspect running apps and open file handles |
| **History** | `GET /api/history` | Fetch saved SQLite schedule runs |
| **History** | `DELETE /api/history/<id>` | Delete a single history entry |
| **History** | `DELETE /api/history/clear` | Clear all history records |
| **Downloads** | `GET /api/download/info` | Package metadata and install instructions |
| **Downloads** | `GET /api/download/extension` | Download Chrome Extension `.zip` |
| **Downloads** | `GET /api/download/project` | Download full portable project `.zip` |
| **Downloads** | `GET /api/download/launcher` | Download 1-click Windows `.bat` launcher |
