import os
import sys
import json
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import create_app
from config import Config


class TestConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"


@pytest.fixture
def client():
    app = create_app(TestConfig)
    with app.test_client() as client:
        yield client


def test_health_endpoint(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.get_json()
    assert data["status"] == "healthy"
    assert data["author"] == "Muhammad Asif"


def test_schedule_endpoint_fcfs(client):
    payload = {
        "algorithm": "fcfs",
        "tasks": [
            {"name": "P1", "arrival": 0, "burst": 4, "priority": 1},
            {"name": "P2", "arrival": 1, "burst": 2, "priority": 2}
        ]
    }
    res = client.post("/api/schedule", json=payload)
    assert res.status_code == 200
    data = res.get_json()
    assert data["algorithm"] == "FCFS"
    assert "gantt" in data
    assert "avg_waiting_time" in data


def test_schedule_endpoint_ai(client):
    payload = {
        "algorithm": "ai",
        "tasks": [
            {"name": "Database Backup Task", "arrival": 0, "burst": 0, "priority": 1},
            {"name": "Video Rendering Task", "arrival": 1, "burst": 0, "priority": 3}
        ]
    }
    res = client.post("/api/schedule", json=payload)
    assert res.status_code == 200
    data = res.get_json()
    assert "AI" in data["algorithm"]
    assert len(data["tasks"]) == 2
    # Verify burst was predicted
    for t in data["tasks"]:
        assert t["burst"] > 0


def test_compare_endpoint(client):
    payload = {
        "time_quantum": 2,
        "tasks": [
            {"name": "Task A", "arrival": 0, "burst": 5, "priority": 2},
            {"name": "Task B", "arrival": 1, "burst": 3, "priority": 1}
        ]
    }
    res = client.post("/api/compare", json=payload)
    assert res.status_code == 200
    data = res.get_json()
    assert "best_algorithm" in data
    assert "comparison" in data


def test_history_endpoints(client):
    # Schedule first
    payload = {
        "algorithm": "fcfs",
        "tasks": [{"name": "P1", "arrival": 0, "burst": 3, "priority": 1}]
    }
    res = client.post("/api/schedule", json=payload)
    assert res.status_code == 200

    # Fetch history
    h_res = client.get("/api/history")
    assert h_res.status_code == 200
    h_data = h_res.get_json()
    assert h_data["count"] >= 1

    entry_id = h_data["history"][0]["id"]

    # Delete history entry
    del_res = client.delete(f"/api/history/{entry_id}")
    assert del_res.status_code == 200


def test_security_threats_endpoint(client):
    payload = {
        "tasks": [
            {"name": "Monero Wasm Miner", "burst": 18, "cpu_percent": 22.0, "memory_mb": 50},
            {"name": "Normal YouTube Stream", "burst": 5, "cpu_percent": 2.0, "memory_mb": 120}
        ]
    }
    res = client.post("/api/security/threats", json=payload)
    assert res.status_code == 200
    data = res.get_json()
    assert "security" in data
    sec = data["security"]
    assert sec["summary"]["threats_detected"] >= 1
    assert sec["summary"]["critical_threats"] >= 1
    # Check that Monero Miner was flagged
    threats = sec["threats"]
    miner_task = next(t for t in threats if "Miner" in t["name"])
    assert miner_task["is_critical"] is True
    assert miner_task["threat_score"] >= 70.0


def test_security_quarantine_endpoint(client):
    payload = {
        "name": "Rogue Wasm Miner",
        "action": "quarantine"
    }
    res = client.post("/api/security/quarantine", json=payload)
    assert res.status_code == 200
    data = res.get_json()
    assert data["quarantined"] is True
    assert "isolated" in data["message"].lower()


def test_new_algorithms_and_eco_schedule_api(client):
    for alg in ("mlfq", "srtf", "priority_preemptive"):
        res = client.post("/api/schedule", json={
            "algorithm": alg,
            "time_quantum": 2,
            "power_mode": "eco",
            "context_switch_cost": 0.5,
            "tasks": [
                {"name": "VideoRender", "arrival": 0, "burst": 6, "priority": 3},
                {"name": "FastAPI", "arrival": 1, "burst": 2, "priority": 1}
            ]
        })
        assert res.status_code == 200
        data = res.get_json()
        assert data["energy_metrics"]["power_mode"] == "eco"
        assert data["energy_metrics"]["energy_saved_pct"] > 0
        assert "diagnostics" in data


def test_ai_metrics_retrain_and_parse_prompt(client):
    m_res = client.get("/api/ai/metrics")
    assert m_res.status_code == 200
    m_data = m_res.get_json()
    assert "r2_score" in m_data["metrics"]

    p_res = client.post("/api/ai/parse-prompt", json={
        "prompt": "2 heavy video renders at t=0 + 3 urgent api calls at t=2 on 4 cores using mlfq"
    })
    assert p_res.status_code == 200
    p_data = p_res.get_json()
    assert len(p_data["tasks"]) == 5
    assert p_data["recommended_algorithm"] == "mlfq"
    assert p_data["num_cores"] == 4

    r_res = client.post("/api/ai/retrain", json={
        "save_dataset": False,
        "samples": [{"name": "Test API", "cpu_percent": 2.0, "memory_mb": 64, "priority": 1, "burst": 2}]
    })
    assert r_res.status_code == 200
    assert r_res.get_json()["status"] == "retrained"


def test_live_interrupt_injection_and_protected_tune(client):
    sched_res = client.post("/api/schedule", json={
        "algorithm": "fcfs",
        "tasks": [
            {"name": "BatchJob", "arrival": 0, "burst": 8, "priority": 3},
            {"name": "ReportJob", "arrival": 1, "burst": 4, "priority": 2}
        ]
    })
    assert sched_res.status_code == 200
    current_sched = sched_res.get_json()

    int_res = client.post("/api/schedule/interrupt", json={
        "current_time": 2,
        "algorithm": "srtf",
        "num_cores": 1,
        "current_schedule": current_sched,
        "interrupt_task": {"name": "KernelIO", "burst": 2, "priority": 1}
    })
    assert int_res.status_code == 200
    int_data = int_res.get_json()
    assert int_data["interrupt_injected"]["at_time"] == 2
    assert any("KernelIO" in t["name"] for t in int_data["tasks"])

    # Protected OS PID 4 must return 403 Forbidden
    tune_res = client.post("/api/system/tune", json={"pid": 4, "priority_class": "idle"})
    assert tune_res.status_code == 403

    # Self-suspend must be blocked (403)
    self_susp = client.post("/api/system/tune", json={"pid": os.getpid(), "action": "suspend"})
    assert self_susp.status_code == 403

    # CPU Core Affinity pinning on current test process (pin to Core 0, then restore all cores)
    aff_res = client.post("/api/system/tune", json={"pid": os.getpid(), "action": "set_affinity", "affinity_preset": "core0"})
    assert aff_res.status_code == 200
    assert aff_res.get_json()["new_affinity"] == [0]

    restore_aff = client.post("/api/system/tune", json={"pid": os.getpid(), "action": "set_affinity", "affinity_preset": "all"})
    assert restore_aff.status_code == 200

    # /api/system-processes returns affinity & nice_label fields
    sys_res = client.get("/api/system-processes?limit=5")
    assert sys_res.status_code == 200
    sys_data = sys_res.get_json()
    if sys_data["processes"]:
        first = sys_data["processes"][0]
        assert "affinity_cores" in first
        assert "nice_label" in first



def test_realtime_telemetry_tree_rl_race_deadlock_whatif(client):
    # 1. Real-time hardware telemetry & process tree (zero dummy data)
    tel_res = client.get("/api/system/telemetry")
    assert tel_res.status_code == 200
    tel = tel_res.get_json()["telemetry"]
    assert tel["logical_cores"] >= 1
    assert len(tel["per_core_cpu"]) >= 1
    assert tel["ram_total_gb"] > 0

    tree_res = client.get("/api/system/tree?limit=10")
    assert tree_res.status_code == 200
    assert "tree" in tree_res.get_json()

    # 2. Protected throttle check
    thr_res = client.post("/api/system/throttle", json={"pid": 4, "target_cpu_pct": 25})
    assert thr_res.status_code == 403

    # 3. RL Policy Training & Scheduling
    rl_train = client.post("/api/rl/train", json={
        "episodes": 40,
        "tasks": [
            {"name": "HeavyJob", "arrival": 0, "burst": 10, "priority": 3},
            {"name": "QuickAPI", "arrival": 0, "burst": 2, "priority": 1},
            {"name": "DBSync", "arrival": 1, "burst": 4, "priority": 2, "io_burst": 2},
        ]
    })
    assert rl_train.status_code == 200
    rl_data = rl_train.get_json()
    assert rl_data["status"] == "trained"
    assert len(rl_data["learning_curve"]) >= 2

    rl_sched = client.post("/api/schedule", json={
        "algorithm": "rl",
        "power_mode": "auto_green",
        "tasks": [
            {"name": "HeavyJob", "arrival": 0, "burst": 10, "priority": 3},
            {"name": "QuickAPI", "arrival": 0, "burst": 2, "priority": 1},
        ]
    })
    assert rl_sched.status_code == 200
    assert "RL Policy" in rl_sched.get_json()["algorithm"]

    # 4. 5-State I/O Lifecycle & Cache Locality (Multi-Core)
    io_sched = client.post("/api/schedule", json={
        "algorithm": "ai",
        "num_cores": 1,
        "enable_io_lifecycle": True,
        "tasks": [
            {"name": "DiskWriter", "arrival": 0, "burst": 4, "io_burst": 3, "priority": 2},
            {"name": "FastWorker", "arrival": 1, "burst": 2, "io_burst": 0, "priority": 1},
        ]
    })
    assert io_sched.status_code == 200
    io_d = io_sched.get_json()
    assert len(io_d.get("io_blocks", [])) == 1
    assert len(io_d.get("five_state_trace", [])) >= 4

    mc_sched = client.post("/api/schedule", json={
        "algorithm": "ai",
        "num_cores": 4,
        "tasks": [
            {"name": "T1", "arrival": 0, "burst": 4, "priority": 1, "affinity_cores": [0]},
            {"name": "T2", "arrival": 0, "burst": 4, "priority": 2, "affinity_cores": [1]},
        ]
    })
    assert mc_sched.status_code == 200
    assert "cache_locality" in mc_sched.get_json()

    # 5. Deadlock Wait-For Graph & Priority Inheritance Resolution
    dl_tasks = [
        {"name": "ProcA", "arrival": 0, "burst": 4, "priority": 1, "resource_hold": "Disk_IO", "resource_wait": "DB_Mutex"},
        {"name": "ProcB", "arrival": 0, "burst": 4, "priority": 4, "resource_hold": "DB_Mutex", "resource_wait": "Disk_IO"},
    ]
    dl_res = client.post("/api/schedule/deadlocks", json={"tasks": dl_tasks, "auto_resolve": False})
    assert dl_res.status_code == 200
    assert dl_res.get_json()["has_deadlock"] is True

    dl_fix = client.post("/api/schedule/deadlocks", json={"tasks": dl_tasks, "auto_resolve": True})
    assert dl_fix.status_code == 200
    assert len(dl_fix.get_json()["actions_taken"]) >= 1

    # 6. Algorithm Grand Prix Race & What-If Time-Travel
    race_res = client.post("/api/compare/race", json={
        "tasks": [
            {"name": "BigRender", "arrival": 0, "burst": 10, "priority": 3},
            {"name": "TinyAPI", "arrival": 1, "burst": 1, "priority": 1},
        ]
    })
    assert race_res.status_code == 200
    race_d = race_res.get_json()
    assert len(race_d["frames"]) >= 2
    assert len(race_d["podium"]) == 5

    base_sched = client.post("/api/schedule", json={
        "algorithm": "fcfs",
        "tasks": [
            {"name": "BigRender", "arrival": 0, "burst": 10, "priority": 3},
            {"name": "TinyAPI", "arrival": 1, "burst": 1, "priority": 1},
        ]
    }).get_json()
    wi_res = client.post("/api/schedule/whatif", json={
        "current_schedule": base_sched,
        "rewind_time": 2,
        "alt_algorithm": "srtf",
    })
    assert wi_res.status_code == 200
    assert "ghost_gantt" in wi_res.get_json()

    # 7. Behavioral Cyber Shield (Fork-bomb / Ransomware I/O / Net C2 without mining keywords)
    beh_res = client.post("/api/security/threats", json={
        "tasks": [
            {"name": "svchost_helper.exe", "burst": 8, "cpu_percent": 12.0, "memory_mb": 45, "num_children": 18, "io_write_kbps": 6200.0, "net_connections": 15}
        ]
    })
    assert beh_res.status_code == 200
    t0 = beh_res.get_json()["security"]["threats"][0]
    assert t0["is_critical"] is True
    assert len(t0["behavioral_flags"]) >= 2


def test_autopilot_ram_trim_and_stress_workers(client):
    # 1. Autopilot status & dry-run step
    st_res = client.get("/api/autopilot/status")
    assert st_res.status_code == 200
    assert st_res.get_json()["autopilot"]["running"] is False

    step_res = client.post("/api/autopilot/step", json={
        "mode": "dry_run",
        "cpu_hog_threshold": 25,
        "threat_threshold": 70,
        "focus_app": "python",
    })
    assert step_res.status_code == 200
    step_d = step_res.get_json()
    assert step_d["cycle_result"]["cycle"] >= 1

    # 2. Start & stop Autopilot background loop + rollback
    start_res = client.post("/api/autopilot/start", json={"mode": "dry_run"})
    assert start_res.status_code == 200
    assert start_res.get_json()["autopilot"]["running"] is True

    stop_res = client.post("/api/autopilot/stop")
    assert stop_res.status_code == 200
    assert stop_res.get_json()["autopilot"]["running"] is False

    rb_res = client.post("/api/autopilot/rollback")
    assert rb_res.status_code == 200
    assert "restored_count" in rb_res.get_json()

    # 3. Safe live OS stress worker spawn, list, enforce-check, and clean stop
    sp_res = client.post("/api/stress/spawn", json={"profile": "interactive", "duration_sec": 15})
    assert sp_res.status_code == 200
    worker = sp_res.get_json()["worker"]
    assert worker["pid"] > 0

    ls_res = client.get("/api/stress/workers")
    assert ls_res.status_code == 200
    assert ls_res.get_json()["count"] >= 1

    # Real Windows RAM working-set trim on the isolated test worker PID
    trim_res = client.post("/api/system/trim-ram", json={"pids": [worker["pid"]]})
    assert trim_res.status_code == 200
    trim_d = trim_res.get_json()
    assert "total_reclaimed_mb" in trim_d

    stop_w = client.post("/api/stress/stop")
    assert stop_w.status_code == 200
    assert stop_w.get_json()["stopped_count"] >= 1
