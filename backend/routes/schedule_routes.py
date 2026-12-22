"""
REST API Routes for AI Process Scheduler
Handles scheduling, AI prediction, comparison, history, and real system process monitoring.
"""

import io
import json
import os
import re
import zipfile
import psutil
from flask import Blueprint, request, jsonify, send_file, Response

from scheduler.algorithms import (
    schedule_fcfs,
    schedule_sjf_non_preemptive,
    schedule_srtf,
    schedule_round_robin,
    schedule_priority_non_preemptive,
    schedule_priority_preemptive,
    schedule_mlfq,
    schedule_ai_mode,
    schedule_multicore,
    schedule_with_io_lifecycle,
    analyze_and_resolve_deadlocks,
    build_algorithm_race,
    simulate_what_if,
    compare_all_algorithms,
)
from scheduler.ai_model import get_ai_predictor
from scheduler.rl_agent import get_rl_agent
from scheduler.os_telemetry import get_os_monitor, PROTECTED_PROCS as OS_PROTECTED_PROCS
from scheduler.os_governor import (
    get_os_governor,
    get_stress_manager,
    trim_process_working_sets,
)
from scheduler.os_terminal import (
    KNOWN_COMMANDS as TERMINAL_COMMANDS,
    execute_terminal_command,
    get_terminal_3d_metrics,
)
from models.db_models import ScheduleHistory

schedule_bp = Blueprint("schedule_bp", __name__)


def get_db_session():
    # Session is attached to current app
    from flask import current_app
    return current_app.db_session


@schedule_bp.route("/health", methods=["GET"])
def health_check():
    """Health check endpoint showing server status and AI model readiness"""
    try:
        predictor = get_ai_predictor()
        ai_ready = predictor.pipeline is not None
    except Exception:
        ai_ready = False

    import socket
    ips = []
    hostname = ""
    try:
        hostname = socket.gethostname()
        ips = [ip for ip in socket.gethostbyname_ex(hostname)[2] if not ip.startswith("127.")]
    except Exception:
        pass

    is_serverless = bool(os.environ.get("VERCEL") or os.environ.get("AWS_LAMBDA_FUNCTION_NAME"))
    return jsonify({
        "status": "healthy",
        "service": "AI Process Scheduler Backend",
        "version": "1.0.0",
        "ai_model_loaded": ai_ready,
        "author": "Muhammad Asif",
        "hostname": hostname,
        "network_ips": ips,
        "host_mode": "serverless" if is_serverless else "local",
    }), 200


@schedule_bp.route("/predict", methods=["POST"])
def predict_tasks():
    """
    AI Prediction Endpoint
    Predicts burst time and recommended priority from task characteristics/name.
    """
    data = request.get_json() or {}
    tasks = data.get("tasks", [])
    if not tasks:
        # Check if single task sent
        task = data.get("task")
        if task:
            tasks = [task]

    if not tasks:
        return jsonify({"error": "No tasks provided for AI prediction"}), 400

    try:
        predictor = get_ai_predictor()
        predictions = predictor.predict_multiple(tasks)
        return jsonify({
            "status": "success",
            "count": len(predictions),
            "predictions": predictions
        }), 200
    except Exception as e:
        return jsonify({"error": f"AI Prediction failed: {str(e)}"}), 500


@schedule_bp.route("/schedule", methods=["POST"])
def run_schedule():
    """
    Main Scheduling Endpoint
    Executes specified algorithm (FCFS, SJF, RR, Priority, AI) on given tasks.
    """
    data = request.get_json()
    if not data:
        return jsonify({"error": "Invalid JSON body"}), 400

    algorithm = (data.get("algorithm") or "fcfs").strip().lower()
    time_quantum = data.get("time_quantum", 2)
    num_cores = int(data.get("num_cores", 1))
    context_switch_cost = float(data.get("context_switch_cost", 0.0) or 0.0)
    power_mode = (data.get("power_mode") or "balanced").strip().lower()
    auto_resolve_deadlock = bool(data.get("auto_resolve_deadlock", False))
    enable_io_lifecycle = bool(data.get("enable_io_lifecycle", False))
    tasks = data.get("tasks", [])

    if not isinstance(tasks, list) or len(tasks) == 0:
        return jsonify({"error": "Task list must contain at least 1 task"}), 400

    # Real-Time Green OS Adaptive Power Mode via host battery/CPU telemetry
    hw_telemetry = None
    try:
        hw_telemetry = get_os_monitor().get_hardware_telemetry()
        if power_mode in ("auto", "auto_green"):
            power_mode = hw_telemetry.get("recommended_power_mode", "balanced")
    except Exception:
        if power_mode in ("auto", "auto_green"):
            power_mode = "balanced"

    # Sanitize and validate tasks
    cleaned_tasks = []
    predictor = get_ai_predictor()

    for idx, t in enumerate(tasks):
        name = str(t.get("name") or f"Task-{idx+1}").strip()
        arrival = t.get("arrival", 0)
        burst = t.get("burst", 0)
        priority = t.get("priority", 1)

        try:
            arrival = max(0, int(arrival))
        except (ValueError, TypeError):
            arrival = 0

        try:
            burst = int(burst)
        except (ValueError, TypeError):
            burst = 0

        try:
            priority = max(1, int(priority))
        except (ValueError, TypeError):
            priority = 1

        # If burst <= 0 or in AI mode, let AI predict burst time
        predicted_info = None
        if burst <= 0 or algorithm == "ai":
            pred = predictor.predict_task({"name": name, "priority": priority})
            predicted_info = pred
            if burst <= 0:
                burst = pred["predicted_burst"]

        cleaned_tasks.append({
            "name": name,
            "arrival": arrival,
            "burst": max(1, burst),
            "io_burst": max(0, int(t.get("io_burst", 0) or 0)),
            "priority": priority,
            "workload_type": t.get("workload_type") or (predicted_info["workload_type"] if predicted_info else None),
            "ai_predicted": predicted_info is not None,
            "quarantined": bool(t.get("quarantined", False)),
            "cpu_percent": float(t.get("cpu_percent", 0.0)),
            "memory_mb": float(t.get("memory_mb", 0.0)),
            "io_write_kbps": float(t.get("io_write_kbps", 0.0) or 0.0),
            "num_children": int(t.get("num_children", 0) or 0),
            "net_connections": int(t.get("net_connections", 0) or 0),
            "affinity_cores": t.get("affinity_cores"),
            "resource_hold": t.get("resource_hold"),
            "resource_wait": t.get("resource_wait"),
            "pid": t.get("pid")
        })

    # Deadlock & Priority Inversion Check (+ optional Priority Inheritance resolution)
    deadlock_report = analyze_and_resolve_deadlocks(cleaned_tasks, auto_resolve=auto_resolve_deadlock)
    if auto_resolve_deadlock and deadlock_report.get("resolved_tasks"):
        cleaned_tasks = deadlock_report["resolved_tasks"]

    # Run chosen algorithm (Single-Core vs Multi-Core SMP vs 5-State I/O vs RL Agent)
    try:
        has_io_bursts = enable_io_lifecycle or any(t.get("io_burst", 0) > 0 for t in cleaned_tasks)
        if num_cores > 1:
            result = schedule_multicore(
                cleaned_tasks,
                num_cores=num_cores,
                algorithm=algorithm,
                context_switch_cost=context_switch_cost,
                power_mode=power_mode
            )
            if has_io_bursts:
                io_sim = schedule_with_io_lifecycle(cleaned_tasks, algorithm=algorithm, power_mode=power_mode)
                result["io_blocks"] = io_sim.get("io_blocks", [])
                result["five_state_trace"] = io_sim.get("five_state_trace", [])
        elif algorithm in ["rl", "rl_agent", "qlearning"]:
            result = get_rl_agent().schedule(cleaned_tasks, context_switch_cost=context_switch_cost, power_mode=power_mode)
        elif has_io_bursts and algorithm not in ("rr", "round_robin", "roundrobin", "mlfq", "feedback"):
            result = schedule_with_io_lifecycle(cleaned_tasks, algorithm=algorithm, power_mode=power_mode)
        elif algorithm == "fcfs":
            result = schedule_fcfs(cleaned_tasks, context_switch_cost=context_switch_cost, power_mode=power_mode)
        elif algorithm == "sjf":
            result = schedule_sjf_non_preemptive(cleaned_tasks, context_switch_cost=context_switch_cost, power_mode=power_mode)
        elif algorithm == "srtf":
            result = schedule_srtf(cleaned_tasks, context_switch_cost=context_switch_cost, power_mode=power_mode)
        elif algorithm in ["rr", "round_robin", "roundrobin"]:
            result = schedule_round_robin(cleaned_tasks, time_quantum, context_switch_cost=context_switch_cost, power_mode=power_mode)
        elif algorithm in ["priority", "prio"]:
            result = schedule_priority_non_preemptive(cleaned_tasks, context_switch_cost=context_switch_cost, power_mode=power_mode)
        elif algorithm in ["priority_preemptive", "prio_preemptive"]:
            result = schedule_priority_preemptive(cleaned_tasks, context_switch_cost=context_switch_cost, power_mode=power_mode)
        elif algorithm in ["mlfq", "feedback"]:
            q0 = max(1, int(time_quantum or 2))
            result = schedule_mlfq(cleaned_tasks, q0=q0, q1=q0 * 2, context_switch_cost=context_switch_cost, power_mode=power_mode)
        elif algorithm in ["ai", "ai_mode", "smart"]:
            preds = predictor.predict_multiple(cleaned_tasks)
            result = schedule_ai_mode(cleaned_tasks, preds, context_switch_cost=context_switch_cost, power_mode=power_mode)
        else:
            return jsonify({"error": f"Unknown algorithm '{algorithm}'. Choose from: fcfs, sjf, srtf, rr, priority, priority_preemptive, mlfq, ai, rl"}), 400

        result["deadlock_analysis"] = deadlock_report
        if hw_telemetry:
            result["hardware_telemetry"] = hw_telemetry

        # Attach AI Model XAI metrics summary
        try:
            m = predictor.get_model_metrics()
            result["ai_model_stats"] = {
                "model_type": m.get("model_type"),
                "r2_score": m.get("r2_score"),
                "mae": m.get("mae"),
                "samples": m.get("samples"),
                "feature_importances": m.get("feature_importances", [])
            }
        except Exception:
            pass

        # Attach AI Anomaly & Memory Leak Detection
        try:
            anomalies = predictor.detect_anomalies(cleaned_tasks)
            result["anomalies"] = anomalies
            result["anomaly_summary"] = {
                "detected": len([a for a in anomalies if a["is_anomaly"]]),
                "critical": len([a for a in anomalies if a["severity"] == "critical"])
            }
        except Exception as anom_err:
            print(f"Warning: Anomaly check error: {anom_err}")

        # Attach Real-Time Cyber Security Threat Analysis (Crypto-Jacking & Monopolizers)
        try:
            security_report = predictor.detect_security_threats(cleaned_tasks)
            result["security"] = security_report
        except Exception as sec_err:
            print(f"Warning: Security analysis error: {sec_err}")

        # Save to SQLite History
        try:
            db_session = get_db_session()
            history_entry = ScheduleHistory(
                algorithm=result.get("algorithm", algorithm),
                time_quantum=time_quantum if "round" in result.get("algorithm", "").lower() else None,
                task_count=len(cleaned_tasks),
                avg_waiting_time=result.get("avg_waiting_time", 0.0),
                avg_turnaround_time=result.get("avg_turnaround_time", 0.0),
                cpu_utilization=result.get("cpu_utilization", 0.0),
                tasks_input=json.dumps(cleaned_tasks),
                schedule_output=json.dumps(result)
            )
            db_session.add(history_entry)
            db_session.commit()
            result["history_id"] = history_entry.id
        except Exception as db_err:
            # DB logging failure should not abort schedule response
            print(f"Warning: Failed to save history to DB: {db_err}")

        return jsonify(result), 200

    except Exception as e:
        return jsonify({"error": f"Scheduling error: {str(e)}"}), 500


