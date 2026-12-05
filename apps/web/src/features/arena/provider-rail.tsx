import type { KeyboardEvent } from "react";
import { IconStarFilled } from "@tabler/icons-react";
import { ModelAvatar } from "@/components/ui/model-avatar";
import { Tooltip } from "@/components/ui/tooltip";
import { FAVORITES_GROUP } from "./model-groups";
import type { ProviderGroup } from "./model-groups";

export const railTabId = (key: string): string => `provider-tab-${key}`;

export const ProviderRail = ({
    groups,
    active,
    selectedGroups,
    horizontal,
    tabRefs,
    onActivate,
    onEnterList,
}: {
    readonly groups: readonly ProviderGroup[];
    readonly active: string;
    readonly selectedGroups: ReadonlySet<string>;
    readonly horizontal: boolean;
    readonly tabRefs: React.RefObject<Map<string, HTMLButtonElement>>;
    readonly onActivate: (key: string) => void;
    readonly onEnterList: () => void;
}) => {
    const keys = [FAVORITES_GROUP, ...groups.map((group) => group.key)];

    const focusKey = (key: string | undefined) => {
        if (key === undefined) return;
        onActivate(key);
        const tab = tabRefs.current.get(key);
        tab?.focus();
        tab?.scrollIntoView({ block: "nearest", inline: "nearest" });
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, key: string) => {
        const index = keys.indexOf(key);
        const previous = horizontal ? "ArrowLeft" : "ArrowUp";
        const next = horizontal ? "ArrowRight" : "ArrowDown";

        if (event.key === next) {
            event.preventDefault();
            focusKey(keys[(index + 1) % keys.length]);
        } else if (event.key === previous) {
            event.preventDefault();
            focusKey(keys[(index - 1 + keys.length) % keys.length]);
        } else if (event.key === "Home") {
            event.preventDefault();
            focusKey(keys[0]);
        } else if (event.key === "End") {
            event.preventDefault();
            focusKey(keys.at(-1));
        } else if (
            (!horizontal && event.key === "ArrowRight") ||
            (horizontal && event.key === "ArrowDown")
        ) {
            event.preventDefault();
            onEnterList();
        }
    };

    const tab = (key: string, label: string, mark: React.ReactNode) => (
        <Tooltip key={key} label={label} side={horizontal ? "bottom" : "right"}>
            <button
                ref={(node) => {
                    if (node) tabRefs.current.set(key, node);
                    else tabRefs.current.delete(key);
                }}
                type="button"
                role="tab"
                id={railTabId(key)}
                aria-selected={active === key}
                aria-controls="model-picker-grid"
                aria-label={label}
                tabIndex={active === key ? 0 : -1}
                onClick={() => onActivate(key)}
                onKeyDown={(event) => handleKeyDown(event, key)}
                className="provider-tab transition-state"
                data-has-selection={selectedGroups.has(key) || undefined}
            >
                {mark}
            </button>
        </Tooltip>
    );

    return (
        <div
            role="tablist"
            aria-label="Providers"
            aria-orientation={horizontal ? "horizontal" : "vertical"}
            className="provider-rail"
        >
            {tab(
                FAVORITES_GROUP,
                "Favorites",
                <span className="provider-tab-favorites">
                    <IconStarFilled aria-hidden />
                </span>,
            )}
            <span aria-hidden className="provider-rail-divider" />
            {groups.map((group) =>
                tab(
                    group.key,
                    `${group.label}, ${group.models.length} ${group.models.length === 1 ? "model" : "models"}`,
                    <ModelAvatar
                        modelId={group.lead.id}
                        provider={group.lead.provider}
                        name={group.lead.name}
                        size="sm"
                    />,
                ),
            )}
        </div>
    );
};
