import uvicorn

from parfocal_api.app import create_app
from parfocal_api.auth import authenticate
from parfocal_api.principals import MemberPrincipal
from parfocal_api.settings import ApiSettings


def serve(settings: ApiSettings, principal: MemberPrincipal, port: int) -> None:
    app = create_app(settings)

    async def acting() -> MemberPrincipal:
        return principal

    app.dependency_overrides[authenticate] = acting
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning", access_log=False)
