from parfocal_api.problems import ConflictError
from parfocal_api.tables import TaskKind


class NotAReviewTaskError(ConflictError):
    code = "not-a-review-task"
    title = "Only a review task takes decisions, opinion answers, review edits or a queue"


def review_only(kind: str) -> None:
    if kind != TaskKind.REVIEW:
        raise NotAReviewTaskError


class NotAnAnnotateTaskError(ConflictError):
    code = "not-an-annotate-task"
    title = "Only an annotate task has a shared layer"


def annotate_only(kind: str) -> None:
    if kind != TaskKind.ANNOTATE:
        raise NotAnAnnotateTaskError


class NotACountTaskError(ConflictError):
    code = "not-a-count-task"
    title = "Only a counting task has counts of cells"


def count_only(kind: str) -> None:
    if kind != TaskKind.COUNT:
        raise NotACountTaskError


class CountTaskError(ConflictError):
    code = "counting-task"
    title = "A counting task is submitted slide by slide and has no sign-off"


def not_counting(kind: str) -> None:
    if kind == TaskKind.COUNT:
        raise CountTaskError


class TaskSignedOffError(ConflictError):
    code = "task-signed-off"
    title = "The task is signed off. An owner can reopen it"


class TaskWithdrawnError(ConflictError):
    code = "task-withdrawn"
    title = "The task was withdrawn. There is nothing left to decide"
