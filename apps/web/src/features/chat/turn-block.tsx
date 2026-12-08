import type { CSSProperties } from "react";
import { CopyButton } from "@/components/ui/copy-button";
import { latestAttempts } from "@/infrastructure/response-order";
import { columnVotes, sealVotes, voteFor } from "@/infrastructure/turn-vote";
import { resolveResponse } from "./resolve-response";
import type { LiveResponse } from "./arena-stream";
import type { ThreadTurn } from "./get-thread";
import { ResponseColumn } from "./response-column";
import { TurnTools } from "./turn-tools";
import { TurnAttachments } from "./turn-attachments";

const NOTHING_LIVE: ReadonlyMap<string, LiveResponse> = new Map();

export const TurnBlock = ({
    turn,
    live = NOTHING_LIVE,
    onRetry,
    sealed = false,
    shareSlug,
}: {
    readonly turn: ThreadTurn;
    readonly live?: ReadonlyMap<string, LiveResponse>;
    readonly onRetry?: (responseId: string) => void;
    readonly sealed?: boolean;
    readonly shareSlug?: string;
}) => {
    const responses = latestAttempts(turn.responses).map((row) =>
        resolveResponse(row, live),
    );

    const votes = columnVotes(
        { id: turn.id, winnerResponseId: turn.vote?.winnerResponseId ?? null },
        responses,
    );

    const shown = sealed ? sealVotes(votes) : votes;

    return (
        <section className="flex flex-col gap-3" aria-label="Turn">
            <div className="prompt-turn">
                <TurnAttachments
                    attachments={turn.attachments ?? []}
                    shareSlug={shareSlug}
                />
                <p className="prompt-bubble">{turn.prompt}</p>
                <div className="prompt-meta">
                    <TurnTools turn={turn} />
                    <CopyButton text={turn.prompt} label="Copy prompt" />
                </div>
            </div>

            <div
                className="turn-columns"
                style={{ "--columns": responses.length } as CSSProperties}
            >
                {responses.map((response) => (
                    <ResponseColumn
                        key={response.modelId}
                        response={response}
                        vote={voteFor(shown, response.id)}
                        onRetry={sealed ? undefined : onRetry}
                    />
                ))}
            </div>
        </section>
    );
};
