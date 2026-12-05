import { useState } from "react";

const MAX_FAVORITES = 100;

const storageKey = (scope: string): string => `nexora:favorite-models:${scope}`;

const readFavorites = (scope: string | null): readonly string[] => {
    if (scope === null || typeof window === "undefined") return [];
    try {
        const raw = window.localStorage.getItem(storageKey(scope));
        if (raw === null) return [];
        const value: unknown = JSON.parse(raw);
        return Array.isArray(value)
            ? value
                  .filter(
                      (id: unknown): id is string =>
                          typeof id === "string" && id.trim().length > 0,
                  )
                  .slice(0, MAX_FAVORITES)
            : [];
    } catch {
        return [];
    }
};

export const useFavoriteModels = (
    scope: string | null,
): readonly [ReadonlySet<string>, (id: string) => void] => {
    const [ids, setIds] = useState<readonly string[]>(() => readFavorites(scope));

    const toggle = (id: string): void => {
        const next = ids.includes(id)
            ? ids.filter((favorite) => favorite !== id)
            : [...ids, id].slice(-MAX_FAVORITES);
        setIds(next);
        if (scope === null) return;
        try {
            window.localStorage.setItem(storageKey(scope), JSON.stringify(next));
        } catch {}
    };

    return [new Set(ids), toggle];
};