@schedule_bp.route("/anomalies", methods=["POST"])
def check_anomalies():
    """AI Anomaly & Memory Leak Detection Endpoint"""
    data = request.get_json() or {}
    tasks = data.get("tasks", [])
    try:
        predictor = get_ai_predictor()
        anomalies = predictor.detect_anomalies(tasks)
        return jsonify({
            "status": "success",
            "anomalies": anomalies,
            "detected_count": len([a for a in anomalies if a["is_anomaly"]])
        }), 200
    except Exception as e:
        return jsonify({"error": f"Anomaly detection failed: {str(e)}"}), 500


@schedule_bp.route("/security/threats", methods=["GET", "POST"])
def analyze_security_threats():
    """
    Real-Time AI Cyber Security Threat & Crypto-Jacking Analysis Endpoint.
    Analyzes task characteristics, CPU bursts, and mining signatures.
    Returns AI Threat Scores (0 - 100%) and isolation recommendations.
    """
    data = (request.get_json(silent=True) or {}) if request.method == "POST" else {}
    tasks = data.get("tasks", [])

    # If no tasks sent in POST, or if GET, analyze current live system processes via stateful LiveOSMonitor
    if not tasks:
        try:
            procs = get_os_monitor().sample_processes(limit=15, include_connections=True)
            tasks = [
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
        except Exception:
            tasks = []

    try:
        predictor = get_ai_predictor()
        report = predictor.detect_security_threats(tasks)
        return jsonify({
            "status": "success",
            "security": report
        }), 200
    except Exception as e:
        return jsonify({"error": f"Security threat analysis failed: {str(e)}"}), 500


@schedule_bp.route("/security/quarantine", methods=["POST"])
def quarantine_process():
    """
    Quarantines or throttles a detected rogue crypto-miner or malicious process (and its child tree).
    Isolates task from active CPU ready queue, pins to last core + sets Idle priority, or terminates.
    """
    data = request.get_json() or {}
    task_name = data.get("name", "Unknown Task")
    pid = data.get("pid")
    action = data.get("action", "quarantine").lower()  # quarantine, throttle, suspend, resume, terminate
    include_tree = bool(data.get("include_tree", True))

    terminated = False
    tree_result = None
    system_message = f"Process '{task_name}' isolated from CPU scheduling queue."

    if pid:
        try:
            pid_int = int(pid)
            if include_tree:
                tree_result = get_os_monitor().quarantine_process_tree(pid_int, action=action)
                terminated = action == "terminate" and tree_result.get("affected_count", 0) > 0
                system_message = (
                    f"{action.title()} applied across {tree_result.get('affected_count', 0)} OS process(es) "
                    f"for '{task_name}' (Root PID {pid_int})."
                )
            elif action == "terminate":
                psutil.Process(pid_int).terminate()
                terminated = True
                system_message = f"Process '{task_name}' (PID {pid_int}) terminated successfully."
        except PermissionError as p_err:
            return jsonify({"error": str(p_err)}), 403
        except Exception as kill_err:
            system_message = f"Notice: OS action on PID {pid} skipped ({str(kill_err)}). Task quarantined in scheduler."

    return jsonify({
        "status": "success",
        "action_taken": action,
        "task_name": task_name,
        "pid": pid,
        "quarantined": True,
        "terminated": terminated,
        "tree_result": tree_result,
        "message": system_message,
        "scheduler_action": "Priority demoted to lowest level (5 / Idle). Isolated from CPU Ready Queue."
    }), 200


@schedule_bp.route("/compare", methods=["POST"])
def compare_algorithms_route():
    """Compares all scheduling algorithms on the provided task list"""
    data = request.get_json() or {}
    tasks = data.get("tasks", [])
    time_quantum = data.get("time_quantum", 2)
    context_switch_cost = float(data.get("context_switch_cost", 0.0) or 0.0)
    power_mode = (data.get("power_mode") or "balanced").strip().lower()

    if not isinstance(tasks, list) or len(tasks) == 0:
        return jsonify({"error": "Task list must contain at least 1 task"}), 400

    try:
        # Pre-validate burst
        predictor = get_ai_predictor()
        validated = []
        for i, t in enumerate(tasks):
            name = str(t.get("name") or f"P{i+1}").strip()
            burst = int(t.get("burst", 0))
            if burst <= 0:
                burst = predictor.predict_task({"name": name})["predicted_burst"]
            validated.append({
                "name": name,
                "arrival": max(0, int(t.get("arrival", 0))),
                "burst": max(1, burst),
                "priority": max(1, int(t.get("priority", 1)))
            })

        comparison = compare_all_algorithms(
            validated,
            time_quantum=time_quantum,
            context_switch_cost=context_switch_cost,
            power_mode=power_mode
        )
        return jsonify(comparison), 200
    except Exception as e:
        return jsonify({"error": f"Comparison failed: {str(e)}"}), 500


@schedule_bp.route("/history", methods=["GET"])
def get_history():
    """Fetches recent scheduling execution history"""
    try:
        limit = request.args.get("limit", 50, type=int)
        db_session = get_db_session()
        entries = (
            db_session.query(ScheduleHistory)
            .order_by(ScheduleHistory.id.desc())
            .limit(limit)
            .all()
        )
        return jsonify({
            "status": "success",
            "count": len(entries),
            "history": [e.to_dict() for e in entries]
        }), 200
    except Exception as e:
        return jsonify({"error": f"Failed to retrieve history: {str(e)}"}), 500


@schedule_bp.route("/history/<int:history_id>", methods=["DELETE"])
def delete_history_entry(history_id):
    """Deletes a single history record by ID"""
    try:
        db_session = get_db_session()
        entry = db_session.query(ScheduleHistory).filter_by(id=history_id).first()
        if not entry:
            return jsonify({"error": f"History entry #{history_id} not found"}), 404

        db_session.delete(entry)
        db_session.commit()
        return jsonify({"status": "success", "message": f"Deleted history entry #{history_id}"}), 200
    except Exception as e:
        return jsonify({"error": f"Failed to delete history: {str(e)}"}), 500


@schedule_bp.route("/history/clear", methods=["DELETE"])
def clear_all_history():
    """Clears all history records"""
    try:
        db_session = get_db_session()
        db_session.query(ScheduleHistory).delete()
        db_session.commit()
        return jsonify({"status": "success", "message": "All history cleared"}), 200
    except Exception as e:
        return jsonify({"error": f"Failed to clear history: {str(e)}"}), 500


@schedule_bp.route("/system-processes", methods=["GET"])
def get_live_system_processes():
    """
    Fetches real running system processes via stateful LiveOSMonitor (non-zero CPU%, I/O KB/s, Net, Trees).
    Zero dummy data: directly reflects live OS kernel state.
    """
    try:
        limit = request.args.get("limit", 15, type=int)
        offset = request.args.get("offset", 0, type=int)
        monitor = get_os_monitor()
        top_procs = monitor.sample_processes(limit=limit, include_connections=True)
        suggested_tasks = monitor.get_scheduler_tasks_from_os(limit=min(limit, 8), offset=offset)

        return jsonify({
            "status": "success",
            "count": len(top_procs),
            "processes": top_procs,
            "suggested_tasks": suggested_tasks,
            "hardware_telemetry": monitor.get_hardware_telemetry(),
        }), 200
    except Exception as e:
        return jsonify({"error": f"Failed to inspect system processes: {str(e)}"}), 500


def extract_live_device_apps_and_files(client_device=None, client_tabs=None, client_files=None, limit=20):
    """
    Inspects and aggregates all open applications, browser tabs, and active files on this device.
    Combines psutil host inspection with client-granted folder/tab data and mobile telemetry.
    """
    client_device = client_device or {}
    client_tabs = client_tabs or []
    client_files = client_files or []
    is_mobile = bool(client_device.get("is_mobile", False))
    ram_gb = float(client_device.get("device_memory_gb", 6.0 if is_mobile else 16.0))

    apps = []
    files = []
    seen_files = set()

    # 1. Attach client-selected directory files if user granted file access
    for cf in client_files:
        files.append({
            "name": cf.get("name", "Unknown File"),
            "path": cf.get("path", cf.get("name", "")),
            "size_bytes": cf.get("size", 0),
            "size_str": f"{round(cf.get('size', 0) / 1024, 1)} KB" if cf.get("size", 0) < 1048576 else f"{round(cf.get('size', 0) / 1048576, 2)} MB",
            "type": cf.get("type") or "File",
            "extension": cf.get("name", "").split(".")[-1].lower() if "." in cf.get("name", "") else "file",
            "app": "User Workspace",
            "status": "Active / Loaded",
            "last_modified": cf.get("last_modified") or "Recently"
        })

    # 2. Attach client open browser tabs as active applications
    for idx, tab in enumerate(client_tabs):
        title = (tab.get("title") or "Chrome Tab").strip()
        clean_title = title[:40] + ("..." if len(title) > 40 else "")
        apps.append({
            "pid": tab.get("id") or (2000 + idx),
            "name": clean_title,
            "category": "Web Browser Tab",
            "memory_mb": round(65.0 + (idx * 18.0), 1),
            "cpu_percent": 1.2 if tab.get("active") else 0.2,
            "status": "Active Foreground" if tab.get("active") else "Background Tab",
            "is_active": tab.get("active", False),
            "url": tab.get("url", ""),
            "threads": 4
        })

    # 3. Extract host system processes and open files via psutil (if available on local host)
    try:
        for p in psutil.process_iter(['pid', 'name', 'memory_info', 'cpu_percent', 'status', 'num_threads']):
            try:
                info = p.info
                name = info.get('name') or ''
                nl = name.lower()

                # Categorize apps
                cat = 'Application'
                if any(k in nl for k in ['chrome', 'edge', 'firefox', 'brave', 'safari', 'browser']): cat = 'Web Browser'
                elif any(k in nl for k in ['code', 'studio', 'notepad', 'antigravity', 'cursor', 'pycharm', 'sublime', 'atom']): cat = 'Code Editor'
                elif any(k in nl for k in ['discord', 'telegram', 'whatsapp', 'slack', 'teams', 'zoom', 'skype']): cat = 'Communication'
                elif any(k in nl for k in ['spotify', 'vlc', 'obs', 'music', 'video', 'player']): cat = 'Media Player'
                elif any(k in nl for k in ['explorer', 'cmd', 'powershell', 'terminal', 'bash']): cat = 'System UI'

                mem_mb = round(info['memory_info'].rss / (1024 * 1024), 1) if info.get('memory_info') else 0
                cpu = info.get('cpu_percent') or 0.0

                if (mem_mb > 35 or cat != 'Application') and len(apps) < 30:
                    apps.append({
                        'pid': info['pid'],
                        'name': name,
                        'category': cat,
                        'memory_mb': mem_mb,
                        'cpu_percent': cpu,
                        'status': info.get('status') or 'running',
                        'threads': info.get('num_threads') or 1
                    })

                if len(files) < 25:
                    try:
                        for f in p.open_files():
                            fp = f.path
                            if fp and fp not in seen_files:
                                seen_files.add(fp)
                                fname = fp.split('\\')[-1] if '\\' in fp else fp.split('/')[-1]
                                ext = fname.split('.')[-1].lower() if '.' in fname else 'bin'
                                files.append({
                                    'name': fname,
                                    'path': fp,
                                    'extension': ext,
                                    'app': name,
                                    'pid': info['pid'],
                                    'size_str': 'Active File',
                                    'status': 'Active in Memory',
                                    'type': f'{ext.upper()} File'
                                })
                    except Exception:
                        pass
            except Exception:
                continue
    except Exception:
        pass

    # 4. Ground remaining entries purely in live host psutil processes (never hardcoded fake apps/files)
    if len(apps) < 6:
        try:
            for p in get_os_monitor().sample_processes(limit=limit, include_connections=False):
                if any(a.get("pid") == p["pid"] for a in apps):
                    continue
                apps.append({
                    "pid": p["pid"],
                    "name": p["name"],
                    "category": "OS Process",
                    "memory_mb": p["memory_mb"],
                    "cpu_percent": p["cpu_percent"],
                    "status": p["status"],
                    "threads": p["threads"],
                    "io_read_kbps": p["io_read_kbps"],
                    "io_write_kbps": p["io_write_kbps"],
                })
        except Exception:
            pass

    # Sort apps by memory
    apps.sort(key=lambda x: x.get("memory_mb", 0), reverse=True)
    return apps[:limit], files


@schedule_bp.route("/device/apps-and-files", methods=["GET", "POST"])
def get_device_apps_and_files():
    """
    Device Inspection Endpoint.
    When granted access, returns complete details of all active running apps, tabs, and open files on this device.
    """
    data = request.get_json(silent=True) or {}
    client_device = data.get("client_device") or {}
    client_tabs = data.get("tabs") or []
    client_files = data.get("files") or []

    apps, files = extract_live_device_apps_and_files(
        client_device=client_device,
        client_tabs=client_tabs,
        client_files=client_files
    )

    return jsonify({
        "status": "success",
        "permission_granted": True,
        "platform": client_device.get("platform", "Unknown Platform"),
        "apps_count": len(apps),
        "files_count": len(files),
        "apps": apps,
        "files": files
    }), 200


def get_live_chrome_system_processes():
    """Extracts all live chrome.exe processes with detailed OS metrics from Windows"""
    processes = []
    total_rss_bytes = 0
    total_cpu = 0.0

    for p in psutil.process_iter(['pid', 'name', 'cpu_percent', 'memory_info', 'create_time', 'cmdline', 'num_threads']):
        try:
            info = p.info
            name = (info.get('name') or '').lower()
            if 'chrome' not in name:
                continue

            cmd_list = info.get('cmdline') or []
            cmd = ' '.join(cmd_list)

            ptype = 'Browser Core'
            category = 'core'
            if '--type=renderer' in cmd:
                ptype = 'Tab Renderer'
                category = 'tab'
            elif '--type=gpu-process' in cmd:
                ptype = 'GPU Acceleration'
                category = 'gpu'
            elif '--type=utility' in cmd:
                if 'network.mojom' in cmd or 'network' in cmd:
                    ptype = 'Network Service'
                    category = 'network'
                elif 'audio' in cmd:
                    ptype = 'Audio Service'
                    category = 'audio'
                elif 'storage' in cmd:
                    ptype = 'Storage Service'
                    category = 'storage'
                else:
                    ptype = 'Utility Service'
                    category = 'utility'
            elif '--type=crashpad-handler' in cmd:
                ptype = 'Crash Reporter'
                category = 'helper'
            elif '--type=extension' in cmd:
                ptype = 'Extension Worker'
                category = 'extension'

            mem_bytes = info['memory_info'].rss if info.get('memory_info') else 0
            total_rss_bytes += mem_bytes
            mem_mb = round(mem_bytes / (1024 * 1024), 1)

            cpu = info.get('cpu_percent') or 0.0
            total_cpu += cpu

            threads = info.get('num_threads') or 1
            create_time = info.get('create_time') or 0

            processes.append({
                'pid': info['pid'],
                'type': ptype,
                'category': category,
                'memory_mb': mem_mb,
                'cpu_percent': round(cpu, 1),
                'threads': threads,
                'create_time': create_time
            })
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue

    processes.sort(key=lambda x: x['memory_mb'], reverse=True)
    total_mem_mb = round(total_rss_bytes / (1024 * 1024), 1)
    total_mem_gb = round(total_mem_mb / 1024.0, 2)

    return {
        'total_processes': len(processes),
        'total_memory_mb': total_mem_mb,
        'total_memory_gb': total_mem_gb,
        'total_cpu_percent': round(total_cpu, 1),
        'processes': processes
    }


@schedule_bp.route("/chrome/metrics", methods=["GET"])
def get_chrome_metrics():
    """
    Returns real-time aggregate Chrome statistics from the host system.
    Shows actual RAM in MB/GB, actual CPU %, and every individual chrome.exe process.
    """
    try:
        data = get_live_chrome_system_processes()
        return jsonify({
            "status": "success",
            "chrome_metrics": data
        }), 200
    except Exception as e:
        return jsonify({"error": f"Failed to fetch Chrome metrics: {str(e)}"}), 500


@schedule_bp.route("/chrome/sync", methods=["POST"])
def sync_chrome_tabs_and_processes():
    """
    Real-Time Chrome Synchronization Endpoint.
    Merges actual open Chrome tabs from the extension with real chrome.exe system processes.
    Generates real scheduling tasks directly from the user's active browser!
    """
    data = request.get_json() or {}
    extension_tabs = data.get("tabs", [])
    client_device = data.get("client_device") or {}

    system_chrome = get_live_chrome_system_processes()
    procs = system_chrome.get("processes", [])

    real_tasks = []
    is_mobile = bool(client_device.get("is_mobile", False))
    ram_gb = float(client_device.get("device_memory_gb", 6.0 if is_mobile else 16.0))
    cores = int(client_device.get("hardware_concurrency", 8 if is_mobile else 4))
    heap_mb = float(client_device.get("used_heap_mb", 48.0))
    storage_quota_gb = float(client_device.get("storage_quota_gb", 64.0 if is_mobile else 256.0))

    if False:
        pass
    else:
        renderers = [p for p in procs if p["type"] == "Tab Renderer"]
        gpu_proc = next((p for p in procs if p["type"] == "GPU Acceleration"), None)
        core_proc = next((p for p in procs if p["type"] == "Browser Core"), None)
        net_proc = next((p for p in procs if p["type"] == "Network Service"), None)

        # 1. Add Browser Core if found
        if core_proc:
            real_tasks.append({
                "name": f"Chrome Core (PID {core_proc['pid']})",
                "arrival": 0,
                "burst": max(2, min(8, int(round(core_proc['memory_mb'] / 35.0)))),
                "priority": 1,
                "pid": core_proc["pid"],
                "memory_mb": core_proc["memory_mb"],
                "cpu_percent": core_proc["cpu_percent"],
                "process_type": "Browser Core",
                "is_real_chrome": True
            })

        # 2. Add GPU Acceleration if found
        if gpu_proc:
            real_tasks.append({
                "name": f"Chrome GPU (PID {gpu_proc['pid']})",
                "arrival": 0,
                "burst": max(2, min(10, int(round(gpu_proc['memory_mb'] / 30.0)))),
                "priority": 1,
                "pid": gpu_proc["pid"],
                "memory_mb": gpu_proc["memory_mb"],
                "cpu_percent": gpu_proc["cpu_percent"],
                "process_type": "GPU Hardware",
                "is_real_chrome": True
            })

        # 3. Add Network Service if found
        if net_proc:
            real_tasks.append({
                "name": f"Chrome Network (PID {net_proc['pid']})",
                "arrival": 1,
                "burst": max(1, min(6, int(round(net_proc['memory_mb'] / 25.0)))),
                "priority": 2,
                "pid": net_proc["pid"],
                "memory_mb": net_proc["memory_mb"],
                "cpu_percent": net_proc["cpu_percent"],
                "process_type": "Network Service",
                "is_real_chrome": True
            })

        # 4. If extension sent real tabs, map real tabs with actual memory
        if extension_tabs:
            for idx, tab in enumerate(extension_tabs):
                title = (tab.get("title") or "Chrome Tab").strip()
                clean_title = title[:35] + ("..." if len(title) > 35 else "")
                url = tab.get("url", "")
                is_active = tab.get("active", False)
                is_audible = tab.get("audible", False)

                matched_proc = renderers[idx] if idx < len(renderers) else None
                mem_mb = matched_proc["memory_mb"] if matched_proc else round(60 + (idx * 15), 1)
                pid = matched_proc["pid"] if matched_proc else None

                url_lower = url.lower()
                if is_audible or "youtube" in url_lower or "netflix" in url_lower or "spotify" in url_lower:
                    burst = max(6, min(14, int(round(mem_mb / 20.0))))
                    priority = 1
                elif is_active:
                    burst = max(4, min(12, int(round(mem_mb / 25.0))))
                    priority = 1
                elif any(k in url_lower for k in ["github", "stackoverflow", "docs", "chatgpt"]):
                    burst = max(3, min(8, int(round(mem_mb / 30.0))))
                    priority = 2
                else:
                    burst = max(2, min(6, int(round(mem_mb / 40.0))))
                    priority = 3

                real_tasks.append({
                    "name": f"Tab: {clean_title}",
                    "arrival": idx + 1,
                    "burst": burst,
                    "priority": priority,
                    "pid": pid,
                    "memory_mb": mem_mb,
                    "cpu_percent": matched_proc["cpu_percent"] if matched_proc else 0.0,
                    "is_active": is_active,
                    "is_audible": is_audible,
                    "tab_id": tab.get("id"),
                    "url": url,
                    "process_type": "Tab Renderer",
                    "is_real_chrome": True
                })
        elif len(renderers) > 0:
            # If running locally on PC with active system chrome processes
            for idx, r in enumerate(renderers[:8]):
                burst = max(2, min(15, int(round(r["memory_mb"] / 20.0 + r["cpu_percent"] * 1.2))))
                real_tasks.append({
                    "name": f"Chrome Renderer (PID {r['pid']})",
                    "arrival": idx + 1,
                    "burst": burst,
                    "priority": 1 if idx == 0 else (2 if r["memory_mb"] > 100 else 3),
                    "pid": r["pid"],
                    "memory_mb": r["memory_mb"],
                    "cpu_percent": r["cpu_percent"],
                    "process_type": "Tab Renderer",
                    "is_real_chrome": True
                })
        else:
            # No Chrome renderer active right now -> populate strictly from live running host OS processes via psutil!
            real_tasks = get_os_monitor().get_scheduler_tasks_from_os(limit=6)

        if system_chrome["total_processes"] > 0:
            summary_ram_gb = system_chrome["total_memory_gb"]
            summary_ram_mb = system_chrome["total_memory_mb"]
            summary_procs = system_chrome["total_processes"]
            summary_cpu = system_chrome["total_cpu_percent"]
        else:
            summary_ram_gb = ram_gb
            summary_ram_mb = round(ram_gb * 1024, 1)
            summary_procs = cores
            summary_cpu = round(heap_mb / 25.0, 1)

    # Attach Real-Time Cyber Security Threat Analysis
    security_report = None
    try:
        predictor = get_ai_predictor()
        security_report = predictor.detect_security_threats(real_tasks)
    except Exception:
        pass

    return jsonify({
        "status": "success",
        "chrome_summary": {
            "total_processes": summary_procs,
            "total_memory_mb": summary_ram_mb,
            "total_memory_gb": summary_ram_gb,
            "total_cpu_percent": summary_cpu,
            "used_heap_mb": heap_mb,
            "storage_quota_gb": storage_quota_gb,
            "platform": client_device.get("platform", "Mobile Chrome" if is_mobile else "Desktop Browser"),
            "tabs_synced": len(real_tasks)
        },
        "tasks": real_tasks,
        "security": security_report,
        "device_telemetry": client_device
    }), 200


def call_llm_api(query, context, api_key=None):
    """
    Calls Google Gemini API or OpenAI API for dynamic, deep answers to ANY process question.
    """
    import os
    import urllib.request
    key = (api_key or os.environ.get("GEMINI_API_KEY") or os.environ.get("OPENAI_API_KEY") or "").strip()
    if not key:
        return None

    prompt = (
        "You are Schedulo AI, an expert Operating Systems Process Scheduler and CPU Simulation Tutor created by Muhammad Asif for 'AI Process Scheduler'.\n"
        f"Live App Context:\n"
        f"- Selected Algorithm: {context.get('algorithm')}\n"
        f"- CPU Architecture: {context.get('num_cores')} Cores SMP\n"
        f"- Active Task Queue: {context.get('tasks_summary')}\n"
        f"- Resource Leaks / Anomalies: {context.get('anomalies_summary')}\n\n"
        f"User Question: {query}\n\n"
        "Instructions:\n"
        "Answer clearly, accurately, and authoritatively in friendly Roman Urdu / Urdu with technical terms in English (e.g. CPU, Gantt, Burst Time, Throughput, Turnaround Time). Use bold formatting and emojis. Keep explanations educational, concise, and directly relevant to the user's question."
    )

    # 1. Try Google Gemini API (gemini-2.5-flash with fallback to gemini-2.0-flash)
    if not key.startswith("sk-"):
        for model_name in ("gemini-2.5-flash", "gemini-2.0-flash"):
            try:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={key}"
                payload = json.dumps({
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"temperature": 0.4, "maxOutputTokens": 600}
                }).encode("utf-8")
                req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"})
                with urllib.request.urlopen(req, timeout=8) as response:
                    res_data = json.loads(response.read().decode("utf-8"))
                    candidates = res_data.get("candidates", [])
                    if candidates:
                        parts = candidates[0].get("content", {}).get("parts", [])
                        if parts:
                            return parts[0].get("text")
            except Exception as e:
                print(f"Gemini API attempt ({model_name}) notice: {e}")

    # 2. Try OpenAI API
    if key.startswith("sk-") or "openai" in key.lower():
        try:
            url = "https://api.openai.com/v1/chat/completions"
            payload = json.dumps({
                "model": "gpt-3.5-turbo",
                "messages": [
                    {"role": "system", "content": "You are Schedulo AI, an expert OS CPU process scheduling tutor. Answer in friendly Roman Urdu with emojis."},
                    {"role": "user", "content": prompt}
                ],
                "max_tokens": 500,
                "temperature": 0.4
            }).encode("utf-8")
            req = urllib.request.Request(url, data=payload, headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {key}"
            })
            with urllib.request.urlopen(req, timeout=6) as response:
                res_data = json.loads(response.read().decode("utf-8"))
                return res_data["choices"][0]["message"]["content"]
        except Exception as e:
            print(f"OpenAI API attempt notice: {e}")

    return None


