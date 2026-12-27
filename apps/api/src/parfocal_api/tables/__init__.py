from parfocal_common.gpu_usage import gpu_usage as gpu_usage
from parfocal_common.jobs import job_steps as job_steps
from parfocal_common.jobs import job_units as job_units
from parfocal_common.jobs import jobs as jobs
from parfocal_common.model_runs import model_runs as model_runs
from parfocal_common.stage_throughput import stage_throughput as stage_throughput
from .base import *
from .identity import *
from .projects import *
from .notifications import *
from .annotations import *
from .results import *
from .studies import *
from .review import *
from .models import *
from .retention import *
from .threads import *
from .clinical import *
from .events import *
from .timing import *
from .study_runs import *
from .stains import *

from parfocal_common.db import metadata

MOVABLE_WITH_A_SLIDE = {
    ("slides", "uploads"),
    ("uploads", "uploads"),
    ("uploads", "result_sets"),
    ("uploads", "slides"),
    ("result_sets", "slides"),
    ("result_set_classes", "result_sets"),
    ("result_set_classes", "project_classes"),
    ("annotations", "slides"),
    ("annotations", "project_classes"),
    ("painted_maps", "slides"),
    ("model_runs", "slides"),
}

for _table in metadata.tables.values():
    for _constraint in _table.foreign_key_constraints:
        _targets = {element.column.table.name for element in _constraint.elements}
        if "project_id" in _constraint.column_keys and any(
            (_table.name, _target) in MOVABLE_WITH_A_SLIDE for _target in _targets
        ):
            _constraint.deferrable = True
            _constraint.initially = "IMMEDIATE"
