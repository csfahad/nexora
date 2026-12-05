import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import { IconChevronDown, IconSearch, IconStar } from "@tabler/icons-react";
import { buttonClasses } from "@/components/ui/button";
import { ModelStack } from "@/components/ui/model-stack";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/lib/use-media-query";
import { MAX_ARENA_MODELS } from "@/infrastructure/model-catalog";
import type { CatalogModel } from "@/infrastructure/model-catalog";
import { useAllowance } from "@/infrastructure/entitlement";
import type { AllowanceView } from "@/infrastructure/entitlement";
import { PLANS } from "@/infrastructure/plans";
import { blockedReason, sendLabel } from "./send-cost";
import {
    FAVORITES_GROUP,
    groupByProvider,
    groupKeyOf,
    matchesModel,
} from "./model-groups";
import { ModelPickerRow, PICKER_COLUMNS, modelDetailsId } from "./model-picker-row";
import { ProviderRail, railTabId } from "./provider-rail";
import { useFavoriteModels } from "./use-favorite-models";

const MODEL_QUERY_MAX_LENGTH = 200;

export const ModelPicker = ({
    models,
    selectedIds,
    onChange,
    preferenceScope,
}: {
    readonly models: readonly CatalogModel[];
    readonly selectedIds: readonly string[];
    readonly onChange: (ids: readonly string[]) => void;
    readonly preferenceScope: string | null;
}) => {
    const [collisionBoundary, setCollisionBoundary] = useState<HTMLElement | null>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const allowance = useAllowance();

    const selected = useMemo(
        () =>
            selectedIds
                .map((id) => models.find((model) => model.id === id))
                .filter((model): model is CatalogModel => model !== undefined),
        [models, selectedIds],
    );

    return (
        <div className="flex min-w-0 flex-1 items-center gap-2">
            <Popover
                onOpenChange={(open) => {
                    if (open) {
                        setCollisionBoundary(triggerRef.current?.closest("main") ?? null);
                    }
                }}
            >
                <PopoverTrigger
                    ref={triggerRef}
                    className={cn(
                        buttonClasses({ variant: "outline", size: "sm" }),
                        "group/trigger min-w-0 max-w-full pl-1.5",
                    )}
                >
                    <ModelStack
                        models={selected}
                        label={
                            selected.length === 0
                                ? "Choose a model"
                                : sendLabel(allowance, selected)
                        }
                    />
                    <IconChevronDown
                        aria-hidden
                        stroke={1.75}
                        className="transition-state group-data-[state=open]/trigger:rotate-180"
                    />
                </PopoverTrigger>

                <PopoverContent
                    align="start"
                    collisionBoundary={collisionBoundary}
                    collisionPadding={12}
                    aria-label="Choose your lineup"
                    className="model-picker-popover gap-0 overflow-hidden p-0"
                    onOpenAutoFocus={(event) => event.preventDefault()}
                >
                    <TooltipProvider>
                        <ModelPickerPanel
                            models={models}
                            selected={selected}
                            selectedIds={selectedIds}
                            onChange={onChange}
                            allowance={allowance}
                            preferenceScope={preferenceScope}
                        />
                    </TooltipProvider>
                </PopoverContent>
            </Popover>
        </div>
    );
};

