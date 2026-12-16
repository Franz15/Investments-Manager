import mongoose from 'mongoose';

const transactionSchema = new mongoose.Schema(
  {
    user: {
      type: String,
      required: true,
      index: true,
    },
    account: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Account',
      index: true,
    },
    subAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SubAccount',
      index: true,
    },
    type: {
      type: String,
      required: true,
      enum: ['income', 'expense', 'transfer'],
    },
    category: {
      type: String,
      required: true,
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    currency: {
      type: String,
      required: true,
      default: 'EUR',
    },
    description: {
      type: String,
      trim: true,
    },
    date: {
      type: Date,
      required: true,
      default: Date.now,
    },
    tags: [
      {
        type: String,
        trim: true,
      },
    ],
    business: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Business',
      default: null, // null = personal
    },
    debt: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Debt',
      default: null,
    },
    imageUrl: {
      type: String,
      default: null,
    },
    // Identificador externo para transacciones sincronizadas del banco (dedupe)
    externalId: {
      type: String,
      default: null,
    },
    source: {
      type: String,
      enum: ['manual', 'import', 'bank'],
      default: 'manual',
    },
    // FEAT-39: movimiento dividido en partes por categoría. Vacío = sin dividir.
    // Las partes suman `amount`; el balance y el externalId no cambian.
    splits: {
      type: [
        {
          _id: false,
          category: { type: String, required: true, trim: true },
          amount: { type: Number, required: true },
          tags: [{ type: String, trim: true }],
        },
      ],
      default: [],
    },
    // FEAT-40: ticket copiado a mano. Cada línea con su categoría; las partes
    // (splits) se calculan agrupando las líneas por categoría.
    receipt: {
      text: { type: String, default: '' },
      items: {
        type: [
          {
            _id: false,
            description: { type: String, required: true, trim: true },
            amount: { type: Number, required: true },
            category: { type: String, required: true, trim: true },
          },
        ],
        default: [],
      },
    },
  },
  {
    timestamps: true,
  }
);

// Validación: debe tener account o subAccount
transactionSchema.pre('validate', function (next) {
  if (!this.account && !this.subAccount) {
    return next(new Error('Debe especificar una cuenta o subcuenta'));
  }
  next();
});

// Índice compuesto para búsquedas por negocio
transactionSchema.index({ user: 1, business: 1 });

// Dedupe de transacciones bancarias: único solo cuando externalId existe
transactionSchema.index(
  { user: 1, externalId: 1 },
  { unique: true, partialFilterExpression: { externalId: { $type: 'string' } } }
);

export default mongoose.model('Transaction', transactionSchema);