@schedule_bp.route("/assistant/chat", methods=["POST"])
def assistant_chat():
    """
    Interactive AI Process Tutor & Assistant Bot Endpoint
    Powered by live LLM API (Gemini/OpenAI) with instantaneous OS Knowledge Fallback.
    """
    data = request.get_json() or {}
    query = str(data.get("message") or data.get("question") or "").strip()
    algorithm = str(data.get("algorithm") or "ai").strip().lower()
    num_cores = int(data.get("num_cores", 4))
    tasks = data.get("tasks", [])
    anomalies = data.get("anomalies", [])
    api_key = data.get("api_key")

    if not query:
        return jsonify({
            "response": "Hello! Main Schedulo AI Tutor hoon. Aap mujhse AI Model, Candlesticks, Multi-Core SMP, Deadlocks, ya kisi bhi process question ke mutaliq pooch sakte hain!"
        }), 200

    tasks_summary = ", ".join([f"{t.get('name')}(Burst:{t.get('burst')}s)" for t in tasks[:5]]) if tasks else "None"
    anomalies_summary = f"{len([a for a in anomalies if a.get('is_anomaly')])} leaks detected" if anomalies else "All healthy"

    context = {
        "algorithm": algorithm,
        "num_cores": num_cores,
        "tasks_summary": tasks_summary,
        "anomalies_summary": anomalies_summary
    }

    # 1. If LLM API key is present, get real live LLM answer!
    llm_reply = call_llm_api(query, context, api_key)
    if llm_reply:
        return jsonify({
            "status": "success",
            "source": "live_llm_api",
            "response": llm_reply
        }), 200

    query_lower = query.lower()

    # 2. Comprehensive OS Knowledge Engine
    if any(k in query_lower for k in ["ai model", "ai kya kar raha", "model kya kar", "random forest", "ml", "predict"]):
        reply = (
            "🧠 **AI Model Yahan Kya Kar Raha Hai?**\n\n"
            "Humara backend **Random Forest Regressor** Machine Learning pipeline use karta hai jo `backend/data/model.pkl` par train hua hai:\n\n"
            "1. **Burst Time Prediction:** Process ke naam, RAM usage, aur CPU history se predict karta hai ke process CPU par kitne seconds (`burst`) lega.\n"
            "2. **Smart Priority Ranking:** High-load processes (jaise 4K Video Renderers ya GPU tabs) ko prioritize karta hai taake system freeze na ho.\n"
            "3. **Dynamic Workload Clustering:** Process ko Interactive, CPU-Heavy, Streaming, ya Background categories mein classify karta hai.\n\n"
            "Is se OS classical FCFS ki tarah andha scheduling nahi karta, balki ML se intelligent decisions leta hai!"
        )

    elif any(k in query_lower for k in ["candle", "candlestick", "red", "green", "bull", "bear", "siren"]):
        reply = (
            "🕯️ **Candlestick Visualizer Ka Kya Matlab Hai?**\n\n"
            "Trading market ke Bull/Bear concept ko humne OS processes par apply kiya hai:\n\n"
            "- 🟢 **Green (Bull Candle):** Healthy lightweight process (low burst, low RAM tab, background task).\n"
            "- 🔴 **Red (Bear Candle):** Heavy compute task (4K Video stream, WebGL 3D, GPU acceleration ya Priority 1).\n"
            "- ⚡ **Pulsing Green Glow:** Wo process jo currently CPU Core par execute ho raha hai aur burn down ho raha hai.\n"
            "- 🚨 **Red Siren Candle (`.candle-siren`):** Aisa tab jisme AI ne **Memory Leak (>300MB)** ya high CPU loop detect kiya hai!\n"
            "- ⬛ **Dim Green:** Wo process jo successfully complete ho chuka hai."
        )

    elif any(k in query_lower for k in ["multicore", "multi-core", "smp", "core", "cores", "amdahl", "speedup"]):
        reply = (
            f"⚡ **Multi-Core SMP Scheduling ({num_cores} Cores)**\n\n"
            f"Aapka system abhi **{num_cores} Parallel Cores** par load balance kar raha hai:\n\n"
            "1. **Parallel Load Balancer:** Single core ki tarah tasks line mein khare nahi rehte; 4 cores simultaneously tasks ko execute karte hain.\n"
            "2. **Amdahl's Law Speedup Factor ($S$):** Calculate karta hai ke multi-core lagane se system kitne guna tezi se complete hua.\n"
            "3. **Parallel Efficiency ($E\\%$):** Batata hai ke CPU cores ka resource balance kitna effective raha.\n\n"
            "Gantt Chart tab mein aap Core 0, Core 1, Core 2, Core 3 ke alag parallel tracks dekh sakte hain!"
        )

    elif any(k in query_lower for k in ["leak", "freeze", "freezing", "zombie", "discard", "ram reclaim", "memory"]):
        reply = (
            "❄️ **Memory Leak & Chrome Tab Freezing Kaise Kaam Karta Hai?**\n\n"
            "1. **Zombie Detector:** Agar koi Chrome tab background mein chup kar 300MB se zyada RAM khaye, AI us par Siren alert bajata hai.\n"
            "2. **Real Chrome Discard (`chrome.tabs.discard`):** Jab aap `❄️ Freeze` ya `❄️ Reclaim RAM` dabate hain, Chrome us background tab ko RAM se discard kar deta hai.\n"
            "3. **Result:** Tab band nahi hota (URL wahi rehta hai), lekin uski RAM **150-400MB se drop ho kar sirf 8.5MB** reh jati hai! Jab user dubara tab par jaye ga wo instant refresh ho jata hai."
        )

    elif any(k in query_lower for k in ["security", "threat", "crypto", "miner", "mining", "quarantine", "shield", "cryptojack"]):
        reply = (
            "🛡️ **Real-Time Cyber Shield & Crypto-Jacking Detector:**\n\n"
            "Humare scheduler mein built-in **AI Threat Scoring Engine (0 - 100%)** hai jo background mein crypto-miners (Wasm/XMRig) aur DoS resource monopolizers ko pakadta hai:\n\n"
            "1. **Threat Scoring (0-100%):** CPU usage duration, Wasm memory signatures, aur mining keywords se threat level determine hota hai (Safe 🟢, Suspicious 🟡, Critical 🔴).\n"
            "2. **Auto Priority Demotion:** Agar koi process miner detect ho jaye, AI Scheduler uski priority gira kar **Lowest (Priority 5 / Idle)** kar deta hai taake legitimate apps choke na hon!\n"
            "3. **Quarantine Action:** User ek click se rogue process ko Ready Queue se isolate ya terminate kar sakta hai.\n\n"
            "Aap Presets dropdown mein '🚨 Rogue Crypto-Mining Attack' select kar ke iska live demo dekh sakte hain!"
        )

    elif any(k in query_lower for k in ["deadlock", "banker", "starvation", "aging", "semaphore", "mutex", "critical section"]):
        reply = (
            "🔒 **Deadlock, Starvation & Synchronization:**\n\n"
            "- **Deadlock:** Jab 2 ya zyada processes aapas mein ek doosre ke resource release hone ka wait karte hain aur system jam ho jata hai (Coffman Conditions).\n"
            "- **Starvation:** Jab low priority process ko CPU kabhi nahi milta kyunke high priority aate rehte hain.\n"
            "- **Aging Solution:** Waqt ke sath low priority process ki priority barhana taake usay bhi CPU mile.\n"
            "- **Semaphore & Mutex:** Shared resources (RAM, Printer, Database) par race conditions roknay ke liye locks hain."
        )

    elif any(k in query_lower for k in ["context switch", "pcb", "preemption", "preemptive", "non-preemptive"]):
        reply = (
            "🔄 **Context Switching & Preemption:**\n\n"
            "- **Context Switch:** CPU ek running process ko rok kar doosre process ka state (registers, program counter) load karta hai. Isme chhota overhead hota hai.\n"
            "- **Preemptive (e.g. Round Robin):** OS running process ko zabardasti beech mein rok kar doosre ko CPU de sakta hai.\n"
            "- **Non-Preemptive (e.g. FCFS, SJF Non-Preemptive):** Ek dafa process CPU par baith gaya toh jab tak wo khud khatam na ho, CPU nahi chhorta."
        )

    elif any(k in query_lower for k in ["best algorithm", "konsa algorithm", "compare", "fcfs", "sjf", "round robin", "rr", "priority"]):
        reply = (
            "⚖️ **Scheduling Algorithms Ka Khulasa:**\n\n"
            "- **FCFS (First Come First Served):** Jo pehle aaya wo pehle chala. Convoy effect ka masla hota hai.\n"
            "- **SJF (Shortest Job First):** Chhotay jobs pehle chalte hain. Minimum Average Waiting Time deta hai!\n"
            "- **Round Robin (RR):** Har process ko barabar Time Quantum (e.g. 2s) milta hai. Best for multitasking web apps.\n"
            "- **Priority:** Urgent tasks (Priority 1) pehle run hote hain.\n"
            "- ✨ **AI Smart Mode:** ML se dynamic priorities aur burst predict kar ke automatic optimum sequence banata hai.\n\n"
            "Top par **'Compare'** tab par click kar ke aap 5 algorithms ka side-by-side benchmark dekh sakte hain!"
        )

    elif any(k in query_lower for k in ["waiting time", "turnaround", "tat", "wt", "response time", "makespan", "throughput"]):
        reply = (
            "📊 **OS Metrics Explained:**\n\n"
            "- **Waiting Time (WT):** Process ne ready queue mein kitna intezar kiya (`WT = TAT - Burst`).\n"
            "- **Turnaround Time (TAT):** Process submit hone se complete hone tak total kitna waqt laga (`TAT = Completion - Arrival`).\n"
            "- **Response Time (RT):** Process ko CPU pehli dafa milne mein kitna waqt laga.\n"
            "- **Makespan:** Saare processes complete hone ka total time.\n"
            "- **Throughput:** Fil waqt kitne processes fi unit waqt complete ho rahe hain (`Throughput = Tasks / Makespan`)."
        )

    elif any(k in query_lower for k in ["hi", "hello", "salam", "kese ho", "kaise ho", "who are you", "kon ho"]):
        reply = (
            "👋 **Assalam-o-Alaikum!** Main **Schedulo AI Tutor** hoon.\n\n"
            "Maine Muhammad Asif ke **AI Process Scheduler** ke liye design kiya gaya hai. Main aapko OS scheduling, Machine Learning predictions, Multi-Core SMP, aur live Chrome monitoring explain karne ke liye 24/7 online hoon.\n\n"
            "Aap mujhse process ka koi bhi sawal pooch sakte hain!"
        )

    else:
        active_names = [t.get("name") for t in tasks[:3]]
        reply = (
            f"💡 **Schedulo AI Tutor Answer:**\n\n"
            f"Aapne poocha: *\"{query}\"*\n\n"
            f"Filhal aapka system **{algorithm.upper()}** algorithm par **{num_cores} Cores** ke sath set hai. Queue mein **{len(tasks)} processes** hain"
            + (f" (e.g. {', '.join(active_names)})" if active_names else "") + ".\n\n"
            "Process scheduling ke mutaliq aap mujhse in topics par tafseel se pooch sakte hain:\n"
            "- *'AI Model yahan kya kar raha hai?'*\n"
            "- *'Deadlocks aur Starvation kaise hoti hai?'*\n"
            "- *'Preemptive aur Non-Preemptive mein kya farq hai?'*\n"
            "- *'Candlesticks aur Tab Freezing ka kya scene hai?'*"
        )

    return jsonify({
        "status": "success",
        "source": "knowledge_engine",
        "response": reply
    }), 200


