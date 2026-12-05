import { z } from "zod";
import { ReasoningEffort } from "@/generated/prisma/enums";
import { FREE_WEB_SEARCHES_PER_DAY } from "@/infrastructure/plans";

export const MAX_ATTACHMENTS = 5;

export const REASONING_EFFORTS: readonly ReasoningEffort[] = [
    ReasoningEffort.LOW,
    ReasoningEffort.MEDIUM,
    ReasoningEffort.HIGH,
];

export const EFFORT_LABEL: Readonly<Record<ReasoningEffort, string>> = {
    LOW: "Low",
    MEDIUM: "Medium",
    HIGH: "High",
};

/** What the composer sends alongside a prompt. `null` effort means the model's default. */
export const turnOptionsSchema = z.object({
    webSearch: z.boolean().default(false),
    reasoningEffort: z.enum(ReasoningEffort).nullable().default(null),
    attachmentIds: z.array(z.string().min(1).max(64)).max(MAX_ATTACHMENTS).default([]),
});

export type TurnOptions = Readonly<{
    webSearch: boolean;
    reasoningEffort: ReasoningEffort | null;
    attachmentIds: readonly string[];
}>;

/** A file as it appears on a sent prompt, before the saved thread comes back. */
export type SentFile = Readonly<{
    id: string;
    name: string;
    mediaType: string;
    sizeBytes: number;
}>;

/** What a composer hands its screen: the options to send, plus the files to show. */
export type ComposerSubmission = TurnOptions & Readonly<{ files: readonly SentFile[] }>;

export const NO_TURN_OPTIONS: TurnOptions = {
    webSearch: false,
    reasoningEffort: null,
    attachmentIds: [],
};

export const PAID_TOOL_REQUIRED =
    "Thinking effort and attachments are on paid plans. Turn them off to send, or see plans.";
export const WEB_SEARCH_SPENT = `You've used today's ${FREE_WEB_SEARCHES_PER_DAY} web searches. Turn search off to send, or see plans for more.`;
