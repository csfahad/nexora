import { ResponseStatus, ModelTier, UsageScope } from "@/generated/prisma/enums";
import { database } from "@/infrastructure/database";
import { screenPrompt } from "@/infrastructure/arcjet";
import { reportServerError, capturePromptSent } from "@/infrastructure/posthog";
import { CATALOG_UNAVAILABLE, arenaCatalog } from "@/infrastructure/model-catalog";
import { readSessionState } from "@/infrastructure/session.server";
import { readEntitlement } from "@/infrastructure/entitlement.server";
import {
    chargeFor,
    limitFor,
    reserveOne,
    reserveWebSearch,
} from "@/infrastructure/allowance.server";
import { dailyWindow } from "@/infrastructure/billing-window";
import { isPaidPlan, isPaidTier } from "@/infrastructure/plans";
import { PAID_TOOL_REQUIRED, WEB_SEARCH_SPENT } from "@/infrastructure/turn-options";
import { uploadsArrived } from "@/infrastructure/attachments.server";
import { byModelName, latestAttempts } from "@/infrastructure/response-order";
import { RESPONSE_FAILURE } from "@/infrastructure/response-failure";
import type { ResponseFailure } from "@/infrastructure/response-failure";
import {
    ATTACHMENTS_GONE,
    THREAD_NOT_FOUND,
    TURN_ALLOWANCE_SPENT,
    TURN_MODELS_GONE,
    TURN_SAVE_FAILED,
    imagesUnreadable,
} from "./start-turn";
import type { StartTurnData, StartTurnResult } from "./start-turn";
import { threadTitleFrom } from "./thread-title";

class SearchSpentError extends Error {}
class AttachmentsClaimedError extends Error {}

type PlannedModel = Readonly<{
    modelId: string;
    modelName: string;
    available: boolean;
    tier: ModelTier;
    blocked: ResponseFailure | null;
    usagePeriodId: string | null;
}>;

const planModels = (
    wanted: readonly Readonly<{ modelId: string; modelName: string | null }>[],
    catalog: readonly Readonly<{ id: string; name: string; tier: ModelTier | null }>[],
): readonly PlannedModel[] =>
    wanted.map(({ modelId, modelName }) => {
        const listed = catalog.find((model) => model.id === modelId);

        return {
            modelId,
            modelName: listed?.name ?? modelName ?? modelId,
            available: listed !== undefined,
            tier: listed?.tier ?? ModelTier.FREE,
            blocked: null,
            usagePeriodId: null,
        };
    });

