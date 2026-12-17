"""
Closed-Loop Autonomous AI OS Autopilot Governor, Real Windows RAM Working-Set Trimmer,
and Safe Live OS Stress-Test Worker Spawner.

- Observe -> Decide (Behavioral Shield + Load Rules) -> Act (Real OS Priority / Core Affinity) -> Verify -> Rollback
- Real Windows RAM Working-Set Trimmer via psapi.EmptyWorkingSet
- Safe self-expiring Python child workers for live OS testing without touching user apps
"""

import ctypes
import os
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional

import psutil

from scheduler.os_telemetry import (
    get_os_monitor,
    get_affinity_cores,
    PROTECTED_PROCS,
)
from scheduler.ai_model import get_ai_predictor


def trim_process_working_sets(
    pids: Optional[List[int]] = None,
    min_ram_mb: float = 100.0,
    limit: int = 12,
) -> Dict[str, Any]:
    """
    Real Windows RAM Working-Set Trimmer using Kernel32 OpenProcess + Psapi EmptyWorkingSet.
    Measures RSS before and after via psutil to report exact reclaimed MB.
    """
    if os.name != "nt":
        return {
            "supported": False,
            "trimmed_count": 0,
            "total_reclaimed_mb": 0.0,
            "details": [],
            "message": "Windows Working-Set Trimmer is only supported on Windows hosts.",
        }

    PROCESS_QUERY_INFORMATION = 0x0400
    PROCESS_SET_QUOTA = 0x0100
    kernel32 = ctypes.windll.kernel32
    psapi = ctypes.windll.psapi

    target_procs: List[psutil.Process] = []
    if pids:
        for p_id in pids:
            try:
                p_int = int(p_id)
                if p_int <= 4 or p_int == os.getpid():
                    continue
                proc = psutil.Process(p_int)
                if (proc.name() or "").lower() in PROTECTED_PROCS:
                    continue
                target_procs.append(proc)
            except (psutil.NoSuchProcess, psutil.AccessDenied, ValueError):
                continue
    else:
        candidates = []
        for proc in psutil.process_iter(["pid", "name", "memory_info"]):
            try:
                info = proc.info
                pid = int(info["pid"])
                pname = (info.get("name") or "").lower()
                if pid <= 4 or pid == os.getpid() or pname in PROTECTED_PROCS:
                    continue
                rss_mb = (info["memory_info"].rss / (1024 * 1024)) if info.get("memory_info") else 0.0
                if rss_mb >= float(min_ram_mb):
                    candidates.append((rss_mb, proc))
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                continue
        candidates.sort(key=lambda x: x[0], reverse=True)
        target_procs = [c[1] for c in candidates[:limit]]

    details = []
    total_before_mb = 0.0
    total_after_mb = 0.0
    trimmed_count = 0

    for proc in target_procs:
        try:
            pid = proc.pid
            name = proc.name()
            before_mb = round(proc.memory_info().rss / (1024 * 1024), 2)
            handle = kernel32.OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_SET_QUOTA, False, pid)
            if not handle:
                continue
            try:
                ok = psapi.EmptyWorkingSet(handle)
            finally:
                kernel32.CloseHandle(handle)
            if not ok:
                continue
            after_mb = round(proc.memory_info().rss / (1024 * 1024), 2)
            reclaimed = round(max(0.0, before_mb - after_mb), 2)
            total_before_mb += before_mb
            total_after_mb += after_mb
            trimmed_count += 1
            details.append({
                "pid": pid,
                "name": name,
                "before_mb": before_mb,
                "after_mb": after_mb,
                "reclaimed_mb": reclaimed,
            })
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue

    details.sort(key=lambda d: d["reclaimed_mb"], reverse=True)
    total_reclaimed = round(max(0.0, total_before_mb - total_after_mb), 2)

    return {
        "supported": True,
        "trimmed_count": trimmed_count,
        "total_before_mb": round(total_before_mb, 2),
        "total_after_mb": round(total_after_mb, 2),
        "total_reclaimed_mb": total_reclaimed,
        "details": details,
        "message": f"Trimmed working sets of {trimmed_count} Windows process(es); reclaimed {total_reclaimed} MB RAM.",
    }


