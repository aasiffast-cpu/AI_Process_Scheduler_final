"""
Safe Allow-Listed OS Process Terminal Engine
Executes real-time Windows/POSIX host inspection and safe process control commands
directly via psutil, LiveOSMonitor, and OSAutopilotGovernor.
Zero raw shell execution (no subprocess shell=True) to stay safe on LAN/demo networks.
"""

import difflib
import os
import shlex
import socket
import threading
import time
from datetime import datetime
from typing import Any, Dict, List, Optional

import psutil

from scheduler.os_telemetry import (
    PROTECTED_PROCS,
    format_affinity_label,
    format_nice_label,
    get_affinity_cores,
    get_os_monitor,
)
from scheduler.os_governor import get_os_governor, trim_process_working_sets


KNOWN_COMMANDS = [
    "help", "clear", "ps", "top", "info", "ctx", "threads", "files",
    "net", "tree", "services", "disk", "sysinfo", "prio", "pin",
    "suspend", "resume", "throttle", "kill", "trim", "scan", "autopilot"
]


def _fmt_bytes(num: float) -> str:
    val = float(num or 0.0)
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if abs(val) < 1024.0:
            return f"{val:.1f} {unit}" if unit != "B" else f"{int(val)} B"
        val /= 1024.0
    return f"{val:.1f} PB"


def _fmt_uptime(seconds: float) -> str:
    secs = max(0, int(seconds))
    days, rem = divmod(secs, 86400)
    hours, rem = divmod(rem, 3600)
    mins, s = divmod(rem, 60)
    if days > 0:
        return f"{days}d {hours}h {mins}m"
    if hours > 0:
        return f"{hours}h {mins}m {s}s"
    if mins > 0:
        return f"{mins}m {s}s"
    return f"{s}s"


def _parse_flags(tokens: List[str]):
    args: List[str] = []
    flags: Dict[str, str] = {}
    for tok in tokens:
        if tok.startswith("--"):
            body = tok[2:]
            if "=" in body:
                k, v = body.split("=", 1)
                flags[k.lower()] = v
            else:
                flags[body.lower()] = "true"
        else:
            args.append(tok)
    return args, flags


def _check_modifiable_pid(pid: int) -> psutil.Process:
    if pid <= 4 or pid == os.getpid():
        raise PermissionError(f"PID {pid} is protected (kernel or active backend).")
    proc = psutil.Process(pid)
    pname = (proc.name() or "").lower()
    if pname in PROTECTED_PROCS:
        raise PermissionError(f"'{proc.name()}' (PID {pid}) is a protected Windows OS process.")
    return proc


def _line(text: str = "", kind: str = "plain") -> Dict[str, str]:
    return {"text": text, "kind": kind}


def _collect_ctx_switches(proc: psutil.Process) -> Dict[str, int]:
    try:
        cs = proc.num_ctx_switches()
        return {
            "voluntary": int(getattr(cs, "voluntary", 0) or 0),
            "involuntary": int(getattr(cs, "involuntary", 0) or 0),
        }
    except Exception:
        return {"voluntary": 0, "involuntary": 0}


_METRICS_CACHE_LOCK = threading.Lock()
_METRICS_CACHE: Dict[str, Any] = {"ts": 0.0, "limit": 0, "data": None}
_DISK_CACHE: Dict[str, Any] = {"ts": 0.0, "data": []}


def _get_cached_disks() -> List[Dict[str, Any]]:
    now = time.time()
    if _DISK_CACHE["data"] and (now - _DISK_CACHE["ts"]) < 15.0:
        return _DISK_CACHE["data"]
    disks = []
    try:
        for part in psutil.disk_partitions(all=False):
            try:
                usage = psutil.disk_usage(part.mountpoint)
                disks.append({
                    "mount": part.mountpoint,
                    "fstype": part.fstype or "fs",
                    "used_gb": round(usage.used / (1024 ** 3), 2),
                    "free_gb": round(usage.free / (1024 ** 3), 2),
                    "total_gb": round(usage.total / (1024 ** 3), 2),
                    "percent": round(float(usage.percent), 1),
                })
            except Exception:
                continue
    except Exception:
        pass
    _DISK_CACHE["ts"] = now
    _DISK_CACHE["data"] = disks[:6]
    return _DISK_CACHE["data"]


