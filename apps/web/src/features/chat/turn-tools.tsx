import { IconBrain, IconWorld } from "@tabler/icons-react";
import { EFFORT_LABEL } from "@/infrastructure/turn-options";
import type { ThreadTurn } from "./get-thread";

export const TurnTools = ({ turn }: { readonly turn: ThreadTurn }) => {
    const effort = turn.reasoningEffort ?? null;

    if (turn.webSearch !== true && effort === null) return null;

    return (
        <ul className="turn-tools" aria-label="Tools used for this prompt">
            {turn.webSearch === true && (
                <li>
                    <IconWorld aria-hidden stroke={1.75} />
                    Web search
                </li>
            )}
            {effort !== null && (
                <li>
                    <IconBrain aria-hidden stroke={1.75} />
                    {EFFORT_LABEL[effort]} effort
                </li>
            )}
        </ul>
    );
};