# =====================================================================
# APP DOWNLOAD & INSTALLATION ROUTES
# =====================================================================

@schedule_bp.route("/download/info", methods=["GET"])
def get_download_info():
    """Returns metadata about available downloadable packages and install methods"""
    ext_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "extension"))
    ext_files = []
    if os.path.exists(ext_dir):
        for root, _, files in os.walk(ext_dir):
            for f in files:
                ext_files.append(os.path.relpath(os.path.join(root, f), ext_dir))

    return jsonify({
        "status": "success",
        "app_name": "AI Process Scheduler",
        "version": "1.0.0",
        "author": "Muhammad Asif",
        "packages": {
            "extension": {
                "name": "Chrome / Edge Extension Package",
                "format": "ZIP",
                "download_url": "/api/download/extension",
                "files_count": len(ext_files),
                "install_guide": [
                    "Download and unzip AI_Process_Scheduler_Extension.zip",
                    "Open Chrome or Edge and navigate to chrome://extensions (or edge://extensions)",
                    "Toggle Developer mode to ON in the top right corner",
                    "Click 'Load unpacked' in the top left and select the unzipped folder"
                ]
            },
            "pwa": {
                "name": "Progressive Web App (Standalone Desktop App)",
                "format": "PWA Native Install",
                "supported_browsers": ["Google Chrome", "Microsoft Edge", "Brave", "Chrome Android"],
                "features": ["Runs in standalone window", "Taskbar icon", "No address bar", "Fast offline-ready UI"]
            },
            "project": {
                "name": "Complete Project Source Bundle",
                "format": "ZIP",
                "download_url": "/api/download/project",
                "description": "Full Python Flask backend + Scikit-Learn AI model + Extension + start_server.bat launcher"
            },
            "launcher": {
                "name": "Windows Desktop 1-Click Launcher",
                "format": "BAT",
                "download_url": "/api/download/launcher",
                "description": "Lightweight Windows script that launches the scheduler in standalone app window mode"
            }
        }
    }), 200