def get_terminal_3d_metrics(limit: int = 8) -> Dict[str, Any]:
    """Returns real-time host OS & process metrics structured for 3D Canvas visualizations."""
    now = time.time()
    with _METRICS_CACHE_LOCK:
        if _METRICS_CACHE["data"] is not None and _METRICS_CACHE["limit"] >= limit and (now - _METRICS_CACHE["ts"]) < 1.5:
            cached = _METRICS_CACHE["data"]
            return {**cached, "top_processes": (cached.get("top_processes") or [])[:limit]}

    mon = get_os_monitor()
    hw = mon.get_hardware_telemetry()
    raw_procs = mon.sample_processes(limit=max(limit + 4, 12), include_connections=True)

    top_procs: List[Dict[str, Any]] = []
    total_vol_ctx = 0
    total_inv_ctx = 0
    for p in raw_procs:
        pid = int(p.get("pid") or 0)
        vol, inv = 0, 0
        try:
            cs = _collect_ctx_switches(psutil.Process(pid))
            vol, inv = cs["voluntary"], cs["involuntary"]
        except Exception:
            pass
        total_vol_ctx += vol
        total_inv_ctx += inv
        if len(top_procs) < limit:
            top_procs.append({
                "pid": pid,
                "name": str(p.get("name") or f"PID-{pid}"),
                "cpu_percent": round(float(p.get("cpu_percent") or 0.0), 1),
                "memory_mb": round(float(p.get("memory_mb") or 0.0), 1),
                "threads": int(p.get("threads") or 0),
                "io_read_kbps": round(float(p.get("io_read_kbps") or 0.0), 1),
                "io_write_kbps": round(float(p.get("io_write_kbps") or 0.0), 1),
                "net_connections": int(p.get("net_connections") or 0),
                "ctx_voluntary": vol,
                "ctx_involuntary": inv,
                "priority": str(p.get("priority_label") or p.get("nice_label") or "Normal"),
            })

    result = {
        "timestamp": hw.get("timestamp", now),
        "per_core_cpu": hw.get("per_core_cpu", []),
        "logical_cores": hw.get("logical_cores", 4),
        "physical_cores": hw.get("physical_cores", 2),
        "system_summary": {
            "cpu_total_percent": hw.get("cpu_total_percent", 0.0),
            "cpu_freq_mhz": hw.get("cpu_freq_mhz", 0.0),
            "cpu_freq_max_mhz": hw.get("cpu_freq_max_mhz", 0.0),
            "ram_used_gb": hw.get("ram_used_gb", 0.0),
            "ram_avail_gb": hw.get("ram_avail_gb", 0.0),
            "ram_total_gb": hw.get("ram_total_gb", 0.0),
            "ram_percent": hw.get("ram_percent", 0.0),
            "disk_read_kbps": hw.get("disk_read_kbps", 0.0),
            "disk_write_kbps": hw.get("disk_write_kbps", 0.0),
            "net_rx_kbps": hw.get("net_rx_kbps", 0.0),
            "net_tx_kbps": hw.get("net_tx_kbps", 0.0),
            "thermal_est_c": hw.get("thermal_est_c", 0.0),
            "battery": hw.get("battery", {}),
            "ctx_voluntary_total": total_vol_ctx,
            "ctx_involuntary_total": total_inv_ctx,
        },
        "top_processes": top_procs,
        "disks": _get_cached_disks(),
    }
    with _METRICS_CACHE_LOCK:
        _METRICS_CACHE["ts"] = now
        _METRICS_CACHE["limit"] = limit
        _METRICS_CACHE["data"] = result
    return result


def _cmd_help() -> Dict[str, Any]:
    lines = [
        _line("OS PROCESS SCHEDULER TERMINAL — SAFE ALLOW-LISTED COMMANDS", "header"),
        _line("────────────────────────────────────────────────────────────────────", "dim"),
        _line("INSPECTION", "accent"),
        _line("  ps [--sort=cpu|ram|threads|ctx] [--find=name] [--limit=N]   Live process table", "plain"),
        _line("  top [N]                     Top CPU/RAM processes right now", "plain"),
        _line("  info <pid>                  Deep physical process details (RAM/Threads/Ctx/IO)", "plain"),
        _line("  ctx <pid>                   Voluntary vs Involuntary OS context switches", "plain"),
        _line("  threads <pid>               Thread-level CPU user/system time table", "plain"),
        _line("  files <pid>                 Open disk files held by process", "plain"),
        _line("  net [pid]                   Active TCP/UDP network sockets & ports", "plain"),
        _line("  tree [pid]                  ASCII Parent → Child process hierarchy", "plain"),
        _line("  services [--find=q] [--status=running|stopped]  Windows services status", "plain"),
        _line("  disk                        Disk partitions, used & free space", "plain"),
        _line("  sysinfo                     Host CPU, RAM, Freq, Battery, IO & Thermal summary", "plain"),
        _line("  scan                        Behavioral Cyber Shield scan on active processes", "plain"),
        _line("", "plain"),
        _line("SAFE OS CONTROL (Protected kernel & backend PIDs are blocked)", "accent"),
        _line("  prio <pid> <idle|below|normal|above|high>   Set real OS priority class", "plain"),
        _line("  pin <pid> <0,1|all>         Pin process to specific logical CPU cores", "plain"),
        _line("  suspend <pid> / resume <pid>                Pause or resume process threads", "plain"),
        _line("  throttle <pid> [pct]        Apply 25% (or pct%) duty-cycle CPU throttle", "plain"),
        _line("  kill <pid>                  Terminate a non-protected user process", "plain"),
        _line("  trim [min_mb]               Flush unused physical RAM working sets", "plain"),
        _line("  autopilot [status|start|stop|step|rollback] Control AI OS Autopilot", "plain"),
        _line("", "plain"),
        _line("UTILITY", "accent"),
        _line("  clear                       Clear terminal output", "plain"),
        _line("  help                        Show this command guide", "plain"),
        _line("Tip: Click any cyan PID in the output to run `info <pid>` automatically.", "dim"),
    ]
    return {"status": "success", "command": "help", "lines": lines, "chart_hint": None}