const ModelPickerPanel = ({
    models,
    selected,
    selectedIds,
    onChange,
    allowance,
    preferenceScope,
}: {
    readonly models: readonly CatalogModel[];
    readonly selected: readonly CatalogModel[];
    readonly selectedIds: readonly string[];
    readonly onChange: (ids: readonly string[]) => void;
    readonly allowance: AllowanceView;
    readonly preferenceScope: string | null;
}) => {
    const [favorites, toggleFavorite] = useFavoriteModels(preferenceScope);
    const groups = useMemo(() => groupByProvider(models), [models]);
    const [activeGroup, setActiveGroup] = useState<string>(() => {
        if (favorites.size > 0) return FAVORITES_GROUP;
        const first = selected.at(0);
        return first === undefined
            ? (groups.at(0)?.key ?? FAVORITES_GROUP)
            : groupKeyOf(first);
    });
    const [query, setQuery] = useState("");
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [focus, setFocus] = useState<Readonly<{ row: number; column: number }>>({
        row: 0,
        column: 0,
    });
    const horizontal = useMediaQuery("(max-width: 39.999rem)");
    const searchRef = useRef<HTMLInputElement>(null);
    const tabRefs = useRef(new Map<string, HTMLButtonElement>());
    const cellRefs = useRef(new Map<string, HTMLButtonElement>());

    useEffect(() => searchRef.current?.focus(), []);

    const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
    const atCap = selectedIds.length >= MAX_ARENA_MODELS;
    const searching = query.trim().length > 0;

    const visible = useMemo((): readonly CatalogModel[] => {
        if (searching) {
            return groups.flatMap((group) =>
                group.models.filter((model) => matchesModel(model, query)),
            );
        }
        if (activeGroup === FAVORITES_GROUP) {
            return groups.flatMap((group) =>
                group.models.filter((model) => favorites.has(model.id)),
            );
        }
        return groups.find((group) => group.key === activeGroup)?.models ?? [];
    }, [activeGroup, favorites, groups, query, searching]);

    const selectedGroups = useMemo(
        () =>
            new Set([
                ...selected.map(groupKeyOf),
                ...(selected.some((model) => favorites.has(model.id))
                    ? [FAVORITES_GROUP]
                    : []),
            ]),
        [favorites, selected],
    );

    const activeLabel = searching
        ? `Results for “${query.trim()}”`
        : activeGroup === FAVORITES_GROUP
          ? "Favorites"
          : (groups.find((group) => group.key === activeGroup)?.label ?? "Models");

    const toggle = (model: CatalogModel) => {
        if (selectedSet.has(model.id)) {
            onChange(selectedIds.filter((id) => id !== model.id));
            return;
        }
        if (atCap || blockedReason(allowance, model) !== null) return;
        onChange([...selectedIds, model.id]);
    };

    const cellKey = (row: number, column: number): string => `${row}:${column}`;

    const focusCell = (row: number, column: number) => {
        if (visible.length === 0) return;
        const nextRow = Math.max(0, Math.min(row, visible.length - 1));
        const nextColumn = Math.max(0, Math.min(column, PICKER_COLUMNS - 1));
        setFocus({ row: nextRow, column: nextColumn });
        const cell = cellRefs.current.get(cellKey(nextRow, nextColumn));
        cell?.focus();
        cell?.scrollIntoView({ block: "nearest" });
    };

    const focusActiveTab = () => tabRefs.current.get(activeGroup)?.focus();

    const handleCellKeyDown = (
        event: KeyboardEvent<HTMLButtonElement>,
        row: number,
        column: number,
    ) => {
        switch (event.key) {
            case "ArrowDown":
                event.preventDefault();
                focusCell(row + 1, column);
                break;
            case "ArrowUp":
                event.preventDefault();
                if (row === 0) searchRef.current?.focus();
                else focusCell(row - 1, column);
                break;
            case "ArrowRight":
                event.preventDefault();
                focusCell(row, column + 1);
                break;
            case "ArrowLeft":
                event.preventDefault();
                if (column === 0 && !searching && !horizontal) focusActiveTab();
                else focusCell(row, column - 1);
                break;
            case "Home":
                event.preventDefault();
                focusCell(0, column);
                break;
            case "End":
                event.preventDefault();
                focusCell(visible.length - 1, column);
                break;
            default:
                break;
        }
    };

    const activateGroup = (key: string) => {
        setActiveGroup(key);
        setExpandedId(null);
        setFocus({ row: 0, column: 0 });
    };

    const status =
        selectedIds.length === 0
            ? "Choose at least one model to send."
            : atCap
              ? "Three selected. Remove one to swap."
              : `${selectedIds.length} of ${MAX_ARENA_MODELS} selected.`;

    const focusedRow = Math.min(focus.row, Math.max(visible.length - 1, 0));

    return (
        <div className="model-picker" data-searching={searching || undefined}>
            {allowance.plan === "FREE" && (
                <div className="picker-upgrade">
                    <p>
                        <span className="picker-upgrade-title">Unlock paid models</span>
                        <span className="picker-upgrade-price numeric">
                            {PLANS.PRO.name} from ${PLANS.PRO.monthlyUsd}/month
                        </span>
                    </p>
                    <Link
                        to="/plans"
                        className={buttonClasses({ variant: "primary", size: "sm" })}
                    >
                        Upgrade
                    </Link>
                </div>
            )}

            <div className="picker-search">
                <IconSearch aria-hidden stroke={1.75} />
                <label htmlFor="model-picker-search" className="sr-only">
                    Search models
                </label>
                <input
                    id="model-picker-search"
                    ref={searchRef}
                    type="search"
                    name="model-picker-search"
                    autoComplete="off"
                    value={query}
                    maxLength={MODEL_QUERY_MAX_LENGTH}
                    aria-controls="model-picker-grid"
                    onChange={(event) => {
                        setQuery(event.target.value);
                        setExpandedId(null);
                        setFocus({ row: 0, column: 0 });
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "ArrowDown") {
                            event.preventDefault();
                            focusCell(0, 0);
                        } else if (event.key === "Enter") {
                            event.preventDefault();
                            const first = visible.at(0);
                            if (first !== undefined) toggle(first);
                        }
                    }}
                    placeholder="Search models…"
                    className="picker-search-input"
                />
                <span className="picker-count numeric" aria-live="polite">
                    <span className="sr-only">{status}</span>
                    <span aria-hidden>
                        {selectedIds.length}/{MAX_ARENA_MODELS}
                    </span>
                </span>
            </div>

            <div className="picker-body">
                {!searching && (
                    <ProviderRail
                        groups={groups}
                        active={activeGroup}
                        selectedGroups={selectedGroups}
                        horizontal={horizontal}
                        tabRefs={tabRefs}
                        onActivate={activateGroup}
                        onEnterList={() => focusCell(0, 0)}
                    />
                )}

                <div
                    className="picker-list"
                    role={searching ? undefined : "tabpanel"}
                    aria-labelledby={searching ? undefined : railTabId(activeGroup)}
                >
                    <p className="picker-list-heading">
                        <span>{activeLabel}</span>
                        <span className="numeric">
                            {visible.length} {visible.length === 1 ? "model" : "models"}
                        </span>
                    </p>

                    {visible.length === 0 ? (
                        <PickerEmpty searching={searching} query={query.trim()} />
                    ) : (
                        <div
                            role="grid"
                            id="model-picker-grid"
                            aria-label={activeLabel}
                            aria-multiselectable
                            aria-rowcount={visible.length}
                            className="picker-grid"
                        >
                            {visible.map((model, row) => {
                                const isSelected = selectedSet.has(model.id);
                                const reason = blockedReason(allowance, model);
                                return (
                                    <ModelPickerRow
                                        key={model.id}
                                        model={model}
                                        rowIndex={row}
                                        selected={isSelected}
                                        favorite={favorites.has(model.id)}
                                        blockedReason={reason}
                                        disabled={
                                            !isSelected && (atCap || reason !== null)
                                        }
                                        expanded={expandedId === model.id}
                                        focusable={
                                            row === focusedRow
                                                ? { column: focus.column }
                                                : null
                                        }
                                        cellRef={(column) => (node) => {
                                            const key = cellKey(row, column);
                                            if (node) cellRefs.current.set(key, node);
                                            else cellRefs.current.delete(key);
                                        }}
                                        onToggle={() => {
                                            setFocus({ row, column: 0 });
                                            toggle(model);
                                        }}
                                        onFavorite={() => {
                                            setFocus({ row, column: 1 });
                                            toggleFavorite(model.id);
                                        }}
                                        onExpand={() => {
                                            setFocus({ row, column: 2 });
                                            setExpandedId((current) =>
                                                current === model.id ? null : model.id,
                                            );
                                            requestAnimationFrame(() =>
                                                document
                                                    .getElementById(modelDetailsId(row))
                                                    ?.scrollIntoView({
                                                        block: "nearest",
                                                    }),
                                            );
                                        }}
                                        onKeyDown={(event, column) =>
                                            handleCellKeyDown(event, row, column)
                                        }
                                    />
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

const PickerEmpty = ({
    searching,
    query,
}: {
    readonly searching: boolean;
    readonly query: string;
}) => (
    <div className="picker-empty">
        {searching ? (
            <p>No models match “{query}”. Try a provider name or a model ID.</p>
        ) : (
            <>
                <IconStar aria-hidden stroke={1.5} />
                <p>Star a model to keep it here.</p>
            </>
        )}
    </div>
);
