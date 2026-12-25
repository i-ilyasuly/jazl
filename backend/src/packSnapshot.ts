// 5-кезең (#32.2): сатып алынған пакеттің ережелері мен шарттарының snapshot көшірмесі.
export interface OfferSnapshot {
  planOnly: boolean;
  preorder: boolean;
  branches: string[] | null;
  carry: boolean;
  extend: boolean;
  validDays: number;
  unitName: string;
  regularUnitPrice: number;
  choices?: unknown;
  portion?: unknown;
  prepMin?: unknown;
}

export function snapshotOffer(o: {
  rules?: unknown;
  details?: unknown;
  validDays: number;
  unitName: string;
  regularUnitPrice: number;
}): OfferSnapshot {
  const r = (o.rules ?? {}) as { planOnly?: boolean; preorder?: boolean; branches?: unknown; carry?: boolean; extend?: boolean };
  const d = (o.details ?? {}) as { choices?: unknown; portion?: unknown; prepMin?: unknown };
  const br = Array.isArray(r.branches) && r.branches.length > 0 ? r.branches.filter((x): x is string => typeof x === "string") : null;
  return {
    planOnly: Boolean(r.planOnly),
    preorder: r.preorder !== false,
    branches: br && br.length > 0 ? br : null,
    carry: r.carry !== false,
    extend: r.extend !== false,
    validDays: o.validDays,
    unitName: o.unitName,
    regularUnitPrice: o.regularUnitPrice,
    ...(d.choices !== undefined ? { choices: d.choices } : {}),
    ...(d.portion !== undefined ? { portion: d.portion } : {}),
    ...(d.prepMin !== undefined ? { prepMin: d.prepMin } : {}),
  };
}
