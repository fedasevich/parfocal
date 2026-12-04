from parfocal_api.audit import AuditAction, AuditTarget

OLD_AUDIT_ACTIONS: dict[str, str] = {
    "review.verdict-set": AuditAction.REVIEW_OBJECT_DECIDED,
    "review.verdict-cleared": AuditAction.REVIEW_OBJECT_DECISION_CLEARED,
    "case.created": AuditAction.FOLDER_CREATED,
    "case.slides-reordered": AuditAction.FOLDER_SLIDES_REORDERED,
    "case.slide-moved": AuditAction.FOLDER_SLIDE_MOVED,
}

OLD_AUDIT_TARGETS: dict[str, AuditTarget] = {"case": AuditTarget.FOLDER}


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


def current_target(stored: str) -> str:
    return OLD_AUDIT_TARGETS.get(stored, stored)


def stored_targets(targets: list[AuditTarget]) -> list[str]:
    old = [name for name, current in OLD_AUDIT_TARGETS.items() if current in targets]
    return [*targets, *old]


def stored_actions(actions: list[str]) -> list[str]:
    old = [name for name, current in OLD_AUDIT_ACTIONS.items() if current in actions]
    return [*actions, *old]


def stored_under_prefix(prefix: str) -> list[str]:
    return [name for name, current in OLD_AUDIT_ACTIONS.items() if current.startswith(prefix)]
