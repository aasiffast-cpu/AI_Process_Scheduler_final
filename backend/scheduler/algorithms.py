"""
Scheduling Algorithms Module for AI Process Scheduler
Supported:
- FCFS (First Come First Served)
- SJF (Shortest Job First - Non-Preemptive & Preemptive / SRTF)
- Round Robin (RR) with dynamic/configurable Quantum
- Priority (Non-Preemptive & Preemptive)
- AI Mode (Smart ML-assisted scheduling)
"""

from typing import List, Dict, Any, Tuple


TASK_COLORS = [
    "#3B82F6",  # Electric Blue
    "#8B5CF6",  # Violet Purple
    "#10B981",  # Emerald Green
    "#F59E0B",  # Amber Gold
    "#EC4899",  # Modern Rose Pink
    "#14B8A6",  # Teal Cyan
    "#F97316",  # Warm Orange
    "#6366F1",  # Deep Indigo
]


def _assign_colors(tasks: List[Dict[str, Any]]) -> Dict[str, str]:
    color_map = {}
    for idx, t in enumerate(tasks):
        name = t.get("name", f"Task-{idx+1}")
        color_map[name] = TASK_COLORS[idx % len(TASK_COLORS)]
    color_map["IDLE"] = "#1E293B"  # Soft Slate for CPU Idle
    return color_map


def calculate_energy_metrics(
    tasks_result: List[Dict[str, Any]],
    gantt: List[Dict[str, Any]],
    num_cores: int = 1,
    power_mode: str = "balanced"
) -> Dict[str, Any]:
    """
    DVFS Energy & Green Computing Power Estimator.
    Models dynamic CPU power based on power_mode ('performance', 'balanced', 'eco').
    """
    mode = (power_mode or "balanced").strip().lower()
    if mode not in ("performance", "balanced", "eco"):
        mode = "balanced"

    total_time = gantt[-1]["end"] if gantt else 0
    busy_time = sum(g["duration"] for g in gantt if g.get("task") != "IDLE")
    idle_time = max(0.0, total_time - busy_time)

    # Dynamic Voltage & Frequency Scaling (DVFS) profiles
    mode_profiles = {
        "performance": {"active_w": 28.0, "idle_w": 4.5, "freq_mult": 1.0},
        "balanced": {"active_w": 19.5, "idle_w": 3.0, "freq_mult": 0.85},
        "eco": {"active_w": 12.8, "idle_w": 1.6, "freq_mult": 0.68},
    }
    prof = mode_profiles[mode]

    # Core scaling factor
    core_factor = 1.0 + max(0, num_cores - 1) * (0.28 if mode != "eco" else 0.14)
    active_energy = busy_time * prof["active_w"] * core_factor
    idle_energy = idle_time * prof["idle_w"]
    total_energy = round(active_energy + idle_energy, 2)

    # Baseline Performance Energy (for savings % comparison)
    perf_prof = mode_profiles["performance"]
    perf_core_factor = 1.0 + max(0, num_cores - 1) * 0.28
    baseline_energy = (busy_time * perf_prof["active_w"] * perf_core_factor) + (idle_time * perf_prof["idle_w"])
    saved_pct = round(max(0.0, ((baseline_energy - total_energy) / baseline_energy) * 100.0), 1) if baseline_energy > 0 else 0.0

    avg_watts = round(total_energy / total_time, 2) if total_time > 0 else 0.0
    # Approx carbon footprint: ~0.00012 g CO2 per Joule
    carbon_mg = round(total_energy * 0.12, 2)

    return {
        "power_mode": mode,
        "total_energy_joules": total_energy,
        "avg_power_watts": avg_watts,
        "energy_saved_pct": saved_pct,
        "carbon_mg": carbon_mg
    }


def detect_scheduling_anomalies(
    algorithm_name: str,
    tasks_result: List[Dict[str, Any]],
    gantt: List[Dict[str, Any]],
    context_switches: int = 0
) -> List[Dict[str, Any]]:
    """Detects classic OS scheduling pathologies: Convoy Effect, Starvation Risk, Context Switch Churn."""
    diagnostics = []
    if not tasks_result:
        return diagnostics

    # 1. Convoy Effect: Long first job delays short jobs significantly
    sorted_by_start = sorted(tasks_result, key=lambda x: x.get("start_time", 0))
    if len(sorted_by_start) >= 2:
        first_job = sorted_by_start[0]
        delayed_short = [
            t for t in sorted_by_start[1:]
            if t["burst"] <= max(3, first_job["burst"] * 0.5)
            and t["waiting_time"] >= first_job["burst"] * 0.7
            and first_job["burst"] >= 6
        ]
        if delayed_short and ("FCFS" in algorithm_name.upper() or len(delayed_short) >= 2):
            diagnostics.append({
                "type": "Convoy Effect",
                "severity": "warning",
                "title": "⚠️ Convoy Effect Detected",
                "detail": f"Long process '{first_job['name']}' (BT={first_job['burst']}s) delayed {len(delayed_short)} shorter task(s). Try SRTF, SJF, or AI Smart Mode."
            })

    # 2. Starvation Risk: Any task waiting >= 3x its burst and >= 8s
    starving = [
        t for t in tasks_result
        if t["waiting_time"] >= max(8, t["burst"] * 3)
    ]
    if starving:
        names = ", ".join(t["name"] for t in starving[:2])
        diagnostics.append({
            "type": "Starvation Risk",
            "severity": "critical" if len(starving) >= 2 else "warning",
            "title": "🔥 Starvation Risk Detected",
            "detail": f"{len(starving)} task(s) ({names}) experienced severe queue starvation. AI Mode aging or MLFQ prevents indefinite blocking."
        })

    # 3. High Context-Switch Churn
    if context_switches > max(4, len(tasks_result) * 1.8):
        diagnostics.append({
            "type": "Context Switch Overhead",
            "severity": "info",
            "title": "🔄 High Context-Switch Churn",
            "detail": f"{context_switches} context switches occurred across {len(tasks_result)} tasks. Increasing Time Quantum can reduce overhead."
        })

    if not diagnostics:
        diagnostics.append({
            "type": "Healthy Schedule",
            "severity": "ok",
            "title": "✅ Optimal Flow (No Convoy / Starvation)",
            "detail": f"{algorithm_name} executed {len(tasks_result)} processes cleanly with balanced turnaround times."
        })

    return diagnostics


def _calculate_summary(
    tasks_result: List[Dict[str, Any]],
    gantt: List[Dict[str, Any]],
    context_switches: int = None,
    context_switch_cost: float = 0.0
) -> Dict[str, Any]:
    n = len(tasks_result)
    if n == 0:
        return {
            "avg_waiting_time": 0.0,
            "avg_turnaround_time": 0.0,
            "avg_response_time": 0.0,
            "cpu_utilization": 0.0,
            "throughput": 0.0,
            "total_time": 0,
            "context_switches": 0,
            "context_switch_overhead": 0.0
        }

    total_wt = sum(t["waiting_time"] for t in tasks_result)
    total_tat = sum(t["turnaround_time"] for t in tasks_result)
    total_rt = sum(t["response_time"] for t in tasks_result)

    total_time = gantt[-1]["end"] if gantt else 0
    idle_time = sum(g["end"] - g["start"] for g in gantt if g["task"] in ("IDLE", "CS"))
    busy_time = max(0, total_time - idle_time)
    cpu_util = (busy_time / total_time * 100.0) if total_time > 0 else 100.0
    throughput = (n / total_time) if total_time > 0 else 0.0

    if context_switches is None:
        non_idle = [g["task"] for g in gantt if g["task"] not in ("IDLE", "CS")]
        context_switches = max(0, len(non_idle) - 1)

    cs_overhead = round(context_switches * float(context_switch_cost or 0.0), 2)

    return {
        "avg_waiting_time": round(total_wt / n, 2),
        "avg_turnaround_time": round(total_tat / n, 2),
        "avg_response_time": round(total_rt / n, 2),
        "cpu_utilization": round(cpu_util, 2),
        "throughput": round(throughput, 4),
        "total_time": round(total_time, 2) if isinstance(total_time, float) and not total_time.is_integer() else int(total_time) if isinstance(total_time, float) else total_time,
        "context_switches": context_switches,
        "context_switch_overhead": cs_overhead
    }


