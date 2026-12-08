import type { ModelMessage } from "ai";
import { latestAttempts } from "@/infrastructure/response-order";
import type { AttachmentPart } from "@/infrastructure/attachments.server";

export type HistoryResponse = Readonly<{
    modelId: string;
    status: "STREAMING" | "COMPLETE" | "FAILED";
    content: string;
}>;

export type HistoryTurn = Readonly<{
    prompt: string;
    responses: readonly HistoryResponse[];
    files?: readonly AttachmentPart[];
}>;

export const conversationFor = (
    modelId: string,
    turnsInOrder: readonly HistoryTurn[],
): readonly ModelMessage[] =>
    turnsInOrder.flatMap((turn): readonly ModelMessage[] => {
        const files = turn.files ?? [];
        const asked: ModelMessage =
            files.length === 0
                ? { role: "user", content: turn.prompt }
                : {
                      role: "user",
                      content: [{ type: "text", text: turn.prompt }, ...files],
                  };

        const answer = latestAttempts(turn.responses).find(
            (response) => response.modelId === modelId,
        );

        const answered =
            answer?.status === "COMPLETE" && answer.content.trim().length > 0
                ? [{ role: "assistant", content: answer.content } satisfies ModelMessage]
                : [];

        return [asked, ...answered];
    });
