from typing import Annotated

from pydantic import (
    AfterValidator,
    AnyHttpUrl,
    Field,
    HttpUrl,
    PositiveInt,
    PostgresDsn,
    SecretStr,
    model_validator,
)

from parfocal_common.object_store import LIST_PAGE_LIMIT, MAX_PRESIGN_SECONDS
from parfocal_common.part_plan import (
    DEFAULT_PART_BYTES,
    MAX_PART_BYTES,
    MAX_PARTS,
    MIB,
    MIN_PART_BYTES,
)
from parfocal_common.settings import StorageSettings
from parfocal_common.transport import require_https, require_tls_database

GIB = 1024 * MIB
DEFAULT_UPLOAD_MAX_BYTES = 100 * GIB


def whole_mib(value: int) -> int:
    if value % MIB:
        raise ValueError("A part size is a whole MiB")
    return value


class ApiSettings(StorageSettings):
    database_url: PostgresDsn
    seed_database_url: PostgresDsn | None = None
    public_origin: AnyHttpUrl
    session_key: SecretStr
    master_keys: SecretStr
    zitadel_issuer: HttpUrl
    zitadel_client_id: str
    zitadel_client_secret: SecretStr
    zitadel_login_client_id: str | None = None
    zitadel_login_token: SecretStr | None = None
    zitadel_organization_id: str | None = None
    zitadel_account_token: SecretStr | None = None
    tile_token_key: SecretStr | None = None
    room_token_key: SecretStr | None = None
    realtime_internal_url: AnyHttpUrl | None = None
    rate_limit_person_per_minute: PositiveInt = 3000
    rate_limit_tenant_per_minute: PositiveInt = 12000
    rate_limit_report_link_per_minute: PositiveInt = 60
    upload_max_bytes: Annotated[int, Field(ge=1, le=MAX_PARTS * MAX_PART_BYTES)] = (
        DEFAULT_UPLOAD_MAX_BYTES
    )
    project_storage_allowance_bytes: PositiveInt | None = None
    upload_part_bytes: Annotated[
        int, Field(ge=MIN_PART_BYTES, le=MAX_PART_BYTES), AfterValidator(whole_mib)
    ] = DEFAULT_PART_BYTES
    upload_part_url_seconds: Annotated[int, Field(ge=1, le=MAX_PRESIGN_SECONDS)] = 15 * 60
    upload_list_page_size: Annotated[int, Field(ge=1, le=LIST_PAGE_LIMIT)] = LIST_PAGE_LIMIT
    tour_role_switch: bool = False
    erase_deleted_files: bool = False

    @model_validator(mode="after")
    def services_over_tls(self) -> ApiSettings:
        if self.encrypted_transport():
            require_tls_database("DATABASE_URL", self.database_url)
            if self.seed_database_url is not None:
                require_tls_database("SEED_DATABASE_URL", self.seed_database_url)
            require_https("PUBLIC_ORIGIN", self.public_origin)
            require_https("ZITADEL_ISSUER", self.zitadel_issuer)
            require_https("REALTIME_INTERNAL_URL", self.realtime_internal_url)
        return self
