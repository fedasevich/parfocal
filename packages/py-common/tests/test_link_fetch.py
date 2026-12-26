import ipaddress

import pytest

from parfocal_common.link_fetch import public


@pytest.mark.parametrize(
    "address",
    [
        "127.0.0.1",
        "169.254.169.254",
        "::1",
        "::ffff:10.0.0.5",
        "::7f00:1",
        "::ffff:0:a9fe:a9fe",
        "64:ff9b::a9fe:a9fe",
        "64:ff9b::a00:5",
        "fec0::1",
        "fd00::1",
    ],
)
def test_an_address_that_leads_inside_is_not_public(address: str) -> None:
    assert not public(ipaddress.ip_address(address))


@pytest.mark.parametrize("address", ["8.8.8.8", "2606:4700::1111", "64:ff9b::808:808"])
def test_an_address_on_the_internet_is_public(address: str) -> None:
    assert public(ipaddress.ip_address(address))