@schedule_bp.route("/download/extension", methods=["GET"])
def download_extension_zip():
    """Generates an in-memory ZIP package of the Chrome extension ready to load unpacked"""
    try:
        ext_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "extension"))
        if not os.path.exists(ext_dir):
            return jsonify({"error": "Extension directory not found"}), 404

        memory_file = io.BytesIO()
        with zipfile.ZipFile(memory_file, "w", zipfile.ZIP_DEFLATED) as zf:
            for root, dirs, files in os.walk(ext_dir):
                for file in files:
                    # Skip temporary files
                    if file.startswith(".") or file.endswith(".tmp"):
                        continue
                    file_path = os.path.join(root, file)
                    arcname = os.path.relpath(file_path, ext_dir)
                    zf.write(file_path, arcname)

            # Add README_INSTALL.txt instructions inside the ZIP
            install_guide = (
                "======================================================================\n"
                "  AI PROCESS SCHEDULER - BROWSER EXTENSION INSTALLATION GUIDE\n"
                "  Author: Muhammad Asif\n"
                "======================================================================\n\n"
                "Follow these 4 simple steps to install the extension:\n\n"
                "1. EXTRACT THIS ZIP FILE:\n"
                "   Extract this entire ZIP archive into a permanent folder on your PC\n"
                "   (e.g., C:\\Users\\<YourName>\\Documents\\AI_Scheduler_Extension).\n\n"
                "2. OPEN EXTENSIONS SETTINGS IN YOUR BROWSER:\n"
                "   - Google Chrome: Open a new tab and go to: chrome://extensions\n"
                "   - Microsoft Edge: Open a new tab and go to: edge://extensions\n"
                "   - Brave: Open a new tab and go to: brave://extensions\n\n"
                "3. ENABLE DEVELOPER MODE:\n"
                "   Look at the top-right corner of the Extensions page and toggle\n"
                "   'Developer mode' switch to ON.\n\n"
                "4. LOAD UNPACKED EXTENSION:\n"
                "   In the top-left corner, click the 'Load unpacked' button.\n"
                "   Select the unzipped folder containing 'manifest.json'.\n\n"
                "DONE! The 'AI Process Scheduler' icon will now appear in your browser's\n"
                "extensions toolbar. Click the puzzle icon to pin it for quick 1-click access!\n\n"
                "Backend Connectivity:\n"
                "Make sure your Python Flask backend is running on http://127.0.0.1:5000\n"
                "(Run 'start_server.bat' from the project root).\n"
            )
            zf.writestr("README_INSTALL.txt", install_guide)

        memory_file.seek(0)
        return send_file(
            memory_file,
            mimetype="application/zip",
            as_attachment=True,
            download_name="AI_Process_Scheduler_Extension.zip"
        )
    except Exception as e:
        return jsonify({"error": f"Failed to generate extension zip: {str(e)}"}), 500


@schedule_bp.route("/download/project", methods=["GET"])
def download_project_zip():
    """Generates an in-memory ZIP package of the full project (excluding venv, cache, git)"""
    try:
        project_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
        memory_file = io.BytesIO()

        exclude_dirs = {
            ".git", ".pytest_cache", "__pycache__", "venv", ".venv",
            "env", "build", "dist", ".idea", ".vscode"
        }
        exclude_exts = {".pyc", ".pyo", ".pyd", ".db-journal"}

        with zipfile.ZipFile(memory_file, "w", zipfile.ZIP_DEFLATED) as zf:
            for root, dirs, files in os.walk(project_dir):
                dirs[:] = [d for d in dirs if d not in exclude_dirs and not d.startswith(".")]

                for file in files:
                    ext = os.path.splitext(file)[1].lower()
                    if ext in exclude_exts or file.startswith("."):
                        continue
                    if file == "scheduler.db":
                        continue  # Do not include local user database

                    file_path = os.path.join(root, file)
                    arcname = os.path.join("AI_Process_Scheduler", os.path.relpath(file_path, project_dir))
                    zf.write(file_path, arcname)

        memory_file.seek(0)
        return send_file(
            memory_file,
            mimetype="application/zip",
            as_attachment=True,
            download_name="AI_Process_Scheduler_Full_Package.zip"
        )
    except Exception as e:
        return jsonify({"error": f"Failed to generate project zip: {str(e)}"}), 500


@schedule_bp.route("/download/launcher", methods=["GET"])
def download_launcher_bat():
    """Generates a desktop shortcut batch file to launch the scheduler with 1 click"""
    host = request.host or "127.0.0.1:5000"
    scheme = "https" if request.is_secure else "http"
    target_url = f"{scheme}://{host}"

    bat_content = f"""@echo off
title AI Process Scheduler - Desktop Launcher
cls
echo ======================================================================
echo   Launching AI Process Scheduler Dashboard...
echo   URL: {target_url}
echo ======================================================================
echo.

:: Try opening in Chrome App Mode (standalone clean window without browser UI)
start "" chrome.exe --app="{target_url}" 2>nul
if %ERRORLEVEL% EQU 0 goto done

:: Try opening in Microsoft Edge App Mode
start "" msedge.exe --app="{target_url}" 2>nul
if %ERRORLEVEL% EQU 0 goto done

:: Try opening in Brave Browser App Mode
start "" brave.exe --app="{target_url}" 2>nul
if %ERRORLEVEL% EQU 0 goto done

:: Fallback to system default web browser
start "" "{target_url}"

:done
exit
"""
    return send_file(
        io.BytesIO(bat_content.encode("utf-8")),
        mimetype="application/x-bat",
        as_attachment=True,
        download_name="Launch_AI_Scheduler.bat",
    )


@schedule_bp.route("/download/agent", methods=["GET"])
def download_local_agent_bat():
    """Generates a 1-click Windows Local Agent bootstrapper so a Vercel web visitor can stream their own PC's real-time OS telemetry."""
    host = request.host or "127.0.0.1:5000"
    scheme = "https" if (request.is_secure or request.headers.get("X-Forwarded-Proto") == "https") else "http"
    origin_url = f"{scheme}://{host}"
    download_zip_url = f"{origin_url}/api/download/project"

    bat_content = f"""@echo off
title AI Process Scheduler - Local Real-Time PC Agent
color 0A
echo ======================================================================
echo   AI PROCESS SCHEDULER - LOCAL REAL-TIME PC AGENT
echo   Connects your own Windows PC to: {origin_url}
echo ======================================================================
echo.

set "PORT=5055"
set "AGENT_ROOT=%LOCALAPPDATA%\\AI_Process_Scheduler_Agent"
set "APP_DIR=%AGENT_ROOT%\\AI_Process_Scheduler"
set "ZIP_FILE=%TEMP%\\AI_Process_Scheduler_Agent.zip"
set "PY_EXE="
set "PY_ARGS="

python -c "import sys" >nul 2>nul
if not errorlevel 1 (
    set "PY_EXE=python"
)
if not defined PY_EXE (
    py -3 -c "import sys" >nul 2>nul
    if not errorlevel 1 (
        set "PY_EXE=py"
        set "PY_ARGS=-3"
    )
)
if not defined PY_EXE (
    if exist "%USERPROFILE%\\anaconda3\\python.exe" set "PY_EXE=%USERPROFILE%\\anaconda3\\python.exe"
)
if not defined PY_EXE (
    if exist "%LOCALAPPDATA%\\Programs\\Python\\Python312\\python.exe" set "PY_EXE=%LOCALAPPDATA%\\Programs\\Python\\Python312\\python.exe"
)
if not defined PY_EXE (
    if exist "%LOCALAPPDATA%\\Programs\\Python\\Python311\\python.exe" set "PY_EXE=%LOCALAPPDATA%\\Programs\\Python\\Python311\\python.exe"
)
if not defined PY_EXE (
    echo [ERROR] Python 3.10+ is not installed or not in PATH.
    echo Please install Python from https://www.python.org/downloads/
    echo Check "Add Python to PATH" during installation.
    pause
    exit /b 1
)

echo Using Python: "%PY_EXE%" %PY_ARGS%

if not exist "%APP_DIR%\\backend\\app.py" (
    echo [1/3] Downloading latest AI Process Scheduler Local Agent...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Invoke-WebRequest -Uri '{download_zip_url}' -OutFile '%ZIP_FILE%' -UseBasicParsing"
    if errorlevel 1 (
        echo [ERROR] Failed to download agent package from {download_zip_url}
        pause
        exit /b 1
    )
    if exist "%AGENT_ROOT%" rmdir /s /q "%AGENT_ROOT%"
    mkdir "%AGENT_ROOT%" >nul 2>nul
    echo [2/3] Extracting Local Agent to %AGENT_ROOT%...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -Path '%ZIP_FILE%' -DestinationPath '%AGENT_ROOT%' -Force"
    if errorlevel 1 (
        echo [ERROR] Failed to extract agent archive.
        pause
        exit /b 1
    )
    del /f /q "%ZIP_FILE%" >nul 2>nul
) else (
    echo [1/3] Local Agent already installed at %APP_DIR%
)

cd /d "%APP_DIR%"
echo [3/3] Checking Python dependencies...
"%PY_EXE%" %PY_ARGS% -c "import flask, flask_cors, psutil" >nul 2>nul
if errorlevel 1 (
    echo Installing required packages...
    if exist "requirements.txt" (
        "%PY_EXE%" %PY_ARGS% -m pip install -r requirements.txt
    ) else (
        "%PY_EXE%" %PY_ARGS% -m pip install flask flask-cors psutil numpy pandas scikit-learn joblib sqlalchemy
    )
    if errorlevel 1 (
        echo [ERROR] Failed to install Python dependencies.
        pause
        exit /b 1
    )
)

echo.
echo ======================================================================
echo   Local Agent is starting on http://127.0.0.1:%PORT%
echo   (Dedicated port %PORT% avoids conflicts with other apps on port 5000)
echo   Keep this window open while using the dashboard!
echo   Return to your browser tab and click Allow if prompted.
echo ======================================================================
echo.
start "" "{origin_url}"
"%PY_EXE%" %PY_ARGS% backend/app.py
pause
"""
    return send_file(
        io.BytesIO(bat_content.encode("utf-8")),
        mimetype="application/x-bat",
        as_attachment=True,
        download_name="Connect_My_PC_Agent.bat",
    )


