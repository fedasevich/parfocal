import json
import os
import re
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import cast

USAGE_DIR = Path(os.environ.get("CLAUDE_CONFIG_DIR", Path.home() / ".claude")) / "usage"
LATEST = USAGE_DIR / "latest.json"
WARNED = USAGE_DIR / "parfocal-warned.json"
NAGGED = USAGE_DIR / "parfocal-nagged.json"
PROJECT_DIR = Path(os.environ.get("CLAUDE_PROJECT_DIR", Path(__file__).resolve().parent.parent))
OVERRIDE = PROJECT_DIR / ".claude" / "usage-override.json"
BANDS = (70, 85, 92)
STOP = BANDS[-1]
REFRESH_SECONDS = 5 * 60
REFRESH_SECONDS_WHEN_HIGH = 2 * 60
RESET_GRACE_SECONDS = 60
DEFAULT_OVERRIDE_HOURS = 5.0
USAGE_TOOL = "mcp__ccd_session_mgmt__get_usage"
OVERRIDE_PATTERN = re.compile(r"guard_usage\.py\W+override|usage-override")
WINDOWS = {"five_hour": "5-hour session", "seven_day": "weekly"}

Reading = tuple[str, float, float | None]


def load(path: Path) -> dict[str, object]:
    try:
        return cast("dict[str, object]", json.loads(path.read_text()))
    except OSError, ValueError:
        return {}


def save(path: Path, data: dict[str, object]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data))
    tmp.replace(path)


def epoch(value: object) -> float | None:
    if value in (None, ""):
        return None
    try:
        stamp = float(cast("float", value))
        return stamp / 1000 if stamp > 1e12 else stamp
    except TypeError, ValueError:
        try:
            return datetime.fromisoformat(str(value).replace("Z", "+00:00")).timestamp()
        except ValueError:
            return None


def clock(stamp: float | None) -> str:
    return datetime.fromtimestamp(stamp).strftime("%a %H:%M") if stamp else "unknown"


def readings(latest: dict[str, object], now: float) -> list[Reading]:
    limits = cast("dict[str, dict[str, object]]", latest.get("rate_limits") or {})
    rows: list[Reading] = []
    for key, label in WINDOWS.items():
        window = limits.get(key) or {}
        percent = window.get("used_percentage")
        if percent is None:
            continue
        reset = epoch(window.get("resets_at"))
        if reset is not None and reset <= now:
            rows.append((label, 0.0, None))
        else:
            rows.append((label, float(cast("float", percent)), reset))
    return rows


def age_of(latest: dict[str, object], now: float) -> float:
    recorded = latest.get("recorded_at")
    return now - float(cast("float", recorded)) if recorded is not None else float("inf")


def summary(rows: list[Reading], age: float) -> str:
    text = "; ".join(
        f"{label} {percent:.0f}% used, resets {clock(reset)}" for label, percent, reset in rows
    )
    return text + (f" (reading is {age / 60:.0f} min old)" if age > REFRESH_SECONDS else "")


def five_hour_reset(rows: list[Reading]) -> float | None:
    return next((reset for label, _, reset in rows if label == WINDOWS["five_hour"]), None)


def weekly_full(rows: list[Reading]) -> bool:
    return any(label == WINDOWS["seven_day"] and percent >= STOP for label, percent, _ in rows)


def override_until(override: dict[str, object], now: float) -> float | None:
    until = override.get("until")
    return (
        float(cast("float", until))
        if until is not None and float(cast("float", until)) > now
        else None
    )


def pause(reset: float) -> str:
    return (
        f"Pause for the 5-hour reset at {clock(reset)}, do not abandon the task. Finish only "
        "the current tool step and start nothing new. A subagent commits its work in progress "
        "on its own branch and hands back with the first line "
        f"`PAUSED for usage until {clock(reset)}` and the exact next step. The main session "
        "runs `python3 scripts/guard_usage.py wait` in the background and ends its turn. When "
        "the wait exits it goes on with the task, or resumes the paused agent with SendMessage."
    )


def instruction(band: int, rows: list[Reading]) -> str:
    reset = five_hour_reset(rows)
    if band >= STOP and reset and not weekly_full(rows):
        return pause(reset)
    if band >= STOP:
        return (
            "Stop now. The weekly limit is nearly used, so waiting for the 5-hour reset will "
            "not help. Start no new work and spawn no agents. Leave the repo clean, record "
            "where you stopped and the exact next step with scripts/board.py note, commit and "
            "push only work that passes checks, tell the owner and end the turn. Only the owner "
            "can allow running to 100%."
        )
    if band >= BANDS[1]:
        return (
            "Wrap up the current step. Start no new task and spawn no agents. Make sure the "
            f"next step is written down, so the task can pause at {STOP}% for the 5-hour reset "
            "and go on in the next window."
        )
    return (
        "Usage is getting high. Prefer cheap actions, keep tool calls batched and avoid new "
        "subagents."
    )


def reader_of(event: dict[str, object]) -> str:
    return str(event.get("agent_id") or event.get("session_id") or "unknown")


def warning(
    event: dict[str, object],
    latest: dict[str, object],
    override: dict[str, object],
    warned: dict[str, int],
    now: float,
) -> str | None:
    rows = readings(latest, now)
    if not rows or override_until(override, now):
        return None
    worst = max(percent for _, percent, _ in rows)
    band = max((b for b in BANDS if worst >= b), default=0)
    reader = reader_of(event)
    if not band:
        warned.pop(reader, None)
        return None
    if band < STOP and warned.get(reader, 0) >= band:
        return None
    warned[reader] = band
    return f"Claude plan usage: {summary(rows, age_of(latest, now))}. {instruction(band, rows)}"