def schedule_fcfs(tasks: List[Dict[str, Any]], context_switch_cost: float = 0.0, power_mode: str = "balanced") -> Dict[str, Any]:
    """First-Come, First-Served Scheduling"""
    if not tasks:
        return {"tasks": [], "gantt": [], "order": [], "summary": _calculate_summary([], [])}

    color_map = _assign_colors(tasks)
    # Sort primarily by arrival time, secondarily by original order
    indexed_tasks = [
        {
            "name": t.get("name", f"P{i+1}"),
            "arrival": max(0, int(t.get("arrival", 0))),
            "burst": max(1, int(t.get("burst", 1))),
            "priority": int(t.get("priority", 1)),
            "orig_idx": i
        }
        for i, t in enumerate(tasks)
    ]
    sorted_tasks = sorted(indexed_tasks, key=lambda x: (x["arrival"], x["orig_idx"]))

    current_time = 0
    gantt = []
    order = []
    results = []

    for t in sorted_tasks:
        arrival = t["arrival"]
        burst = t["burst"]

        # Handle CPU idle if current time is before arrival
        if current_time < arrival:
            gantt.append({
                "task": "IDLE",
                "start": current_time,
                "end": arrival,
                "duration": arrival - current_time,
                "color": color_map["IDLE"]
            })
            current_time = arrival

        start_time = current_time
        completion_time = start_time + burst
        turnaround_time = completion_time - arrival
        waiting_time = turnaround_time - burst
        response_time = start_time - arrival

        gantt.append({
            "task": t["name"],
            "start": start_time,
            "end": completion_time,
            "duration": burst,
            "color": color_map.get(t["name"], "#6366f1")
        })

        order.append(t["name"])
        results.append({
            "name": t["name"],
            "arrival": arrival,
            "burst": burst,
            "priority": t["priority"],
            "start_time": start_time,
            "completion_time": completion_time,
            "turnaround_time": turnaround_time,
            "waiting_time": waiting_time,
            "response_time": response_time,
            "color": color_map.get(t["name"], "#6366f1")
        })

        current_time = completion_time

    gantt, results, cs_count = _apply_context_switch_to_gantt(gantt, results, float(context_switch_cost or 0.0))
    summary = _calculate_summary(results, gantt, context_switches=cs_count, context_switch_cost=context_switch_cost)
    return _finalize_schedule_payload({
        "algorithm": "FCFS",
        "order": order,
        "tasks": results,
        "gantt": gantt,
        **summary
    }, num_cores=1, power_mode=power_mode, context_switch_cost=context_switch_cost)


def schedule_sjf_non_preemptive(tasks: List[Dict[str, Any]], context_switch_cost: float = 0.0, power_mode: str = "balanced") -> Dict[str, Any]:
    """Shortest Job First (Non-Preemptive)"""
    if not tasks:
        return {"tasks": [], "gantt": [], "order": [], "summary": _calculate_summary([], [])}

    color_map = _assign_colors(tasks)
    raw_tasks = [
        {
            "name": t.get("name", f"P{i+1}"),
            "arrival": max(0, int(t.get("arrival", 0))),
            "burst": max(1, int(t.get("burst", 1))),
            "priority": int(t.get("priority", 1)),
            "orig_idx": i,
            "done": False
        }
        for i, t in enumerate(tasks)
    ]

    current_time = 0
    completed_count = 0
    n = len(raw_tasks)
    gantt = []
    order = []
    results = []

    while completed_count < n:
        # Find all tasks that have arrived and are not done
        ready = [t for t in raw_tasks if not t["done"] and t["arrival"] <= current_time]

        if not ready:
            # CPU is idle until next task arrival
            next_arrival = min(t["arrival"] for t in raw_tasks if not t["done"])
            gantt.append({
                "task": "IDLE",
                "start": current_time,
                "end": next_arrival,
                "duration": next_arrival - current_time,
                "color": color_map["IDLE"]
            })
            current_time = next_arrival
            continue

        # Choose task with shortest burst time (tie break by arrival, then original index)
        selected = min(ready, key=lambda x: (x["burst"], x["arrival"], x["orig_idx"]))
        
        start_time = current_time
        completion_time = start_time + selected["burst"]
        turnaround_time = completion_time - selected["arrival"]
        waiting_time = turnaround_time - selected["burst"]
        response_time = start_time - selected["arrival"]

        gantt.append({
            "task": selected["name"],
            "start": start_time,
            "end": completion_time,
            "duration": selected["burst"],
            "color": color_map.get(selected["name"], "#6366f1")
        })

        order.append(selected["name"])
        results.append({
            "name": selected["name"],
            "arrival": selected["arrival"],
            "burst": selected["burst"],
            "priority": selected["priority"],
            "start_time": start_time,
            "completion_time": completion_time,
            "turnaround_time": turnaround_time,
            "waiting_time": waiting_time,
            "response_time": response_time,
            "color": color_map.get(selected["name"], "#6366f1")
        })

        selected["done"] = True
        completed_count += 1
        current_time = completion_time

    gantt, results, cs_count = _apply_context_switch_to_gantt(gantt, results, float(context_switch_cost or 0.0))
    summary = _calculate_summary(results, gantt, context_switches=cs_count, context_switch_cost=context_switch_cost)
    return _finalize_schedule_payload({
        "algorithm": "SJF (Non-Preemptive)",
        "order": order,
        "tasks": results,
        "gantt": gantt,
        **summary
    }, num_cores=1, power_mode=power_mode, context_switch_cost=context_switch_cost)


def schedule_round_robin(tasks: List[Dict[str, Any]], time_quantum: int = 2, context_switch_cost: float = 0.0, power_mode: str = "balanced") -> Dict[str, Any]:
    """Round Robin Scheduling with configurable Time Quantum"""
    if not tasks:
        return {"tasks": [], "gantt": [], "order": [], "summary": _calculate_summary([], [])}

    quantum = max(1, int(time_quantum if time_quantum is not None else 2))
    color_map = _assign_colors(tasks)

    # Initialize task status
    task_list = [
        {
            "name": t.get("name", f"P{i+1}"),
            "arrival": max(0, int(t.get("arrival", 0))),
            "burst": max(1, int(t.get("burst", 1))),
            "remaining": max(1, int(t.get("burst", 1))),
            "priority": int(t.get("priority", 1)),
            "start_time": None,
            "completion_time": None,
            "orig_idx": i
        }
        for i, t in enumerate(tasks)
    ]

    # Sort initially by arrival time
    unvisited = sorted(task_list, key=lambda x: (x["arrival"], x["orig_idx"]))
    
    current_time = 0
    ready_queue = []
    gantt_raw = []
    completed = []

    # Advance to first arrival if needed
    if unvisited and unvisited[0]["arrival"] > current_time:
        gantt_raw.append({
            "task": "IDLE",
            "start": current_time,
            "end": unvisited[0]["arrival"],
            "duration": unvisited[0]["arrival"] - current_time,
            "color": color_map["IDLE"]
        })
        current_time = unvisited[0]["arrival"]

    # Enqueue tasks that arrived at current_time
    while unvisited and unvisited[0]["arrival"] <= current_time:
        ready_queue.append(unvisited.pop(0))

    while ready_queue or unvisited:
        if not ready_queue:
            # Idle jump
            next_task = unvisited.pop(0)
            gantt_raw.append({
                "task": "IDLE",
                "start": current_time,
                "end": next_task["arrival"],
                "duration": next_task["arrival"] - current_time,
                "color": color_map["IDLE"]
            })
            current_time = next_task["arrival"]
            ready_queue.append(next_task)
            while unvisited and unvisited[0]["arrival"] <= current_time:
                ready_queue.append(unvisited.pop(0))

        current_task = ready_queue.pop(0)

        if current_task["start_time"] is None:
            current_task["start_time"] = current_time

        execute_time = min(quantum, current_task["remaining"])
        start_t = current_time
        end_t = current_time + execute_time
        current_task["remaining"] -= execute_time
        current_time = end_t

        gantt_raw.append({
            "task": current_task["name"],
            "start": start_t,
            "end": end_t,
            "duration": execute_time,
            "color": color_map.get(current_task["name"], "#6366f1")
        })

        # Newly arrived tasks during this interval join queue
        while unvisited and unvisited[0]["arrival"] <= current_time:
            ready_queue.append(unvisited.pop(0))

        # If current task still has work, requeue
        if current_task["remaining"] > 0:
            ready_queue.append(current_task)
        else:
            current_task["completion_time"] = current_time
            completed.append(current_task)

    # Merge adjacent identical Gantt slices for clean display
    merged_gantt = []
    for g in gantt_raw:
        if merged_gantt and merged_gantt[-1]["task"] == g["task"]:
            merged_gantt[-1]["end"] = g["end"]
            merged_gantt[-1]["duration"] += g["duration"]
        else:
            merged_gantt.append(dict(g))

    results = []
    order = []
    for t in sorted(completed, key=lambda x: x["orig_idx"]):
        tat = t["completion_time"] - t["arrival"]
        wt = tat - t["burst"]
        rt = t["start_time"] - t["arrival"]
        order.append(t["name"])
        results.append({
            "name": t["name"],
            "arrival": t["arrival"],
            "burst": t["burst"],
            "priority": t["priority"],
            "start_time": t["start_time"],
            "completion_time": t["completion_time"],
            "turnaround_time": tat,
            "waiting_time": wt,
            "response_time": rt,
            "color": color_map.get(t["name"], "#6366f1")
        })

    merged_gantt, results, cs_count = _apply_context_switch_to_gantt(merged_gantt, results, float(context_switch_cost or 0.0))
    summary = _calculate_summary(results, merged_gantt, context_switches=cs_count, context_switch_cost=context_switch_cost)
    return _finalize_schedule_payload({
        "algorithm": f"Round Robin (Q={quantum})",
        "time_quantum": quantum,
        "order": [g["task"] for g in merged_gantt if g["task"] not in ("IDLE", "CS")],
        "tasks": results,
        "gantt": merged_gantt,
        **summary
    }, num_cores=1, power_mode=power_mode, context_switch_cost=context_switch_cost)


