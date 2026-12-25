export interface GpuErrorLike {
  readonly message: string;
}

export interface UncapturedErrorEventLike {
  readonly error: GpuErrorLike;
  preventDefault(): void;
}

export interface DeviceLostInfoLike {
  readonly reason: string;
  readonly message: string;
}

export interface WebGpuDeviceLike {
  readonly lost: Promise<DeviceLostInfoLike>;
  addEventListener(
    type: "uncapturederror",
    listener: (event: UncapturedErrorEventLike) => void,
  ): void;
  removeEventListener(
    type: "uncapturederror",
    listener: (event: UncapturedErrorEventLike) => void,
  ): void;
}

export class WebGpuError extends Error {
  readonly source: "uncaptured" | "device-lost";

  constructor(source: WebGpuError["source"], message: string) {
    super(message);
    this.name = "WebGpuError";
    this.source = source;
  }
}

export interface WebGpuWatchOptions {
  readonly onError: (error: WebGpuError) => void;
}

export interface WebGpuWatch {
  readonly uncaptured: () => number;
  readonly stop: () => void;
}

const intentionalLossReason = "destroyed";

export function watchWebGpuDevice(
  device: WebGpuDeviceLike,
  options: WebGpuWatchOptions,
): WebGpuWatch {
  let uncaptured = 0;
  let stopped = false;

  const onUncaptured = (event: UncapturedErrorEventLike) => {
    if (stopped) return;
    event.preventDefault();
    uncaptured += 1;
    options.onError(new WebGpuError("uncaptured", event.error.message));
  };

  device.addEventListener("uncapturederror", onUncaptured);
  device.lost.then(
    (info) => {
      if (stopped || info.reason === intentionalLossReason) return;
      options.onError(new WebGpuError("device-lost", info.message));
    },
    () => {},
  );

  return {
    uncaptured: () => uncaptured,
    stop: () => {
      if (stopped) return;
      stopped = true;
      device.removeEventListener("uncapturederror", onUncaptured);
    },
  };
}