def _cmd_ps(args: List[str], flags: Dict[str, str], default_limit: int = 15) -> Dict[str, Any]:
    sort_by = (flags.get("sort") or "cpu").lower()
    find_q = (flags.get("find") or "").lower().strip()
    try:
        limit = max(3, min(40, int(flags.get("limit") or (args[0] if args else default_limit))))
    except ValueError:
        limit = default_limit

    mon = get_os_monitor()
    procs = mon.sample_processes(limit=60, include_connections=True)
    filtered = []
    for p in procs:
        name = str(p.get("name") or "")
        if find_q and find_q not in name.lower() and find_q not in str(p.get("pid")):
            continue
        filtered.append(dict(p))

    # Only query ctx switches for up to `limit` rows (or top 25 if sorting by ctx) so `ps` stays instant
    ctx_target = filtered[:25] if sort_by in ("ctx", "switches") else []
    if ctx_target:
        for r in ctx_target:
            try:
                cs = _collect_ctx_switches(psutil.Process(int(r["pid"])))
            except Exception:
                cs = {"voluntary": 0, "involuntary": 0}
            r["ctx_vol"] = cs["voluntary"]
            r["ctx_inv"] = cs["involuntary"]
            r["ctx_total"] = cs["voluntary"] + cs["involuntary"]

    if sort_by in ("ram", "mem", "memory"):
        filtered.sort(key=lambda x: x.get("memory_mb", 0.0), reverse=True)
    elif sort_by in ("threads", "thr"):
        filtered.sort(key=lambda x: x.get("threads", 0), reverse=True)
    elif sort_by in ("ctx", "switches"):
        filtered.sort(key=lambda x: x.get("ctx_total", 0), reverse=True)
    else:
        filtered.sort(key=lambda x: (x.get("cpu_percent", 0.0), x.get("memory_mb", 0.0)), reverse=True)

    rows = filtered[:limit]
    if sort_by not in ("ctx", "switches"):
        for r in rows:
            try:
                cs = _collect_ctx_switches(psutil.Process(int(r["pid"])))
            except Exception:
                cs = {"voluntary": 0, "involuntary": 0}
            r["ctx_vol"] = cs["voluntary"]
            r["ctx_inv"] = cs["involuntary"]
            r["ctx_total"] = cs["voluntary"] + cs["involuntary"]
    enriched = filtered
    lines = [
        _line(f"LIVE OS PROCESSES (showing {len(rows)} / {len(enriched)} matching, sort={sort_by})", "header"),
        _line(f"{'PID':>7}  {'NAME':<24} {'CPU%':>6} {'RAM(MB)':>9} {'THR':>4} {'CTX-SW':>10} {'PRIO':<12} {'IO(KB/s)':>9}", "accent"),
        _line("─" * 90, "dim"),
    ]
    clickable_pids = []
    for r in rows:
        pid = int(r["pid"])
        clickable_pids.append(pid)
        io_tot = float(r.get("io_read_kbps", 0.0)) + float(r.get("io_write_kbps", 0.0))
        prio = str(r.get("priority_label") or r.get("nice_label") or "Normal")[:12]
        name = str(r.get("name") or "")[:24]
        cpu = float(r.get("cpu_percent", 0.0))
        kind = "warn" if cpu >= 35.0 else "plain"
        lines.append(_line(
            f"{pid:>7}  {name:<24} {cpu:>5.1f}% {float(r.get('memory_mb', 0.0)):>9.1f} {int(r.get('threads', 0)):>4} {int(r.get('ctx_total', 0)):>10} {prio:<12} {io_tot:>9.1f}",
            kind
        ))
    if not rows:
        lines.append(_line("No matching processes found.", "warn"))
    return {
        "status": "success",
        "command": "ps",
        "lines": lines,
        "clickable_pids": clickable_pids,
        "chart_hint": "terrain",
    }


def _cmd_info(args: List[str]) -> Dict[str, Any]:
    if not args:
        return {"status": "error", "command": "info", "lines": [_line("Usage: info <pid>", "error")]}
    try:
        pid = int(args[0])
    except ValueError:
        return {"status": "error", "command": "info", "lines": [_line(f"Invalid PID: {args[0]}", "error")]}

    try:
        p = psutil.Process(pid)
        total_cores = psutil.cpu_count(logical=True) or 4
        with p.oneshot():
            name = p.name()
            status = p.status()
            ppid = p.ppid()
            try:
                user = p.username()
            except Exception:
                user = "N/A"
            try:
                exe = p.exe()
            except Exception:
                exe = "Access Denied / Kernel"
            try:
                cmdline = " ".join(p.cmdline())[:220] or "(none)"
            except Exception:
                cmdline = "Access Denied"
            try:
                created = datetime.fromtimestamp(p.create_time()).strftime("%Y-%m-%d %H:%M:%S")
                uptime = _fmt_uptime(time.time() - p.create_time())
            except Exception:
                created, uptime = "N/A", "N/A"
            mem = p.memory_info()
            rss_mb = mem.rss / (1024 ** 2)
            vms_mb = mem.vms / (1024 ** 2)
            uss_str = "N/A"
            try:
                mf = p.memory_full_info()
                if hasattr(mf, "uss"):
                    uss_str = f"{mf.uss / (1024 ** 2):.1f} MB"
            except Exception:
                pass
            cpu_pct = p.cpu_percent(interval=0.1)
            cpu_times = p.cpu_times()
            threads = p.num_threads()
            cores = get_affinity_cores(p, total_cores)
            aff_label = format_affinity_label(cores, total_cores)
            nice_label = format_nice_label(p)
            cs = _collect_ctx_switches(p)
            try:
                handles = str(p.num_handles()) if hasattr(p, "num_handles") else str(p.num_fds())
            except Exception:
                handles = "N/A"
            try:
                io_c = p.io_counters()
                io_str = f"Read {_fmt_bytes(io_c.read_bytes)} | Write {_fmt_bytes(io_c.write_bytes)} (ops R:{io_c.read_count} W:{io_c.write_count})"
            except Exception:
                io_str = "N/A"
            try:
                conns = len(p.net_connections()) if hasattr(p, "net_connections") else len(p.connections())
            except Exception:
                conns = 0
            try:
                children = len(p.children(recursive=False))
            except Exception:
                children = 0
            protected = name.lower() in PROTECTED_PROCS or pid <= 4 or pid == os.getpid()

        lines = [
            _line(f"PROCESS INSPECTOR — {name} (PID {pid})", "header"),
            _line("─" * 74, "dim"),
            _line(f"  Status / Owner : {status.upper()}  |  User: {user}  |  Protected: {'YES' if protected else 'NO'}", "ok" if not protected else "warn"),
            _line(f"  Parent PID     : {ppid}   |  Child Processes: {children}   |  Started: {created} ({uptime} ago)", "plain"),
            _line(f"  CPU Load       : {cpu_pct:.1f}%   |  User Time: {cpu_times.user:.2f}s   |  System Time: {cpu_times.system:.2f}s", "accent"),
            _line(f"  Priority Class : {nice_label}   |  Core Affinity: {aff_label}", "plain"),
            _line(f"  Memory (RAM)   : RSS {rss_mb:.1f} MB  |  VMS {vms_mb:.1f} MB  |  USS {uss_str}", "plain"),
            _line(f"  Context Switch : Voluntary {cs['voluntary']:,}  |  Involuntary {cs['involuntary']:,}  |  Total {cs['voluntary'] + cs['involuntary']:,}", "accent"),
            _line(f"  Threads/Handle : {threads} threads  |  {handles} handles/FDs  |  {conns} network sockets", "plain"),
            _line(f"  Disk I/O       : {io_str}", "plain"),
            _line(f"  Executable     : {exe}", "dim"),
            _line(f"  Command Line   : {cmdline}", "dim"),
        ]
        return {
            "status": "success",
            "command": "info",
            "lines": lines,
            "clickable_pids": [ppid] if ppid > 0 else [],
            "focus_process": {
                "pid": pid,
                "name": name,
                "cpu_percent": round(cpu_pct, 1),
                "rss_mb": round(rss_mb, 1),
                "vms_mb": round(vms_mb, 1),
                "ctx_voluntary": cs["voluntary"],
                "ctx_involuntary": cs["involuntary"],
                "threads": threads,
            },
            "chart_hint": "pie_ctx",
        }
    except psutil.NoSuchProcess:
        return {"status": "error", "command": "info", "lines": [_line(f"No process found with PID {pid}.", "error")]}
    except psutil.AccessDenied:
        return {"status": "error", "command": "info", "lines": [_line(f"Access denied reading PID {pid} (try running as Administrator).", "error")]}