def _get_affinity_cores(proc, total_cores: int) -> list:
    """Safely fetches a process's CPU core affinity list."""
    try:
        cores = proc.cpu_affinity()
        return list(cores) if cores else list(range(total_cores))
    except Exception:
        return list(range(total_cores))


def _format_affinity_label(cores: list, total_cores: int) -> str:
    """Formats CPU affinity list into a readable preset or core range label."""
    if not cores or len(cores) >= total_cores:
        return f"All ({total_cores}C)"
    if len(cores) == 1:
        return f"Core {cores[0]}"
    return f"Cores {','.join(str(c) for c in cores[:4])}{'..' if len(cores) > 4 else ''}"


def _format_nice_label(proc) -> str:
    """Returns a readable priority class string for a psutil process."""
    try:
        nice_val = proc.nice()
        if os.name == "nt":
            mapping = {
                getattr(psutil, "IDLE_PRIORITY_CLASS", 64): "Idle",
                getattr(psutil, "BELOW_NORMAL_PRIORITY_CLASS", 16384): "Below Normal",
                getattr(psutil, "NORMAL_PRIORITY_CLASS", 32): "Normal",
                getattr(psutil, "ABOVE_NORMAL_PRIORITY_CLASS", 32768): "Above Normal",
                getattr(psutil, "HIGH_PRIORITY_CLASS", 128): "High",
                getattr(psutil, "REALTIME_PRIORITY_CLASS", 256): "Realtime",
            }
            return mapping.get(nice_val, f"Class {nice_val}")
        return f"Nice {nice_val}"
    except Exception:
        return "Normal"


@schedule_bp.route("/ai/metrics", methods=["GET"])
def get_ai_model_metrics():
    """Returns RandomForest model accuracy (R2, MAE), feature importances, and validation points."""
    try:
        predictor = get_ai_predictor()
        metrics = predictor.get_model_metrics()
        return jsonify({"status": "success", "metrics": metrics}), 200
    except Exception as e:
        return jsonify({"error": f"Failed to fetch AI metrics: {str(e)}"}), 500


@schedule_bp.route("/ai/retrain", methods=["POST"])
def retrain_ai_model():
    """Online Learning Loop: Retrains the RandomForest predictor using observed telemetry/task samples."""
    data = request.get_json(silent=True) or {}
    samples = data.get("samples", [])
    save_dataset = bool(data.get("save_dataset", True))

    # If no explicit samples passed, synthesize observed live system samples via psutil
    if not samples:
        try:
            for proc in psutil.process_iter(["pid", "name", "cpu_percent", "memory_info"]):
                try:
                    info = proc.info
                    mem = round(info["memory_info"].rss / (1024 * 1024), 1) if info.get("memory_info") else 64.0
                    cpu = float(info.get("cpu_percent") or 1.0)
                    burst = max(1, min(20, int(round((mem / 140.0) + (cpu / 8.0)))))
                    samples.append({
                        "name": info.get("name") or "Live Process",
                        "cpu_percent": max(1.0, cpu),
                        "memory_mb": max(32.0, mem),
                        "priority": 1 if cpu > 6 else 3,
                        "burst": burst
                    })
                    if len(samples) >= 8:
                        break
                except (psutil.NoSuchProcess, psutil.AccessDenied):
                    continue
        except Exception:
            pass

    if not samples:
        samples = get_ai_predictor().collect_live_os_samples(limit=12)

    try:
        predictor = get_ai_predictor()
        report = predictor.retrain_with_feedback(samples, save_dataset=save_dataset)
        return jsonify(report), 200
    except Exception as e:
        return jsonify({"error": f"Retraining failed: {str(e)}"}), 500


@schedule_bp.route("/ai/parse-prompt", methods=["POST"])
def parse_prompt_to_schedule():
    """
    Natural Language 'Prompt-to-Schedule' Generator.
    Converts plain English / Roman Urdu prompt into structured OS tasks, algorithm choice, and core count.
    """
    data = request.get_json(silent=True) or {}
    prompt = str(data.get("prompt") or "").strip()
    if not prompt:
        return jsonify({"error": "Prompt text is required"}), 400

    p_lower = prompt.lower()

    # Detect core count e.g. "on 4 cores", "2 cores", "8 core"
    cores_match = re.search(r"(\d+)\s*core", p_lower)
    num_cores = int(cores_match.group(1)) if cores_match else 4
    num_cores = min(8, max(1, num_cores))

    # Detect preferred algorithm
    rec_alg = "ai"
    if "mlfq" in p_lower or "feedback" in p_lower:
        rec_alg = "mlfq"
    elif "srtf" in p_lower:
        rec_alg = "srtf"
    elif "round robin" in p_lower or re.search(r"\brr\b", p_lower):
        rec_alg = "rr"
    elif "sjf" in p_lower:
        rec_alg = "sjf"
    elif "fcfs" in p_lower:
        rec_alg = "fcfs"
    elif "priority" in p_lower:
        rec_alg = "priority_preemptive" if "preempt" in p_lower else "priority"

    # Workload templates mapped from natural language phrases
    patterns = [
        (["render", "video", "blender", "3d", "encode"], "4K Video Render", 10, 3, 1850, 9.5),
        (["miner", "crypto", "xmrig", "hack", "attack", "malicious"], "Rogue Crypto Miner", 16, 1, 45, 24.0),
        (["api", "auth", "login", "http", "endpoint"], "Urgent Auth API", 2, 1, 64, 1.5),
        (["sql", "db", "database", "query", "postgres"], "Database Query", 5, 1, 480, 4.2),
        (["ml", "train", "model", "ai", "tensor", "neural"], "ML Model Training", 14, 2, 2400, 12.0),
        (["compile", "build", "webpack", "gcc"], "Project Build", 8, 2, 1100, 7.5),
        (["scrape", "crawl", "download", "fetch"], "Web Scraper Worker", 4, 3, 210, 3.0),
        (["backup", "zip", "compress", "archive"], "Archive Backup", 7, 4, 620, 5.0),
        (["tab", "youtube", "chrome", "browser", "stream"], "Chrome Active Tab", 6, 2, 280, 3.8),
    ]

    # Split prompt into clauses by '+', ',', 'and', 'plus'
    clauses = re.split(r"\+|,|\band\b|\bplus\b|\bwith\b", p_lower)
    generated_tasks = []

    for clause in clauses:
        clause = clause.strip()
        if not clause:
            continue

        matched_tpl = None
        for keywords, base_name, def_burst, def_prio, def_mem, def_cpu in patterns:
            if any(k in clause for k in keywords):
                matched_tpl = (base_name, def_burst, def_prio, def_mem, def_cpu)
                break

        if not matched_tpl:
            continue

        base_name, def_burst, def_prio, def_mem, def_cpu = matched_tpl

        # Extract count e.g. "3 urgent api calls"
        count = 1
        cnt_match = re.match(r"^(?:a\s+|an\s+)?(\d+)\b", clause)
        if cnt_match:
            count = min(8, max(1, int(cnt_match.group(1))))

        # Extract arrival time e.g. "at t=2", "arrival 3", "at 4"
        arr_match = re.search(r"(?:t\s*=|arrival\s*=?\s*|at\s+)(\d+)", clause)
        arrival = int(arr_match.group(1)) if arr_match else 0

        # Extract burst e.g. "burst 8"
        burst_match = re.search(r"burst\s*=?\s*(\d+)", clause)
        burst = int(burst_match.group(1)) if burst_match else def_burst
        if "heavy" in clause and not burst_match:
            burst = max(burst, 10)
        elif ("fast" in clause or "quick" in clause or "light" in clause) and not burst_match:
            burst = min(burst, 3)

        # Priority override
        prio_match = re.search(r"prio(?:rity)?\s*=?\s*(\d+)", clause)
        if prio_match:
            prio = max(1, min(5, int(prio_match.group(1))))
        elif "urgent" in clause or "critical" in clause or "high" in clause:
            prio = 1
        elif "low" in clause or "background" in clause:
            prio = 4
        else:
            prio = def_prio

        for c in range(count):
            suffix = f" #{c + 1}" if count > 1 else ""
            generated_tasks.append({
                "name": f"{base_name}{suffix}",
                "arrival": arrival + (c if "stagger" in clause else 0),
                "burst": burst,
                "priority": prio,
                "memory_mb": def_mem,
                "cpu_percent": def_cpu
            })

    # Fallback if prompt had no recognized clause
    if not generated_tasks:
        generated_tasks = [
            {"name": "Urgent Auth API", "arrival": 0, "burst": 2, "priority": 1, "memory_mb": 64, "cpu_percent": 1.5},
            {"name": "4K Video Render", "arrival": 0, "burst": 10, "priority": 3, "memory_mb": 1850, "cpu_percent": 9.5},
            {"name": "Database Query", "arrival": 1, "burst": 4, "priority": 1, "memory_mb": 480, "cpu_percent": 4.2},
            {"name": "Web Scraper Worker", "arrival": 2, "burst": 5, "priority": 4, "memory_mb": 210, "cpu_percent": 3.0},
        ]

    return jsonify({
        "status": "success",
        "prompt": prompt,
        "tasks": generated_tasks,
        "recommended_algorithm": rec_alg,
        "num_cores": num_cores,
        "summary": f"Generated {len(generated_tasks)} task(s) for {num_cores} core(s) using {rec_alg.upper()}."
    }), 200


