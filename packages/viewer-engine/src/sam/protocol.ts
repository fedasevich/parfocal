import type {
  SamEncoded,
  SamOutputs,
  SamPrompt,
  SamPromptOutcome,
  SamReady,
} from "./inference-engine.ts";
import type { SamEncoderModel, SamGraph } from "./variants.ts";

export type SamRequest =
  | { readonly type: "init"; readonly modelsUrl: string }
  | {
      readonly type: "encode";
      readonly requestId: number;
      readonly id: string;
      readonly pixels: Float32Array<ArrayBuffer>;
    }
  | {
      readonly type: "adopt";
      readonly requestId: number;
      readonly id: string;
      readonly embedding: Float32Array<ArrayBuffer>;
      readonly model?: SamEncoderModel;
    }
  | {
      readonly type: "prompt";
      readonly requestId: number;
      readonly id: string;
      readonly prompt: SamPrompt;
    }
  | { readonly type: "segmentAll"; readonly requestId: number; readonly id: string }
  | {
      readonly type: "pool";
      readonly requestId: number;
      readonly id: string;
      readonly outlines: readonly Float32Array<ArrayBuffer>[];
    }
  | { readonly type: "prepare"; readonly model: SamEncoderModel }
  | { readonly type: "drop"; readonly id: string };

export type SamReply =
  | { readonly type: "stage"; readonly graph: SamGraph }
  | { readonly type: "gpu-lost"; readonly message: string }
  | { readonly type: "ready"; readonly ready: SamReady }
  | { readonly type: "encoded"; readonly requestId: number; readonly encoded: SamEncoded }
  | { readonly type: "prompted"; readonly requestId: number; readonly outcome: SamPromptOutcome }
  | { readonly type: "segmented"; readonly requestId: number; readonly outputs: SamOutputs }
  | {
      readonly type: "pooled";
      readonly requestId: number;
      readonly features: readonly Float32Array<ArrayBuffer>[];
    }
  | {
      readonly type: "failed";
      readonly requestId: number | null;
      readonly message: string;
      readonly missingEmbedding?: boolean;
    };