def _cmd_ctx(args: List[str]) -> Dict[str, Any]:
    if not args:
        return {"status": "error", "command": "ctx", "lines": [_line("Usage: ctx <pid>", "error")]}
    try:
        pid = int(args[0])
        p = psutil.Process(pid)
        cs = _collect_ctx_switches(p)
        tot = max(1, cs["voluntary"] + cs["involuntary"])
        vol_pct = (cs["voluntary"] / tot) * 100.0
        inv_pct = (cs["involuntary"] / tot) * 100.0
        lines = [
            _line(f"OS CONTEXT SWITCHES — {p.name()} (PID {pid})", "header"),
            _line("─" * 62, "dim"),
            _line(f"  Voluntary (I/O / sleep yields)     : {cs['voluntary']:>12,}  ({vol_pct:5.1f}%)", "ok"),
            _line(f"  Involuntary (kernel preemption)    : {cs['involuntary']:>12,}  ({inv_pct:5.1f}%)", "warn"),
            _line(f"  Total Context Switches             : {cs['voluntary'] + cs['involuntary']:>12,}", "accent"),
            _line(f"  Behavior Hint: {'I/O-bound / interactive' if vol_pct >= inv_pct else 'CPU-bound / frequently preempted'}", "dim"),
        ]
        return {
            "status": "success",
            "command": "ctx",
            "lines": lines,
            "focus_process": {
                "pid": pid,
                "name": p.name(),
                "ctx_voluntary": cs["voluntary"],
                "ctx_involuntary": cs["involuntary"],
            },
            "chart_hint": "pie_ctx",
        }
    except Exception as e:
        return {"status": "error", "command": "ctx", "lines": [_line(f"ctx failed: {e}", "error")]}


def _cmd_threads(args: List[str]) -> Dict[str, Any]:
    if not args:
        return {"status": "error", "command": "threads", "lines": [_line("Usage: threads <pid>", "error")]}
    try:
        pid = int(args[0])
        p = psutil.Process(pid)
        thr_list = sorted(p.threads(), key=lambda t: t.user_time + t.system_time, reverse=True)
        lines = [
            _line(f"THREADS — {p.name()} (PID {pid}, total={len(thr_list)})", "header"),
            _line(f"{'TID':>8}  {'USER TIME (s)':>14}  {'SYS TIME (s)':>13}  {'TOTAL (s)':>11}", "accent"),
            _line("─" * 54, "dim"),
        ]
        for t in thr_list[:20]:
            tot = t.user_time + t.system_time
            lines.append(_line(f"{t.id:>8}  {t.user_time:>14.3f}  {t.system_time:>13.3f}  {tot:>11.3f}", "plain"))
        if len(thr_list) > 20:
            lines.append(_line(f"... and {len(thr_list) - 20} more threads.", "dim"))
        return {"status": "success", "command": "threads", "lines": lines, "chart_hint": "terrain"}
    except Exception as e:
        return {"status": "error", "command": "threads", "lines": [_line(f"threads failed: {e}", "error")]}