@schedule_bp.route("/schedule/interrupt", methods=["POST"])
def inject_live_interrupt():
    """
    Chaos / Real-Time Interrupt Injector:
    Mid-simulation at `current_time`, injects an interrupt task, slices remaining bursts of unfinished tasks,
    and dynamically reschedules the remaining timeline from `current_time` onward!
    """
    data = request.get_json() or {}
    current_time = max(0, int(data.get("current_time", 0)))
    algorithm = (data.get("algorithm") or "ai").strip().lower()
    time_quantum = int(data.get("time_quantum", 2) or 2)
    num_cores = int(data.get("num_cores", 1) or 1)
    power_mode = (data.get("power_mode") or "balanced").strip().lower()
    existing_schedule = data.get("current_schedule") or {}
    interrupt_task = data.get("interrupt_task") or {
        "name": "⚡ Kernel Hardware Interrupt",
        "burst": 3,
        "priority": 1,
        "cpu_percent": 12.0,
        "memory_mb": 128.0
    }

    old_gantt = existing_schedule.get("gantt", [])
    old_tasks = existing_schedule.get("tasks", [])

    # 1. Preserve already executed gantt slices up to current_time
    preserved_gantt = []
    executed_per_task = {}
    first_start_per_task = {}

    for g in old_gantt:
        t_name = g.get("task")
        st = float(g.get("start", 0))
        en = float(g.get("end", 0))
        if en <= current_time:
            preserved_gantt.append(dict(g))
            if t_name not in ("IDLE", "CS"):
                executed_per_task[t_name] = executed_per_task.get(t_name, 0) + (en - st)
                first_start_per_task.setdefault(t_name, st)
        elif st < current_time < en:
            done_dur = current_time - st
            preserved_gantt.append({
                **g,
                "end": current_time,
                "duration": done_dur
            })
            if t_name not in ("IDLE", "CS"):
                executed_per_task[t_name] = executed_per_task.get(t_name, 0) + done_dur
                first_start_per_task.setdefault(t_name, st)

    # 2. Collect unfinished tasks with remaining burst >= 1 + inject new interrupt arriving at t=0 relative to current_time
    rem_tasks = []
    completed_tasks = []
    for t in old_tasks:
        name = t["name"]
        done_amt = int(round(executed_per_task.get(name, 0)))
        rem_burst = int(t["burst"]) - done_amt
        if rem_burst <= 0:
            completed_tasks.append(dict(t))
        else:
            rem_tasks.append({
                "name": name,
                "arrival": max(0, int(t["arrival"]) - current_time),
                "burst": rem_burst,
                "priority": int(t.get("priority", 1)),
                "orig_arrival": int(t["arrival"]),
                "orig_burst": int(t["burst"]),
                "memory_mb": t.get("memory_mb", 0),
                "cpu_percent": t.get("cpu_percent", 0.0),
                "quarantined": t.get("quarantined", False)
            })

    # Add interrupt task arriving right now (relative 0 -> absolute current_time)
    int_name = str(interrupt_task.get("name") or "⚡ Live Interrupt")
    if any(r["name"] == int_name for r in rem_tasks) or any(c["name"] == int_name for c in completed_tasks):
        int_name = f"{int_name} (@T={current_time}s)"

    int_burst = max(1, int(interrupt_task.get("burst", 3)))
    int_prio = max(1, int(interrupt_task.get("priority", 1)))
    rem_tasks.append({
        "name": int_name,
        "arrival": 0,
        "burst": int_burst,
        "priority": int_prio,
        "orig_arrival": current_time,
        "orig_burst": int_burst,
        "memory_mb": float(interrupt_task.get("memory_mb", 128.0)),
        "cpu_percent": float(interrupt_task.get("cpu_percent", 12.0)),
        "quarantined": False
    })

    # 3. Reschedule remaining queue from relative t=0 (shifted by current_time)
    if num_cores > 1:
        sub_res = schedule_multicore(rem_tasks, num_cores=num_cores, algorithm=algorithm, power_mode=power_mode)
    elif algorithm == "fcfs":
        sub_res = schedule_fcfs(rem_tasks, power_mode=power_mode)
    elif algorithm == "sjf":
        sub_res = schedule_sjf_non_preemptive(rem_tasks, power_mode=power_mode)
    elif algorithm == "srtf":
        sub_res = schedule_srtf(rem_tasks, power_mode=power_mode)
    elif algorithm == "rr":
        sub_res = schedule_round_robin(rem_tasks, time_quantum, power_mode=power_mode)
    elif algorithm == "priority":
        sub_res = schedule_priority_non_preemptive(rem_tasks, power_mode=power_mode)
    elif algorithm == "priority_preemptive":
        sub_res = schedule_priority_preemptive(rem_tasks, power_mode=power_mode)
    elif algorithm == "mlfq":
        sub_res = schedule_mlfq(rem_tasks, q0=max(1, time_quantum), q1=max(2, time_quantum * 2), power_mode=power_mode)
    else:
        predictor = get_ai_predictor()
        preds = predictor.predict_multiple(rem_tasks)
        sub_res = schedule_ai_mode(rem_tasks, preds, power_mode=power_mode)

    # Shift new gantt blocks by current_time
    shifted_new_gantt = []
    for g in sub_res.get("gantt", []):
        shifted_new_gantt.append({
            **g,
            "start": round(g["start"] + current_time, 1),
            "end": round(g["end"] + current_time, 1),
            "color": "#F43F5E" if g["task"] == int_name else g.get("color", "#3B82F6")
        })

    combined_gantt = preserved_gantt + shifted_new_gantt

    # Recompute unified task metrics
    rem_meta = {r["name"]: r for r in rem_tasks}
    merged_tasks = list(completed_tasks)
    for st_task in sub_res.get("tasks", []):
        name = st_task["name"]
        meta = rem_meta.get(name, {})
        orig_arr = meta.get("orig_arrival", current_time)
        orig_burst = meta.get("orig_burst", st_task["burst"])
        abs_start = first_start_per_task.get(name, round(st_task["start_time"] + current_time, 1))
        abs_end = round(st_task["completion_time"] + current_time, 1)
        tat = round(abs_end - orig_arr, 1)
        wt = round(max(0, tat - orig_burst), 1)
        rt = round(max(0, abs_start - orig_arr), 1)
        merged_tasks.append({
            **st_task,
            "name": name,
            "arrival": orig_arr,
            "burst": orig_burst,
            "start_time": abs_start,
            "completion_time": abs_end,
            "turnaround_time": tat,
            "waiting_time": wt,
            "response_time": rt,
            "color": "#F43F5E" if name == int_name else st_task.get("color", "#3B82F6")
        })

    from scheduler.algorithms import _calculate_summary, _finalize_schedule_payload
    summary = _calculate_summary(merged_tasks, combined_gantt)
    final_res = {
        "algorithm": f"{sub_res.get('algorithm', algorithm)} [Interrupt @T={current_time}s]",
        "order": [g["task"] for g in combined_gantt if g["task"] not in ("IDLE", "CS")],
        "tasks": merged_tasks,
        "gantt": combined_gantt,
        "interrupt_injected": {"name": int_name, "at_time": current_time, "burst": int_burst, "priority": int_prio},
        **summary
    }
    _finalize_schedule_payload(final_res, num_cores=num_cores, power_mode=power_mode)
    return jsonify(final_res), 200


