import type { ReactNode } from "react";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export const Tooltip = ({
    label,
    content,
    description,
    side = "right",
    open,
    onOpenChange,
    className,
    children,
}: {
    readonly label: string;
    readonly content?: ReactNode;
    readonly description?: string;
    readonly side?: "top" | "right" | "bottom" | "left";
    readonly open?: boolean;
    readonly onOpenChange?: (open: boolean) => void;
    readonly className?: string;
    readonly children: ReactNode;
}) => (
    <TooltipPrimitive.Root delayDuration={250} open={open} onOpenChange={onOpenChange}>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
            <TooltipPrimitive.Content
                side={side}
                sideOffset={8}
                collisionPadding={8}
                aria-label={content === undefined ? undefined : (description ?? label)}
                className={cn("ui-tooltip", className)}
            >
                {content ?? label}
            </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
);

export const TooltipProvider = TooltipPrimitive.Provider;
