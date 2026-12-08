import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { MAX_ARENA_MODELS } from "@/infrastructure/model-catalog";
import { turnOptionsSchema } from "@/infrastructure/turn-options";

export const PROMPT_MAX_LENGTH = 20_000;

export const startTurnInputSchema = z
    .object({
        prompt: z.string().trim().min(1).max(PROMPT_MAX_LENGTH),
        modelIds: z.array(z.string().min(1).max(200)).min(1).max(MAX_ARENA_MODELS),
        threadId: z.string().min(1).max(64).optional(),
    })
    .extend(turnOptionsSchema.shape);

export type StartTurnInput = Readonly<z.input<typeof startTurnInputSchema>>;
export type StartTurnData = Readonly<z.output<typeof startTurnInputSchema>>;

export type StartedResponse = Readonly<{
    id: string;
    modelId: string;
    modelName: string;
    available: boolean;
}>;

export type StartTurnResult =
    | Readonly<{
          status: "started";
          threadId: string;
          turnId: string;
          responses: readonly StartedResponse[];
      }>
    | Readonly<{ status: "signed-out" }>
    | Readonly<{ status: "error"; message: string }>;

export const TURN_SAVE_FAILED = "We couldn't start that turn just now. Send it again.";
export const TURN_SIGNED_OUT = "Your session ended. Sign in again to send this prompt.";
export const TURN_MODELS_GONE =
    "None of those models are in the arena anymore. Pick another and try again.";
export const TURN_ALLOWANCE_SPENT =
    "You've used your answers for every tier in this turn. Pick a model from a tier you have left, or see your plan.";
export const THREAD_NOT_FOUND = "We couldn't find that thread.";
export const ATTACHMENTS_GONE =
    "One of your files didn't finish uploading. Remove it and attach it again.";
export const imagesUnreadable = (names: readonly string[]): string =>
    `${names.join(" and ")} can't read images. Remove the image or pick models that can.`;

export const startTurn = createServerFn({ method: "POST" })
    .validator(startTurnInputSchema)
    .handler(async ({ data }): Promise<StartTurnResult> => {
        const [{ getRequest }, { runStartTurn }] = await Promise.all([
            import("@tanstack/react-start/server"),
            import("./start-turn.server"),
        ]);

        return runStartTurn(getRequest(), data);
    });
