import json
import unittest

from guard_usage import from_usage_tool, refresh_reminder, touches_override, warning

NOW = 1_800_000_000.0


def latest(five_hour: float, weekly: float = 10.0, age: float = 60.0) -> dict[str, object]:
    return {
        "recorded_at": NOW - age,
        "rate_limits": {
            "five_hour": {"used_percentage": five_hour, "resets_at": NOW + 3600},
            "seven_day": {"used_percentage": weekly, "resets_at": NOW + 3 * 86400},
        },
    }


EVENT: dict[str, object] = {"hook_event_name": "PostToolUse", "session_id": "s1"}


class GuardUsageTest(unittest.TestCase):
    def test_silent_below_the_first_band(self) -> None:
        self.assertIsNone(warning(EVENT, latest(69), {}, {}, NOW))

    def test_warns_once_per_band_then_every_call_from_92(self) -> None:
        warned: dict[str, int] = {}
        self.assertIn("getting high", warning(EVENT, latest(71), {}, warned, NOW) or "")
        self.assertIsNone(warning(EVENT, latest(80), {}, warned, NOW))
        self.assertIn("Wrap up", warning(EVENT, latest(86), {}, warned, NOW) or "")
        self.assertIsNone(warning(EVENT, latest(88), {}, warned, NOW))
        self.assertIn("Pause", warning(EVENT, latest(92), {}, warned, NOW) or "")
        self.assertIn("Pause", warning(EVENT, latest(97), {}, warned, NOW) or "")

    def test_pauses_for_the_five_hour_reset_while_the_week_has_room(self) -> None:
        message = warning(EVENT, latest(95, weekly=60), {}, {}, NOW) or ""
        self.assertIn("PAUSED for usage until", message)
        self.assertIn("guard_usage.py wait", message)

    def test_stops_when_the_weekly_limit_is_nearly_used(self) -> None:
        self.assertIn("Wrap up", warning(EVENT, latest(20, weekly=88), {}, {}, NOW) or "")
        self.assertIn("Stop now", warning(EVENT, latest(20, weekly=93), {}, {}, NOW) or "")
        self.assertIn("Stop now", warning(EVENT, latest(95, weekly=93), {}, {}, NOW) or "")

    def test_override_silences_until_it_expires(self) -> None:
        self.assertIsNone(warning(EVENT, latest(99), {"until": NOW + 60}, {}, NOW))
        self.assertIn("Pause", warning(EVENT, latest(99), {"until": NOW - 60}, {}, NOW) or "")

    def test_old_readings_still_warn_until_their_window_resets(self) -> None:
        self.assertIn("Pause", warning(EVENT, latest(99, age=3600), {}, {}, NOW) or "")
        self.assertIsNone(warning(EVENT, latest(99), {}, {}, NOW + 3601))
        self.assertIsNone(warning(EVENT, {}, {}, {}, NOW))

    def test_messages_do_not_name_the_override_command(self) -> None:
        for weekly in (10.0, 99.0):
            message = warning(EVENT, latest(99, weekly=weekly), {}, {}, NOW) or ""
            self.assertNotRegex(message, r"guard_usage\.py\W+override")

    def test_asks_for_a_fresh_reading_when_the_old_one_ages(self) -> None:
        nagged: dict[str, float] = {}
        self.assertIsNone(refresh_reminder(EVENT, latest(10, age=60), nagged, NOW))
        self.assertIn("get_usage", refresh_reminder(EVENT, latest(10, age=400), nagged, NOW) or "")
        self.assertIsNone(refresh_reminder(EVENT, latest(10, age=400), nagged, NOW + 60))
        self.assertIn("get_usage", refresh_reminder(EVENT, {}, {}, NOW) or "")

    def test_asks_sooner_when_usage_is_high(self) -> None:
        self.assertIsNone(refresh_reminder(EVENT, latest(10, age=150), {}, NOW))
        self.assertIn("get_usage", refresh_reminder(EVENT, latest(75, age=150), {}, NOW) or "")

    def test_records_the_usage_tool_result(self) -> None:
        plan = {
            "plan": {
                "windows": [
                    {
                        "label": "5-hour limit",
                        "percentUsed": 41,
                        "resetsAt": "2027-01-01T00:00:00Z",
                    },
                    {"label": "Weekly · all models", "percentUsed": 7, "resetsAt": None},
                    {"label": "Weekly · Opus", "percentUsed": 90, "resetsAt": None},
                ]
            }
        }
        response = [{"type": "text", "text": json.dumps(plan)}]
        recorded = from_usage_tool(response, NOW) or {}
        limits = recorded.get("rate_limits") or {}
        self.assertEqual(recorded.get("recorded_at"), NOW)
        self.assertEqual(sorted(limits), ["five_hour", "seven_day"])
        self.assertIsNone(from_usage_tool({"plan": {"status": "unavailable"}}, NOW))

    def test_agents_cannot_touch_the_override(self) -> None:
        blocked = [
            {"command": "python3 scripts/guard_usage.py override 2"},
            {"command": "python3 guard_usage.py  override"},
            {"command": "echo '{}' > .claude/usage-override.json"},
            {"file_path": "/repo/.claude/usage-override.json", "content": "{}"},
        ]
        for tool_input in blocked:
            self.assertTrue(touches_override({"tool_input": tool_input}), tool_input)
        status = {"tool_input": {"command": "python3 scripts/guard_usage.py"}}
        self.assertFalse(touches_override(status))


if __name__ == "__main__":
    unittest.main()
