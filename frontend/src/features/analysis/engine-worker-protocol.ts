import type { EngineRequest, EngineResponse, EngineSuccess } from "./engine-contract.ts";

export type EngineWorkerCommand = {
  readonly type: "analyze";
  readonly requestId: number;
  readonly request: EngineRequest;
};

export type EngineWorkerEvent =
  | { readonly type: "started"; readonly requestId: number }
  | {
      readonly type: "progress";
      readonly requestId: number;
      readonly update: EngineSuccess;
      /** Monotonic wall time since the synchronous search started in the Worker. */
      readonly elapsedMs: number;
    }
  | {
      readonly type: "result";
      readonly requestId: number;
      readonly response: EngineResponse;
    }
  | {
      readonly type: "failure";
      readonly requestId: number;
      readonly message: string;
    };
