import { useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import {
    IconArrowDownRight,
    IconArrowUpRight,
    IconBolt,
    IconClock,
    IconCoin,
    IconGauge,
    IconStack2,
} from "@tabler/icons-react";
import { Tooltip, TooltipProvider } from "@/components/ui/tooltip";
import type { ModelResponseMetrics } from "./model-response-metrics";

const NUMBER = new Intl.NumberFormat("en-US");

type Reading = Readonly<{ value: string; unit?: string }>;

const NOT_YET: Reading = { value: "—" };

const ms = (value: number | null): Reading => {
    if (value === null) return NOT_YET;

    return value < 1000
        ? { value: NUMBER.format(value), unit: "ms" }
        : { value: (value / 1000).toFixed(2), unit: "s" };
};

const rate = (value: number | null): Reading =>
    value === null ? NOT_YET : { value: value.toFixed(1), unit: "tok/s" };

const count = (value: number | null): Reading =>
    value === null ? NOT_YET : { value: NUMBER.format(value) };

const SPOKEN_UNIT: Readonly<Record<string, string>> = {
    ms: "milliseconds",
    s: "seconds",
    "tok/s": "tokens per second",
    "est.": "estimated",
};

const spoken = (reading: Reading): string =>
    reading === NOT_YET
        ? "not measured yet"
        : reading.unit === undefined
          ? reading.value
          : `${reading.value} ${SPOKEN_UNIT[reading.unit] ?? reading.unit}`;

type Metric = Readonly<{
    key: string;
    group: "time" | "tokens" | "cost";
    icon: ReactNode;
    name: string;
    reading: Reading;
    meaning: string;
    emphasis?: boolean;
}>;

const iconProps = { "aria-hidden": true, stroke: 1.75 } as const;

const costMeaning = (metrics: ModelResponseMetrics | null): string => {
    if (metrics === null) return "What this answer cost, measured when it finishes.";
    if (metrics.costUsd === 0) return "This answer cost nothing.";

    return metrics.costEstimated
        ? "Estimated from the model's list price, because the provider didn't report a cost for this answer."
        : "What the provider charged for this answer, as reported for this exact call.";
};

const metricsFor = (metrics: ModelResponseMetrics | null): readonly Metric[] => [
    {
        key: "ttft",
        group: "time",
        icon: <IconBolt {...iconProps} />,
        name: "Time to first token",
        reading: ms(metrics?.ttftMs ?? null),
        meaning: "How long you waited before the first word appeared.",
    },
    {
        key: "duration",
        group: "time",
        icon: <IconClock {...iconProps} />,
        name: "Total time",
        reading: ms(metrics?.durationMs ?? null),
        meaning: "From sending your prompt to the last word of the answer.",
    },
    {
        key: "speed",
        group: "time",
        icon: <IconGauge {...iconProps} />,
        name: "Speed",
        reading: rate(metrics?.tokensPerSecond ?? null),
        meaning: "Output tokens per second across the whole call. Higher is faster.",
    },
    {
        key: "input",
        group: "tokens",
        icon: <IconArrowDownRight {...iconProps} />,
        name: "Input tokens",
        reading: count(metrics?.promptTokens ?? null),
        meaning:
            "What the model read: your prompt, any files, search results, and earlier turns in this thread.",
    },
    {
        key: "output",
        group: "tokens",
        icon: <IconArrowUpRight {...iconProps} />,
        name: "Output tokens",
        reading: count(metrics?.completionTokens ?? null),
        meaning: "What the model wrote, including any reasoning it did before answering.",
    },
    {
        key: "cost",
        group: "cost",
        icon: <IconCoin {...iconProps} />,
        name: metrics?.costEstimated === true ? "Cost (estimated)" : "Cost",
        reading:
            metrics === null
                ? NOT_YET
                : {
                      value: `$${metrics.costUsd.toFixed(4)}`,
                      ...(metrics.costEstimated ? { unit: "est." } : {}),
                  },
        meaning: costMeaning(metrics),
    },
    ...(metrics !== null && metrics.chargedUnits > 1
        ? [
              {
                  key: "units",
                  group: "cost" as const,
                  icon: <IconStack2 {...iconProps} />,
                  name: "Allowance used",
                  reading: { value: `×${metrics.chargedUnits}` },
                  meaning: `This answer cost more than one answer's worth of its tier, so it counted as ${metrics.chargedUnits} answers from your plan.`,
                  emphasis: true,
              },
          ]
        : []),
];

const MetricChip = ({
    metric,
    focusable,
    chipRef,
    onKeyDown,
    onFocus,
}: {
    readonly metric: Metric;
    readonly focusable: boolean;
    readonly chipRef: (node: HTMLButtonElement | null) => void;
    readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
    readonly onFocus: () => void;
}) => {
    const [open, setOpen] = useState(false);
    const openAtPress = useRef<boolean | null>(null);

    return (
        <Tooltip
            side="top"
            label={metric.name}
            description={metric.meaning}
            open={open}
            onOpenChange={setOpen}
            className="metric-tip"
            content={
                <>
                    <span className="metric-tip-head">
                        <span>{metric.name}</span>
                        <span className="numeric">
                            {metric.reading.value}
                            {metric.reading.unit !== undefined &&
                                ` ${metric.reading.unit}`}
                        </span>
                    </span>
                    <span className="metric-tip-body">{metric.meaning}</span>
                </>
            }
        >
            <button
                ref={chipRef}
                type="button"
                tabIndex={focusable ? 0 : -1}
                aria-label={`${metric.name}: ${spoken(metric.reading)}`}
                onPointerDown={() => {
                    openAtPress.current = open;
                }}
                onClick={() => {
                    const wasOpen = openAtPress.current ?? open;
                    openAtPress.current = null;
                    setOpen(!wasOpen);
                }}
                onKeyDown={onKeyDown}
                onFocus={onFocus}
                className="metric transition-state"
                data-emphasis={metric.emphasis === true || undefined}
            >
                {metric.icon}
                <span className="metric-value numeric">{metric.reading.value}</span>
                {metric.reading.unit !== undefined && (
                    <span className="metric-unit">{metric.reading.unit}</span>
                )}
            </button>
        </Tooltip>
    );
};

export const ResponseMetrics = ({
    metrics,
}: {
    readonly metrics: ModelResponseMetrics | null;
}) => {
    const list = metricsFor(metrics);
    const [active, setActive] = useState(0);
    const chips = useRef<Array<HTMLButtonElement | null>>([]);
    const focused = Math.min(active, list.length - 1);

    const move = (to: number) => {
        const next = (to + list.length) % list.length;
        setActive(next);
        chips.current[next]?.focus();
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
        const target =
            event.key === "ArrowRight" || event.key === "ArrowDown"
                ? index + 1
                : event.key === "ArrowLeft" || event.key === "ArrowUp"
                  ? index - 1
                  : event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? list.length - 1
                      : null;

        if (target === null) return;
        event.preventDefault();
        move(target);
    };

    const groups = (["time", "tokens", "cost"] as const).map((group) => ({
        group,
        items: list.flatMap((metric, index) =>
            metric.group === group ? [{ metric, index }] : [],
        ),
    }));

    return (
        <TooltipProvider delayDuration={250} skipDelayDuration={400}>
            <div
                role="group"
                aria-label="Measured numbers for this answer. Use arrow keys to move between them."
                className="metrics-row"
            >
                {groups.map(({ group, items }) => (
                    <span key={group} className="metric-group" data-group={group}>
                        {items.map(({ metric, index }) => (
                            <MetricChip
                                key={metric.key}
                                metric={metric}
                                focusable={index === focused}
                                chipRef={(node) => {
                                    chips.current[index] = node;
                                }}
                                onKeyDown={(event) => handleKeyDown(event, index)}
                                onFocus={() => setActive(index)}
                            />
                        ))}
                    </span>
                ))}
            </div>
        </TooltipProvider>
    );
};