export const runStartTurn = async (
    request: Request,
    input: StartTurnData,
): Promise<StartTurnResult> => {
    const session = await readSessionState(request.headers);

    if (session.status === "signed-out") return { status: "signed-out" };
    if (session.status === "unavailable") {
        return { status: "error", message: TURN_SAVE_FAILED };
    }

    const userId = session.user.id;
    const now = new Date();

    const entitlement = await readEntitlement(userId, now);
    const paid = isPaidPlan(entitlement.plan);
    const attachmentIds = [...new Set(input.attachmentIds)];

    if (!paid && (input.reasoningEffort !== null || attachmentIds.length > 0)) {
        return { status: "error", message: PAID_TOOL_REQUIRED };
    }

    if (attachmentIds.length > 0) {
        const uploads = await database().attachment.findMany({
            where: { id: { in: attachmentIds }, userId, turnId: null },
            select: { storageKey: true, sizeBytes: true, mediaType: true },
        });
        const arrived =
            uploads.length === attachmentIds.length &&
            (await uploadsArrived(uploads).catch((error: unknown) => {
                reportServerError("[chat] could not confirm uploads:", error);
                return false;
            }));
        if (!arrived) return { status: "error", message: ATTACHMENTS_GONE };
    }

    const verdict = await screenPrompt(request, {
        userId,
        plan: entitlement.plan,
        prompt: input.prompt,
        models: input.modelIds.length,
    });

    if (verdict.status === "blocked") {
        return { status: "error", message: verdict.message };
    }

    const catalog = await arenaCatalog().catch((error: unknown) => {
        reportServerError("[chat] catalog unavailable while starting a turn:", error);

        return null;
    });

    if (!catalog) return { status: "error", message: CATALOG_UNAVAILABLE };

    try {
        const result = await database().$transaction(
            async (tx): Promise<StartTurnResult> => {
                const thread = input.threadId
                    ? await tx.thread.findFirst({
                          where: { id: input.threadId, userId },
                          select: { id: true },
                      })
                    : null;

                if (input.threadId !== undefined && thread === null) {
                    return { status: "error", message: THREAD_NOT_FOUND };
                }
                const firstTurn = thread
                    ? await tx.turn.findFirst({
                          where: { threadId: thread.id },
                          orderBy: { createdAt: "asc" },
                          select: {
                              responses: {
                                  select: { modelId: true, modelName: true },
                                  orderBy: { createdAt: "asc" },
                              },
                          },
                      })
                    : null;

                const locked = latestAttempts(firstTurn?.responses ?? []);

                const planned = planModels(
                    locked.length > 0
                        ? locked
                        : [...new Set(input.modelIds)].map((modelId) => ({
                              modelId,
                              modelName: null,
                          })),
                    catalog,
                );

                if (!planned.some((model) => model.available)) {
                    return { status: "error", message: TURN_MODELS_GONE };
                }

                const files =
                    attachmentIds.length === 0
                        ? []
                        : await tx.attachment.findMany({
                              where: { id: { in: attachmentIds }, userId, turnId: null },
                              select: { id: true, mediaType: true },
                          });

                if (files.length !== attachmentIds.length) {
                    return { status: "error", message: ATTACHMENTS_GONE };
                }

                if (files.some((file) => file.mediaType.startsWith("image/"))) {
                    const blind = planned.filter(
                        (model) =>
                            model.available &&
                            catalog.find((listed) => listed.id === model.modelId)
                                ?.acceptsImages !== true,
                    );

                    if (blind.length > 0) {
                        return {
                            status: "error",
                            message: imagesUnreadable(
                                blind.map((model) => model.modelName),
                            ),
                        };
                    }
                }

                const reserved = await Promise.all(
                    planned.map(async (model): Promise<PlannedModel> => {
                        if (!model.available) return model;

                        const charge = chargeFor(model.tier, entitlement.window, now);

                        if (charge === null) {
                            return {
                                ...model,
                                blocked: RESPONSE_FAILURE.ALLOWANCE_SPENT,
                            };
                        }

                        const window =
                            charge.scope === UsageScope.BILLING
                                ? entitlement.window
                                : dailyWindow(now);

                        if (window === null) {
                            return {
                                ...model,
                                blocked: RESPONSE_FAILURE.ALLOWANCE_SPENT,
                            };
                        }

                        const got = await reserveOne(tx, {
                            userId,
                            charge,
                            window,
                            limit: limitFor(model.tier, entitlement.allowance),
                        });

                        if (got) return { ...model, usagePeriodId: got };

                        return {
                            ...model,
                            blocked: isPaidTier(model.tier)
                                ? RESPONSE_FAILURE.ALLOWANCE_SPENT
                                : RESPONSE_FAILURE.FREE_TIER_EXHAUSTED,
                        };
                    }),
                );

                if (
                    !reserved.some((model) => model.available && model.blocked === null)
                ) {
                    return {
                        status: "error",
                        message: reserved.some((model) => model.available)
                            ? TURN_ALLOWANCE_SPENT
                            : TURN_MODELS_GONE,
                    };
                }

                // Reserved last, so a turn that fails above never spends a free search.
                if (input.webSearch && !paid) {
                    const searched = await reserveWebSearch(tx, { userId, now });
                    if (!searched) {
                        throw new SearchSpentError();
                    }
                }

                const saved = thread
                    ? await tx.thread.update({
                          where: { id: thread.id },
                          data: { updatedAt: new Date() },
                          select: { id: true },
                      })
                    : await tx.thread.create({
                          data: { userId, title: threadTitleFrom(input.prompt) },
                          select: { id: true },
                      });

                const turn = await tx.turn.create({
                    data: {
                        threadId: saved.id,
                        prompt: input.prompt,
                        webSearch: input.webSearch,
                        reasoningEffort: input.reasoningEffort,
                    },
                    select: { id: true },
                });

                if (attachmentIds.length > 0) {
                    const claimed = await tx.attachment.updateMany({
                        where: { id: { in: attachmentIds }, userId, turnId: null },
                        data: { turnId: turn.id },
                    });
                    // A concurrent send claimed one first; roll this turn back whole.
                    if (claimed.count !== attachmentIds.length) {
                        throw new AttachmentsClaimedError();
                    }
                }

                const rows = await tx.modelResponse.createManyAndReturn({
                    data: reserved.map((model) => ({
                        turnId: turn.id,
                        modelId: model.modelId,
                        modelName: model.modelName,
                        tier: model.tier,
                        usagePeriodId: model.usagePeriodId,
                        ...(model.available && model.blocked === null
                            ? {}
                            : {
                                  status: ResponseStatus.FAILED,
                                  failure: model.available
                                      ? (model.blocked ??
                                        RESPONSE_FAILURE.MODEL_UNAVAILABLE)
                                      : RESPONSE_FAILURE.MODEL_UNAVAILABLE,
                              }),
                    })),
                    select: { id: true, modelId: true, modelName: true, status: true },
                });

                return {
                    status: "started",
                    threadId: saved.id,
                    turnId: turn.id,
                    responses: [...rows].sort(byModelName).map((row) => ({
                        id: row.id,
                        modelId: row.modelId,
                        modelName: row.modelName,
                        available: row.status === ResponseStatus.STREAMING,
                    })),
                };
            },
        );

        if (result.status === "started") {
            await capturePromptSent({
                userId,
                threadId: result.threadId,
                turnId: result.turnId,
                modelIds: result.responses.map((response) => response.modelId),
                available: result.responses.filter((response) => response.available)
                    .length,
                followUp: input.threadId !== undefined,
                webSearch: input.webSearch,
                reasoningEffort: input.reasoningEffort,
                attachments: attachmentIds.length,
            });
        }

        return result;
    } catch (error) {
        // Thrown so the transaction rolls back the answers it had already reserved.
        if (error instanceof SearchSpentError) {
            return { status: "error", message: WEB_SEARCH_SPENT };
        }
        if (error instanceof AttachmentsClaimedError) {
            return { status: "error", message: ATTACHMENTS_GONE };
        }
        reportServerError("[chat] could not write a turn:", error);
        return { status: "error", message: TURN_SAVE_FAILED };
    }
};
