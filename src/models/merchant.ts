import { Schema, model, Document } from 'mongoose';

export interface IMerchant extends Document {
  merchantId: string;
  feePercent: number;
  secretKey: string;
  createdAt: Date;
  updatedAt: Date;
}

const MerchantSchema = new Schema<IMerchant>(
  {
    merchantId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    feePercent: {
      type: Number,
      required: true,
      min: 0,
      max: 1,
    },
    secretKey: {
      type: String,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

export const Merchant = model<IMerchant>('Merchant', MerchantSchema);