def _cmd_files(args: List[str]) -> Dict[str, Any]:
    if not args:
        return {"status": "error", "command": "files", "lines": [_line("Usage: files <pid>", "error")]}
    try:
        pid = int(args[0])
        p = psutil.Process(pid)
        files = p.open_files()
        lines = [
            _line(f"OPEN FILES — {p.name()} (PID {pid}, count={len(files)})", "header"),
            _line("─" * 74, "dim"),
        ]
        for f in files[:25]:
            mode = getattr(f, "mode", "") or ""
            lines.append(_line(f"  [{mode or 'handle'}] {f.path}", "plain"))
        if not files:
            lines.append(_line("  No user-visible open disk files reported.", "dim"))
        elif len(files) > 25:
            lines.append(_line(f"  ... and {len(files) - 25} more open files.", "dim"))
        return {"status": "success", "command": "files", "lines": lines}
    except Exception as e:
        return {"status": "error", "command": "files", "lines": [_line(f"files failed: {e}", "error")]}


def _cmd_net(args: List[str]) -> Dict[str, Any]:
    lines = [
        _line("ACTIVE NETWORK SOCKETS", "header"),
        _line(f"{'PID':>7}  {'TYPE':<5} {'LOCAL ADDRESS':<24} {'REMOTE ADDRESS':<24} {'STATUS':<12}", "accent"),
        _line("─" * 78, "dim"),
    ]
    clickable_pids: List[int] = []
    try:
        if args:
            pid = int(args[0])
            p = psutil.Process(pid)
            conns = p.net_connections(kind="inet") if hasattr(p, "net_connections") else p.connections(kind="inet")
            entries = [(pid, c) for c in conns]
        else:
            conns = psutil.net_connections(kind="inet")
            entries = [(c.pid or 0, c) for c in conns if c.status in ("ESTABLISHED", "LISTEN", "SYN_SENT", "CLOSE_WAIT")]
        for pid, c in entries[:25]:
            if pid > 0 and pid not in clickable_pids:
                clickable_pids.append(pid)
            proto = "TCP" if c.type == socket.SOCK_STREAM else "UDP"
            laddr = f"{c.laddr.ip}:{c.laddr.port}" if c.laddr else "-"
            raddr = f"{c.raddr.ip}:{c.raddr.port}" if c.raddr else "*"
            st = c.status or "-"
            kind = "ok" if st == "ESTABLISHED" else ("accent" if st == "LISTEN" else "plain")
            lines.append(_line(f"{pid:>7}  {proto:<5} {laddr[:24]:<24} {raddr[:24]:<24} {st:<12}", kind))
        if not entries:
            lines.append(_line("  No active inet sockets visible (or insufficient privileges).", "dim"))
        return {"status": "success", "command": "net", "lines": lines, "clickable_pids": clickable_pids}
    except Exception as e:
        return {"status": "error", "command": "net", "lines": [_line(f"net failed: {e}", "error")]}


def _cmd_tree(args: List[str]) -> Dict[str, Any]:
    mon = get_os_monitor()
    roots = mon.build_process_tree(limit=12)
    clickable_pids: List[int] = []
    lines = [_line("LIVE PARENT → CHILD PROCESS TREE", "header"), _line("─" * 68, "dim")]

    def walk(node: Dict[str, Any], prefix: str, is_last: bool, depth: int):
        if depth > 4 or len(lines) > 48:
            return
        pid = int(node.get("pid") or 0)
        if pid > 0:
            clickable_pids.append(pid)
        branch = "└── " if is_last else "├── "
        label = f"{prefix}{branch}{node.get('name')} (PID {pid})  [{float(node.get('cpu_percent', 0.0)):.1f}% CPU | {float(node.get('memory_mb', 0.0)):.1f} MB]"
        lines.append(_line(label, "accent" if depth == 0 else "plain"))
        children = node.get("children") or []
        next_prefix = prefix + ("    " if is_last else "│   ")
        for idx, ch in enumerate(children[:6]):
            walk(ch, next_prefix, idx == len(children[:6]) - 1, depth + 1)

    target_pid: Optional[int] = None
    if args:
        try:
            target_pid = int(args[0])
        except ValueError:
            return {"status": "error", "command": "tree", "lines": [_line(f"Invalid PID: {args[0]}", "error")]}

    if target_pid is not None:
        try:
            root = psutil.Process(target_pid)
            clickable_pids.append(target_pid)
            lines.append(_line(f"{root.name()} (PID {target_pid})  [root]", "accent"))
            kids = root.children(recursive=False)
            for idx, ch in enumerate(kids[:18]):
                try:
                    cid = ch.pid
                    clickable_pids.append(cid)
                    br = "└── " if idx == len(kids[:18]) - 1 else "├── "
                    lines.append(_line(f"{br}{ch.name()} (PID {cid})  [{ch.memory_info().rss / (1024**2):.1f} MB]", "plain"))
                except Exception:
                    continue
            if not kids:
                lines.append(_line("  (No child processes)", "dim"))
        except Exception as e:
            return {"status": "error", "command": "tree", "lines": [_line(f"tree failed: {e}", "error")]}
    else:
        for i, r in enumerate(roots[:8]):
            walk(r, "", i == len(roots[:8]) - 1, 0)

    return {"status": "success", "command": "tree", "lines": lines, "clickable_pids": clickable_pids}


_SERVICES_CACHE: Dict[str, Any] = {"ts": 0.0, "data": []}


