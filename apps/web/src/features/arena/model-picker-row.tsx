import type { KeyboardEvent, Ref } from "react";
import {
    IconBrain,
    IconCheck,
    IconFileText,
    IconInfoCircle,
    IconLock,
    IconPhoto,
    IconStar,
    IconStarFilled,
} from "@tabler/icons-react";
import { ModelAvatar } from "@/components/ui/model-avatar";
import { PriceGlyph } from "@/components/ui/price-glyph";
import type { CatalogModel } from "@/infrastructure/model-catalog";

export const PICKER_COLUMNS = 3;

export const modelDetailsId = (rowIndex: number): string => `model-details-${rowIndex}`;

const capabilities = (model: CatalogModel) =>
    [
        model.acceptsImages && { key: "images", label: "Reads images", Icon: IconPhoto },
        model.acceptsFiles && { key: "files", label: "Reads files", Icon: IconFileText },
        model.reasons && { key: "reasoning", label: "Reasoning", Icon: IconBrain },
    ].filter((entry) => entry !== false);

export const ModelPickerRow = ({
    model,
    rowIndex,
    selected,
    favorite,
    blockedReason,
    disabled,
    expanded,
    focusable,
    cellRef,
    onToggle,
    onFavorite,
    onExpand,
    onKeyDown,
}: {
    readonly model: CatalogModel;
    readonly rowIndex: number;
    readonly selected: boolean;
    readonly favorite: boolean;
    readonly blockedReason: string | null;
    readonly disabled: boolean;
    readonly expanded: boolean;
    readonly focusable: Readonly<{ column: number }> | null;
    readonly cellRef: (column: number) => Ref<HTMLButtonElement>;
    readonly onToggle: () => void;
    readonly onFavorite: () => void;
    readonly onExpand: () => void;
    readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, column: number) => void;
}) => {
    const detailsId = modelDetailsId(rowIndex);
    const tabIndexFor = (column: number): 0 | -1 =>
        focusable?.column === column ? 0 : -1;
    const features = capabilities(model);
    const tier = model.tier ?? "FREE";

    return (
        <div
            role="row"
            aria-selected={selected}
            aria-disabled={disabled || undefined}
            className="picker-row"
            data-selected={selected || undefined}
            data-blocked={(!selected && blockedReason !== null) || undefined}
        >
            <div role="gridcell" className="picker-row-main">
                <button
                    ref={cellRef(0)}
                    type="button"
                    tabIndex={tabIndexFor(0)}
                    aria-disabled={disabled || undefined}
                    aria-describedby={`model-summary-${rowIndex}`}
                    onClick={onToggle}
                    onKeyDown={(event) => onKeyDown(event, 0)}
                    className="picker-row-select transition-state"
                >
                    <span className="picker-row-mark">
                        <ModelAvatar
                            modelId={model.id}
                            provider={model.provider}
                            name={model.name}
                            size="sm"
                        />
                        {selected && (
                            <span className="picker-row-check">
                                <IconCheck aria-hidden stroke={2.5} />
                            </span>
                        )}
                    </span>
                    <span className="picker-row-text">
                        <span className="picker-row-title">
                            <span className="picker-row-name">{model.name}</span>
                            <PriceGlyph tier={tier} />
                        </span>
                        <span
                            id={`model-summary-${rowIndex}`}
                            className="picker-row-summary"
                        >
                            {blockedReason !== null && !selected ? (
                                <>
                                    <IconLock aria-hidden stroke={1.75} />
                                    {blockedReason}
                                </>
                            ) : (
                                model.description || model.provider
                            )}
                        </span>
                    </span>
                </button>
            </div>

            <div role="gridcell" className="picker-row-favorite">
                <button
                    ref={cellRef(1)}
                    type="button"
                    tabIndex={tabIndexFor(1)}
                    aria-pressed={favorite}
                    aria-label={`Favorite ${model.name}`}
                    onClick={onFavorite}
                    onKeyDown={(event) => onKeyDown(event, 1)}
                    className="picker-icon-button transition-state"
                    data-active={favorite || undefined}
                >
                    {favorite ? (
                        <IconStarFilled aria-hidden />
                    ) : (
                        <IconStar aria-hidden stroke={1.75} />
                    )}
                </button>
            </div>

            <div role="gridcell" className="picker-row-meta">
                {features.length > 0 && (
                    <span className="picker-capabilities">
                        <span className="sr-only">
                            {features.map((feature) => feature.label).join(", ")}
                        </span>
                        {features.map(({ key, label, Icon }) => (
                            <span key={key} title={label} aria-hidden>
                                <Icon stroke={1.75} />
                            </span>
                        ))}
                    </span>
                )}
                <button
                    ref={cellRef(2)}
                    type="button"
                    tabIndex={tabIndexFor(2)}
                    aria-expanded={expanded}
                    aria-controls={detailsId}
                    aria-label={`Details for ${model.name}`}
                    onClick={onExpand}
                    onKeyDown={(event) => onKeyDown(event, 2)}
                    className="picker-icon-button transition-state"
                    data-active={expanded || undefined}
                >
                    <IconInfoCircle aria-hidden stroke={1.75} />
                </button>
            </div>

            {expanded && (
                <div role="gridcell" id={detailsId} className="picker-row-details">
                    <dl>
                        <div>
                            <dt>Context window</dt>
                            <dd className="numeric">
                                {model.contextLength > 0
                                    ? `${model.contextLabel} tokens`
                                    : "Not reported"}
                            </dd>
                        </div>
                        <div>
                            <dt>Accepts</dt>
                            <dd>{model.inputsLabel}</dd>
                        </div>
                        <div>
                            <dt>Price / 1M tokens</dt>
                            <dd className="numeric">
                                {model.promptPricePerMTokens} in ·{" "}
                                {model.completionPricePerMTokens} out
                            </dd>
                        </div>
                        <div>
                            <dt>Reference answer</dt>
                            <dd className="numeric">{model.referenceAnswerCostLabel}</dd>
                        </div>
                    </dl>
                </div>
            )}
        </div>
    );
};
