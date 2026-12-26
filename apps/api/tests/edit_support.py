from dataclasses import dataclass
from typing import Any


def family(versions: dict[str, int], name: str) -> int:
    number = name.rstrip("abcdefghijklmnopqrstuvwxyz")
    return sum(
        count
        for other, count in versions.items()
        if other.startswith(name) and other.rstrip("abcdefghijklmnopqrstuvwxyz") == number
    )


@dataclass(frozen=True)
class Latest:
    client: Any

    def versions(self, base: str) -> dict[str, int]:
        found: dict[str, int] = self.client.get(f"{base}/layer").json().get("versions", {})
        return found

    def version(self, path: str) -> int:
        base, name = path.removesuffix("/split").rsplit("/edits/", 1)
        return family(self.versions(base), name)

    def put(self, path: str, json: dict[str, Any]) -> Any:
        return self.client.put(path, json=json | {"version": self.version(path)})

    def delete(self, path: str) -> Any:
        return self.client.delete(path, params={"version": self.version(path)})

    def post(self, path: str, json: dict[str, Any]) -> Any:
        if path.endswith("/split"):
            return self.client.post(path, json=json | {"version": self.version(path)})
        versions = self.versions(path.removesuffix("/merges"))
        based_on = {name: family(versions, name) for name in json["objects"]}
        return self.client.post(path, json=json | {"versions": based_on})