@schedule_bp.route("/system/tune", methods=["POST"])
def tune_windows_process_priority():
    """
    Real Windows OS Priority Tuner & 1-Click Focus Mode (via psutil).
    Protects critical OS kernel processes and safely adjusts user process scheduling priorities.
    """
    data = request.get_json() or {}
    action = (data.get("action") or "set_priority").strip().lower()

    PROTECTED_PROCS = {
        "system", "system idle process", "registry", "smss.exe", "csrss.exe",
        "wininit.exe", "services.exe", "lsass.exe", "svchost.exe", "winlogon.exe",
        "dwm.exe", "explorer.exe", "fontdrvhost.exe"
    }

    if action == "focus_mode":
        tuned = []
        skipped = 0
        below_normal_cls = getattr(psutil, "BELOW_NORMAL_PRIORITY_CLASS", 16384)
        for proc in psutil.process_iter(["pid", "name", "cpu_percent", "memory_info"]):
            try:
                info = proc.info
                pname = (info.get("name") or "").lower()
                pid = info.get("pid")
                if not pid or pid <= 4 or pname in PROTECTED_PROCS or "python" in pname:
                    skipped += 1
                    continue
                mem_mb = round(info["memory_info"].rss / (1024 * 1024), 1) if info.get("memory_info") else 0
                if mem_mb > 150 and any(bg in pname for bg in ("updater", "edge", "teams", "discord", "spotify", "onedrive", "search")):
                    prev_label = _format_nice_label(proc)
                    if os.name == "nt":
                        proc.nice(below_normal_cls)
                    tuned.append({
                        "pid": pid,
                        "name": info.get("name"),
                        "previous": prev_label,
                        "new": "Below Normal",
                        "memory_mb": mem_mb
                    })
                    if len(tuned) >= 6:
                        break
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                skipped += 1
                continue

        return jsonify({
            "status": "success",
            "action": "focus_mode",
            "tuned_count": len(tuned),
            "tuned_processes": tuned,
            "message": f"Viva Focus Mode active: throttled {len(tuned)} background app(s) cleanly (system processes protected)."
        }), 200

    # Single process OS controls: set_priority, set_affinity, suspend, resume
    pid = data.get("pid")
    if not pid:
        return jsonify({"error": "PID is required"}), 400

    try:
        pid_int = int(pid)
        if pid_int <= 4:
            return jsonify({"error": "Protected Windows Kernel PID cannot be modified."}), 403
        if pid_int == os.getpid() and action in ("suspend", "terminate"):
            return jsonify({"error": "Cannot suspend the active AI Process Scheduler backend itself."}), 403

        proc = psutil.Process(pid_int)
        pname = (proc.name() or "").lower()
        if pname in PROTECTED_PROCS:
            return jsonify({"error": f"'{proc.name()}' is a protected Windows OS process."}), 403

        if action == "set_affinity":
            total_cores = psutil.cpu_count(logical=True) or 4
            preset = (data.get("affinity_preset") or "").strip().lower()
            raw_cores = data.get("cores")
            if isinstance(raw_cores, list) and raw_cores:
                target_cores = sorted({max(0, min(total_cores - 1, int(c))) for c in raw_cores})
            elif preset == "core0":
                target_cores = [0]
            elif preset == "half":
                target_cores = list(range(max(1, total_cores // 2)))
            elif preset == "upper_half":
                half = max(1, total_cores // 2)
                target_cores = list(range(half, total_cores)) or [0]
            else:
                target_cores = list(range(total_cores))

            prev_cores = _get_affinity_cores(proc, total_cores)
            proc.cpu_affinity(target_cores)
            new_cores = _get_affinity_cores(proc, total_cores)
            return jsonify({
                "status": "success",
                "action": "set_affinity",
                "pid": pid_int,
                "name": proc.name(),
                "previous_affinity": prev_cores,
                "new_affinity": new_cores,
                "affinity_label": _format_affinity_label(new_cores, total_cores),
                "message": f"Pinned {proc.name()} (PID {pid_int}) to CPU {_format_affinity_label(new_cores, total_cores)}."
            }), 200

        if action == "suspend":
            proc.suspend()
            return jsonify({
                "status": "success",
                "action": "suspend",
                "pid": pid_int,
                "name": proc.name(),
                "process_status": "stopped",
                "message": f"⏸️ Suspended {proc.name()} (PID {pid_int}) — CPU threads paused."
            }), 200

        if action == "resume":
            proc.resume()
            return jsonify({
                "status": "success",
                "action": "resume",
                "pid": pid_int,
                "name": proc.name(),
                "process_status": "running",
                "message": f"▶️ Resumed {proc.name()} (PID {pid_int}) — CPU threads active."
            }), 200

        # Default action: set_priority
        priority_class = (data.get("priority_class") or "normal").strip().lower()
        prev_label = _format_nice_label(proc)
        if os.name == "nt":
            cls_map = {
                "idle": getattr(psutil, "IDLE_PRIORITY_CLASS", 64),
                "below_normal": getattr(psutil, "BELOW_NORMAL_PRIORITY_CLASS", 16384),
                "normal": getattr(psutil, "NORMAL_PRIORITY_CLASS", 32),
                "above_normal": getattr(psutil, "ABOVE_NORMAL_PRIORITY_CLASS", 32768),
                "high": getattr(psutil, "HIGH_PRIORITY_CLASS", 128),
            }
            if priority_class not in cls_map:
                return jsonify({"error": "Invalid priority_class. Use: idle, below_normal, normal, above_normal, high"}), 400
            proc.nice(cls_map[priority_class])
        else:
            unix_map = {"idle": 15, "below_normal": 10, "normal": 0, "above_normal": -5, "high": -10}
            proc.nice(unix_map.get(priority_class, 0))

        new_label = _format_nice_label(proc)
        return jsonify({
            "status": "success",
            "pid": pid_int,
            "name": proc.name(),
            "previous_priority": prev_label,
            "new_priority": new_label,
            "message": f"Updated {proc.name()} (PID {pid_int}) from {prev_label} to {new_label}."
        }), 200
    except psutil.NoSuchProcess:
        return jsonify({"error": f"Process PID {pid} no longer exists."}), 404
    except psutil.AccessDenied:
        return jsonify({"error": f"Access denied for PID {pid} (Administrator privileges required for elevated processes)."}), 403
    except Exception as e:
        return jsonify({"error": f"Failed to tune process: {str(e)}"}), 500


@schedule_bp.route("/system/telemetry", methods=["GET"])
def get_real_system_telemetry():
    """Returns live host hardware sensors: per-core CPU%, frequency, RAM, battery/AC, Disk & Net KB/s."""
    try:
        monitor = get_os_monitor()
        return jsonify({
            "status": "success",
            "telemetry": monitor.get_hardware_telemetry()
        }), 200
    except Exception as e:
        return jsonify({"error": f"Telemetry error: {str(e)}"}), 500


@schedule_bp.route("/system/tree", methods=["GET"])
def get_live_process_tree():
    """Returns live parent->child OS process groups via real psutil ppid relationships."""
    try:
        limit = request.args.get("limit", 25, type=int)
        tree = get_os_monitor().build_process_tree(limit=limit)
        return jsonify({
            "status": "success",
            "count": len(tree),
            "tree": tree
        }), 200
    except Exception as e:
        return jsonify({"error": f"Process tree inspection failed: {str(e)}"}), 500


@schedule_bp.route("/system/throttle", methods=["POST"])
def throttle_windows_process():
    """Starts or stops real duty-cycle CPU throttling (suspend/resume + core-pinning) on a live PID."""
    data = request.get_json() or {}
    pid = data.get("pid")
    if not pid:
        return jsonify({"error": "PID is required"}), 400
    action = (data.get("action") or "start").strip().lower()
    try:
        pid_int = int(pid)
        monitor = get_os_monitor()
        if action == "stop":
            stopped = monitor.stop_duty_cycle_throttle(pid_int)
            return jsonify({"status": "success", "pid": pid_int, "stopped": stopped}), 200
        target_pct = int(data.get("target_cpu_pct", 25))
        dur = float(data.get("duration_sec", 6.0))
        res = monitor.start_duty_cycle_throttle(pid_int, target_cpu_pct=target_pct, duration_sec=dur)
        return jsonify({"status": "success", **res}), 200
    except PermissionError as p_err:
        return jsonify({"error": str(p_err)}), 403
    except psutil.NoSuchProcess:
        return jsonify({"error": f"PID {pid} no longer exists."}), 404
    except psutil.AccessDenied:
        return jsonify({"error": f"Access denied for PID {pid}."}), 403
    except Exception as e:
        return jsonify({"error": f"Throttle failed: {str(e)}"}), 500


@schedule_bp.route("/rl/status", methods=["GET"])
def get_rl_agent_status():
    agent = get_rl_agent()
    return jsonify({
        "status": "success",
        "episodes_trained": agent.episodes_trained,
        "weights": agent.weights,
        "last_reward": agent.last_reward,
        "improvement_vs_fcfs_pct": agent.last_improvement_pct,
        "learning_curve": agent.training_history,
    }), 200


@schedule_bp.route("/rl/train", methods=["POST"])
def train_rl_agent():
    """Trains the Reinforcement Learning Policy Agent on real OS tasks or provided queue."""
    data = request.get_json(silent=True) or {}
    tasks = data.get("tasks")
    episodes = int(data.get("episodes", 120))
    if not tasks:
        tasks = get_os_monitor().get_scheduler_tasks_from_os(limit=10)
    try:
        report = get_rl_agent().train(tasks, episodes=episodes)
        return jsonify(report), 200
    except Exception as e:
        return jsonify({"error": f"RL training failed: {str(e)}"}), 500


@schedule_bp.route("/compare/race", methods=["POST"])
def compare_race_route():
    """Algorithm Grand Prix: runs 5 algorithms synchronously and returns per-second race frames."""
    data = request.get_json(silent=True) or {}
    tasks = data.get("tasks")
    if not tasks:
        tasks = get_os_monitor().get_scheduler_tasks_from_os(limit=6)
    time_quantum = int(data.get("time_quantum", 2) or 2)
    power_mode = (data.get("power_mode") or "balanced").strip().lower()
    if power_mode in ("auto", "auto_green"):
        power_mode = get_os_monitor().get_hardware_telemetry().get("recommended_power_mode", "balanced")
    try:
        race = build_algorithm_race(tasks, time_quantum=time_quantum, power_mode=power_mode)
        return jsonify({"status": "success", **race}), 200
    except Exception as e:
        return jsonify({"error": f"Algorithm race failed: {str(e)}"}), 500


@schedule_bp.route("/schedule/deadlocks", methods=["POST"])
def analyze_deadlocks_route():
    """Detects Wait-For Graph deadlock cycles and Priority Inversion, with optional Priority Inheritance resolution."""
    data = request.get_json(silent=True) or {}
    tasks = data.get("tasks") or []
    auto_resolve = bool(data.get("auto_resolve", False))
    try:
        report = analyze_and_resolve_deadlocks(tasks, auto_resolve=auto_resolve)
        return jsonify({"status": "success", **report}), 200
    except Exception as e:
        return jsonify({"error": f"Deadlock analysis failed: {str(e)}"}), 500


@schedule_bp.route("/schedule/whatif", methods=["POST"])
def what_if_timeline_route():
    """Time-Travel Counterfactual Scrubber: forks remaining timeline from `rewind_time` using `alt_algorithm`."""
    data = request.get_json(silent=True) or {}
    current_schedule = data.get("current_schedule") or {}
    rewind_time = int(data.get("rewind_time", 0) or 0)
    alt_algorithm = (data.get("alt_algorithm") or "ai").strip().lower()
    time_quantum = int(data.get("time_quantum", 2) or 2)
    num_cores = int(data.get("num_cores", 1) or 1)
    power_mode = (data.get("power_mode") or "balanced").strip().lower()
    try:
        res = simulate_what_if(
            current_schedule,
            rewind_time=rewind_time,
            alt_algorithm=alt_algorithm,
            time_quantum=time_quantum,
            num_cores=num_cores,
            power_mode=power_mode,
        )
        return jsonify({"status": "success", **res}), 200
    except Exception as e:
        return jsonify({"error": f"What-If simulation failed: {str(e)}"}), 500


@schedule_bp.route("/autopilot/status", methods=["GET"])
def autopilot_status_route():
    """Returns live Autonomous OS Autopilot Governor status, thresholds, managed PIDs, and audit log."""
    try:
        return jsonify({"status": "success", "autopilot": get_os_governor().get_status()}), 200
    except Exception as e:
        return jsonify({"error": f"Autopilot status failed: {str(e)}"}), 500


@schedule_bp.route("/autopilot/start", methods=["POST"])
def autopilot_start_route():
    """Starts or updates the Closed-Loop Autonomous OS Autopilot Governor."""
    data = request.get_json(silent=True) or {}
    try:
        status = get_os_governor().start(
            mode=data.get("mode", "dry_run"),
            cpu_hog_threshold=data.get("cpu_hog_threshold"),
            threat_threshold=data.get("threat_threshold"),
            focus_app=data.get("focus_app"),
            auto_battery_eco=data.get("auto_battery_eco"),
        )
        return jsonify({"status": "success", "autopilot": status}), 200
    except Exception as e:
        return jsonify({"error": f"Failed to start Autopilot: {str(e)}"}), 500


@schedule_bp.route("/autopilot/stop", methods=["POST"])
def autopilot_stop_route():
    """Stops the Autonomous OS Autopilot Governor loop."""
    try:
        status = get_os_governor().stop()
        return jsonify({"status": "success", "autopilot": status}), 200
    except Exception as e:
        return jsonify({"error": f"Failed to stop Autopilot: {str(e)}"}), 500


@schedule_bp.route("/autopilot/step", methods=["POST"])
def autopilot_step_route():
    """Executes one immediate Observe -> Decide -> Act cycle on real OS telemetry."""
    data = request.get_json(silent=True) or {}
    try:
        gov = get_os_governor()
        if data:
            gov.configure(
                mode=data.get("mode"),
                cpu_hog_threshold=data.get("cpu_hog_threshold"),
                threat_threshold=data.get("threat_threshold"),
                focus_app=data.get("focus_app"),
                auto_battery_eco=data.get("auto_battery_eco"),
            )
        cycle_res = gov.step_once()
        return jsonify({"status": "success", "cycle_result": cycle_res, "autopilot": gov.get_status()}), 200
    except Exception as e:
        return jsonify({"error": f"Autopilot step failed: {str(e)}"}), 500


@schedule_bp.route("/autopilot/rollback", methods=["POST"])
def autopilot_rollback_route():
    """1-Click Rollback: restores every modified PID back to its original Windows priority & core affinity."""
    try:
        res = get_os_governor().rollback_all()
        return jsonify({"status": "success", **res, "autopilot": get_os_governor().get_status()}), 200
    except Exception as e:
        return jsonify({"error": f"Autopilot rollback failed: {str(e)}"}), 500


@schedule_bp.route("/system/trim-ram", methods=["POST"])
def trim_system_ram_route():
    """Real Windows Working-Set Trimmer (EmptyWorkingSet via psapi.dll) with exact MB reclaimed."""
    data = request.get_json(silent=True) or {}
    pids = data.get("pids")
    min_ram_mb = float(data.get("min_ram_mb", 100.0))
    limit = int(data.get("limit", 12))
    try:
        res = trim_process_working_sets(pids=pids, min_ram_mb=min_ram_mb, limit=limit)
        return jsonify({"status": "success", **res}), 200
    except Exception as e:
        return jsonify({"error": f"RAM working-set trim failed: {str(e)}"}), 500


@schedule_bp.route("/stress/workers", methods=["GET"])
def list_stress_workers_route():
    """Lists currently running safe OS stress-test demo workers."""
    try:
        workers = get_stress_manager().list_workers()
        return jsonify({"status": "success", "count": len(workers), "workers": workers}), 200
    except Exception as e:
        return jsonify({"error": f"Failed to list stress workers: {str(e)}"}), 500


@schedule_bp.route("/stress/spawn", methods=["POST"])
def spawn_stress_worker_route():
    """Spawns a real, self-terminating OS worker process (cpu_hog, io_burst, or interactive) for live demos."""
    data = request.get_json(silent=True) or {}
    profile = (data.get("profile") or "cpu_hog").strip().lower()
    duration_sec = int(data.get("duration_sec", 25) or 25)
    try:
        worker = get_stress_manager().spawn(profile=profile, duration_sec=duration_sec)
        return jsonify({"status": "success", "worker": worker}), 200
    except Exception as e:
        return jsonify({"error": f"Failed to spawn stress worker: {str(e)}"}), 500


@schedule_bp.route("/stress/stop", methods=["POST"])
def stop_stress_workers_route():
    """Immediately terminates all active stress-test demo workers."""
    try:
        stopped = get_stress_manager().stop_all()
        return jsonify({"status": "success", "stopped_count": stopped}), 200
    except Exception as e:
        return jsonify({"error": f"Failed to stop stress workers: {str(e)}"}), 500


@schedule_bp.route("/terminal/exec", methods=["POST"])
def terminal_exec_route():
    """Safe allow-listed OS Process Terminal command execution (zero raw shell)."""
    data = request.get_json(silent=True) or {}
    cmd = str(data.get("command") or "")
    try:
        res = execute_terminal_command(cmd)
        res["known_commands"] = TERMINAL_COMMANDS
        return jsonify(res), 200
    except Exception as e:
        return jsonify({
            "status": "error",
            "command": cmd,
            "lines": [{"text": f"Terminal execution error: {str(e)}", "kind": "error"}],
            "known_commands": TERMINAL_COMMANDS,
        }), 500


@schedule_bp.route("/terminal/metrics-3d", methods=["GET"])
def terminal_metrics_3d_route():
    """Real-time OS & process telemetry formatted for interactive 3D terminal graphs."""
    try:
        limit = max(4, min(12, int(request.args.get("limit", 8))))
        return jsonify({"status": "success", **get_terminal_3d_metrics(limit=limit)}), 200
    except Exception as e:
        return jsonify({"error": f"Failed to fetch 3D terminal metrics: {str(e)}"}), 500




