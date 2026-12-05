import { forwardRef, useRef } from "react";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { IconBrain, IconLock, IconPaperclip, IconWorld } from "@tabler/icons-react";
import type { ReasoningEffort } from "@/generated/prisma/enums";
import { buttonClasses } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { FREE_WEB_SEARCHES_PER_DAY, isPaidPlan } from "@/infrastructure/plans";
import type { AllowanceView } from "@/infrastructure/entitlement";
import {
    EFFORT_LABEL,
    MAX_ATTACHMENTS,
    REASONING_EFFORTS,
} from "@/infrastructure/turn-options";
import { ACCEPT_ATTRIBUTE } from "@/infrastructure/attachment-rules";

export type ComposerAccess = Readonly<{
    paid: boolean;
    searchesLeft: number | null;
}>;

export type ReasoningReach = Readonly<{ reasoning: number; total: number }>;

export const accessFrom = (allowance: AllowanceView): ComposerAccess => ({
    paid: isPaidPlan(allowance.plan),
    searchesLeft: allowance.webSearchesRemaining,
});

export const ComposerToolButton = forwardRef<
    HTMLButtonElement,
    ComponentPropsWithoutRef<"button"> &
        Readonly<{ pressed?: boolean; locked?: boolean; children: ReactNode }>
>(({ pressed = false, locked = false, className, children, ...props }, ref) => (
    <button
        ref={ref}
        type="button"
        {...props}
        data-pressed={pressed || undefined}
        data-locked={locked || undefined}
        className={cn("composer-tool transition-state", className)}
    >
        {children}
        {locked && (
            <span className="composer-tool-lock">
                <IconLock aria-hidden stroke={2} />
            </span>
        )}
    </button>
));
ComposerToolButton.displayName = "ComposerToolButton";

export const LockedTool = ({
    label,
    title,
    body,
    cta = "See plans",
    children,
}: {
    readonly label: string;
    readonly title: string;
    readonly body: string;
    readonly cta?: string;
    readonly children: ReactNode;
}) => (
    <Popover>
        <PopoverTrigger asChild>
            <ComposerToolButton locked aria-label={label}>
                {children}
            </ComposerToolButton>
        </PopoverTrigger>
        <PopoverContent align="start" side="top" className="composer-lock-card">
            <p className="composer-lock-title">{title}</p>
            <p className="composer-lock-body">{body}</p>
            <Link
                to="/plans"
                className={buttonClasses({ variant: "primary", size: "sm" })}
            >
                {cta}
            </Link>
        </PopoverContent>
    </Popover>
);

export const WebSearchToggle = ({
    on,
    access,
    onChange,
}: {
    readonly on: boolean;
    readonly access: ComposerAccess;
    readonly onChange: (on: boolean) => void;
}) => {
    const spent = access.searchesLeft !== null && access.searchesLeft <= 0;

    if (spent) {
        return (
            <LockedTool
                label="Search the web, none left today"
                title="No web searches left today"
                body={`The free plan includes ${FREE_WEB_SEARCHES_PER_DAY} searched prompts a day, reset at midnight UTC. Paid plans search on every prompt.`}
            >
                <IconWorld aria-hidden stroke={1.75} />
                <span className="composer-tool-label">Search</span>
            </LockedTool>
        );
    }

    const left =
        access.searchesLeft === null
            ? null
            : `${access.searchesLeft} of ${FREE_WEB_SEARCHES_PER_DAY} left today`;

    return (
        <Tooltip
            side="top"
            label={
                left === null
                    ? on
                        ? "Web search on. Adds the search fee to each answer."
                        : "Search the web before answering"
                    : `Search the web · ${left}`
            }
        >
            <ComposerToolButton
                pressed={on}
                aria-pressed={on}
                aria-label={left === null ? "Search the web" : `Search the web, ${left}`}
                onClick={() => onChange(!on)}
            >
                <IconWorld aria-hidden stroke={1.75} />
                <span className="composer-tool-label">Search</span>
                {access.searchesLeft !== null && (
                    <span aria-hidden className="composer-tool-count numeric">
                        {access.searchesLeft}
                    </span>
                )}
            </ComposerToolButton>
        </Tooltip>
    );
};

const DEFAULT_EFFORT = "DEFAULT";

