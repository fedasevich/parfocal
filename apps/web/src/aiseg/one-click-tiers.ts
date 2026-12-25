import type { OutlineTier } from "./prompt-fallback.ts";

export const graphBytes = {
  encoderQ4: 72_564_336,
  encoderUint8: 100_742_890,
  decoder: 16_495_823,
  windowDecoder: 16_496_090,
} as const;

export const tierNames: Record<OutlineTier, string> = { best: "Best", good: "Good", fast: "Fast" };

export function tierOfName(name: string): OutlineTier | null {
  const found = (Object.keys(tierNames) as OutlineTier[]).find((tier) => tierNames[tier] === name);
  return found ?? null;
}

export function browserDownloadBytes(gpu: boolean): number {
  const encoder = gpu ? graphBytes.encoderQ4 : graphBytes.encoderUint8;
  return encoder + graphBytes.decoder + graphBytes.windowDecoder;
}

export function megabytes(bytes: number): string {
  return `${Math.round(bytes / 1_000_000)} MB`;
}

export function usesServerEmbeddings(tier: OutlineTier): boolean {
  return tier === "best";
}

export function startingTier(saved: OutlineTier | undefined): OutlineTier {
  return saved ?? "good";
}

export function shownTier(tier: OutlineTier): OutlineTier {
  return tier === "fast" ? "good" : tier;
}

export type TierChoice = {
  tier: OutlineTier;
  title: string;
  description: string;
  makes: string[];
  cost: string;
};

export function tierChoices(gpu: boolean): TierChoice[] {
  const download = megabytes(browserDownloadBytes(gpu));
  const where = gpu ? "Graphics card" : "Processor";
  return [
    {
      tier: "best",
      title: tierNames.best,
      description:
        "The most accurate outlines. The Parfocal server reads the slide, your clicks are answered here. If its GPU cannot answer, Good outlines the click and says why.",
      makes: ["PathoSAM ViT-L", "Server GPU"],
      cost: `Slower · ${download}`,
    },
    {
      tier: "good",
      title: tierNames.good,
      description: "Runs on this computer, also offline.",
      makes: ["PathoSAM ViT-B", where],
      cost: `Quicker · ${download}`,
    },
  ];
}
