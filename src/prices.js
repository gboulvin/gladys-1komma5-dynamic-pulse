// -----------------------------------------------------------------------------
// Pure functions on the price forecast: no I/O, so they are tested with plain
// data. Prices are EUR/kWh, every instant is UTC.
// -----------------------------------------------------------------------------

const MINUTE = 60_000;

/**
 * Turn the `timeseries` of the market-prices endpoint into sorted slots.
 * `price` is the all-in price the customer pays (grid costs and VAT included)
 * when the API provides it, the bare spot price otherwise.
 * @returns {{ start: Date, price: number, spot: number }[]}
 */
export function parseSlots(timeseries) {
  const slots = [];
  for (const [instant, row] of Object.entries(timeseries ?? {})) {
    const start = new Date(instant);
    const spot = Number(row?.marketPrice);
    const allIn = Number(row?.marketPriceWithGridCostAndVat);
    if (Number.isNaN(start.getTime()) || !Number.isFinite(spot)) continue;
    slots.push({ start, spot, price: Number.isFinite(allIn) ? allIn : spot });
  }
  return slots.sort((a, b) => a.start - b.start);
}

/** Slot length in minutes (15 or 60 depending on the market), from the gaps. */
export function slotMinutes(slots) {
  if (slots.length < 2) return 60;
  const gaps = slots.slice(1).map((slot, i) => (slot.start - slots[i].start) / MINUTE);
  return Math.min(...gaps.filter((gap) => gap > 0)) || 60;
}

export function currentSlot(slots, now) {
  const length = slotMinutes(slots) * MINUTE;
  return slots.find((slot) => slot.start <= now && now < slot.start.getTime() + length) ?? null;
}

/**
 * Cheapest run of `minutes` consecutive slots that ends no later than
 * `within` hours from now and has not ended yet.
 * @returns {{ start: Date, end: Date, average: number } | null}
 */
export function cheapestWindow(slots, now, minutes, withinHours = 24) {
  const length = slotMinutes(slots);
  const count = Math.max(1, Math.ceil(minutes / length));
  const limit = now.getTime() + withinHours * 60 * MINUTE;
  const usable = slots.filter(
    (slot) => slot.start.getTime() + length * MINUTE > now.getTime() && slot.start < limit,
  );
  let best = null;
  for (let i = 0; i + count <= usable.length; i += 1) {
    const run = usable.slice(i, i + count);
    // A hole in the forecast would make a fake "consecutive" window.
    const contiguous = run.every(
      (slot, j) => j === 0 || slot.start - run[j - 1].start === length * MINUTE,
    );
    if (!contiguous) continue;
    const average = run.reduce((sum, slot) => sum + slot.price, 0) / count;
    if (best === null || average < best.average) {
      best = {
        start: run[0].start,
        end: new Date(run[count - 1].start.getTime() + length * MINUTE),
        average,
      };
    }
  }
  return best;
}

/**
 * What the integration publishes from a forecast.
 * "Average" is the mean of the known slots of the next 24 hours: the same
 * reading whatever the time zone of the container.
 */
export function analyze(slots, now, windowMinutes) {
  const current = currentSlot(slots, now);
  if (!current) return null;
  const upcoming = slots.filter(
    (slot) => slot.start >= current.start && slot.start < now.getTime() + 24 * 60 * MINUTE,
  );
  const average = upcoming.reduce((sum, slot) => sum + slot.price, 0) / upcoming.length;
  const cheapest = cheapestWindow(slots, now, windowMinutes);
  return {
    price: current.price,
    spot: current.spot,
    average,
    belowAverage: current.price < average,
    negative: current.spot < 0 || current.price < 0,
    cheapest,
    cheapestNow: cheapest !== null && cheapest.start <= now && now < cheapest.end,
  };
}