def schedule_priority_non_preemptive(tasks: List[Dict[str, Any]], lower_is_higher: bool = True, context_switch_cost: float = 0.0, power_mode: str = "balanced") -> Dict[str, Any]:
    """Priority Scheduling (Non-Preemptive). Default: Lower number = Higher priority (1 is highest)"""
    if not tasks:
        return {"tasks": [], "gantt": [], "order": [], "summary": _calculate_summary([], [])}

    color_map = _assign_colors(tasks)
    raw_tasks = [
        {
            "name": t.get("name", f"P{i+1}"),
            "arrival": max(0, int(t.get("arrival", 0))),
            "burst": max(1, int(t.get("burst", 1))),
            "priority": int(t.get("priority", 1)),
            "orig_idx": i,
            "done": False
        }
        for i, t in enumerate(tasks)
    ]

    current_time = 0
    completed_count = 0
    n = len(raw_tasks)
    gantt = []
    order = []
    results = []

    while completed_count < n:
        ready = [t for t in raw_tasks if not t["done"] and t["arrival"] <= current_time]

        if not ready:
            next_arrival = min(t["arrival"] for t in raw_tasks if not t["done"])
            gantt.append({
                "task": "IDLE",
                "start": current_time,
                "end": next_arrival,
                "duration": next_arrival - current_time,
                "color": color_map["IDLE"]
            })
            current_time = next_arrival
            continue

        # Sort by priority (if lower_is_higher is True: 1 is top priority, else reverse)
        if lower_is_higher:
            selected = min(ready, key=lambda x: (x["priority"], x["arrival"], x["orig_idx"]))
        else:
            selected = max(ready, key=lambda x: (x["priority"], -x["arrival"], -x["orig_idx"]))

        start_time = current_time
        completion_time = start_time + selected["burst"]
        turnaround_time = completion_time - selected["arrival"]
        waiting_time = turnaround_time - selected["burst"]
        response_time = start_time - selected["arrival"]

        gantt.append({
            "task": selected["name"],
            "start": start_time,
            "end": completion_time,
            "duration": selected["burst"],
            "color": color_map.get(selected["name"], "#6366f1")
        })

        order.append(selected["name"])
        results.append({
            "name": selected["name"],
            "arrival": selected["arrival"],
            "burst": selected["burst"],
            "priority": selected["priority"],
            "start_time": start_time,
            "completion_time": completion_time,
            "turnaround_time": turnaround_time,
            "waiting_time": waiting_time,
            "response_time": response_time,
            "color": color_map.get(selected["name"], "#6366f1")
        })

        selected["done"] = True
        completed_count += 1
        current_time = completion_time

    gantt, results, cs_count = _apply_context_switch_to_gantt(gantt, results, float(context_switch_cost or 0.0))
    summary = _calculate_summary(results, gantt, context_switches=cs_count, context_switch_cost=context_switch_cost)
    return _finalize_schedule_payload({
        "algorithm": "Priority (Non-Preemptive)",
        "order": order,
        "tasks": results,
        "gantt": gantt,
        **summary
    }, num_cores=1, power_mode=power_mode, context_switch_cost=context_switch_cost)


def _finalize_schedule_payload(
    payload: Dict[str, Any],
    num_cores: int = 1,
    power_mode: str = "balanced",
    context_switch_cost: float = 0.0
) -> Dict[str, Any]:
    """Attaches energy metrics, OS pathology diagnostics, and context switch overhead."""
    tasks_res = payload.get("tasks", [])
    gantt = payload.get("gantt", [])
    cs_count = payload.get("context_switches", 0)
    payload["energy_metrics"] = calculate_energy_metrics(tasks_res, gantt, num_cores=num_cores, power_mode=power_mode)
    payload["diagnostics"] = detect_scheduling_anomalies(
        payload.get("algorithm", "Scheduler"),
        tasks_res,
        gantt,
        context_switches=cs_count
    )
    return payload


def _apply_context_switch_to_gantt(
    gantt: List[Dict[str, Any]],
    results: List[Dict[str, Any]],
    cs_cost: float
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], int]:
    """Shifts gantt blocks and task metrics by context switch penalty when switching processes."""
    non_idle = [g for g in gantt if g["task"] != "IDLE"]
    cs_count = max(0, len(non_idle) - 1)
    if cs_cost <= 0 or cs_count == 0:
        return gantt, results, cs_count

    shifted_gantt = []
    shift = 0.0
    prev_task = None
    completion_map = {}
    start_map = {}

    for g in gantt:
        if g["task"] == "IDLE":
            shifted_gantt.append({
                **g,
                "start": round(g["start"] + shift, 2),
                "end": round(g["end"] + shift, 2)
            })
            prev_task = None
            continue

        if prev_task is not None and prev_task != g["task"]:
            cs_start = round(g["start"] + shift, 2)
            cs_end = round(cs_start + cs_cost, 2)
            shifted_gantt.append({
                "task": "CS",
                "start": cs_start,
                "end": cs_end,
                "duration": round(cs_cost, 2),
                "color": "#475569"
            })
            shift += cs_cost

        new_start = round(g["start"] + shift, 2)
        new_end = round(g["end"] + shift, 2)
        shifted_gantt.append({
            **g,
            "start": new_start,
            "end": new_end
        })
        if g["task"] not in start_map:
            start_map[g["task"]] = new_start
        completion_map[g["task"]] = new_end
        prev_task = g["task"]

    updated_results = []
    for t in results:
        name = t["name"]
        st = start_map.get(name, t["start_time"])
        ct = completion_map.get(name, t["completion_time"])
        tat = round(ct - t["arrival"], 2)
        wt = round(tat - t["burst"], 2)
        rt = round(st - t["arrival"], 2)
        updated_results.append({
            **t,
            "start_time": st,
            "completion_time": ct,
            "turnaround_time": tat,
            "waiting_time": wt,
            "response_time": rt
        })

    return shifted_gantt, updated_results, cs_count


def _run_preemptive_tick_scheduler(
    tasks: List[Dict[str, Any]],
    key_fn,
    algorithm_label: str,
    context_switch_cost: float = 0.0,
    power_mode: str = "balanced"
) -> Dict[str, Any]:
    """Shared tick-by-tick preemptive CPU scheduler (used by SRTF & Preemptive Priority)."""
    if not tasks:
        return {"tasks": [], "gantt": [], "order": [], **_calculate_summary([], [])}

    color_map = _assign_colors(tasks)
    task_list = [
        {
            "name": t.get("name", f"P{i+1}"),
            "arrival": max(0, int(t.get("arrival", 0))),
            "burst": max(1, int(t.get("burst", 1))),
            "remaining": max(1, int(t.get("burst", 1))),
            "priority": int(t.get("priority", 1)),
            "start_time": None,
            "completion_time": None,
            "orig_idx": i
        }
        for i, t in enumerate(tasks)
    ]

    n = len(task_list)
    completed = 0
    t_clock = 0
    gantt_raw = []

    while completed < n:
        ready = [p for p in task_list if p["remaining"] > 0 and p["arrival"] <= t_clock]
        if not ready:
            next_arr = min(p["arrival"] for p in task_list if p["remaining"] > 0)
            gantt_raw.append({
                "task": "IDLE",
                "start": t_clock,
                "end": next_arr,
                "duration": next_arr - t_clock,
                "color": color_map["IDLE"]
            })
            t_clock = next_arr
            continue

        selected = min(ready, key=key_fn)
        if selected["start_time"] is None:
            selected["start_time"] = t_clock

        gantt_raw.append({
            "task": selected["name"],
            "start": t_clock,
            "end": t_clock + 1,
            "duration": 1,
            "color": color_map.get(selected["name"], "#3B82F6")
        })
        selected["remaining"] -= 1
        t_clock += 1

        if selected["remaining"] == 0:
            selected["completion_time"] = t_clock
            completed += 1

    # Merge contiguous ticks of the same task
    merged_gantt = []
    for g in gantt_raw:
        if merged_gantt and merged_gantt[-1]["task"] == g["task"]:
            merged_gantt[-1]["end"] = g["end"]
            merged_gantt[-1]["duration"] += g["duration"]
        else:
            merged_gantt.append(dict(g))

    results = []
    for p in sorted(task_list, key=lambda x: x["orig_idx"]):
        tat = p["completion_time"] - p["arrival"]
        wt = tat - p["burst"]
        rt = p["start_time"] - p["arrival"]
        results.append({
            "name": p["name"],
            "arrival": p["arrival"],
            "burst": p["burst"],
            "priority": p["priority"],
            "start_time": p["start_time"],
            "completion_time": p["completion_time"],
            "turnaround_time": tat,
            "waiting_time": wt,
            "response_time": rt,
            "color": color_map.get(p["name"], "#3B82F6")
        })

    merged_gantt, results, cs_count = _apply_context_switch_to_gantt(merged_gantt, results, float(context_switch_cost or 0.0))
    summary = _calculate_summary(results, merged_gantt, context_switches=cs_count, context_switch_cost=context_switch_cost)
    payload = {
        "algorithm": algorithm_label,
        "order": [g["task"] for g in merged_gantt if g["task"] not in ("IDLE", "CS")],
        "tasks": results,
        "gantt": merged_gantt,
        **summary
    }
    return _finalize_schedule_payload(payload, num_cores=1, power_mode=power_mode, context_switch_cost=context_switch_cost)


