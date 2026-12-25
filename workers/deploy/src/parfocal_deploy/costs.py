import argparse
import json
import os
import re
import sys
import urllib.request
from collections import defaultdict
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from enum import StrEnum
from pathlib import Path

MONTHLY_CAP_USD = Decimal(30)
WARN_SHARE = Decimal("0.8")
R2_FREE_BYTES = 10 * 10**9
R2_STANDARD_USD_PER_GB_MONTH = Decimal("0.015")
GRAPHQL_URL = "https://api.cloudflare.com/client/v4/graphql"
TIMEOUT_SECONDS = 60
CENT = Decimal("0.01")
UNBUDGETED = "unbudgeted"


class Service(StrEnum):
    MODAL = "Modal"
    R2 = "Cloudflare R2"


BUDGETS: dict[str, dict[Service, Decimal]] = {
    "production": {Service.MODAL: Decimal("23.5"), Service.R2: Decimal(3)},
    "dev": {Service.MODAL: Decimal(3)},
    "drill": {Service.MODAL: Decimal(2), Service.R2: Decimal("0.5")},
    "preview": {Service.MODAL: Decimal("1.5")},
}

MODAL_ENVIRONMENTS = {"main": "production", "dev": "dev"}
BUCKETS = {
    "parfocal-dev": "production",
    "parfocal-dev-eu": "production",
    "parfocal-prod": "production",
    "parfocal-tfstate": "production",
}
DRILL_PREFIX = "drill"
PREVIEW_ENVIRONMENT = re.compile(r"pr-[1-9][0-9]*")
JURISDICTION_PREFIX = re.compile(r"^(eu|fedramp)_")


class Status(StrEnum):
    OK = "ok"
    WARN = "warn"
    OVER = "over"


CREDITS = "Credits"
PLAN_COST = "Plan Cost"
ALLOWANCES = {"Network Egress Allowance": "Network Egress", "Free Storage": "Volumes"}


@dataclass(frozen=True)
class ModalCost:
    environment_name: str
    cost: Decimal
    cost_by_resource: Mapping[str, Decimal] = field(default_factory=dict)


@dataclass(frozen=True)
class ModalBill:
    metered_cost: Decimal
    metered_cost_breakdown: Mapping[str, Decimal]
    adjustments: Mapping[str, Decimal]
    billed_cost: Decimal


@dataclass(frozen=True)
class ModalUsage:
    bill: ModalBill
    items: list[ModalCost]


def credit_used(bill: ModalBill) -> Decimal:
    if CREDITS not in bill.adjustments:
        raise RuntimeError(
            f"Modal's billing summary has no {CREDITS!r} adjustment, "
            f"only {sorted(bill.adjustments)}, so the credit used cannot be read"
        )
    return (
        bill.billed_cost - bill.adjustments[CREDITS] - bill.adjustments.get(PLAN_COST, Decimal(0))
    )


def covered_shares(bill: ModalBill) -> dict[str, Decimal]:
    shares: dict[str, Decimal] = {}
    for adjustment, resource in ALLOWANCES.items():
        metered = bill.metered_cost_breakdown.get(resource, Decimal(0))
        if metered > 0:
            covered = -bill.adjustments.get(adjustment, Decimal(0)) / metered
            shares[resource] = min(Decimal(1), max(Decimal(0), covered))
    return shares


def chargeable(item: ModalCost, covered: Mapping[str, Decimal]) -> Decimal:
    return item.cost - sum(
        (
            item.cost_by_resource.get(resource, Decimal(0)) * share
            for resource, share in covered.items()
        ),
        Decimal(0),
    )


@dataclass(frozen=True)
class Line:
    environment: str
    service: Service
    spend: Decimal
    budget: Decimal

    @property
    def status(self) -> Status:
        if self.spend > self.budget:
            return Status.OVER
        if self.budget > 0 and self.spend >= self.budget * WARN_SHARE:
            return Status.WARN
        return Status.OK


