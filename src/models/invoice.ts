import { Schema, model, Document, Types } from 'mongoose';

export type InvoiceStatus = 'pending' | 'paid' | 'failed';

export interface IInvoice extends Document {
  invoiceId: string;
  merchantId: string;
  amount: Types.Decimal128;
  currency: string;
  fee: Types.Decimal128;
  amountToReceive: Types.Decimal128;
  status: InvoiceStatus;
  createdAt: Date;
  updatedAt: Date;
}

const InvoiceSchema = new Schema<IInvoice>(
  {
    invoiceId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    merchantId: {
      type: String,
      required: true,
      index: true,
    },
    amount: {
      type: Schema.Types.Decimal128,
      required: true,
    },
    currency: {
      type: String,
      required: true,
    },
    fee: {
      type: Schema.Types.Decimal128,
      required: true,
    },
    amountToReceive: {
      type: Schema.Types.Decimal128,
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'paid', 'failed'],
      default: 'pending',
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        const obj = ret as any;
        if (obj.amount) obj.amount = obj.amount.toString();
        if (obj.fee) obj.fee = obj.fee.toString();
        if (obj.amountToReceive) obj.amountToReceive = obj.amountToReceive.toString();
        delete obj._id;
        delete obj.__v;
        return obj;
      },
    },
  }
);

export const Invoice = model<IInvoice>('Invoice', InvoiceSchema);
