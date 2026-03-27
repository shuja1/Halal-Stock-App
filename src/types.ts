export type InvestmentHorizon = 'short' | 'medium' | 'long';
export type TimeFrame = 'daily' | 'weekly' | 'monthly' | 'quarterly' | '1-5years';

export interface Stock {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  change: number;
  isHalal: boolean;
  complianceReason?: string;
  potential: {
    [key in InvestmentHorizon]: string;
  };
}

export interface ShariahCriteria {
  debtThreshold: number; // e.g., 33%
  interestIncomeThreshold: number; // e.g., 5%
  liquidAssetsThreshold: number; // e.g., 33%
  marketCapType: 'market' | 'total'; // Market Cap or Total Assets
}

export interface NewsItem {
  title: string;
  summary: string;
  sentiment: 'positive' | 'negative' | 'neutral';
  date: string;
  source: string;
}

export interface PortfolioItem {
  id: string;
  symbol: string;
  name: string;
  quantity: number;
  averagePrice: number;
  sector: string;
  isHalal: boolean;
  addedAt: any;
}

export interface PortfolioSummary {
  totalValue: number;
  totalInvestment: number;
  totalProfitLoss: number;
  profitLossPercentage: number;
  halalPercentage: number;
  sectorDiversification: { sector: string; value: number }[];
}

export interface Alert {
  id: string;
  uid: string;
  symbol: string;
  targetPrice: number;
  condition: 'above' | 'below';
  isActive: boolean;
  createdAt: any;
}

export interface AIAnalysis {
  summary: string;
  sector: string;
  shariahCompliance: {
    status: 'Halal' | 'Non-Halal' | 'Doubtful';
    reasons: string[];
    complianceScore: number; // Score out of 10
  };
  fundamentals: {
    peRatio: string;
    pbRatio: string;
    roe: string;
    debtToEquity: string;
    dividendYield: string;
    marketCap: string;
    analysis: string;
  };
  technicals: {
    rsi: string;
    macd: string;
    bollingerBands: string;
    stochastic: string;
    movingAverages: string;
    supportResistance: string;
    trend: string;
    analysis: string;
  };
  investmentOutlook: {
    shortTerm: string;
    mediumTerm: string;
    longTerm: string;
  };
  news: NewsItem[];
}
