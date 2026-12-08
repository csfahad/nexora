import { streamText } from "ai";
import type { ModelMessage } from "ai";
import { ResponseStatus } from "@/generated/prisma/enums";
import type { ModelTier, ReasoningEffort } from "@/generated/prisma/enums";
import { WEB_SEARCH_FEE_USD } from "@/infrastructure/plans";
import { database } from "@/infrastructure/database";
import { openRouterClient } from "@/infrastructure/openrouter";
import {
    reportServerError,
    captureAnswerFinished,
    captureGeneration,
    flushPostHog,
} from "@/infrastructure/posthog";
import { encodeStreamEvent } from "./chat-stream-protocol";
import type { ChatStreamEvent } from "./chat-stream-protocol";
import { computeMetrics } from "./model-response-metrics";
import type { ModelPrices, ModelResponseMetrics } from "./model-response-metrics";
import { RESPONSE_FAILURE, failureSentence } from "@/infrastructure/response-failure";
import type { ResponseFailure } from "@/infrastructure/response-failure";
import { earnsRefund, settleCharge } from "@/infrastructure/allowance.server";
import type { Charge } from "@/infrastructure/allowance.server";

const NDJSON_HEADERS: Readonly<Record<string, string>> = {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-store, no-transform",
    "X-Accel-Buffering": "no",
};

const encoder = new TextEncoder();

const reportedCost = (metadata: unknown): number | null => {
    if (typeof metadata !== "object" || metadata === null) return null;

    const openrouter = (metadata as Record<string, unknown>).openrouter;
    if (typeof openrouter !== "object" || openrouter === null) return null;

    const usage = (openrouter as Record<string, unknown>).usage;
    if (typeof usage !== "object" || usage === null) return null;

    const cost = (usage as Record<string, unknown>).cost;

    return typeof cost === "number" && Number.isFinite(cost) && cost >= 0 ? cost : null;
};

export const failureStream = (message: string): Response =>
    new Response(encodeStreamEvent({ type: "error", message }), {
        status: 200,
        headers: NDJSON_HEADERS,
    });

type Outcome = Readonly<{
    status: ResponseStatus;
    content: string;
    failure?: ResponseFailure;
    metrics: ModelResponseMetrics;
}>;

const recordOutcome = async (
    input: StreamModelResponseInput,
    outcome: Outcome,
): Promise<void> => {
    try {
        await database().$transaction(async (tx) => {
            const settled = await tx.modelResponse.updateMany({
                where: { id: input.responseId, status: ResponseStatus.STREAMING },
                data: {
                    status: outcome.status,
                    content: outcome.content,
                    ...(outcome.failure === undefined
                        ? {}
                        : { failure: outcome.failure }),
                    ttftMs: outcome.metrics.ttftMs,
                    durationMs: outcome.metrics.durationMs,
                    promptTokens: outcome.metrics.promptTokens,
                    completionTokens: outcome.metrics.completionTokens,
                    totalTokens: outcome.metrics.totalTokens,
                    tokensPerSecond: outcome.metrics.tokensPerSecond,
                    costUsd: outcome.metrics.costUsd,
                    costEstimated: outcome.metrics.costEstimated,
                    chargedUnits: outcome.metrics.chargedUnits,
                },
            });

            if (settled.count === 0 || input.charge === null) return;

            await settleCharge(tx, {
                userId: input.userId,
                charge: input.charge,
                refund: earnsRefund(outcome.failure ?? null),
                costUsd: outcome.metrics.costUsd,
                units: outcome.metrics.chargedUnits,
            });
        });
    } catch (error) {
        reportServerError(`[chat] could not record response ${input.responseId}:`, error);
    }
};

export type StreamModelResponseInput = Readonly<{
    responseId: string;
    modelId: string;
    messages: readonly ModelMessage[];
    signal: AbortSignal;
    userId: string;
    threadId: string;
    turnId: string;
    prices: ModelPrices | null;
    charge: Charge | null;
    tier: ModelTier;
    webSearch: boolean;
    reasoningEffort: ReasoningEffort | null;
    maxOutputTokens: number;
    parsePdfAsText: boolean;
}>;

const WEB_PLUGIN = { id: "web", engine: "exa", max_results: 5 } as const;

const PDF_TEXT_PLUGIN = { id: "file-parser", pdf: { engine: "pdf-text" } } as const;

const modelFor = (input: StreamModelResponseInput) => {
    const plugins = [
        ...(input.webSearch ? [WEB_PLUGIN] : []),
        ...(input.parsePdfAsText ? [PDF_TEXT_PLUGIN] : []),
    ];

    return openRouterClient()(input.modelId, {
        ...(plugins.length > 0 ? { plugins } : {}),
        ...(input.reasoningEffort === null
            ? {}
            : {
                  reasoning: {
                      effort:
                          input.reasoningEffort === "LOW"
                              ? "low"
                              : input.reasoningEffort === "MEDIUM"
                                ? "medium"
                                : "high",
                  },
              }),
    });
};

