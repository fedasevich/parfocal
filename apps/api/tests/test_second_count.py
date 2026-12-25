import csv
import io
import math
import os
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass, field, replace
from statistics import fmean
from typing import Any

import pytest
from db_support import ApiAs, api_as
from random_tasks import (
    ALL_CASES,
    Bench,
    Made,
    MemoryStore,
    cases_in,
    make_bench,
    random_task,
    store_tasks,
)
from second_count import Counted, Tally, count, krippendorff, nominal, resampled, share, wilson
from storage_support import ensure_bucket
from workspace_support import owner

from parfocal_api.review_order import result_store

db = pytest.mark.db

SHORT = 72
LONG = 480
PARTS = 8
LONG_RUN = os.environ.get("PARFOCAL_SECOND_COUNT") == "long"
EXACT = 1e-9


@dataclass
class Compared:
    numbers: int = 0
    wrong: list[str] = field(default_factory=list)

    def same(self, where: str, app: Any, mine: Any) -> None:
        self.numbers += 1
        if isinstance(app, float) and isinstance(mine, int | float):
            fits = math.isclose(app, mine, rel_tol=EXACT, abs_tol=EXACT)
        else:
            fits = app == mine
        if not fits:
            self.wrong.append(f"{where}: app {app} mine {mine}")


@dataclass
class Desk:
    api: ApiAs
    bench: Bench
    store: MemoryStore

    def get(self, path: str) -> Any:
        found = self.api(self.bench.people["owner"]).get(path)
        assert found.status_code == 200, found.text
        return found

    def send(self, who: str, method: str, path: str, body: dict[str, Any] | None = None) -> Any:
        done = self.api(self.bench.people[who]).request(method, path, json=body)
        assert done.status_code < 300, f"{method} {path} {done.text}"
        return done


@pytest.fixture
def desk(database: str) -> Iterator[Desk]:
    ensure_bucket()
    store = MemoryStore()
    with api_as(database) as api:
        api.app.dependency_overrides[result_store] = lambda: store
        yield Desk(api, make_bench(database), store)


def object_id(kind: str, number: int) -> str:
    return f"{'T' if kind == 'region' else 'C'}{number}"


def change_and_clear(desk: Desk, one: Made) -> None:
    person = one.rows.assignments[0].reviewer
    mine = [answer for answer in one.rows.answers if answer.reviewer == person]
    for answer, clear in zip(mine[:2], (False, True), strict=False):
        base = f"/api/review-tasks/{one.task}/slides/{one.slides[answer.slide]}"
        path = f"{base}/decisions/{object_id(answer.kind, answer.number)}"
        if clear:
            desk.send(person, "DELETE", path)
            one.rows.answers.remove(answer)
        else:
            value = "unsure" if answer.value == "agree" else "agree"
            desk.send(person, "PUT", path, {"value": value})
            answer.value = answer.raw = value
            answer.reasons, answer.named_class = (), None


def sign_and_start_again(desk: Desk, one: Made, seen: Compared) -> None:
    task = f"/api/review-tasks/{one.task}"
    desk.send("owner", "POST", f"{task}/sign-off")
    first = desk.get(f"{task}/evaluation").json()
    numbers(desk.bench, first, count(one.rows), seen, f"{one.seed} signed")
    desk.send("owner", "POST", f"{task}/reopen", {"reason": "A second look at the numbers"})
    for ruling in one.rows.rulings[:1]:
        place = f"{one.slides[ruling.slide]}/{object_id(ruling.kind, ruling.number)}"
        value = "agree" if ruling.value == "disagree" else "disagree"
        desk.send("owner", "PUT", f"{task}/disagreements/{place}", {"answer": value})
        ruling.value = ruling.raw = value
    again = desk.get(f"{task}/evaluation-versions/1").json()
    seen.same(f"{one.seed} first version", again, first)


def tally_of(found: dict[str, Any]) -> Tally:
    return Tally(
        found["true_positives"],
        found["false_positives"],
        found["false_negatives"],
        found["unsure"],
        found["undecided"],
    )


def rate(seen: Compared, where: str, app: dict[str, Any], part: int, whole: int) -> None:
    seen.same(f"{where} of", (app["numerator"], app["denominator"]), (part, whole))
    seen.same(where, app["value"], share(part, whole))
    if whole:
        low, high = wilson(part, whole)
        seen.same(f"{where} low", app["interval"]["low"], max(low, 0.0))
        seen.same(f"{where} high", app["interval"]["high"], min(high, 1.0))


