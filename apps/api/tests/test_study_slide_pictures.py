import uuid

import pytest
from db_support import ApiAs
from storage_support import with_store
from workspace_support import join_project, make_project, make_slide, make_workspace, owner

from parfocal_api.study_projects import seat_subject
from parfocal_api.tables import Role
from parfocal_common.ingest import slide_prefix

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

PICTURE = b"\xff\xd8\xffstudy picture"


def test_a_moderator_sees_only_study_slides_even_after_the_project_is_removed(
    api: ApiAs, database: str
) -> None:
    people = make_workspace(
        database,
        {
            "moderator": Role.RESEARCHER,
            "seat": Role.STUDY_PARTICIPANT,
            "colleague": Role.RESEARCHER,
            "reader": Role.REVIEWER,
        },
    ).people
    moderator, seat = people["moderator"], people["seat"]
    code = f"P-{uuid.uuid4().hex[:8]}"
    owner(
        database,
        f"UPDATE users SET subject = '{seat_subject(code)}' WHERE id = '{seat.user_id}'",
    )
    study = make_project(database, seat.tenant_id)
    join_project(database, study, seat, "owner")
    private = make_project(database, seat.tenant_id)
    join_project(database, private, people["colleague"], "owner")
    study_slide = make_slide(database, seat.tenant_id, study, "Study review 1")
    private_slide = make_slide(database, seat.tenant_id, private, "Private")
    for slide in (study_slide, private_slide):
        key = f"{slide_prefix(seat.tenant_id, slide)}thumbnail.jpg"
        with_store(lambda store, key=key: store.put_object(key, PICTURE, "image/jpeg"))

    def ask(who: str, slide: uuid.UUID) -> tuple[int, bytes]:
        answer = api(people[who]).get(f"/api/tenant/study-slides/{slide}/thumbnail")
        return answer.status_code, answer.content

    assert ask("moderator", study_slide) == (200, PICTURE)
    assert ask("moderator", private_slide)[0] == 404
    assert ask("colleague", private_slide) == (200, PICTURE)
    assert ask("reader", study_slide)[0] == 403
    assert ask("seat", study_slide)[0] == 403
    assert api(moderator).get(f"/api/slides/{study_slide}/thumbnail").status_code == 404

    owner(database, f"UPDATE projects SET deleted_at = now() WHERE id = '{study}'")
    assert ask("moderator", study_slide) == (200, PICTURE)
    stranger = make_workspace(database, {"moderator": Role.RESEARCHER}).people["moderator"]
    foreign = api(stranger).get(f"/api/tenant/study-slides/{study_slide}/thumbnail")
    assert foreign.status_code == 404