def _cmd_services(flags: Dict[str, str]) -> Dict[str, Any]:
    if not hasattr(psutil, "win_service_iter"):
        return {
            "status": "success",
            "command": "services",
            "lines": [_line("Windows Services API is only available on Windows hosts.", "warn")],
        }
    find_q = (flags.get("find") or "").lower().strip()
    status_filter = (flags.get("status") or "").lower().strip()
    now = time.time()
    if not _SERVICES_CACHE["data"] or (now - _SERVICES_CACHE["ts"]) > 10.0:
        svcs = []
        for svc in psutil.win_service_iter():
            try:
                svcs.append(svc.as_dict())
            except Exception:
                continue
        _SERVICES_CACHE["data"] = svcs
        _SERVICES_CACHE["ts"] = now

    lines = [
        _line("WINDOWS SERVICES INSPECTOR", "header"),
        _line(f"{'NAME':<26} {'STATUS':<10} {'START TYPE':<12} {'PID':>7}  {'DISPLAY NAME'}", "accent"),
        _line("─" * 84, "dim"),
    ]
    count = 0
    for d in _SERVICES_CACHE["data"]:
        try:
            name = str(d.get("name") or "")
            disp = str(d.get("display_name") or "")
            st = str(d.get("status") or "").lower()
            if find_q and find_q not in name.lower() and find_q not in disp.lower():
                continue
            if status_filter and st != status_filter:
                continue
            pid = d.get("pid") or 0
            kind = "ok" if st == "running" else "dim"
            lines.append(_line(
                f"{name[:26]:<26} {st:<10} {str(d.get('start_type') or '')[:12]:<12} {pid:>7}  {disp[:34]}",
                kind
            ))
            count += 1
            if count >= 25:
                break
        except Exception:
            continue
    if count == 0:
        lines.append(_line("No matching services found.", "warn"))
    return {"status": "success", "command": "services", "lines": lines}


def _cmd_disk() -> Dict[str, Any]:
    lines = [
        _line("PHYSICAL DISK PARTITIONS & USAGE", "header"),
        _line(f"{'MOUNT':<10} {'FS':<8} {'TOTAL':>10} {'USED':>10} {'FREE':>10} {'USE%':>7}", "accent"),
        _line("─" * 62, "dim"),
    ]
    for part in psutil.disk_partitions(all=False):
        try:
            u = psutil.disk_usage(part.mountpoint)
            kind = "warn" if u.percent >= 85 else "plain"
            lines.append(_line(
                f"{part.mountpoint:<10} {(part.fstype or '-'):<8} {_fmt_bytes(u.total):>10} {_fmt_bytes(u.used):>10} {_fmt_bytes(u.free):>10} {u.percent:>6.1f}%",
                kind
            ))
        except Exception:
            continue
    return {"status": "success", "command": "disk", "lines": lines, "chart_hint": "pie_disk"}


def _cmd_sysinfo() -> Dict[str, Any]:
    hw = get_os_monitor().get_hardware_telemetry()
    bat = hw.get("battery") or {}
    boot_uptime = _fmt_uptime(time.time() - psutil.boot_time())
    cores_str = "  ".join([f"C{i}:{v:.0f}%" for i, v in enumerate((hw.get("per_core_cpu") or [])[:16])])
    lines = [
        _line(f"HOST SYSTEM TELEMETRY — {socket.gethostname()}", "header"),
        _line("─" * 70, "dim"),
        _line(f"  OS Uptime      : {boot_uptime}   |  Platform: {os.name.upper()}", "plain"),
        _line(f"  CPU Load       : {hw.get('cpu_total_percent', 0.0):.1f}%  |  Cores: {hw.get('physical_cores')}P / {hw.get('logical_cores')}L  |  Freq: {hw.get('cpu_freq_mhz', 0):.0f} / {hw.get('cpu_freq_max_mhz', 0):.0f} MHz", "accent"),
        _line(f"  Per-Core Load  : {cores_str}", "plain"),
        _line(f"  Physical RAM   : {hw.get('ram_used_gb', 0):.2f} / {hw.get('ram_total_gb', 0):.2f} GB ({hw.get('ram_percent', 0):.1f}%)  |  Free: {hw.get('ram_avail_gb', 0):.2f} GB", "plain"),
        _line(f"  Disk I/O       : Read {hw.get('disk_read_kbps', 0):.1f} KB/s  |  Write {hw.get('disk_write_kbps', 0):.1f} KB/s", "plain"),
        _line(f"  Network I/O    : Rx {hw.get('net_rx_kbps', 0):.1f} KB/s  |  Tx {hw.get('net_tx_kbps', 0):.1f} KB/s", "plain"),
        _line(f"  Power / Therm  : {bat.get('power_source', 'AC Wall Power')}  |  Est. Thermal: {hw.get('thermal_est_c', 0):.1f}°C  |  Mode: {str(hw.get('recommended_power_mode', 'balanced')).upper()}", "ok"),
    ]
    return {"status": "success", "command": "sysinfo", "lines": lines, "chart_hint": "surface"}


def _cmd_prio(args: List[str]) -> Dict[str, Any]:
    if len(args) < 2:
        return {"status": "error", "command": "prio", "lines": [_line("Usage: prio <pid> <idle|below|normal|above|high>", "error")]}
    try:
        pid = int(args[0])
        level = args[1].lower()
        proc = _check_modifiable_pid(pid)
        prev = format_nice_label(proc)
        if os.name == "nt":
            win_map = {
                "idle": getattr(psutil, "IDLE_PRIORITY_CLASS", 64),
                "below": getattr(psutil, "BELOW_NORMAL_PRIORITY_CLASS", 16384),
                "below_normal": getattr(psutil, "BELOW_NORMAL_PRIORITY_CLASS", 16384),
                "normal": getattr(psutil, "NORMAL_PRIORITY_CLASS", 32),
                "above": getattr(psutil, "ABOVE_NORMAL_PRIORITY_CLASS", 32768),
                "above_normal": getattr(psutil, "ABOVE_NORMAL_PRIORITY_CLASS", 32768),
                "high": getattr(psutil, "HIGH_PRIORITY_CLASS", 128),
            }
            if level not in win_map:
                return {"status": "error", "command": "prio", "lines": [_line("Level must be: idle, below, normal, above, or high.", "error")]}
            proc.nice(win_map[level])
        else:
            nix_map = {"idle": 19, "below": 10, "below_normal": 10, "normal": 0, "above": -5, "above_normal": -5, "high": -10}
            if level not in nix_map:
                return {"status": "error", "command": "prio", "lines": [_line("Level must be: idle, below, normal, above, or high.", "error")]}
            proc.nice(nix_map[level])
        new_lbl = format_nice_label(proc)
        return {"status": "success", "command": "prio", "lines": [_line(f"OK: {proc.name()} (PID {pid}) priority changed: {prev} → {new_lbl}", "ok")]}
    except Exception as e:
        return {"status": "error", "command": "prio", "lines": [_line(f"prio failed: {e}", "error")]}


