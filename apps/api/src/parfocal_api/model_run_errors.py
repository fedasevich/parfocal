from parfocal_api.problems import BadRequestError, ConflictError, ForbiddenError, NotFoundError


class ModelNotFoundError(BadRequestError):
    code = "model-not-found"
    title = "No model has this name. Give its version or pick a listed model"


class ModelOfflineError(ConflictError):
    code = "model-offline"
    title = "The worker for this model is offline. Try again when it is back"


class SlideNotInProjectError(BadRequestError):
    code = "slide-not-in-project"
    title = "A slide is not in this project"


class TaskNotInProjectError(BadRequestError):
    code = "task-not-in-project"
    title = "The review task is not in this project"


class SlideNotInTaskError(BadRequestError):
    code = "slide-not-in-task"
    title = "A slide is not part of the review task"


class SelectionInvalidError(BadRequestError):
    code = "selection-invalid"
    title = "The selected shape is not valid"


class TumorMapScopeError(BadRequestError):
    code = "tumor-map-whole-slide"
    title = "A tumor map covers whole slides, not a view or a selection"


class TumorMapTyperError(BadRequestError):
    code = "tumor-map-no-typer"
    title = "A tumor map types no cells, so it takes no typer"


class TaskArchivedError(ConflictError):
    code = "task-archived"
    title = "The review task is archived"


class ModelRunNotFoundError(NotFoundError):
    code = "model-run-not-found"
    title = "Model run not found"


class RunningModelsNotAllowedError(ForbiddenError):
    code = "running-models-not-allowed"
    title = "Only an owner of this project runs models and controls their runs"


class ModelRunNotCancellableError(ConflictError):
    code = "model-run-not-cancellable"
    title = "Only a queued, running or paused run can be cancelled"


class ModelRunNotResumableError(ConflictError):
    code = "model-run-not-resumable"
    title = "Only a paused or cancelled run can be resumed"


class ModelRunNotRetryableError(ConflictError):
    code = "model-run-not-retryable"
    title = "Only a failed run can be retried"
