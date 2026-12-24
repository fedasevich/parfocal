from parfocal_api.review_objects import class_shares, share
from parfocal_common.review_order import UNCALIBRATED, certainty_of

NAMES = {0: "Tumor", 1: "Stroma", 2: "Immune"}


def test_the_shares_name_each_class_with_the_highest_first() -> None:
    shares = class_shares([40, 15, 200], NAMES, UNCALIBRATED)
    assert shares is not None
    assert [item.class_name for item in shares] == ["Immune", "Tumor", "Stroma"]
    assert shares[0].probability == 200 / 255


def test_the_top_share_equals_the_score_after_calibration() -> None:
    stored = [40, 15, 200]
    shares = class_shares(stored, NAMES, 2.0)
    assert shares is not None
    assert shares[0].probability == share(certainty_of(2, None, stored, 2.0))


def test_nothing_is_listed_when_only_the_top_score_is_stored() -> None:
    assert class_shares(None, NAMES, UNCALIBRATED) is None
    assert class_shares([], NAMES, UNCALIBRATED) is None
    assert class_shares([200], NAMES, UNCALIBRATED) is None