def _cmd_pin(args: List[str]) -> Dict[str, Any]:
    if len(args) < 2:
        return {"status": "error", "command": "pin", "lines": [_line("Usage: pin <pid> <0,1|all>", "error")]}
    try:
        pid = int(args[0])
        spec = args[1].lower()
        proc = _check_modifiable_pid(pid)
        total = psutil.cpu_count(logical=True) or 4
        if spec == "all":
            cores = list(range(total))
        else:
            cores = sorted({int(c.strip()) for c in spec.split(",") if c.strip() != "" and 0 <= int(c.strip()) < total})
        if not cores:
            return {"status": "error", "command": "pin", "lines": [_line(f"Specify valid core IDs between 0 and {total - 1}, or 'all'.", "error")]}
        proc.cpu_affinity(cores)
        return {"status": "success", "command": "pin", "lines": [_line(f"OK: {proc.name()} (PID {pid}) pinned to {format_affinity_label(cores, total)}.", "ok")]}
    except Exception as e:
        return {"status": "error", "command": "pin", "lines": [_line(f"pin failed: {e}", "error")]}


def _cmd_suspend_resume(cmd: str, args: List[str]) -> Dict[str, Any]:
    if not args:
        return {"status": "error", "command": cmd, "lines": [_line(f"Usage: {cmd} <pid>", "error")]}
    try:
        pid = int(args[0])
        proc = _check_modifiable_pid(pid)
        if cmd == "suspend":
            proc.suspend()
            return {"status": "success", "command": cmd, "lines": [_line(f"OK: Suspended {proc.name()} (PID {pid}).", "warn")]}
        else:
            proc.resume()
            return {"status": "success", "command": cmd, "lines": [_line(f"OK: Resumed {proc.name()} (PID {pid}).", "ok")]}
    except Exception as e:
        return {"status": "error", "command": cmd, "lines": [_line(f"{cmd} failed: {e}", "error")]}


def _cmd_throttle(args: List[str]) -> Dict[str, Any]:
    if not args:
        return {"status": "error", "command": "throttle", "lines": [_line("Usage: throttle <pid> [cpu_pct]", "error")]}
    try:
        pid = int(args[0])
        pct = int(args[1]) if len(args) > 1 else 25
        res = get_os_monitor().start_duty_cycle_throttle(pid=pid, target_cpu_pct=pct, duration_sec=6.0)
        return {"status": "success", "command": "throttle", "lines": [_line(res["message"], "ok")]}
    except Exception as e:
        return {"status": "error", "command": "throttle", "lines": [_line(f"throttle failed: {e}", "error")]}


def _cmd_kill(args: List[str]) -> Dict[str, Any]:
    if not args:
        return {"status": "error", "command": "kill", "lines": [_line("Usage: kill <pid>", "error")]}
    try:
        pid = int(args[0])
        proc = _check_modifiable_pid(pid)
        pname = proc.name()
        proc.terminate()
        return {"status": "success", "command": "kill", "lines": [_line(f"OK: Sent terminate signal to {pname} (PID {pid}).", "warn")]}
    except Exception as e:
        return {"status": "error", "command": "kill", "lines": [_line(f"kill failed: {e}", "error")]}


def _cmd_trim(args: List[str]) -> Dict[str, Any]:
    try:
        min_mb = float(args[0]) if args else 100.0
        res = trim_process_working_sets(min_ram_mb=min_mb, limit=12)
        lines = [
            _line(f"RAM WORKING-SET TRIM COMPLETE — Reclaimed {res.get('total_reclaimed_mb', 0):.1f} MB", "header"),
            _line(f"  Trimmed Processes: {res.get('trimmed_count', 0)}", "ok"),
        ]
        for item in (res.get("trimmed_processes") or [])[:10]:
            lines.append(_line(f"  - {item.get('name')} (PID {item.get('pid')}): freed {item.get('reclaimed_mb', 0):.1f} MB", "plain"))
        return {"status": "success", "command": "trim", "lines": lines, "chart_hint": "pie_ram"}
    except Exception as e:
        return {"status": "error", "command": "trim", "lines": [_line(f"trim failed: {e}", "error")]}