@dataclass(frozen=True)
class Report:
    lines: list[Line]
    modal_credit_used: Decimal


ModalReader = Callable[[date], ModalUsage]
R2Reader = Callable[[], dict[str, int]]


def environment_of_modal(name: str) -> str:
    if name.startswith(DRILL_PREFIX):
        return "drill"
    if PREVIEW_ENVIRONMENT.fullmatch(name):
        return "preview"
    return MODAL_ENVIRONMENTS.get(name, UNBUDGETED)


def environment_of_bucket(name: str) -> str:
    name = JURISDICTION_PREFIX.sub("", name)
    if name.startswith(f"parfocal-{DRILL_PREFIX}"):
        return "drill"
    return BUCKETS.get(name, UNBUDGETED)


def modal_spend(
    items: Iterable[ModalCost], covered: Mapping[str, Decimal] | None = None
) -> dict[str, Decimal]:
    spend: dict[str, Decimal] = defaultdict(Decimal)
    for item in items:
        spend[environment_of_modal(item.environment_name)] += chargeable(item, covered or {})
    return dict(spend)


def r2_spend(bytes_by_bucket: Mapping[str, int]) -> dict[str, Decimal]:
    total = sum(bytes_by_bucket.values())
    billable_gb = Decimal(max(0, total - R2_FREE_BYTES)) / Decimal(10**9)
    account_cost = billable_gb * R2_STANDARD_USD_PER_GB_MONTH
    spend: dict[str, Decimal] = defaultdict(Decimal)
    for bucket, size in bytes_by_bucket.items():
        share = Decimal(size) / Decimal(total) if total else Decimal(0)
        spend[environment_of_bucket(bucket)] += account_cost * share
    return dict(spend)


def budget_lines(spend: Mapping[Service, Mapping[str, Decimal]]) -> list[Line]:
    lines: list[Line] = []
    keys = {(env, service) for env, services in BUDGETS.items() for service in services}
    keys |= {(env, service) for service, by_env in spend.items() for env in by_env}
    for env, service in sorted(keys):
        budget = BUDGETS.get(env, {}).get(service, Decimal(0))
        amount = spend.get(service, {}).get(env, Decimal(0))
        lines.append(Line(env, service, amount, budget))
    return lines


def collect(today: date, read_modal: ModalReader, read_r2: R2Reader) -> Report:
    usage = read_modal(today.replace(day=1))
    lines = budget_lines(
        {
            Service.MODAL: modal_spend(usage.items, covered_shares(usage.bill)),
            Service.R2: r2_spend(read_r2()),
        }
    )
    return Report(lines, credit_used(usage.bill))


def usd(amount: Decimal) -> str:
    return f"${amount.quantize(CENT, rounding=ROUND_HALF_UP)}"


def table_row(*cells: str) -> str:
    return f"| {' | '.join(cells)} |"


def render(report: Report, today: date) -> str:
    lines = report.lines
    modal_lines = [line for line in lines if line.service is Service.MODAL]
    total_budget = sum((line.budget for line in modal_lines), Decimal(0))
    rows = [
        table_row(line.environment, line.service, usd(line.spend), usd(line.budget), line.status)
        for line in lines
    ]
    cap_status = "over" if report.modal_credit_used > MONTHLY_CAP_USD else "ok"
    return "\n".join(
        [
            f"# Cost dashboard for {today:%Y-%m}",
            "",
            f"Read on {today.isoformat()}. The all Modal line is the credit used this billing "
            "month as Modal's billing page shows it, so network egress inside Modal's free "
            "allowance is left out. Each environment's Modal line counts the hours Modal has "
            "itemised so far, with the same allowance taken off, so the current hour shows "
            "only in the all line. R2 is the month's storage cost at today's size, priced as "
            "Standard storage past the account's free 10 GB.",
            "",
            "| Environment | Service | Spend | Budget | Status |",
            "|---|---|---|---|---|",
            *rows,
            table_row(
                "all",
                Service.MODAL,
                usd(report.modal_credit_used),
                usd(total_budget),
                f"{cap_status} against the {usd(MONTHLY_CAP_USD)} Modal credit",
            ),
            "",
        ]
    )


