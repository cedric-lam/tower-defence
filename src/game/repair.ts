import { REPAIR_BASE_PRICE, REPAIR_PRICE_STEP } from "./config";

/**
 * Price of the next base repair when `repairsMade` repairs have been bought so far: $20, $30, $40 and
 * so on. The price never comes back down on its own. Only taking a repair back (undo) or a reset does that.
 */
export function repairPrice(repairsMade: number): number {
  return REPAIR_BASE_PRICE + REPAIR_PRICE_STEP * repairsMade;
}