def schedule_srtf(
    tasks: List[Dict[str, Any]],
    context_switch_cost: float = 0.0,
    power_mode: str = "balanced"
) -> Dict[str, Any]:
    """Shortest Remaining Time First (Preemptive SJF)."""
    return _run_preemptive_tick_scheduler(
        tasks,
        key_fn=lambda p: (p["remaining"], p["arrival"], p["orig_idx"]),
        algorithm_label="SRTF (Preemptive SJF)",
        context_switch_cost=context_switch_cost,
        power_mode=power_mode
    )


def schedule_priority_preemptive(
    tasks: List[Dict[str, Any]],
    lower_is_higher: bool = True,
    context_switch_cost: float = 0.0,
    power_mode: str = "balanced"
) -> Dict[str, Any]:
    """Preemptive Priority Scheduling (Lower number = Higher priority by default)."""
    key_fn = (
        (lambda p: (p["priority"], p["arrival"], p["orig_idx"]))
        if lower_is_higher
        else (lambda p: (-p["priority"], p["arrival"], p["orig_idx"]))
    )
    return _run_preemptive_tick_scheduler(
        tasks,
        key_fn=key_fn,
        algorithm_label="Priority (Preemptive)",
        context_switch_cost=context_switch_cost,
        power_mode=power_mode
    )


def schedule_mlfq(
    tasks: List[Dict[str, Any]],
    q0: int = 2,
    q1: int = 4,
    aging_threshold: int = 10,
    context_switch_cost: float = 0.0,
    power_mode: str = "balanced"
) -> Dict[str, Any]:
    """
    Multi-Level Feedback Queue (MLFQ) OS Scheduler:
    - Queue 0 (High): Round Robin (quantum = q0)
    - Queue 1 (Medium): Round Robin (quantum = q1)
    - Queue 2 (Background): FCFS + Anti-Starvation Aging Promotion
    """
    if not tasks:
        return {"tasks": [], "gantt": [], "order": [], **_calculate_summary([], [])}

    color_map = _assign_colors(tasks)
    task_list = [
        {
            "name": t.get("name", f"P{i+1}"),
            "arrival": max(0, int(t.get("arrival", 0))),
            "burst": max(1, int(t.get("burst", 1))),
            "remaining": max(1, int(t.get("burst", 1))),
            "priority": int(t.get("priority", 1)),
            "queue_level": 0,
            "quantum_used": 0,
            "wait_age": 0,
            "start_time": None,
            "completion_time": None,
            "orig_idx": i
        }
        for i, t in enumerate(tasks)
    ]

    unvisited = sorted(task_list, key=lambda x: (x["arrival"], x["orig_idx"]))
    q0_list, q1_list, q2_list = [], [], []
    queues = [q0_list, q1_list, q2_list]
    quantums = [max(1, int(q0)), max(1, int(q1)), 10**6]

    t_clock = 0
    gantt_raw = []
    completed = []
    current = None

    while unvisited or current or any(queues):
        # Admit arriving tasks into Queue 0
        while unvisited and unvisited[0]["arrival"] <= t_clock:
            arriving = unvisited.pop(0)
            arriving["queue_level"] = 0
            arriving["quantum_used"] = 0
            arriving["wait_age"] = 0
            q0_list.append(arriving)

        # Anti-starvation aging for tasks waiting in Q1 / Q2
        for lvl in (1, 2):
            promoted = []
            staying = []
            for p in queues[lvl]:
                if p["wait_age"] >= aging_threshold:
                    p["queue_level"] = 0
                    p["quantum_used"] = 0
                    p["wait_age"] = 0
                    promoted.append(p)
                else:
                    staying.append(p)
            queues[lvl][:] = staying
            q0_list.extend(promoted)

        # Preempt current if higher-priority queue became non-empty
        if current is not None:
            cur_lvl = current["queue_level"]
            higher_waiting = any(queues[l] for l in range(cur_lvl))
            if higher_waiting:
                current["quantum_used"] = 0
                queues[cur_lvl].append(current)
                current = None

        if current is None:
            for lvl in range(3):
                if queues[lvl]:
                    current = queues[lvl].pop(0)
                    break

        if current is None:
            if unvisited:
                next_arr = unvisited[0]["arrival"]
                gantt_raw.append({
                    "task": "IDLE",
                    "start": t_clock,
                    "end": next_arr,
                    "duration": next_arr - t_clock,
                    "color": color_map["IDLE"]
                })
                t_clock = next_arr
                continue
            break

        if current["start_time"] is None:
            current["start_time"] = t_clock

        # Execute 1 tick
        lvl = current["queue_level"]
        gantt_raw.append({
            "task": current["name"],
            "start": t_clock,
            "end": t_clock + 1,
            "duration": 1,
            "queue_level": f"Q{lvl}",
            "color": color_map.get(current["name"], "#3B82F6")
        })
        current["remaining"] -= 1
        current["quantum_used"] += 1
        current["wait_age"] = 0

        # Increment wait age for queued tasks
        for ql in queues:
            for p in ql:
                p["wait_age"] += 1

        t_clock += 1

        if current["remaining"] == 0:
            current["completion_time"] = t_clock
            completed.append(current)
            current = None
        elif current["quantum_used"] >= quantums[lvl]:
            next_lvl = min(2, lvl + 1)
            current["queue_level"] = next_lvl
            current["quantum_used"] = 0
            queues[next_lvl].append(current)
            current = None

    merged_gantt = []
    for g in gantt_raw:
        if merged_gantt and merged_gantt[-1]["task"] == g["task"]:
            merged_gantt[-1]["end"] = g["end"]
            merged_gantt[-1]["duration"] += g["duration"]
        else:
            merged_gantt.append(dict(g))

    results = []
    for p in sorted(completed, key=lambda x: x["orig_idx"]):
        tat = p["completion_time"] - p["arrival"]
        wt = tat - p["burst"]
        rt = p["start_time"] - p["arrival"]
        results.append({
            "name": p["name"],
            "arrival": p["arrival"],
            "burst": p["burst"],
            "priority": p["priority"],
            "final_queue": f"Q{p['queue_level']}",
            "start_time": p["start_time"],
            "completion_time": p["completion_time"],
            "turnaround_time": tat,
            "waiting_time": wt,
            "response_time": rt,
            "color": color_map.get(p["name"], "#3B82F6")
        })

    merged_gantt, results, cs_count = _apply_context_switch_to_gantt(merged_gantt, results, float(context_switch_cost or 0.0))
    summary = _calculate_summary(results, merged_gantt, context_switches=cs_count, context_switch_cost=context_switch_cost)
    payload = {
        "algorithm": f"MLFQ (Q0={q0}, Q1={q1}, Q2=FCFS)",
        "order": [g["task"] for g in merged_gantt if g["task"] not in ("IDLE", "CS")],
        "tasks": results,
        "gantt": merged_gantt,
        **summary
    }
    return _finalize_schedule_payload(payload, num_cores=1, power_mode=power_mode, context_switch_cost=context_switch_cost)


