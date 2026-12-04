from parfocal_api.audit import AuditAction

OLD_AUDIT_ACTIONS: dict[str, str] = {
    "review.verdict-set": AuditAction.REVIEW_OBJECT_DECIDED,
    "review.verdict-cleared": AuditAction.REVIEW_OBJECT_DECISION_CLEARED,
}


REMOVED_AUDIT_ACTIONS: tuple[str, ...] = (
    "project.sign-out-set",
    "clinical-report.created",
    "clinical-report.changed",
    "clinical-report.deposit-added",
    "clinical-report.deposit-removed",
    "clinical-report.sent",
    "clinical-report.withdrawn",
    "clinical-report.returned",
    "clinical-report.signed",
    "clinical-report.amended",
    "case.patient-viewed",
    "case.clinical-note-changed",
    "patient.data-exported",
    "patient.erased",
    "project.emergency-access",
    "project.privacy-changed",
    "slide.restricted-image-viewed",
    "lab-model.tiles-confirmed",
    "case.requested-by-changed",
    "case.opened",
)

REMOVED_AUDIT_TARGETS: tuple[str, ...] = ("clinical-report", "patient")


def current_action(stored: str) -> str:
    return OLD_AUDIT_ACTIONS.get(stored, stored)


def stored_actions(actions: list[str]) -> list[str]:
    old = [name for name, current in OLD_AUDIT_ACTIONS.items() if current in actions]
    return [*actions, *old]


def stored_under_prefix(prefix: str) -> list[str]:
    return [name for name, current in OLD_AUDIT_ACTIONS.items() if current.startswith(prefix)]