export const EffortMenu = ({
    effort,
    access,
    reach,
    onChange,
}: {
    readonly effort: ReasoningEffort | null;
    readonly access: ComposerAccess;
    /** `null` when the lineup's capabilities are not known yet. */
    readonly reach: ReasoningReach | null;
    readonly onChange: (effort: ReasoningEffort | null) => void;
}) => {
    if (!access.paid) {
        return (
            <LockedTool
                label="Thinking effort, on paid plans"
                title="Thinking effort is on paid plans"
                body="Choose how hard reasoning models think before they answer, from a quick pass to a long, careful one."
            >
                <IconBrain aria-hidden stroke={1.75} />
                <span className="composer-tool-label">Effort</span>
            </LockedTool>
        );
    }

    const reachLine =
        reach === null
            ? "Applies to models that reason."
            : reach.total === 0
              ? "Pick models to see which ones reason."
              : reach.reasoning === 0
                ? "None of these models take an effort level."
                : `Applies to ${reach.reasoning} of ${reach.total} ${reach.total === 1 ? "model" : "models"}.`;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <ComposerToolButton
                    pressed={effort !== null}
                    aria-label={`Thinking effort: ${effort === null ? "model default" : EFFORT_LABEL[effort]}`}
                >
                    <IconBrain aria-hidden stroke={1.75} />
                    <span className="composer-tool-label">
                        {effort === null ? "Effort" : EFFORT_LABEL[effort]}
                    </span>
                </ComposerToolButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="start"
                side="top"
                className="composer-effort-menu"
            >
                <DropdownMenuLabel className="composer-menu-label">
                    Thinking effort
                </DropdownMenuLabel>
                <DropdownMenuRadioGroup
                    value={effort ?? DEFAULT_EFFORT}
                    onValueChange={(value) =>
                        onChange(
                            REASONING_EFFORTS.find((level) => level === value) ?? null,
                        )
                    }
                >
                    <DropdownMenuRadioItem value={DEFAULT_EFFORT}>
                        Model default
                    </DropdownMenuRadioItem>
                    {REASONING_EFFORTS.map((level) => (
                        <DropdownMenuRadioItem key={level} value={level}>
                            {EFFORT_LABEL[level]}
                        </DropdownMenuRadioItem>
                    ))}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <p className="composer-menu-note">
                    {reachLine} Higher effort thinks longer and can use more than one
                    answer.
                </p>
            </DropdownMenuContent>
        </DropdownMenu>
    );
};

export const AttachButton = ({
    access,
    count,
    onFiles,
}: {
    readonly access: ComposerAccess;
    readonly count: number;
    readonly onFiles: (files: readonly File[]) => void;
}) => {
    const input = useRef<HTMLInputElement>(null);

    if (!access.paid) {
        return (
            <LockedTool
                label="Attach files, on paid plans"
                title="Files and photos are on paid plans"
                body="Attach images, PDFs, and text or code files, and every model in your lineup reads the same input."
            >
                <IconPaperclip aria-hidden stroke={1.75} />
                <span className="composer-tool-label">Attach</span>
            </LockedTool>
        );
    }

    const full = count >= MAX_ATTACHMENTS;

    return (
        <>
            <Tooltip
                side="top"
                label={
                    full
                        ? `Up to ${MAX_ATTACHMENTS} files per prompt`
                        : "Attach images, PDFs, or text files"
                }
            >
                <ComposerToolButton
                    aria-label="Attach files"
                    aria-disabled={full || undefined}
                    onClick={() => {
                        if (!full) input.current?.click();
                    }}
                >
                    <IconPaperclip aria-hidden stroke={1.75} />
                    <span className="composer-tool-label">Attach</span>
                </ComposerToolButton>
            </Tooltip>
            <input
                ref={input}
                type="file"
                multiple
                hidden
                tabIndex={-1}
                accept={ACCEPT_ATTRIBUTE}
                onChange={(event) => {
                    onFiles([...(event.target.files ?? [])]);
                    // Cleared so picking the same file again still fires a change.
                    if (input.current !== null) input.current.value = "";
                }}
            />
        </>
    );
};

/** Wraps the toolbar so every tool tooltip shares one provider. */
export const ComposerToolsProvider = TooltipProvider;
