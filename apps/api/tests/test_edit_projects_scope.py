import pytest
from alembic import command
from db_support import OWNER_URL, alembic_config, api_as, fresh_database, query, with_database
from idp_support import signed_in_browser
from test_service_accounts import create, make_workspace

pytestmark = pytest.mark.db


def test_an_account_stored_with_create_cases_edits_projects_after_the_upgrade() -> None:
    with fresh_database() as name:
        owner_url = with_database(OWNER_URL, name)
        config = alembic_config(owner_url)
        command.upgrade(config, "0166-1")
        with api_as(name) as api, signed_in_browser(name) as browser:
            workspace = make_workspace(api, browser)
            account = create(api, workspace, ["see-people"])
            query(
                owner_url,
                "UPDATE service_accounts SET scopes = '{see-people,create-cases}' "
                f"WHERE id = '{account['account']['id']}'",
            )
            headers = {"Authorization": f"Bearer {account['token']['token']}"}
            listing = "/api/tenant/study-sessions"
            refused = browser.client.get(listing, headers=headers)
            assert refused.status_code == 403

        command.upgrade(config, "head")

        assert query(owner_url, "SELECT scopes FROM service_accounts") == [
            (["see-people", "edit-projects"],)
        ]
        with signed_in_browser(name) as browser:
            allowed = browser.client.get(listing, headers=headers)
            assert allowed.status_code == 200, allowed.text
