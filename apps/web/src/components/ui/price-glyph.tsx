import type { ModelTier } from "@/infrastructure/model-catalog";

const STEPS: Readonly<Record<ModelTier, number>> = {
    FREE: 0,
    STANDARD: 1,
    ADVANCED: 2,
    FRONTIER: 3,
};

const LABEL: Readonly<Record<ModelTier, string>> = {
    FREE: "Free",
    STANDARD: "Standard tier",
    ADVANCED: "Advanced tier",
    FRONTIER: "Frontier tier",
};

export const PriceGlyph = ({ tier }: { readonly tier: ModelTier }) => {
    const steps = STEPS[tier];

    return (
        <span className="price-glyph" data-tier={tier}>
            <span className="sr-only">{LABEL[tier]}</span>
            {steps === 0 ? (
                <span aria-hidden>Free</span>
            ) : (
                <span aria-hidden>
                    <span>{"$".repeat(steps)}</span>
                    <span className="price-glyph-rest">{"$".repeat(3 - steps)}</span>
                </span>
            )}
        </span>
    );
};
