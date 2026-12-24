// The only place where money is calculated. Inputs come from the database, never the browser.
/** The largest order accepted, 1 crore rupees. It keeps every saved amount inside PostgreSQL's integer range. */
export const MAX_ORDER_PAISE = 1_000_000_000;

export type Line = { unitPricePaise: number; quantity: number };

export function priceOrder(lines: Line[], discountPercent = 0) {
  const subtotal = lines.reduce((sum, line) => sum + line.unitPricePaise * line.quantity, 0);
  const discount = Math.floor((subtotal * discountPercent) / 100);
  return { subtotal, discount, total: subtotal - discount };
}