def schedule_ai_mode(
    tasks: List[Dict[str, Any]],
    ai_predictions: List[Dict[str, Any]] = None,
    context_switch_cost: float = 0.0,
    power_mode: str = "balanced"
) -> Dict[str, Any]:
    """
    AI-Optimized Scheduling Mode:
    Combines machine learning predicted execution characteristics with an intelligent
    multi-factor optimization heuristic (Dynamic Weighted SJF + Aging + XAI Explainability).
    Provides optimal throughput, minimises average waiting time, and completely prevents starvation.
    """
    if not tasks:
        return {"tasks": [], "gantt": [], "order": [], **_calculate_summary([], [])}

    color_map = _assign_colors(tasks)

    # Attach AI predictions if provided
    pred_dict = {}
    if ai_predictions:
        for p in ai_predictions:
            pred_dict[p.get("name")] = p

    enriched_tasks = []
    for i, t in enumerate(tasks):
        name = t.get("name", f"P{i+1}")
        pred = pred_dict.get(name, {})
        pred_burst = pred.get("predicted_burst")
        pred_priority = pred.get("predicted_priority")

        burst = pred_burst if (pred_burst is not None and int(t.get("burst", 0)) <= 0) else max(1, int(t.get("burst", 1)))
        priority = pred_priority if (pred_priority is not None and int(t.get("priority", 0)) <= 0) else int(t.get("priority", 1))
        is_quarantined = bool(t.get("quarantined", False))
        if is_quarantined:
            priority = max(5, priority)

        enriched_tasks.append({
            "name": name,
            "arrival": max(0, int(t.get("arrival", 0))),
            "burst": burst,
            "priority": priority,
            "ai_confidence": pred.get("confidence", 94),
            "workload_type": pred.get("workload_type", t.get("workload_type", "General")),
            "quarantined": is_quarantined,
            "orig_idx": i,
            "done": False
        })

    current_time = 0
    completed_count = 0
    n = len(enriched_tasks)
    gantt = []
    order = []
    results = []
    xai_decisions = []

    while completed_count < n:
        ready = [t for t in enriched_tasks if not t["done"] and t["arrival"] <= current_time]

        if not ready:
            next_arrival = min(t["arrival"] for t in enriched_tasks if not t["done"])
            gantt.append({
                "task": "IDLE",
                "start": current_time,
                "end": next_arrival,
                "duration": next_arrival - current_time,
                "color": color_map["IDLE"]
            })
            current_time = next_arrival
            continue

        def ai_score_parts(cand):
            waiting_so_far = current_time - cand["arrival"]
            burst_term = round(cand["burst"] * 0.7, 2)
            prio_term = round(cand["priority"] * 1.2, 2)
            aging_boost = round(waiting_so_far * 0.3, 2)
            quarantine_pen = 80.0 if cand.get("quarantined") else 0.0
            total = round(burst_term + prio_term - aging_boost + quarantine_pen, 2)
            return {
                "score": total,
                "burst_term": burst_term,
                "priority_term": prio_term,
                "aging_boost": aging_boost,
                "quarantine_penalty": quarantine_pen
            }

        selected = min(ready, key=lambda x: (ai_score_parts(x)["score"], x["arrival"], x["orig_idx"]))
        parts = ai_score_parts(selected)

        start_time = current_time
        completion_time = start_time + selected["burst"]
        turnaround_time = completion_time - selected["arrival"]
        waiting_time = turnaround_time - selected["burst"]
        response_time = start_time - selected["arrival"]

        reason_parts = [f"Burst weight +{parts['burst_term']}", f"Priority weight +{parts['priority_term']}"]
        if parts["aging_boost"] > 0:
            reason_parts.append(f"Anti-starvation aging -{parts['aging_boost']}")
        if parts["quarantine_penalty"] > 0:
            reason_parts.append(f"Cyber Shield penalty +{parts['quarantine_penalty']}")

        xai_decisions.append({
            "step": len(order) + 1,
            "task": selected["name"],
            "workload_type": selected["workload_type"],
            "dispatched_at": start_time,
            "ai_score": parts["score"],
            "breakdown": parts,
            "reason": f"Selected lowest score ({parts['score']}) among {len(ready)} ready task(s): " + ", ".join(reason_parts) + "."
        })

        gantt.append({
            "task": selected["name"],
            "start": start_time,
            "end": completion_time,
            "duration": selected["burst"],
            "color": color_map.get(selected["name"], "#3B82F6")
        })

        order.append(selected["name"])
        results.append({
            "name": selected["name"],
            "arrival": selected["arrival"],
            "burst": selected["burst"],
            "priority": selected["priority"],
            "ai_confidence": selected["ai_confidence"],
            "workload_type": selected["workload_type"],
            "ai_score": parts["score"],
            "quarantined": selected.get("quarantined", False),
            "start_time": start_time,
            "completion_time": completion_time,
            "turnaround_time": turnaround_time,
            "waiting_time": waiting_time,
            "response_time": response_time,
            "color": color_map.get(selected["name"], "#3B82F6")
        })

        selected["done"] = True
        completed_count += 1
        current_time = completion_time

    gantt, results, cs_count = _apply_context_switch_to_gantt(gantt, results, float(context_switch_cost or 0.0))
    summary = _calculate_summary(results, gantt, context_switches=cs_count, context_switch_cost=context_switch_cost)
    payload = {
        "algorithm": "AI Smart Mode",
        "order": order,
        "tasks": results,
        "gantt": gantt,
        "xai_decisions": xai_decisions,
        **summary
    }
    return _finalize_schedule_payload(payload, num_cores=1, power_mode=power_mode, context_switch_cost=context_switch_cost)


def compare_all_algorithms(
    tasks: List[Dict[str, Any]],
    time_quantum: int = 2,
    context_switch_cost: float = 0.0,
    power_mode: str = "balanced"
) -> Dict[str, Any]:
    """Runs all classic, preemptive, MLFQ, and AI algorithms on the exact same task set for comparison."""
    fcfs = schedule_fcfs(tasks)
    sjf = schedule_sjf_non_preemptive(tasks)
    srtf = schedule_srtf(tasks, context_switch_cost=context_switch_cost, power_mode=power_mode)
    rr = schedule_round_robin(tasks, time_quantum)
    prio = schedule_priority_non_preemptive(tasks)
    prio_pre = schedule_priority_preemptive(tasks, context_switch_cost=context_switch_cost, power_mode=power_mode)
    mlfq = schedule_mlfq(tasks, q0=max(1, int(time_quantum or 2)), q1=max(2, int(time_quantum or 2) * 2), context_switch_cost=context_switch_cost, power_mode=power_mode)
    ai = schedule_ai_mode(tasks, context_switch_cost=context_switch_cost, power_mode=power_mode)

    # Apply energy & diagnostics uniformly to classic ones as well
    for item in (fcfs, sjf, rr, prio):
        gantt_cur, res_cur, cs_cnt = _apply_context_switch_to_gantt(item["gantt"], item["tasks"], float(context_switch_cost or 0.0))
        if context_switch_cost and float(context_switch_cost) > 0:
            item["gantt"] = gantt_cur
            item["tasks"] = res_cur
            item.update(_calculate_summary(res_cur, gantt_cur, context_switches=cs_cnt, context_switch_cost=context_switch_cost))
        else:
            item.setdefault("context_switches", cs_cnt)
        _finalize_schedule_payload(item, num_cores=1, power_mode=power_mode, context_switch_cost=context_switch_cost)

    results = {
        "FCFS": fcfs,
        "SJF": sjf,
        "SRTF": srtf,
        "Round Robin": rr,
        "Priority": prio,
        "Priority (Preemptive)": prio_pre,
        "MLFQ": mlfq,
        "AI Mode": ai
    }

    # Determine best algorithm based on minimum average waiting time & turnaround time
    ranking = sorted(
        results.items(),
        key=lambda item: (item[1]["avg_waiting_time"], item[1]["avg_turnaround_time"])
    )

    best_name = ranking[0][0]
    best_stats = ranking[0][1]

    return {
        "comparison": {
            name: {
                "avg_waiting_time": data["avg_waiting_time"],
                "avg_turnaround_time": data["avg_turnaround_time"],
                "avg_response_time": data["avg_response_time"],
                "cpu_utilization": data["cpu_utilization"],
                "total_time": data["total_time"],
                "context_switches": data.get("context_switches", 0),
                "energy_joules": data.get("energy_metrics", {}).get("total_energy_joules", 0),
                "energy_saved_pct": data.get("energy_metrics", {}).get("energy_saved_pct", 0),
                "order": data["order"]
            }
            for name, data in results.items()
        },
        "best_algorithm": {
            "name": best_name,
            "avg_waiting_time": best_stats["avg_waiting_time"],
            "avg_turnaround_time": best_stats["avg_turnaround_time"],
            "reason": f"{best_name} achieved the lowest average waiting time of {best_stats['avg_waiting_time']}s and turnaround time of {best_stats['avg_turnaround_time']}s."
        },
        "details": results
    }