def refresh_reminder(
    event: dict[str, object],
    latest: dict[str, object],
    nagged: dict[str, float],
    now: float,
) -> str | None:
    if str(event.get("tool_name", "")) == USAGE_TOOL:
        return None
    rows = readings(latest, now)
    worst = max((percent for _, percent, _ in rows), default=0.0)
    interval = REFRESH_SECONDS_WHEN_HIGH if worst >= BANDS[0] else REFRESH_SECONDS
    age = age_of(latest, now)
    reader = reader_of(event)
    if age < interval or now - nagged.get(reader, 0.0) < interval:
        return None
    nagged[reader] = now
    known = (
        "There is no usage reading"
        if age == float("inf")
        else f"The usage reading is {age / 60:.0f} min old"
    )
    return f"{known}. Call {USAGE_TOOL} now, so the usage hook records the plan limits."


def plan_payload(value: object) -> dict[str, object] | None:
    if isinstance(value, dict):
        found = cast("dict[str, object]", value)
        if isinstance(found.get("plan"), dict):
            return cast("dict[str, object]", found["plan"])
        return next((p for v in found.values() if (p := plan_payload(v))), None)
    if isinstance(value, list):
        return next((p for v in cast("list[object]", value) if (p := plan_payload(v))), None)
    if isinstance(value, str) and "percentUsed" in value:
        try:
            return plan_payload(json.loads(value))
        except ValueError:
            return None
    return None


def window_key(label: str) -> str | None:
    lowered = label.lower()
    if lowered.startswith("5-hour"):
        return "five_hour"
    if lowered.startswith("weekly") and "all models" in lowered:
        return "seven_day"
    return None


def from_usage_tool(response: object, now: float) -> dict[str, object] | None:
    plan = plan_payload(response)
    limits: dict[str, object] = {}
    for window in cast("list[dict[str, object]]", (plan or {}).get("windows") or []):
        key = window_key(str(window.get("label", "")))
        if key and window.get("percentUsed") is not None:
            limits[key] = {
                "used_percentage": window["percentUsed"],
                "resets_at": window.get("resetsAt"),
            }
    return {"recorded_at": now, "rate_limits": limits} if limits else None


def touches_override(event: dict[str, object]) -> bool:
    tool_input = cast("dict[str, object]", event.get("tool_input") or {})
    return any(OVERRIDE_PATTERN.search(str(value)) for value in tool_input.values())


def block_override() -> int:
    if not touches_override(cast("dict[str, object]", json.load(sys.stdin))):
        return 0
    print(
        "Only the owner can turn on the usage override, by typing "
        "`! python3 scripts/guard_usage.py override` in the prompt. Stop as the usage hook asks.",
        file=sys.stderr,
    )
    return 2


def hook() -> int:
    event = cast("dict[str, object]", json.load(sys.stdin))
    now = time.time()
    if event.get("tool_name") == USAGE_TOOL:
        recorded = from_usage_tool(event.get("tool_response"), now)
        if recorded:
            save(LATEST, recorded)
    latest = load(LATEST)
    warned = cast("dict[str, int]", load(WARNED))
    nagged = cast("dict[str, float]", load(NAGGED))
    found = (
        warning(event, latest, load(OVERRIDE), warned, now),
        refresh_reminder(event, latest, nagged, now),
    )
    save(WARNED, dict(list(warned.items())[-50:]))
    save(NAGGED, dict(list(nagged.items())[-50:]))
    messages = [text for text in found if text]
    if not messages:
        return 0
    output = {
        "hookEventName": event.get("hook_event_name", "PostToolUse"),
        "additionalContext": " ".join(messages),
    }
    print(json.dumps({"hookSpecificOutput": output}))
    return 0


def limits_rule() -> str:
    return f"Wrap up at {BANDS[1]}%, pause for the 5-hour reset or stop at {STOP}%."


def status() -> int:
    latest = load(LATEST)
    now = time.time()
    rows = readings(latest, now)
    if not rows:
        print(f"No usage reading yet. Call {USAGE_TOOL} to record one.")
    else:
        print(summary(rows, age_of(latest, now)))
        if age_of(latest, now) > REFRESH_SECONDS:
            print(f"Call {USAGE_TOOL} for a fresh reading.")
    until = override_until(load(OVERRIDE), now)
    print(
        f"Owner override active until {clock(until)}." if until else f"No override. {limits_rule()}"
    )
    return 0


def wait() -> int:
    reset = five_hour_reset(readings(load(LATEST), time.time()))
    if not reset:
        print(f"The 5-hour window has no reset ahead. Call {USAGE_TOOL} and go on.")
        return 0
    print(f"Waiting for the 5-hour reset at {clock(reset)}.", flush=True)
    while (left := reset + RESET_GRACE_SECONDS - time.time()) > 0:
        time.sleep(min(left, 60))
    print(f"The 5-hour window reset at {clock(reset)}. Call {USAGE_TOOL}, then go on.")
    return 0


def override(args: list[str]) -> int:
    now = time.time()
    if args:
        until = now + float(args[0]) * 3600
    else:
        reset = five_hour_reset(readings(load(LATEST), now))
        until = reset if reset else now + DEFAULT_OVERRIDE_HOURS * 3600
    OVERRIDE.parent.mkdir(parents=True, exist_ok=True)
    OVERRIDE.write_text(json.dumps({"until": until}))
    print(f"Override on until {clock(until)}. Agents may run to 100%.")
    return 0


def off() -> int:
    OVERRIDE.unlink(missing_ok=True)
    print(f"Override off. {limits_rule()}")
    return 0


def main(argv: list[str]) -> int:
    command = argv[0] if argv else "status"
    if command == "override":
        return override(argv[1:])
    commands = {"hook": hook, "guard": block_override, "wait": wait, "off": off}
    return commands.get(command, status)()


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
