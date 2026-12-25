import os
import subprocess
import tempfile
import unittest
from pathlib import Path

RETRY = Path(__file__).with_name("retry.sh")


class RetryTest(unittest.TestCase):
    def run_until(self, passes_on: int) -> tuple[int, int]:
        with tempfile.TemporaryDirectory() as folder:
            tries = Path(folder) / "tries"
            command = f'echo x >> "{tries}"; [ "$(wc -l < "{tries}")" -ge {passes_on} ] || exit 7'
            done = subprocess.run(
                ["bash", str(RETRY), "bash", "-c", command],
                env={**os.environ, "RETRY_PAUSE": "0"},
                capture_output=True,
                check=False,
            )
            return done.returncode, len(tries.read_text().splitlines())

    def test_a_command_that_passes_runs_once(self) -> None:
        self.assertEqual(self.run_until(1), (0, 1))

    def test_a_command_that_fails_once_runs_again(self) -> None:
        self.assertEqual(self.run_until(2), (0, 2))

    def test_a_command_that_keeps_failing_ends_with_its_own_code(self) -> None:
        self.assertEqual(self.run_until(9), (7, 3))


if __name__ == "__main__":
    unittest.main()