class LiveStressManager:
    """Spawns and cleans up real, self-terminating OS worker subprocesses for safe live demos."""

    def __init__(self):
        self._lock = threading.Lock()
        self._workers: Dict[int, Dict[str, Any]] = {}

    def spawn(self, profile: str = "cpu_hog", duration_sec: int = 25) -> Dict[str, Any]:
        prof = (profile or "cpu_hog").strip().lower()
        dur = max(5, min(45, int(duration_sec or 25)))

        if prof == "io_burst":
            code = (
                "import os, time, tempfile; "
                f"end=time.time()+{dur}; "
                "fd, p = tempfile.mkstemp(prefix='ai_sched_io_'); os.close(fd); "
                "buf=b'X'*262144; "
                "try:\n"
                "  while time.time()<end:\n"
                "    with open(p,'wb') as f: f.write(buf); f.flush()\n"
                "    time.sleep(0.08)\n"
                "finally:\n"
                "  try: os.remove(p)\n"
                "  except Exception: pass"
            )
            label = "Disk I/O Stress Worker"
        elif prof == "interactive":
            code = (
                "import time; "
                f"end=time.time()+{dur}; "
                "x=0\n"
                "while time.time()<end:\n"
                "  x=(x+1)%10000; time.sleep(0.05)"
            )
            label = "Interactive Heartbeat Worker"
        else:
            prof = "cpu_hog"
            code = (
                "import time, math; "
                f"end=time.time()+{dur}; "
                "s=0.0\n"
                "while time.time()<end:\n"
                "  for i in range(4000): s += math.sqrt(i+1)\n"
                "  time.sleep(0.01)"
            )
            label = "CPU Compute Stress Worker"

        creation_flags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0
        proc = subprocess.Popen(
            [sys.executable, "-c", code],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=creation_flags,
        )
        info = {
            "pid": proc.pid,
            "profile": prof,
            "label": label,
            "started_at": datetime.now(timezone.utc).isoformat(),
            "expires_in_sec": dur,
            "_popen": proc,
        }
        with self._lock:
            self._workers[proc.pid] = info

        return {k: v for k, v in info.items() if k != "_popen"}

    def list_workers(self) -> List[Dict[str, Any]]:
        alive_list = []
        with self._lock:
            dead_pids = []
            for pid, w in self._workers.items():
                popen: subprocess.Popen = w["_popen"]
                if popen.poll() is not None:
                    dead_pids.append(pid)
                    continue
                cpu_pct, mem_mb, aff = 0.0, 0.0, []
                try:
                    ps = psutil.Process(pid)
                    cpu_pct = round(float(ps.cpu_percent(interval=None) or 0.0), 1)
                    mem_mb = round(ps.memory_info().rss / (1024 * 1024), 1)
                    aff = ps.cpu_affinity()
                except Exception:
                    pass
                alive_list.append({
                    "pid": pid,
                    "profile": w["profile"],
                    "label": w["label"],
                    "started_at": w["started_at"],
                    "expires_in_sec": w["expires_in_sec"],
                    "cpu_percent": cpu_pct,
                    "memory_mb": mem_mb,
                    "affinity_cores": aff,
                })
            for d in dead_pids:
                self._workers.pop(d, None)
        return alive_list

    def stop_all(self) -> int:
        stopped = 0
        with self._lock:
            for pid, w in list(self._workers.items()):
                try:
                    w["_popen"].terminate()
                    stopped += 1
                except Exception:
                    pass
            self._workers.clear()
        return stopped