def tallies(seen: Compared, where: str, app: dict[str, Any], mine: Tally) -> None:
    seen.same(where, tally_of(app), mine)
    rate(seen, f"{where} precision", app["precision"], mine.tp, mine.tp + mine.fp)
    rate(seen, f"{where} sensitivity", app["sensitivity"], mine.tp, mine.tp + mine.fn)
    seen.same(f"{where} f1", app["f1"], mine.f1)


def kappas(
    seen: Compared,
    where: str,
    names: dict[str, str],
    app: list[dict[str, Any]],
    mine: dict[frozenset[str], tuple[int, float | None]],
) -> None:
    found = {
        frozenset((names[k["first"]], names[k["second"]])): (k["objects"], k["value"]) for k in app
    }
    for pair in {*found, *mine}:
        objects, value = mine.get(pair, (0, None))
        app_objects, app_value = found.get(pair, (0, None))
        label = f"{where} {'-'.join(sorted(pair))}"
        seen.same(f"{label} objects", app_objects, objects)
        seen.same(label, app_value, value)


def numbers(bench: Bench, app: dict[str, Any], mine: Counted, seen: Compared, where: str) -> None:
    names = bench.names
    seen.same(
        f"{where} counted",
        app["decisions"]["counted"],
        {value: mine.counted[value] for value in ("agree", "disagree", "unsure")},
    )
    seen.same(f"{where} answers", app["decisions"]["answers"], dict(mine.raw))
    classes = {(c["kind"], c["class_name"]): c for c in app["classes"]}
    seen.same(f"{where} classes", set(classes), set(mine.classes))
    for key in classes.keys() & mine.classes.keys():
        tallies(seen, f"{where} {key}", classes[key], mine.classes[key])
    for found in app["overall"]:
        tallies(seen, f"{where} all {found['kind']}", found, mine.overall[found["kind"]])
    seen.same(f"{where} dice classes", set(app["dice"]), set(mine.dice))
    for name in app["dice"].keys() & mine.dice.keys():
        seen.same(f"{where} dice {name}", app["dice"][name]["value"], mine.dice[name])
    seen.same(f"{where} dice", app["overall_dice"]["value"], mine.overall_dice)
    kappas(seen, f"{where} kappa", names, app["kappa"], mine.pairs)
    kappas(seen, f"{where} weighted kappa", names, app["weighted_kappa"], mine.weighted)
    for label, value in {
        "mean_kappa": mine.mean_kappa,
        "fleiss_kappa": mine.fleiss,
        "krippendorff_alpha": mine.alpha,
        "mean_weighted_kappa": mine.mean_weighted,
        "certainty_alpha": mine.certainty_alpha,
    }.items():
        seen.same(f"{where} {label}", app[label], value)
    rate(seen, f"{where} cells ai", app["cell_agreement_with_ai"], *mine.cells_with_ai)
    rate(seen, f"{where} cells", app["cell_agreement_between_reviewers"], *mine.cells_between)
    seen.same(f"{where} reasons", dict(app["reasons"]), dict(mine.reasons))
    for opinion in app["opinions"]:
        own = mine.opinions[opinion["key"]]
        label = f"{where} opinion {opinion['key']}"
        seen.same(f"{label} count", opinion["count"], own.count)
        seen.same(f"{label} mean", opinion["mean"], own.mean)
        seen.same(f"{label} spread", opinion["spread"], own.spread)
        seen.same(f"{label} counts", opinion["counts"], dict(own.counts))
        seen.same(f"{label} texts", sorted(opinion["texts"]), sorted(own.texts))
        seen.same(f"{label} alpha", opinion["alpha"], own.alpha)


def report_numbers(desk: Desk, one: Made, mine: Counted, seen: Compared) -> None:
    where = f"{one.seed} report"
    app = desk.get(f"/api/review-tasks/{one.task}/evaluation-report").json()
    names = desk.bench.names
    classes = app["confusion"]["classes"]
    found = {
        (ai, agreed): app["confusion"]["counts"][row][column]
        for row, ai in enumerate(classes)
        for column, agreed in enumerate(classes)
        if app["confusion"]["counts"][row][column]
    }
    seen.same(f"{where} confusion", found, dict(mine.confusion))
    active = {a.reviewer for a in one.rows.assignments if not a.released}
    seen.same(f"{where} reviewers", {names[user] for user in app["reviewer_ids"]}, active)
    place = {str(slide): position for position, slide in one.slides.items()}
    seen.same(f"{where} slides", app["slides"], len(place))
    for row in app["slide_rows"]:
        slide = place[row["slide_id"]]
        seen.same(f"{where} objects {slide}", row["objects"], mine.slide_objects[slide])
        seen.same(
            f"{where} disagreements {slide}", row["disagreements"], mine.slide_disagreements[slide]
        )
        took = mine.times.get(slide)
        seen.same(
            f"{where} time {slide}", row["review_ms"], None if took is None else round(took * 1000)
        )
    version = 2 if one.changes == "version" else 1
    seen.same(f"{where} version", app["version"], version)


