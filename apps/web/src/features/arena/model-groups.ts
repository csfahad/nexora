import type { CatalogModel } from "@/infrastructure/model-catalog";

export const FAVORITES_GROUP = "favorites";

export type ProviderGroup = Readonly<{
    key: string;
    label: string;
    lead: CatalogModel;
    models: readonly CatalogModel[];
}>;

const providerKey = (model: CatalogModel): string => model.provider.trim().toLowerCase();

export const matchesModel = (model: CatalogModel, query: string): boolean => {
    const needle = query.trim().toLocaleLowerCase();

    if (needle.length === 0) return true;

    return (
        model.name.toLocaleLowerCase().includes(needle) ||
        model.provider.toLocaleLowerCase().includes(needle) ||
        model.id.toLocaleLowerCase().includes(needle)
    );
};

const byName = (a: CatalogModel, b: CatalogModel): number =>
    a.name.localeCompare(b.name, undefined, { numeric: true });

export const groupByProvider = (
    models: readonly CatalogModel[],
): readonly ProviderGroup[] => {
    const grouped = models.reduce<ReadonlyMap<string, readonly CatalogModel[]>>(
        (groups, model) => {
            const key = providerKey(model);
            return new Map([...groups, [key, [...(groups.get(key) ?? []), model]]]);
        },
        new Map(),
    );

    return [...grouped.entries()]
        .flatMap(([key, members]): readonly ProviderGroup[] => {
            const sorted = [...members].sort(byName);
            const lead = sorted.at(0);
            return lead === undefined
                ? []
                : [{ key, label: lead.provider, lead, models: sorted }];
        })
        .sort(
            (a, b) => b.models.length - a.models.length || a.label.localeCompare(b.label),
        );
};

export const groupKeyOf = (model: CatalogModel): string => providerKey(model);
