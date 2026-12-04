import { COASTAL_BUILDINGS } from './CoastalDistrictLayout';

export const PROPERTIES = COASTAL_BUILDINGS.map((building, i) => ({
  ...building,
  price: [1400, 2800, 650, 0][i],
  rent: [105, 190, 65, 35][i],
  terraceCost: [350, 650, 200, 0][i],
  studioCost: [700, 1200, 450, 300][i],
  entrance: { x: building.x + building.depth / 2 + 2, z: building.z },
}));
export type PropertyListing = typeof PROPERTIES[number];
export type Deed = { level: number; since: number; accrued: number };
export type Portfolio = Record<string, Deed>;
export type EstateAction = 'buy' | 'build' | 'collect';
export const ACCOUNT_KEY = 'vice-city-stories.cash.v1';

export function loadAccount(): { cash: number; deeds: Portfolio } {
  const deeds: Portfolio = {};
  try {
    const data = JSON.parse(window.localStorage.getItem(ACCOUNT_KEY) ?? '0');
    const cash = typeof data === 'number' ? data : data?.cash;
    for (const listing of PROPERTIES) {
      const record = data?.deeds?.[listing.id];
      if (record && [0, 1, 2].includes(record.level) && Number.isSafeInteger(record.since)
        && record.since >= 0 && Number.isSafeInteger(record.accrued) && record.accrued >= 0) {
        deeds[listing.id] = record;
      }
    }
    return { cash: Number.isSafeInteger(cash) && cash >= 0 ? cash : 0, deeds };
  } catch { return { cash: 0, deeds }; }
}

export function rentDue(listing: PropertyListing, deed: Deed, now: number) {
  const minutes = Math.floor(Math.max(0, now - deed.since) / 60000);
  return deed.accrued + minutes * listing.rent * (1 + deed.level);
}

export function propertyDeal(listing: PropertyListing, deed: Deed | undefined, action: EstateAction, cash: number, now: number) {
  if (action === 'buy') {
    if (deed || cash < listing.price) return null;
    return { cash: cash - listing.price, deed: { level: 0, since: now, accrued: 0 } };
  }
  if (!deed) return null;
  const due = rentDue(listing, deed, now);
  const minutes = Math.floor(Math.max(0, now - deed.since) / 60000);
  const since = deed.since + minutes * 60000;
  if (action === 'collect') {
    return due > 0 ? { cash: cash + due, deed: { ...deed, since, accrued: 0 } } : null;
  }
  const cost = deed.level === 0 ? listing.terraceCost : listing.studioCost;
  if (deed.level >= 2 || cash < cost) return null;
  return { cash: cash - cost, deed: { level: deed.level + 1, since: now, accrued: due } };
}