def exported(desk: Desk, one: Made, kind: str) -> list[dict[str, str]]:
    found = desk.get(f"/api/review-tasks/{one.task}/evaluation/exports/{kind}")
    return list(csv.DictReader(io.StringIO(found.text)))


def export_numbers(desk: Desk, one: Made, mine: Counted, seen: Compared) -> None:
    where = f"{one.seed} csv"
    names = desk.bench.names
    place = {str(slide): position for position, slide in one.slides.items()}
    decisions = exported(desk, one, "decisions.csv")
    released = {(a.slide, a.reviewer) for a in one.rows.assignments if a.released}
    kept = [a for a in one.rows.answers if (a.slide, a.reviewer) not in released]
    seen.same(
        f"{where} decisions",
        Counter(
            (
                place[row["slide_id"]],
                names[row["reviewer_id"]],
                row["kind"],
                int(row["number"]),
                row["decision"],
                row["answer"],
                row["consensus"],
            )
            for row in decisions
        ),
        Counter(
            (a.slide, a.reviewer, a.kind, a.number, a.value, a.raw, mine.consensus[a.key].value)
            for a in kept
        ),
    )
    objects = exported(desk, one, "objects.csv")
    tallied: dict[tuple[str, str], Tally] = {}
    for row in objects:
        tally = tallied.setdefault((row["kind"], row["class"]), Tally())
        match row["consensus"]:
            case "agree":
                tally.tp += 1
            case "disagree":
                tally.fp += 1
            case "unsure":
                tally.unsure += 1
            case "undecided":
                tally.undecided += 1
            case _:
                tally.fn += 1
    retyped = Counter(
        (key[1], outcome.named_class)
        for key, outcome in mine.consensus.items()
        if outcome.value == "disagree" and outcome.named_class
    )
    for key, tally in tallied.items():
        tally.fn += retyped[key]
        seen.same(f"{where} objects {key}", tally, mine.classes[key])
    version = "2" if one.changes == "version" else "1"
    versions = {row["evaluation_version"] for row in [*decisions, *objects]}
    seen.same(f"{where} version", versions or {version}, {version})


def compare(desk: Desk, database: str, seeds: range) -> tuple[Compared, set[str]]:
    made = [random_task(seed) for seed in seeds]
    store_tasks(database, desk.bench, made, desk.store)
    seen = Compared()
    cases: set[str] = set()
    for one in made:
        cases |= cases_in(one)
        if one.changes == "decision":
            change_and_clear(desk, one)
        elif one.changes == "version":
            sign_and_start_again(desk, one, seen)
        mine = count(one.rows)
        app = desk.get(f"/api/review-tasks/{one.task}/evaluation").json()
        numbers(desk.bench, app, mine, seen, str(one.seed))
        report_numbers(desk, one, mine, seen)
        export_numbers(desk, one, mine, seen)
    return seen, cases


@pytest.fixture
def few_resamples(monkeypatch: pytest.MonkeyPatch) -> None:
    def none(*_: Any, **__: Any) -> None:
        return None

    monkeypatch.setattr("parfocal_common.agreement.bootstrap", none)
    monkeypatch.setattr("parfocal_common.evaluation.bootstrap", none)


@db
@pytest.mark.usefixtures("few_resamples")
def test_a_second_count_gives_the_same_numbers(desk: Desk, database: str) -> None:
    seen, cases = compare(desk, database, range(SHORT))
    assert seen.wrong == [], "\n".join(seen.wrong[:200])
    assert cases >= ALL_CASES, ALL_CASES - cases
    assert seen.numbers > 100 * SHORT