const reportFinished = async (
    stream: StreamModelResponseInput,
    finished: Readonly<{
        outcome: "complete" | "failed" | "cancelled";
        text: string;
        metrics: ModelResponseMetrics;
        error?: unknown;
    }>,
): Promise<void> => {
    await Promise.all([
        captureAnswerFinished({
            userId: stream.userId,
            threadId: stream.threadId,
            turnId: stream.turnId,
            responseId: stream.responseId,
            modelId: stream.modelId,
            outcome: finished.outcome,
            ttftMs: finished.metrics.ttftMs,
            durationMs: finished.metrics.durationMs,
            totalTokens: finished.metrics.totalTokens,
            tokensPerSecond: finished.metrics.tokensPerSecond,
            costUsd: finished.metrics.costUsd,
        }),
        captureGeneration({
            userId: stream.userId,
            traceId: stream.turnId,
            modelId: stream.modelId,
            input: stream.messages,
            answer: finished.text,
            latencyMs: finished.metrics.durationMs,
            ttftMs: finished.metrics.ttftMs,
            promptTokens: finished.metrics.promptTokens,
            completionTokens: finished.metrics.completionTokens,
            costUsd: finished.metrics.costUsd,
            properties: {
                thread_id: stream.threadId,
                turn_id: stream.turnId,
                response_id: stream.responseId,
                operation: "answer",
            },
            ...(finished.error === undefined ? {} : { error: finished.error }),
        }),
    ]);
};

export const streamModelResponse = (input: StreamModelResponseInput): Response => {
    const startedAt = Date.now();

    const body = new ReadableStream<Uint8Array>({
        async start(controller) {
            let open = true;

            const send = (event: ChatStreamEvent): void => {
                if (!open) return;

                try {
                    controller.enqueue(encoder.encode(encodeStreamEvent(event)));
                } catch {
                    open = false;
                }
            };

            let firstTokenAt: number | null = null;
            let text = "";

            const measured = (
                promptTokens: number | null,
                completionTokens: number | null,
                reportedCostUsd: number | null = null,
            ): ModelResponseMetrics =>
                computeMetrics({
                    startedAt,
                    firstTokenAt,
                    finishedAt: Date.now(),
                    promptTokens,
                    completionTokens,
                    reportedCostUsd,
                    prices: input.prices,
                    tier: input.tier,
                    feesUsd: input.webSearch ? WEB_SEARCH_FEE_USD : 0,
                });

            try {
                const result = streamText({
                    model: modelFor(input),
                    messages: [...input.messages],
                    maxOutputTokens: input.maxOutputTokens,
                    abortSignal: input.signal,
                });

                for await (const part of result.stream) {
                    if (part.type === "text-delta") {
                        if (part.text.length === 0) continue;
                        firstTokenAt ??= Date.now();
                        text += part.text;
                        send({ type: "delta", text: part.text });
                        continue;
                    }

                    if (part.type === "error") throw part.error;
                }

                const [usage, providerMetadata] = await Promise.all([
                    result.usage,
                    result.providerMetadata,
                ]);

                const metrics = measured(
                    usage.inputTokens ?? null,
                    usage.outputTokens ?? null,
                    reportedCost(providerMetadata),
                );

                await recordOutcome(input, {
                    status: ResponseStatus.COMPLETE,
                    content: text,
                    metrics,
                });

                send({ type: "done", metrics });

                await reportFinished(input, {
                    outcome: "complete",
                    text,
                    metrics,
                });
            } catch (error) {
                const cancelled = input.signal.aborted;
                const failure = cancelled
                    ? RESPONSE_FAILURE.CANCELLED
                    : RESPONSE_FAILURE.PROVIDER;

                if (!cancelled) {
                    reportServerError(
                        `[chat] model ${input.modelId} failed after ${Date.now() - startedAt}ms:`,
                        error,
                    );
                }

                await recordOutcome(input, {
                    status: ResponseStatus.FAILED,
                    content: text,
                    failure,
                    metrics: measured(null, null),
                });

                if (!cancelled)
                    send({ type: "error", message: failureSentence(failure) });

                await reportFinished(input, {
                    outcome: cancelled ? "cancelled" : "failed",
                    text,
                    metrics: measured(null, null),
                    ...(cancelled ? {} : { error }),
                });
            } finally {
                await flushPostHog();
                open = false;

                try {
                    controller.close();
                } catch {}
            }
        },
    });

    return new Response(body, { status: 200, headers: NDJSON_HEADERS });
};
