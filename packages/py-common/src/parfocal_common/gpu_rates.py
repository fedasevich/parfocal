SECONDS_PER_HOUR = 3600.0
ESTIMATE_GPU = "L4"

GPU_HOURLY_USD: dict[str, float] = {
    "T4": 0.59,
    "L4": 0.80,
    "A10": 1.10,
    "L40S": 1.95,
    "A100-40GB": 2.10,
    "A100-80GB": 2.50,
    "H100": 3.95,
}


def hourly_rate_of(gpu: str | None) -> float | None:
    return None if gpu is None else GPU_HOURLY_USD.get(gpu)


def dollars_per_second(gpu: str) -> float:
    return GPU_HOURLY_USD[gpu] / SECONDS_PER_HOUR


def priced(seconds: float, hourly_usd: float | None) -> float | None:
    if hourly_usd is None or seconds <= 0:
        return None
    return round(seconds * hourly_usd / SECONDS_PER_HOUR, 4)