def schedule_multicore(
    tasks: List[Dict[str, Any]],
    num_cores: int = 4,
    algorithm: str = "ai",
    context_switch_cost: float = 0.0,
    power_mode: str = "balanced"
) -> Dict[str, Any]:
    """
    Symmetric Multiprocessing (SMP) Multi-Core CPU Scheduler.
    Schedules tasks in parallel across 2, 4, or 8 CPU Cores with Least-Loaded Work-Stealing Load Balancing
    and Eco-Mode Core Parking (DVFS).
    """
    if not tasks:
        return {
            "algorithm": f"Multi-Core ({num_cores} Cores)",
            "num_cores": num_cores,
            "tasks": [],
            "gantt": [],
            "core_tracks": {},
            "speedup": 1.0,
            "efficiency": 100.0,
            **_calculate_summary([], [])
        }

    requested_cores = max(1, min(8, int(num_cores or 4)))
    mode = (power_mode or "balanced").strip().lower()
    # Eco mode parks half the cores (minimum 1, or 2 if >= 4) to conserve power
    active_cores_limit = max(1, requested_cores // 2) if (mode == "eco" and requested_cores > 1) else requested_cores
    color_map = _assign_colors(tasks)

    # Clean input tasks
    raw_tasks = [
        {
            "name": t.get("name", f"P{i+1}"),
            "arrival": max(0, int(t.get("arrival", 0))),
            "burst": max(1, int(t.get("burst", 1))),
            "priority": int(t.get("priority", 1)),
            "workload_type": t.get("workload_type", "General"),
            "quarantined": bool(t.get("quarantined", False)),
            "memory_mb": t.get("memory_mb", 0),
            "cpu_percent": t.get("cpu_percent", 0.0),
            "affinity_cores": t.get("affinity_cores"),
            "preferred_core": (
                t.get("affinity_cores")[0]
                if isinstance(t.get("affinity_cores"), list) and len(t.get("affinity_cores")) > 0
                else (i % active_cores_limit)
            ),
            "orig_idx": i,
            "done": False
        }
        for i, t in enumerate(tasks)
    ]

    # Initialize Core States
    cores = [
        {
            "core_id": c,
            "name": f"Core {c}",
            "current_time": 0,
            "gantt": [],
            "busy_time": 0,
            "last_task": None,
            "parked": c >= active_cores_limit
        }
        for c in range(requested_cores)
    ]
    active_cores = [c for c in cores if not c["parked"]]

    completed_tasks = []
    xai_decisions = []
    cs_count = 0
    cache_hits = 0
    cache_misses = 0
    n = len(raw_tasks)

    # Heuristic comparator based on algorithm + L1/L2 Cache Locality affinity
    def task_rank_score(cand, current_clock, target_core_id=0):
        alg_lower = (algorithm or "ai").lower()
        cache_bonus = -0.6 if (cand["preferred_core"] % active_cores_limit) == target_core_id else 0.4
        if "sjf" in alg_lower or "srtf" in alg_lower:
            return cand["burst"] + (0.0 if cache_bonus < 0 else 0.05)
        elif "prio" in alg_lower:
            return cand["priority"] + (0.0 if cache_bonus < 0 else 0.05)
        elif "fcfs" in alg_lower:
            return cand["arrival"]
        else:  # AI Mode / MLFQ / RL
            waiting_so_far = max(0, current_clock - cand["arrival"])
            quarantine_pen = 80.0 if cand.get("quarantined") else 0.0
            return (cand["burst"] * 0.65) + (cand["priority"] * 1.3) - (waiting_so_far * 0.25) + quarantine_pen + cache_bonus

    while len(completed_tasks) < n:
        # Find the active core that becomes available next
        earliest_core = min(active_cores, key=lambda c: c["current_time"])
        clock = earliest_core["current_time"]

        # Filter arrived and unfinished tasks
        ready_tasks = [t for t in raw_tasks if not t["done"] and t["arrival"] <= clock]

        if not ready_tasks:
            unstarted = [t for t in raw_tasks if not t["done"]]
            if not unstarted:
                break
            next_arrival = min(t["arrival"] for t in unstarted)

            if next_arrival > clock:
                earliest_core["gantt"].append({
                    "task": "IDLE",
                    "start": clock,
                    "end": next_arrival,
                    "duration": next_arrival - clock,
                    "color": color_map["IDLE"],
                    "core": earliest_core["name"]
                })
                earliest_core["current_time"] = next_arrival
            continue

        selected = min(ready_tasks, key=lambda t: (task_rank_score(t, clock, earliest_core["core_id"]), t["orig_idx"]))

        # Cache Locality & Core Migration evaluation
        pref_core = selected["preferred_core"] % active_cores_limit
        is_warm_cache = (pref_core == earliest_core["core_id"])
        if is_warm_cache:
            cache_hits += 1
            cache_status = "WARM_HIT"
            migration_delay = 0.0
        else:
            cache_misses += 1
            cache_status = "COLD_MIGRATION"
            migration_delay = 0.5 if float(context_switch_cost or 0.0) > 0 else 0.0

        switch_delay = (float(context_switch_cost or 0.0) if (earliest_core["last_task"] and earliest_core["last_task"] != selected["name"]) else 0.0) + migration_delay
        if earliest_core["last_task"] and earliest_core["last_task"] != selected["name"]:
            cs_count += 1
            if switch_delay > 0:
                earliest_core["gantt"].append({
                    "task": "CS",
                    "start": round(clock, 2),
                    "end": round(clock + switch_delay, 2),
                    "duration": round(switch_delay, 2),
                    "color": "#475569",
                    "core": earliest_core["name"]
                })

        start_time = clock + switch_delay
        end_time = start_time + selected["burst"]

        turnaround_time = end_time - selected["arrival"]
        waiting_time = turnaround_time - selected["burst"]
        response_time = start_time - selected["arrival"]

        score_val = round(task_rank_score(selected, clock, earliest_core["core_id"]), 2)
        if "ai" in (algorithm or "ai").lower() or "rl" in (algorithm or "").lower():
            xai_decisions.append({
                "step": len(completed_tasks) + 1,
                "task": selected["name"],
                "workload_type": selected["workload_type"],
                "dispatched_at": round(start_time, 1),
                "ai_score": score_val,
                "cache_status": cache_status,
                "breakdown": {
                    "score": score_val,
                    "burst_term": round(selected["burst"] * 0.65, 2),
                    "priority_term": round(selected["priority"] * 1.3, 2),
                    "aging_boost": round(max(0, clock - selected["arrival"]) * 0.25, 2),
                    "cache_bonus": -0.6 if is_warm_cache else 0.4,
                    "quarantine_penalty": 80.0 if selected.get("quarantined") else 0.0
                },
                "reason": f"Dispatched to {earliest_core['name']} ({cache_status}, score={score_val} across {len(ready_tasks)} ready tasks)."
            })

        earliest_core["gantt"].append({
            "task": selected["name"],
            "start": round(start_time, 1),
            "end": round(end_time, 1),
            "duration": selected["burst"],
            "color": color_map.get(selected["name"], "#3B82F6"),
            "core": earliest_core["name"],
            "cache_status": cache_status,
            "preferred_core": f"Core {pref_core}"
        })

        earliest_core["busy_time"] += selected["burst"]
        earliest_core["current_time"] = end_time
        earliest_core["last_task"] = selected["name"]

        selected["done"] = True
        completed_tasks.append({
            "name": selected["name"],
            "arrival": selected["arrival"],
            "burst": selected["burst"],
            "priority": selected["priority"],
            "start_time": round(start_time, 1),
            "completion_time": round(end_time, 1),
            "turnaround_time": round(turnaround_time, 1),
            "waiting_time": round(waiting_time, 1),
            "response_time": round(response_time, 1),
            "assigned_core": earliest_core["name"],
            "cache_status": cache_status,
            "memory_mb": selected["memory_mb"],
            "cpu_percent": selected["cpu_percent"],
            "color": color_map.get(selected["name"], "#3B82F6")
        })

    # Calculate Multi-Core Efficiency & Speedup (Amdahl's Law)
    total_makespan = max((c["current_time"] for c in active_cores), default=0)
    single_core_time = sum(t["burst"] for t in completed_tasks)
    speedup = round(single_core_time / total_makespan, 2) if total_makespan > 0 else 1.0
    parallel_efficiency = round((speedup / active_cores_limit) * 100.0, 1) if active_cores_limit > 0 else 100.0
    total_cache_checks = max(1, cache_hits + cache_misses)
    cache_hit_rate = round((cache_hits / total_cache_checks) * 100.0, 1)

    core_tracks = {c["name"]: c["gantt"] for c in cores}

    unified_gantt = []
    for c in cores:
        unified_gantt.extend(c["gantt"])
    unified_gantt.sort(key=lambda g: g["start"])

    summary = _calculate_summary(completed_tasks, unified_gantt, context_switches=cs_count, context_switch_cost=context_switch_cost)
    summary["total_time"] = round(total_makespan, 1)

    payload = {
        "algorithm": f"Multi-Core {algorithm.upper()} ({active_cores_limit}/{requested_cores} Cores)" if mode == "eco" and requested_cores > 1 else f"Multi-Core {algorithm.upper()} ({requested_cores} Cores)",
        "num_cores": requested_cores,
        "active_cores_used": active_cores_limit,
        "parked_cores": requested_cores - active_cores_limit,
        "speedup": speedup,
        "parallel_efficiency": parallel_efficiency,
        "cache_locality": {
            "cache_hits": cache_hits,
            "cache_misses": cache_misses,
            "cache_hit_rate_pct": cache_hit_rate
        },
        "cores_utilization": {
            c["name"]: (0.0 if c["parked"] else (round((c["busy_time"] / total_makespan * 100), 1) if total_makespan > 0 else 100.0))
            for c in cores
        },
        "core_tracks": core_tracks,
        "gantt": unified_gantt,
        "tasks": completed_tasks,
        "xai_decisions": xai_decisions,
        **summary
    }
    return _finalize_schedule_payload(payload, num_cores=active_cores_limit, power_mode=mode, context_switch_cost=context_switch_cost)


def schedule_with_io_lifecycle(
    tasks: List[Dict[str, Any]],
    algorithm: str = "ai",
    power_mode: str = "balanced"
) -> Dict[str, Any]:
    """
    True 5-State OS Process Lifecycle Scheduler (New -> Ready -> Running -> Waiting/IO -> Terminated).
    Tasks with io_burst > 0 split execution into CPU_1 -> IO_WAIT -> CPU_2 so CPU stays busy
    overlapping with Disk/Network I/O of blocked processes.
    """
    if not tasks:
        return {"tasks": [], "gantt": [], "io_blocks": [], "five_state_trace": [], **_calculate_summary([], [])}

    color_map = _assign_colors(tasks)
    pool = []
    for i, t in enumerate(tasks):
        bt = max(1, int(t.get("burst", 1)))
        io_b = max(0, int(t.get("io_burst", 0) or 0))
        if io_b > 0 and bt >= 2:
            cpu1 = max(1, bt // 2)
            cpu2 = bt - cpu1
        else:
            cpu1 = bt
            cpu2 = 0
        pool.append({
            "name": t.get("name", f"P{i+1}"),
            "arrival": max(0, int(t.get("arrival", 0))),
            "burst": bt,
            "io_burst": io_b,
            "cpu1": cpu1,
            "cpu2": cpu2,
            "phase": 1,  # 1=first CPU burst, 2=waiting IO, 3=second CPU burst, 4=done
            "io_done_at": None,
            "priority": max(1, int(t.get("priority", 1))),
            "quarantined": bool(t.get("quarantined", False)),
            "start_time": None,
            "completion_time": None,
            "orig_idx": i,
        })

    t_now = 0
    gantt = []
    io_blocks = []
    five_state_trace = []
    order = []

    def rank_key(c):
        alg = (algorithm or "ai").lower()
        rem = c["cpu1"] if c["phase"] == 1 else c["cpu2"]
        if "fcfs" in alg:
            return (c["arrival"], c["orig_idx"])
        if "sjf" in alg or "srtf" in alg:
            return (rem, c["arrival"], c["orig_idx"])
        if "prio" in alg:
            return (c["priority"], c["arrival"], c["orig_idx"])
        q_pen = 80.0 if c["quarantined"] else 0.0
        wait_age = max(0, t_now - c["arrival"])
        return ((rem * 0.7) + (c["priority"] * 1.2) - (wait_age * 0.3) + q_pen, c["orig_idx"])

    safety_guard = 0
    while any(p["phase"] != 4 for p in pool) and safety_guard < 500:
        safety_guard += 1
        # Unblock any tasks whose I/O wait finished by t_now
        for p in pool:
            if p["phase"] == 2 and p["io_done_at"] is not None and p["io_done_at"] <= t_now:
                p["phase"] = 3 if p["cpu2"] > 0 else 4
                if p["phase"] == 4:
                    p["completion_time"] = p["io_done_at"]

        ready = [
            p for p in pool
            if (p["phase"] == 1 and p["arrival"] <= t_now) or (p["phase"] == 3)
        ]

        if not ready:
            # Advance to earliest arrival or I/O completion
            future_times = []
            for p in pool:
                if p["phase"] == 1 and p["arrival"] > t_now:
                    future_times.append(p["arrival"])
                elif p["phase"] == 2 and p["io_done_at"] is not None and p["io_done_at"] > t_now:
                    future_times.append(p["io_done_at"])
            if not future_times:
                break
            nxt = min(future_times)
            gantt.append({"task": "IDLE", "start": t_now, "end": nxt, "duration": nxt - t_now, "color": color_map["IDLE"]})
            for sec in range(t_now, nxt):
                five_state_trace.append({
                    "time": sec,
                    "new": [p["name"] for p in pool if p["phase"] == 1 and p["arrival"] > sec],
                    "ready": [],
                    "running": None,
                    "waiting_io": [p["name"] for p in pool if p["phase"] == 2 and (p["io_done_at"] or 0) > sec],
                    "terminated": [p["name"] for p in pool if p["phase"] == 4],
                })
            t_now = nxt
            continue

        sel = min(ready, key=rank_key)
        run_len = sel["cpu1"] if sel["phase"] == 1 else sel["cpu2"]
        if sel["start_time"] is None:
            sel["start_time"] = t_now

        for sec in range(t_now, t_now + run_len):
            five_state_trace.append({
                "time": sec,
                "new": [p["name"] for p in pool if p["phase"] == 1 and p["arrival"] > sec],
                "ready": [p["name"] for p in ready if p["name"] != sel["name"]],
                "running": sel["name"],
                "waiting_io": [p["name"] for p in pool if p["phase"] == 2 and (p["io_done_at"] or 0) > sec],
                "terminated": [p["name"] for p in pool if p["phase"] == 4],
            })

        end_t = t_now + run_len
        gantt.append({
            "task": sel["name"],
            "start": t_now,
            "end": end_t,
            "duration": run_len,
            "color": color_map.get(sel["name"], "#3B82F6"),
            "phase": "CPU-1" if sel["phase"] == 1 else "CPU-2",
        })
        order.append(sel["name"])

        if sel["phase"] == 1 and sel["io_burst"] > 0:
            sel["phase"] = 2
            sel["io_done_at"] = end_t + sel["io_burst"]
            io_blocks.append({
                "task": sel["name"],
                "start": end_t,
                "end": sel["io_done_at"],
                "duration": sel["io_burst"],
                "resource": "Disk / Net I/O",
            })
        else:
            sel["phase"] = 4
            sel["completion_time"] = end_t

        t_now = end_t

    results = []
    for p in pool:
        st = p["start_time"] if p["start_time"] is not None else p["arrival"]
        ct = p["completion_time"] if p["completion_time"] is not None else st + p["burst"]
        tat = ct - p["arrival"]
        wt = max(0, tat - p["burst"] - p["io_burst"])
        rt = max(0, st - p["arrival"])
        results.append({
            "name": p["name"],
            "arrival": p["arrival"],
            "burst": p["burst"],
            "io_burst": p["io_burst"],
            "priority": p["priority"],
            "start_time": st,
            "completion_time": ct,
            "turnaround_time": tat,
            "waiting_time": wt,
            "response_time": rt,
            "color": color_map.get(p["name"], "#3B82F6"),
        })

    summary = _calculate_summary(results, gantt)
    payload = {
        "algorithm": f"5-State I/O Lifecycle ({algorithm.upper()})",
        "order": order,
        "tasks": results,
        "gantt": gantt,
        "io_blocks": io_blocks,
        "five_state_trace": five_state_trace,
        **summary,
    }
    return _finalize_schedule_payload(payload, num_cores=1, power_mode=power_mode)


def analyze_and_resolve_deadlocks(tasks: List[Dict[str, Any]], auto_resolve: bool = False) -> Dict[str, Any]:
    """
    Resource Contention, Priority Inversion & Deadlock Wait-For Graph Analyzer.
    Inspects `resource_hold` and `resource_wait` across processes, detects circular wait cycles,
    detects Priority Inversion, and optionally resolves via Priority Inheritance & Cycle Breaking.
    """
    holders: Dict[str, List[Dict[str, Any]]] = {}
    for idx, t in enumerate(tasks):
        hold = t.get("resource_hold")
        if hold:
            holders.setdefault(str(hold), []).append({**t, "_idx": idx})

    nodes = []
    edges = []
    adj: Dict[str, List[str]] = {}
    priority_inversions = []

    for idx, t in enumerate(tasks):
        name = str(t.get("name") or f"Task-{idx+1}")
        prio = int(t.get("priority", 3))
        hold = t.get("resource_hold")
        wait = t.get("resource_wait")
        nodes.append({
            "id": name,
            "priority": prio,
            "resource_hold": hold,
            "resource_wait": wait,
            "in_cycle": False,
        })
        adj.setdefault(name, [])
        if wait and str(wait) in holders:
            for h in holders[str(wait)]:
                h_name = str(h.get("name"))
                if h_name == name:
                    continue
                adj[name].append(h_name)
                edges.append({
                    "from": name,
                    "to": h_name,
                    "resource": str(wait),
                    "type": "waits_for",
                })
                if prio < int(h.get("priority", 3)):
                    priority_inversions.append({
                        "high_prio_waiter": name,
                        "waiter_priority": prio,
                        "low_prio_holder": h_name,
                        "holder_priority": int(h.get("priority", 3)),
                        "resource": str(wait),
                    })

    # DFS cycle detection in Wait-For Graph
    visited = {}
    cycles = []

    def dfs(u, path):
        visited[u] = 1
        for v in adj.get(u, []):
            if visited.get(v) == 1:
                if v in path:
                    cyc = path[path.index(v):] + [v]
                    cycles.append(cyc)
            elif visited.get(v, 0) == 0:
                dfs(v, path + [v])
        visited[u] = 2

    for n_obj in nodes:
        if visited.get(n_obj["id"], 0) == 0:
            dfs(n_obj["id"], [n_obj["id"]])

    cycle_members = {m for c in cycles for m in c}
    for n_obj in nodes:
        if n_obj["id"] in cycle_members:
            n_obj["in_cycle"] = True

    actions_taken = []
    resolved_tasks = [dict(t) for t in tasks]

    if auto_resolve:
        # 1. Priority Inheritance Protocol for priority inversions
        for inv in priority_inversions:
            for rt in resolved_tasks:
                if rt.get("name") == inv["low_prio_holder"]:
                    old_p = int(rt.get("priority", 3))
                    rt["priority"] = min(old_p, inv["waiter_priority"])
                    actions_taken.append(
                        f"Priority Inheritance: Elevated '{rt['name']}' from P{old_p} -> P{rt['priority']} to unblock '{inv['high_prio_waiter']}' on {inv['resource']}."
                    )
        # 2. Break deadlock cycle by preempting/releasing wait on lowest-priority/youngest task in cycle
        if cycles:
            victim_name = cycles[0][-2] if len(cycles[0]) >= 2 else cycles[0][0]
            for rt in resolved_tasks:
                if rt.get("name") == victim_name:
                    released = rt.get("resource_wait")
                    rt["resource_wait"] = None
                    rt["arrival"] = int(rt.get("arrival", 0)) + 2
                    actions_taken.append(
                        f"Deadlock Cycle Broken: Deferred '{victim_name}' (+2s) and released contention on '{released}'."
                    )

    return {
        "has_deadlock": len(cycles) > 0,
        "cycles": cycles,
        "priority_inversions": priority_inversions,
        "nodes": nodes,
        "edges": edges,
        "auto_resolved": auto_resolve,
        "actions_taken": actions_taken,
        "resolved_tasks": resolved_tasks,
    }


def build_algorithm_race(
    tasks: List[Dict[str, Any]],
    time_quantum: int = 2,
    power_mode: str = "balanced"
) -> Dict[str, Any]:
    """
    Algorithm Grand Prix: Runs 5 algorithms simultaneously and builds synchronized
    per-second race frames for live side-by-side lane visualization.
    """
    if not tasks:
        return {"lanes": {}, "frames": [], "max_time": 0, "podium": []}

    lane_defs = [
        ("fcfs", "FCFS", schedule_fcfs(tasks, power_mode=power_mode)),
        ("sjf", "SJF", schedule_sjf_non_preemptive(tasks, power_mode=power_mode)),
        ("rr", "Round Robin", schedule_round_robin(tasks, time_quantum=time_quantum, power_mode=power_mode)),
        ("mlfq", "MLFQ", schedule_mlfq(tasks, q0=max(1, int(time_quantum or 2)), q1=max(2, int(time_quantum or 2) * 2), power_mode=power_mode)),
        ("ai", "AI Smart Mode", schedule_ai_mode(tasks, power_mode=power_mode)),
    ]

    max_time = int(max((res.get("total_time", 0) for _, _, res in lane_defs), default=0))
    total_tasks = len(tasks)
    frames = []

    for sec in range(0, max_time + 1):
        frame_lanes = {}
        for key, label, res in lane_defs:
            gantt = res.get("gantt", [])
            t_list = res.get("tasks", [])
            active = None
            for g in gantt:
                if g["start"] <= sec < g["end"] and g["task"] not in ("IDLE", "CS"):
                    active = {"name": g["task"], "color": g.get("color", "#3B82F6")}
                    break
            completed = sum(1 for t in t_list if t["completion_time"] <= sec)
            ready = sum(1 for t in t_list if t["arrival"] <= sec and t["completion_time"] > sec and (not active or t["name"] != active["name"]))
            lane_end = res.get("total_time", 0)
            progress = min(100, round((completed / max(1, total_tasks)) * 100)) if sec < lane_end else 100
            frame_lanes[key] = {
                "label": label,
                "active_task": active,
                "completed": completed,
                "ready": ready,
                "progress_pct": progress,
                "finished": sec >= lane_end,
            }
        frames.append({"time": sec, "lanes": frame_lanes})

    podium = sorted(
        [
            {
                "key": key,
                "label": label,
                "avg_waiting_time": res["avg_waiting_time"],
                "avg_turnaround_time": res["avg_turnaround_time"],
                "avg_response_time": res["avg_response_time"],
                "total_time": res["total_time"],
                "diagnostics": res.get("diagnostics", []),
            }
            for key, label, res in lane_defs
        ],
        key=lambda x: (x["avg_waiting_time"], x["avg_turnaround_time"]),
    )

    return {
        "max_time": max_time,
        "total_tasks": total_tasks,
        "frames": frames,
        "podium": podium,
        "lanes": {key: {"label": label, "result": res} for key, label, res in lane_defs},
    }


def simulate_what_if(
    current_schedule: Dict[str, Any],
    rewind_time: int,
    alt_algorithm: str = "ai",
    time_quantum: int = 2,
    num_cores: int = 1,
    power_mode: str = "balanced"
) -> Dict[str, Any]:
    """
    Time-Travel Counterfactual Debugger:
    Preserves executed timeline up to `rewind_time`, forks the remaining queue using `alt_algorithm`,
    and computes exact time/waiting savings vs. the original run.
    """
    rewind_time = max(0, int(rewind_time))
    old_gantt = current_schedule.get("gantt", [])
    old_tasks = current_schedule.get("tasks", [])

    preserved_gantt = []
    executed_per_task = {}
    first_start = {}

    for g in old_gantt:
        t_name = g.get("task")
        st = float(g.get("start", 0))
        en = float(g.get("end", 0))
        if en <= rewind_time:
            preserved_gantt.append(dict(g))
            if t_name not in ("IDLE", "CS"):
                executed_per_task[t_name] = executed_per_task.get(t_name, 0) + (en - st)
                first_start.setdefault(t_name, st)
        elif st < rewind_time < en:
            done_d = rewind_time - st
            preserved_gantt.append({**g, "end": rewind_time, "duration": done_d})
            if t_name not in ("IDLE", "CS"):
                executed_per_task[t_name] = executed_per_task.get(t_name, 0) + done_d
                first_start.setdefault(t_name, st)

    rem_tasks = []
    completed_tasks = []
    for t in old_tasks:
        name = t["name"]
        done_amt = int(round(executed_per_task.get(name, 0)))
        rem_bt = int(t["burst"]) - done_amt
        if rem_bt <= 0:
            completed_tasks.append(dict(t))
        else:
            rem_tasks.append({
                "name": name,
                "arrival": max(0, int(t["arrival"]) - rewind_time),
                "burst": rem_bt,
                "priority": int(t.get("priority", 1)),
                "orig_arrival": int(t["arrival"]),
                "orig_burst": int(t["burst"]),
                "quarantined": bool(t.get("quarantined", False)),
            })

    if not rem_tasks:
        return {
            "rewind_time": rewind_time,
            "alt_algorithm": alt_algorithm,
            "ghost_gantt": old_gantt,
            "original_avg_wt": current_schedule.get("avg_waiting_time", 0.0),
            "forked_avg_wt": current_schedule.get("avg_waiting_time", 0.0),
            "delta_wt": 0.0,
            "delta_tat": 0.0,
            "summary": "All tasks already completed before rewind point.",
        }

    alg = (alt_algorithm or "ai").strip().lower()
    if num_cores > 1:
        sub = schedule_multicore(rem_tasks, num_cores=num_cores, algorithm=alg, power_mode=power_mode)
    elif alg == "fcfs":
        sub = schedule_fcfs(rem_tasks, power_mode=power_mode)
    elif alg == "sjf":
        sub = schedule_sjf_non_preemptive(rem_tasks, power_mode=power_mode)
    elif alg == "srtf":
        sub = schedule_srtf(rem_tasks, power_mode=power_mode)
    elif alg == "rr":
        sub = schedule_round_robin(rem_tasks, time_quantum=time_quantum, power_mode=power_mode)
    elif alg == "priority":
        sub = schedule_priority_non_preemptive(rem_tasks, power_mode=power_mode)
    elif alg == "priority_preemptive":
        sub = schedule_priority_preemptive(rem_tasks, power_mode=power_mode)
    elif alg == "mlfq":
        sub = schedule_mlfq(rem_tasks, q0=max(1, time_quantum), q1=max(2, time_quantum * 2), power_mode=power_mode)
    else:
        sub = schedule_ai_mode(rem_tasks, power_mode=power_mode)

    shifted_gantt = [
        {**g, "start": round(g["start"] + rewind_time, 1), "end": round(g["end"] + rewind_time, 1), "is_forked": True}
        for g in sub.get("gantt", [])
    ]
    ghost_gantt = preserved_gantt + shifted_gantt

    rem_meta = {r["name"]: r for r in rem_tasks}
    merged = list(completed_tasks)
    for st_t in sub.get("tasks", []):
        nm = st_t["name"]
        meta = rem_meta.get(nm, {})
        orig_arr = meta.get("orig_arrival", rewind_time)
        orig_bt = meta.get("orig_burst", st_t["burst"])
        abs_st = first_start.get(nm, round(st_t["start_time"] + rewind_time, 1))
        abs_en = round(st_t["completion_time"] + rewind_time, 1)
        tat = round(abs_en - orig_arr, 1)
        wt = round(max(0, tat - orig_bt), 1)
        rt = round(max(0, abs_st - orig_arr), 1)
        merged.append({
            **st_t,
            "arrival": orig_arr,
            "burst": orig_bt,
            "start_time": abs_st,
            "completion_time": abs_en,
            "turnaround_time": tat,
            "waiting_time": wt,
            "response_time": rt,
        })

    fork_sum = _calculate_summary(merged, ghost_gantt)
    orig_wt = float(current_schedule.get("avg_waiting_time", 0.0))
    orig_tat = float(current_schedule.get("avg_turnaround_time", 0.0))
    d_wt = round(orig_wt - fork_sum["avg_waiting_time"], 2)
    d_tat = round(orig_tat - fork_sum["avg_turnaround_time"], 2)

    verdict = f"Switching to {alg.upper()} at T={rewind_time}s saves {d_wt}s avg waiting time!" if d_wt > 0 else (
        f"Original schedule beat {alg.upper()} at T={rewind_time}s by {abs(d_wt)}s avg waiting time." if d_wt < 0
        else f"Both schedules yield identical {fork_sum['avg_waiting_time']}s avg waiting time from T={rewind_time}s."
    )

    return {
        "rewind_time": rewind_time,
        "alt_algorithm": alg,
        "ghost_gantt": ghost_gantt,
        "original_avg_wt": orig_wt,
        "forked_avg_wt": fork_sum["avg_waiting_time"],
        "original_avg_tat": orig_tat,
        "forked_avg_tat": fork_sum["avg_turnaround_time"],
        "delta_wt": d_wt,
        "delta_tat": d_tat,
        "forked_summary": fork_sum,
        "summary": verdict,
    }