class OSAutopilotGovernor:
    """
    Closed-Loop Autonomous OS Governor.
    Continuously evaluates live processes and hardware sensors, enforces priority/core policies,
    quarantines high-threat processes, and supports 1-click rollback to original OS state.
    """

    def __init__(self):
        self._lock = threading.Lock()
        self._running = False
        self._stop_event = threading.Event()
        self._thread: Optional[threading.Thread] = None

        self.mode = "dry_run"  # "dry_run" | "enforce"
        self.interval_sec = 2.5
        self.cpu_hog_threshold = 30.0
        self.threat_threshold = 70.0
        self.focus_app = ""
        self.auto_battery_eco = True

        self._cycles = 0
        self._last_cycle_at: Optional[str] = None
        self._last_telemetry: Dict[str, Any] = {}
        self._audit_log: List[Dict[str, Any]] = []
        self._original_state: Dict[int, Dict[str, Any]] = {}  # pid -> {name, nice, affinity}

    def configure(self, **kwargs):
        with self._lock:
            if "mode" in kwargs and kwargs["mode"] in ("dry_run", "enforce"):
                self.mode = kwargs["mode"]
            if "cpu_hog_threshold" in kwargs and kwargs["cpu_hog_threshold"] is not None:
                self.cpu_hog_threshold = max(5.0, min(95.0, float(kwargs["cpu_hog_threshold"])))
            if "threat_threshold" in kwargs and kwargs["threat_threshold"] is not None:
                self.threat_threshold = max(35.0, min(95.0, float(kwargs["threat_threshold"])))
            if "focus_app" in kwargs and kwargs["focus_app"] is not None:
                self.focus_app = str(kwargs["focus_app"]).strip()
            if "auto_battery_eco" in kwargs and kwargs["auto_battery_eco"] is not None:
                self.auto_battery_eco = bool(kwargs["auto_battery_eco"])

    def _snapshot_pid(self, proc: psutil.Process, total_cores: int):
        pid = proc.pid
        if pid in self._original_state:
            return
        try:
            self._original_state[pid] = {
                "pid": pid,
                "name": proc.name(),
                "nice": proc.nice(),
                "affinity": get_affinity_cores(proc, total_cores),
            }
        except Exception:
            pass

    def _record_event(self, pid: int, name: str, rule: str, action: str, reason: str, applied: bool):
        entry = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "pid": pid,
            "name": name,
            "rule": rule,
            "action": action,
            "mode": self.mode,
            "applied": applied,
            "reason": reason,
        }
        self._audit_log.insert(0, entry)
        if len(self._audit_log) > 60:
            self._audit_log = self._audit_log[:60]

    def step_once(self) -> Dict[str, Any]:
        monitor = get_os_monitor()
        hw = monitor.get_hardware_telemetry()
        procs = monitor.sample_processes(limit=25, include_connections=True)
        total_cores = hw.get("logical_cores", 4)
        last_core = [max(0, total_cores - 1)]
        perf_cores = list(range(max(1, total_cores // 2)))

        # Evaluate behavioral cyber threats across live OS processes
        threat_input = [
            {
                "name": p["name"],
                "pid": p["pid"],
                "cpu_percent": p["cpu_percent"],
                "memory_mb": p["memory_mb"],
                "burst": p["suggested_burst"],
                "priority": p["suggested_priority"],
                "io_write_kbps": p["io_write_kbps"],
                "num_children": p["num_children"],
                "net_connections": p["net_connections"],
            }
            for p in procs
        ]
        sec_report = get_ai_predictor().detect_security_threats(threat_input)
        threats_by_pid = {}
        for idx, t in enumerate(sec_report.get("threats", [])):
            if idx < len(procs):
                threats_by_pid[procs[idx]["pid"]] = t

        bat = hw.get("battery", {})
        low_battery = bool(self.auto_battery_eco and bat.get("available") and not bat.get("plugged_in") and float(bat.get("percent", 100)) <= 25.0)
        high_thermal = float(hw.get("thermal_est_c", 50.0)) >= 78.0
        focus_lower = self.focus_app.lower()
        enforce = (self.mode == "enforce")

        cycle_actions = []

        for p in procs:
            pid = int(p["pid"])
            pname = p["name"]
            pname_lower = pname.lower()

            # Strict protection: never alter kernel, protected Windows binaries, or this backend
            if pid <= 4 or pid == os.getpid() or p.get("is_protected") or pname_lower in PROTECTED_PROCS:
                continue

            threat = threats_by_pid.get(pid, {})
            t_score = float(threat.get("threat_score", 0.0))
            is_focus = bool(focus_lower and focus_lower in pname_lower)

            # Rule 1: Autonomous Behavioral Cyber Quarantine
            if t_score >= self.threat_threshold:
                applied = False
                if enforce:
                    try:
                        proc_obj = psutil.Process(pid)
                        self._snapshot_pid(proc_obj, total_cores)
                        monitor.quarantine_process_tree(pid, action="quarantine")
                        applied = True
                    except Exception:
                        applied = False
                reason = threat.get("reason") or f"Threat score {t_score}% >= {self.threat_threshold}%"
                self._record_event(pid, pname, "Cyber Auto-Quarantine", f"Pin Core {last_core[0]} + Idle Priority", reason, applied)
                cycle_actions.append({"pid": pid, "name": pname, "rule": "Cyber Auto-Quarantine", "applied": applied})
                continue

            # Rule 2: Focus App Performance Core Boost
            if is_focus:
                needs_boost = (p.get("affinity_cores") != perf_cores) or ("above" not in (p.get("nice_label") or "").lower())
                if needs_boost:
                    applied = False
                    if enforce:
                        try:
                            proc_obj = psutil.Process(pid)
                            self._snapshot_pid(proc_obj, total_cores)
                            proc_obj.cpu_affinity(perf_cores)
                            if os.name == "nt":
                                proc_obj.nice(getattr(psutil, "ABOVE_NORMAL_PRIORITY_CLASS", 32768))
                            applied = True
                        except Exception:
                            applied = False
                    self._record_event(
                        pid, pname, "Focus App Boost",
                        f"Pin Cores 0-{perf_cores[-1]} + Above Normal",
                        f"Matched Focus App '{self.focus_app}'", applied
                    )
                    cycle_actions.append({"pid": pid, "name": pname, "rule": "Focus App Boost", "applied": applied})
                continue

            # Rule 3: Background CPU Hog Auto-Throttle
            if float(p.get("cpu_percent", 0.0)) >= self.cpu_hog_threshold:
                applied = False
                if enforce:
                    try:
                        proc_obj = psutil.Process(pid)
                        self._snapshot_pid(proc_obj, total_cores)
                        proc_obj.cpu_affinity(last_core)
                        if os.name == "nt":
                            proc_obj.nice(getattr(psutil, "BELOW_NORMAL_PRIORITY_CLASS", 16384))
                        applied = True
                    except Exception:
                        applied = False
                self._record_event(
                    pid, pname, "CPU Hog Auto-Throttle",
                    f"Pin Core {last_core[0]} + Below Normal",
                    f"CPU {p['cpu_percent']}% >= {self.cpu_hog_threshold}% threshold", applied
                )
                cycle_actions.append({"pid": pid, "name": pname, "rule": "CPU Hog Auto-Throttle", "applied": applied})
                continue

            # Rule 4: Battery / Thermal Eco Parking
            if (low_battery or high_thermal) and float(p.get("memory_mb", 0.0)) >= 200.0 and pid not in self._original_state:
                applied = False
                if enforce:
                    try:
                        proc_obj = psutil.Process(pid)
                        self._snapshot_pid(proc_obj, total_cores)
                        proc_obj.cpu_affinity(last_core)
                        applied = True
                    except Exception:
                        applied = False
                why = f"Battery {bat.get('percent')}%" if low_battery else f"Thermal {hw.get('thermal_est_c')}°C"
                self._record_event(pid, pname, "Green Eco Park", f"Park on Core {last_core[0]}", why, applied)
                cycle_actions.append({"pid": pid, "name": pname, "rule": "Green Eco Park", "applied": applied})

        with self._lock:
            self._cycles += 1
            self._last_cycle_at = datetime.now(timezone.utc).isoformat()
            self._last_telemetry = hw

        return {
            "cycle": self._cycles,
            "mode": self.mode,
            "actions_evaluated": len(cycle_actions),
            "actions": cycle_actions,
            "telemetry": hw,
        }

    def start(self, **kwargs) -> Dict[str, Any]:
        self.configure(**kwargs)
        with self._lock:
            if self._running:
                return self.get_status()
            self._running = True
            self._stop_event.clear()

        def loop():
            while not self._stop_event.is_set():
                try:
                    self.step_once()
                except Exception:
                    pass
                self._stop_event.wait(self.interval_sec)

        self._thread = threading.Thread(target=loop, daemon=True)
        self._thread.start()
        return self.get_status()

    def stop(self) -> Dict[str, Any]:
        self._stop_event.set()
        with self._lock:
            self._running = False
        return self.get_status()

    def rollback_all(self) -> Dict[str, Any]:
        """Restores every modified PID to its original priority class and CPU core affinity."""
        restored = []
        failed = 0
        with self._lock:
            snapshots = list(self._original_state.values())
            self._original_state.clear()

        for snap in snapshots:
            pid = snap["pid"]
            try:
                proc = psutil.Process(pid)
                if snap.get("affinity"):
                    proc.cpu_affinity(snap["affinity"])
                if snap.get("nice") is not None:
                    proc.nice(snap["nice"])
                restored.append({"pid": pid, "name": snap["name"]})
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                failed += 1
                continue

        if restored:
            self._record_event(
                0, f"{len(restored)} Process(es)", "1-Click Rollback",
                "Restored Original Priority & Affinity",
                f"Reverted {len(restored)} PID(s) cleanly", True
            )

        return {
            "restored_count": len(restored),
            "failed_count": failed,
            "restored": restored,
            "message": f"Restored {len(restored)} process(es) back to original Windows priority & core affinity.",
        }

    def get_status(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "running": self._running,
                "mode": self.mode,
                "interval_sec": self.interval_sec,
                "cpu_hog_threshold": self.cpu_hog_threshold,
                "threat_threshold": self.threat_threshold,
                "focus_app": self.focus_app,
                "auto_battery_eco": self.auto_battery_eco,
                "cycles": self._cycles,
                "last_cycle_at": self._last_cycle_at,
                "managed_pids_count": len(self._original_state),
                "managed_pids": list(self._original_state.values()),
                "audit_log": list(self._audit_log[:25]),
            }


_governor_instance: Optional[OSAutopilotGovernor] = None
_stress_instance: Optional[LiveStressManager] = None


def get_os_governor() -> OSAutopilotGovernor:
    global _governor_instance
    if _governor_instance is None:
        _governor_instance = OSAutopilotGovernor()
    return _governor_instance


def get_stress_manager() -> LiveStressManager:
    global _stress_instance
    if _stress_instance is None:
        _stress_instance = LiveStressManager()
    return _stress_instance
