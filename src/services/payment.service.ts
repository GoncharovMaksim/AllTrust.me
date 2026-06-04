import crypto from 'crypto';
import Decimal from 'decimal.js';
import { Invoice, IInvoice, InvoiceStatus } from '../models/invoice.js';
import { Merchant } from '../models/merchant.js';

export interface ProcessWebhookResult {
  invoice: IInvoice;
  processed: boolean;
}

export class PaymentService {
  private static getDecimalPlaces(currency: string): number {
    const cur = currency.toUpperCase();
    if (['JPY', 'KRW', 'VND', 'CLP'].includes(cur)) return 0;
    if (['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND'].includes(cur)) return 3;
    return 2;
  }

  public static async createInvoice(
    merchantId: string,
    amount: string | number,
    currency: string
  ): Promise<IInvoice> {
    const merchant = await Merchant.findOne({ merchantId });
    if (!merchant) {
      const err = new Error('Merchant not found');
      (err as any).statusCode = 404;
      throw err;
    }

    const amtStr = typeof amount === 'number' ? amount.toString() : amount;
    let amt: Decimal;
    try {
      amt = new Decimal(amtStr);
    } catch {
      const err = new Error('Invalid amount format');
      (err as any).statusCode = 400;
      throw err;
    }

    if (amt.lessThanOrEqualTo(0)) {
      const err = new Error('Amount must be greater than zero');
      (err as any).statusCode = 400;
      throw err;
    }

    const dp = this.getDecimalPlaces(currency);
    const feePercent = new Decimal(merchant.feePercent);
    const fee = amt.times(feePercent).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
    const amountToReceive = amt.minus(fee);

    const invoiceId = crypto.randomUUID();

    const invoice = new Invoice({
      invoiceId,
      merchantId,
      amount: amt.toFixed(dp),
      currency: currency.toUpperCase(),
      fee: fee.toFixed(dp),
      amountToReceive: amountToReceive.toFixed(dp),
      status: 'pending',
    });

    await invoice.save();
    return invoice;
  }

  public static async processWebhook(
    invoiceId: string,
    status: 'paid' | 'failed'
  ): Promise<ProcessWebhookResult> {
    const updatedInvoice = await Invoice.findOneAndUpdate(
      { invoiceId, status: 'pending' },
      { $set: { status } },
      { new: true }
    );

    if (updatedInvoice) {
      return { invoice: updatedInvoice, processed: true };
    }

    const existingInvoice = await Invoice.findOne({ invoiceId });
    if (!existingInvoice) {
      const err = new Error('Invoice not found');
      (err as any).statusCode = 404;
      throw err;
    }

    return { invoice: existingInvoice, processed: false };
  }
}