def failing(lines: list[Line]) -> list[Line]:
    return [line for line in lines if line.status is Status.OVER]


def read_modal_live(start: date, now: datetime | None = None) -> ModalUsage:
    import modal

    billing = modal.Workspace.from_context().billing
    month = datetime(start.year, start.month, 1, tzinfo=UTC)
    today = (now or datetime.now(UTC)).replace(hour=0, minute=0, second=0, microsecond=0)
    summary = billing.summary(month)
    items = [
        *(billing.report(start=month, end=today, resolution="d") if today > month else []),
        *billing.report(start=today, resolution="h"),
    ]
    return ModalUsage(
        ModalBill(
            summary.metered_cost,
            dict(summary.metered_cost_breakdown),
            dict(summary.adjustments),
            summary.billed_cost,
        ),
        [
            ModalCost(item.environment_name, Decimal(item.cost), dict(item.cost_by_resource))
            for item in items
        ],
    )


R2_QUERY = """
query ($account: String!, $start: Time!, $end: Time!) {
  viewer {
    accounts(filter: {accountTag: $account}) {
      r2StorageAdaptiveGroups(
        limit: 1000
        filter: {datetime_geq: $start, datetime_leq: $end}
        orderBy: [datetime_DESC]
      ) {
        max { payloadSize metadataSize }
        dimensions { bucketName datetime }
      }
    }
  }
}
"""


def latest_bucket_sizes(groups: Iterable[Mapping[str, Mapping[str, object]]]) -> dict[str, int]:
    latest: dict[str, tuple[str, int]] = {}
    for group in groups:
        bucket = str(group["dimensions"]["bucketName"])
        stamp = str(group["dimensions"]["datetime"])
        size = int(str(group["max"]["payloadSize"])) + int(str(group["max"]["metadataSize"]))
        if bucket not in latest or stamp > latest[bucket][0]:
            latest[bucket] = (stamp, size)
    return {bucket: size for bucket, (_, size) in latest.items()}


def ask_analytics(
    environ: Mapping[str, str], query: str, variables: Mapping[str, str]
) -> Mapping[str, list[Mapping[str, Mapping[str, object]]]]:
    asked = {"account": environ["R2_ACCOUNT_ID"], **variables}
    request = urllib.request.Request(
        GRAPHQL_URL,
        data=json.dumps({"query": query, "variables": asked}).encode(),
        headers={
            "Authorization": f"Bearer {environ['CLOUDFLARE_API_TOKEN']}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        body = json.load(response)
    if body.get("errors"):
        raise RuntimeError(f"Cloudflare analytics refused the query: {body['errors']}")
    accounts = body["data"]["viewer"]["accounts"]
    return accounts[0] if accounts else {}


def read_r2_live(environ: Mapping[str, str], now: datetime) -> dict[str, int]:
    account = ask_analytics(
        environ,
        R2_QUERY,
        {
            "start": (now - timedelta(days=2)).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "end": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        },
    )
    return latest_bucket_sizes(account.get("r2StorageAdaptiveGroups", []))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="parfocal_deploy.costs")
    parser.add_argument("--out", type=Path, help="write the dashboard here as well as to stdout")
    args = parser.parse_args(argv)
    now = datetime.now(UTC)
    report = collect(now.date(), read_modal_live, lambda: read_r2_live(os.environ, now))
    dashboard = render(report, now.date())
    sys.stdout.write(dashboard)
    if args.out:
        args.out.write_text(dashboard)
    return 1 if failing(report.lines) else 0


if __name__ == "__main__":
    raise SystemExit(main())
