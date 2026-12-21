export type InvoiceLineInput = { quantity: number; unitPrice: number };
export type InvoiceTotals = { subtotal: number; discountAmount: number; vatRate: number; taxAmount: number; totalAmount: number };

export function calculateInvoiceTotals(
  items: InvoiceLineInput[],
  requestedDiscount: number,
  config: { enabled?: boolean; vatRate?: number },
): InvoiceTotals {
  const subtotal = Number(items.reduce((sum, item) => {
    const quantity = Math.max(0, Number(item.quantity) || 0);
    const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
    return sum + quantity * unitPrice;
  }, 0).toFixed(2));
  const discountAmount = Number(Math.min(subtotal, Math.max(0, Number(requestedDiscount) || 0)).toFixed(2));
  const vatRate = config.enabled === false ? 0 : Math.max(0, Math.min(100, Number(config.vatRate ?? 7.5) || 0));
  const taxAmount = Number(((subtotal - discountAmount) * vatRate / 100).toFixed(2));
  const totalAmount = Number((subtotal - discountAmount + taxAmount).toFixed(2));
  return { subtotal, discountAmount, vatRate, taxAmount, totalAmount };
}