@db
@pytest.mark.skipif(not LONG_RUN, reason="Set PARFOCAL_SECOND_COUNT=long for the long run")
@pytest.mark.usefixtures("few_resamples")
@pytest.mark.parametrize("part", range(PARTS))
def test_many_more_tasks_give_the_same_numbers(desk: Desk, database: str, part: int) -> None:
    size = LONG // PARTS
    seen, _ = compare(desk, database, range(SHORT + part * size, SHORT + (part + 1) * size))
    print(f"part {part}: {size} tasks, {seen.numbers} numbers, {len(seen.wrong)} differ")
    assert seen.wrong == [], "\n".join(seen.wrong[:200])


def within(own: list[float], interval: dict[str, float]) -> bool:
    def at(part: float) -> float:
        return own[min(int(part * len(own)), len(own) - 1)]

    return (
        at(0.008) - EXACT <= interval["low"] <= at(0.05) + EXACT
        and at(0.95) - EXACT <= interval["high"] <= at(0.992) + EXACT
    )


def own_samples(one: Made, mine: Counted) -> dict[str, list[float]]:
    slides = [slide.position for slide in one.rows.slides]
    units: dict[int, list[list[str]]] = {slide: [] for slide in slides}
    active = {(a.slide, a.reviewer) for a in one.rows.assignments if not a.released}
    by_key: dict[Any, list[str]] = {}
    for answer in one.rows.answers:
        if (answer.slide, answer.reviewer) in active:
            by_key.setdefault(answer.key, []).append(answer.value)
    for key, values in by_key.items():
        units[key[0]].append(values)
    dice = [
        fmean(value for (s, _), value in mine.slide_dice.items() if s == slide)
        for slide in sorted({slide for slide, _ in mine.slide_dice})
    ]

    def alpha(drawn: list[list[list[str]]]) -> float | None:
        return krippendorff([unit for slide in drawn for unit in slide], nominal)

    return {
        "alpha": resampled([units[slide] for slide in slides], alpha, 1500, 7),
        "dice": resampled(dice, fmean, 1500, 7) if len(dice) > 1 else [],
    }


@db
def test_the_intervals_match_an_own_resampling(desk: Desk, database: str) -> None:
    made = [
        one
        for seed in range(1000, 1040)
        if (one := random_task(seed)).changes is None and len(one.rows.slides) > 2
    ][:12]
    store_tasks(database, desk.bench, made, desk.store)
    checked = holding = 0
    for one in made:
        mine = count(one.rows)
        app = desk.get(f"/api/review-tasks/{one.task}/evaluation").json()
        own = own_samples(one, mine)
        for name, value, interval in (
            ("alpha", app["krippendorff_alpha"], app["krippendorff_alpha_interval"]),
            ("dice", app["overall_dice"]["value"], app["overall_dice"]["interval"]),
        ):
            if interval is None or len(own[name]) < 1000 or value is None:
                continue
            checked += 1
            holding += interval["low"] <= value <= interval["high"]
            assert within(own[name], interval), (one.seed, name, interval, own[name][::100])
    assert checked > 10
    assert holding == checked


@db
def test_a_rescore_of_some_slides_stands_beside_the_first_numbers_of_those_slides(
    desk: Desk, database: str
) -> None:
    one = next(
        made
        for seed in range(1, 1200, 12)
        if len((made := random_task(seed)).rows.slides) > 1
        and {0, 1} <= {item.slide for item in made.rows.found if item.in_scope}
        and all(slide.microns for slide in made.rows.slides)
    )
    store_tasks(database, desk.bench, [one], desk.store)
    task = f"/api/review-tasks/{one.task}"
    desk.send("owner", "POST", f"{task}/sign-off")
    second = owner(
        database,
        "INSERT INTO result_sets (tenant_id, project_id, slide_id, name, source) "
        "SELECT tenant_id, project_id, id, 'Second AI', 'import' FROM slides "
        f"WHERE id = '{one.slides[0]}' RETURNING id",
    )[0][0]
    owner(database, f"UPDATE result_sets SET status = 'ready' WHERE id = '{second}'")
    found = desk.send("owner", "POST", f"{task}/rescores", {"result_set_ids": [str(second)]})
    first = replace(
        one.rows,
        slides=one.rows.slides[:1],
        **{
            name: [item for item in getattr(one.rows, name) if item.slide == 0]
            for name in ("assignments", "found", "answers", "redraws", "rulings", "drawn")
        },
        opinions=[],
        skipped=[],
    )
    mine = count(first).classes
    app = {(c["kind"], c["class_name"]): tally_of(c) for c in found.json()["original"]}
    assert app == mine
