import mongoose from 'mongoose';

const categoryAllocationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    expectedReturn: { type: String, default: null },
    weight: { type: String, default: null },
    portfolioReturn: { type: String, default: null },
    amount: { type: Number, default: null },
    description: { type: String, default: null },
  },
  { _id: false }
);

const rvFundDistributionSchema = new mongoose.Schema(
  {
    percentage: { type: String, required: true },
    name: { type: String, required: true },
    isin: { type: String, default: null },
    link: { type: String, default: null },
    volatility12M: { type: String, default: null },
    return12M: { type: String, default: null },
    calculatedAmount: { type: Number, default: null },
  },
  { _id: false }
);

/** Lo que define una cartera. En la raíz está la que se está editando; en savedPortfolios, el resto */
const portfolioFields = {
  name: { type: String, required: true, default: 'Principal' },
  allocation: {
    totalAmountCalculated: { type: Number, default: 120000 },
    totalReturn: { type: String, default: '5.73%' },
    categories: [categoryAllocationSchema],
  },
  rvDistribution: [rvFundDistributionSchema],
  /** ISINs de fondos “extra” (no principales de Cartera1) que el usuario ha añadido por categoría */
  extraFundIsinsByCategory: {
    type: Object,
    default: () => ({}),
  },
  /** ISINs que el usuario ha quitado de la vista por categoría (incluye principales) */
  excludedFundIsinsByCategory: {
    type: Object,
    default: () => ({}),
  },
  /** Mostrar solo fondos ESG en el Portfolio Builder */
  esgOnly: {
    type: Boolean,
    default: false,
  },
};

const portfolioBuilderConfigSchema = new mongoose.Schema(
  {
    user: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    ...portfolioFields,
    savedPortfolios: [new mongoose.Schema(portfolioFields, { _id: false })],
    /** Emparejado a mano, por id de inversión: 'none', 'cat:<categoría>' o 'fund:<ISIN>' */
    investmentLinks: {
      type: Object,
      default: () => ({}),
    },
  },
  { timestamps: true }
);

const PortfolioBuilderConfig = mongoose.model(
  'PortfolioBuilderConfig',
  portfolioBuilderConfigSchema
);

export default PortfolioBuilderConfig;
