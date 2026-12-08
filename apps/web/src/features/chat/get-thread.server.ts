import { reportServerError } from "@/infrastructure/posthog";
import { database } from "@/infrastructure/database";
import { readSessionState } from "@/infrastructure/session.server";
import { arenaCatalog } from "@/infrastructure/model-catalog";
import { THREAD_TURNS_SELECT, toThreadTurns } from "./thread-turns.server";
import { THREAD_READ_FAILED } from "./get-thread";
import type { GetThreadInput, GetThreadResult, ModelCapabilities } from "./get-thread";

const capabilitiesFor = async (
    modelIds: readonly string[],
): Promise<Readonly<Record<string, ModelCapabilities>>> => {
    const catalog = await arenaCatalog().catch(() => null);
    if (catalog === null) return {};

    return Object.fromEntries(
        modelIds.flatMap((id) => {
            const model = catalog.find((entry) => entry.id === id);
            return model === undefined
                ? []
                : [
                      [
                          id,
                          {
                              reasons: model.reasons,
                              acceptsImages: model.acceptsImages,
                              acceptsFiles: model.acceptsFiles,
                          },
                      ],
                  ];
        }),
    );
};

export const runGetThread = async (
    headers: Headers,
    input: GetThreadInput,
): Promise<GetThreadResult> => {
    const session = await readSessionState(headers);

    if (session.status === "signed-out") return { status: "signed-out" };
    if (session.status === "unavailable") {
        return { status: "error", message: THREAD_READ_FAILED };
    }

    try {
        const thread = await database().thread.findFirst({
            where: { id: input.threadId, userId: session.user.id },
            select: {
                id: true,
                title: true,
                turns: THREAD_TURNS_SELECT,
            },
        });

        if (thread === null) return { status: "not-found" };

        const turns = toThreadTurns(thread.turns);
        const modelIds = (turns[0]?.responses ?? []).map((row) => row.modelId);

        return {
            status: "found",
            thread: {
                id: thread.id,
                title: thread.title,
                modelIds,
                turns,
                capabilities: await capabilitiesFor(modelIds),
            },
        };
    } catch (error) {
        reportServerError("[chat] could not read a thread:", error);
        return { status: "error", message: THREAD_READ_FAILED };
    }
};
