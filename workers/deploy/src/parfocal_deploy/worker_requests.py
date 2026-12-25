import argparse
import os
import sys
from collections import defaultdict
from collections.abc import Iterable, Mapping
from datetime import UTC, date, datetime, timedelta

from parfocal_deploy.costs import WARN_SHARE, Status, ask_analytics, table_row

DAILY_LIMIT = 100_000
DAYS = 7

REQUESTS_QUERY = """
query ($account: String!, $start: Date!, $end: Date!) {
  viewer {
    accounts(filter: {accountTag: $account}) {
      workersInvocationsAdaptive(
        limit: 1000
        filter: {date_geq: $start, date_leq: $end}
      ) {
        sum { requests }
        dimensions { date scriptName }
      }
    }
  }
}
"""

Days = dict[str, dict[str, int]]


def requests_by_day(groups: Iterable[Mapping[str, Mapping[str, object]]]) -> Days:
    days: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for group in groups:
        day = str(group["dimensions"]["date"])
        script = str(group["dimensions"]["scriptName"])
        days[day][script] += int(str(group["sum"]["requests"]))
    return {day: dict(scripts) for day, scripts in days.items()}


def status_of(total: int) -> Status:
    if total >= DAILY_LIMIT:
        return Status.OVER
    if total >= DAILY_LIMIT * WARN_SHARE:
        return Status.WARN
    return Status.OK


def read_requests(environ: Mapping[str, str], today: date) -> Days:
    account = ask_analytics(
        environ,
        REQUESTS_QUERY,
        {
            "start": (today - timedelta(days=DAYS - 1)).isoformat(),
            "end": today.isoformat(),
        },
    )
    return requests_by_day(account.get("workersInvocationsAdaptive", []))


def render(days: Days, today: date) -> str:
    rows = []
    for back in range(DAYS):
        day = (today - timedelta(days=back)).isoformat()
        scripts = days.get(day, {})
        total = sum(scripts.values())
        largest = sorted(scripts.items(), key=lambda item: -item[1])
        rows.append(
            table_row(
                day,
                f"{total:,}",
                f"{total / DAILY_LIMIT:.0%}",
                status_of(total),
                ", ".join(f"{name} {count:,}" for name, count in largest) or "none",
            )
        )
    return "\n".join(
        [
            f"Worker requests a day in UTC, of the {DAILY_LIMIT:,} that Workers Free allows",
            "",
            "| Day | Requests | Share | Status | Workers |",
            "|---|---|---|---|---|",
            *rows,
            "",
        ]
    )


def main(argv: list[str] | None = None) -> int:
    argparse.ArgumentParser(prog="parfocal_deploy.worker_requests").parse_args(argv)
    today = datetime.now(UTC).date()
    days = read_requests(os.environ, today)
    sys.stdout.write(render(days, today))
    used = sum(days.get(today.isoformat(), {}).values())
    return 0 if status_of(used) is Status.OK else 1


if __name__ == "__main__":
    raise SystemExit(main())