def _cmd_scan() -> Dict[str, Any]:
    mon = get_os_monitor()
    procs = mon.sample_processes(limit=25, include_connections=True)
    suspicious = []
    miner_sigs = ("xmrig", "coinhive", "cryptonight", "minerd", "monero", "ethminer", "nicehash")
    for p in procs:
        name_l = str(p.get("name") or "").lower()
        score = 0
        reasons = []
        if any(s in name_l for s in miner_sigs):
            score += 75
            reasons.append("Miner signature")
        if float(p.get("cpu_percent", 0.0)) >= 70.0:
            score += 35
            reasons.append(f"High CPU ({p.get('cpu_percent'):.1f}%)")
        if float(p.get("io_write_kbps", 0.0)) >= 15000.0:
            score += 40
            reasons.append("Heavy disk write spike")
        if int(p.get("num_children", 0)) >= 20:
            score += 35
            reasons.append(f"Many children ({p.get('num_children')})")
        if int(p.get("net_connections", 0)) >= 25:
            score += 20
            reasons.append(f"High sockets ({p.get('net_connections')})")
        if score > 0:
            suspicious.append((score, p, reasons))
    suspicious.sort(key=lambda x: x[0], reverse=True)
    lines = [_line(f"BEHAVIORAL CYBER SHIELD SCAN ({len(procs)} active processes)", "header"), _line("─" * 68, "dim")]
    clickable_pids = []
    if not suspicious:
        lines.append(_line("  ✓ No suspicious CPU/IO/Fork/Miner anomalies detected.", "ok"))
    else:
        for score, p, reasons in suspicious[:10]:
            pid = int(p["pid"])
            clickable_pids.append(pid)
            kind = "error" if score >= 65 else "warn"
            lines.append(_line(f"  [{score:>3}%] {p.get('name')} (PID {pid}) — {', '.join(reasons)}", kind))
    return {"status": "success", "command": "scan", "lines": lines, "clickable_pids": clickable_pids}


def _cmd_autopilot(args: List[str]) -> Dict[str, Any]:
    sub = (args[0].lower() if args else "status")
    gov = get_os_governor()
    try:
        if sub == "start":
            mode = args[1].lower() if len(args) > 1 and args[1].lower() in ("dry_run", "enforce") else "dry_run"
            st = gov.start(mode=mode)
            msg = f"Autopilot started in {st.get('mode', mode)} mode."
        elif sub == "stop":
            st = gov.stop()
            msg = "Autopilot stopped."
        elif sub == "step":
            gov.step_once()
            st = gov.get_status()
            msg = "Executed 1 Observe → Decide → Act cycle."
        elif sub == "rollback":
            res = gov.rollback_all()
            st = gov.get_status()
            msg = f"Rollback complete: restored {res.get('restored_count', 0)} PID(s)."
        else:
            st = gov.get_status()
            msg = "Current Autopilot status:"
        lines = [
            _line("AI OS AUTOPILOT GOVERNOR", "header"),
            _line(f"  {msg}", "ok"),
            _line(f"  Running: {st.get('running')}  |  Mode: {st.get('mode')}  |  Managed PIDs: {len(st.get('managed_pids') or [])}", "plain"),
            _line(f"  Thresholds: CPU Hog > {st.get('cpu_hog_threshold')}%  |  Threat > {st.get('threat_threshold')}%", "dim"),
        ]
        return {"status": "success", "command": f"autopilot {sub}", "lines": lines}
    except Exception as e:
        return {"status": "error", "command": "autopilot", "lines": [_line(f"autopilot failed: {e}", "error")]}


def execute_terminal_command(raw_cmd: str) -> Dict[str, Any]:
    text = (raw_cmd or "").strip()
    if not text:
        return {"status": "success", "command": "", "lines": []}
    try:
        tokens = shlex.split(text)
    except ValueError:
        tokens = text.split()
    cmd = tokens[0].lower()
    args, flags = _parse_flags(tokens[1:])

    if cmd in ("help", "?", "man"):
        return _cmd_help()
    if cmd in ("clear", "cls"):
        return {"status": "success", "command": "clear", "clear": True, "lines": []}
    if cmd in ("ps", "tasklist", "procs"):
        return _cmd_ps(args, flags, default_limit=15)
    if cmd == "top":
        return _cmd_ps(args, {"sort": "cpu", **flags}, default_limit=10)
    if cmd in ("info", "inspect", "pid"):
        return _cmd_info(args)
    if cmd in ("ctx", "switches", "context"):
        return _cmd_ctx(args)
    if cmd in ("threads", "thr"):
        return _cmd_threads(args)
    if cmd in ("files", "lsof", "handles"):
        return _cmd_files(args)
    if cmd in ("net", "netstat", "sockets"):
        return _cmd_net(args)
    if cmd in ("tree", "pstree"):
        return _cmd_tree(args)
    if cmd in ("services", "svc"):
        return _cmd_services(flags)
    if cmd in ("disk", "df", "drives"):
        return _cmd_disk()
    if cmd in ("sysinfo", "host", "uptime", "stats"):
        return _cmd_sysinfo()
    if cmd in ("prio", "priority", "nice"):
        return _cmd_prio(args)
    if cmd in ("pin", "affinity"):
        return _cmd_pin(args)
    if cmd in ("suspend", "resume"):
        return _cmd_suspend_resume(cmd, args)
    if cmd == "throttle":
        return _cmd_throttle(args)
    if cmd in ("kill", "terminate"):
        return _cmd_kill(args)
    if cmd in ("trim", "trim-ram", "gc"):
        return _cmd_trim(args)
    if cmd in ("scan", "shield", "threats"):
        return _cmd_scan()
    if cmd == "autopilot":
        return _cmd_autopilot(args)

    matches = difflib.get_close_matches(cmd, KNOWN_COMMANDS, n=2, cutoff=0.6)
    hint = f"Did you mean: {', '.join(matches)}?" if matches else "Type 'help' to view all available inspection and control commands."
    return {
        "status": "error",
        "command": cmd,
        "lines": [
            _line(f"Unknown command: '{cmd}'. Only safe allow-listed OS commands are enabled.", "error"),
            _line(hint, "accent" if matches else "dim"),
        ],
    }
