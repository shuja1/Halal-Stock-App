import { GoogleGenAI, Type } from "@google/genai";
import { AIAnalysis, ShariahCriteria, NewsItem } from "../types";

const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

const DEFAULT_CRITERIA: ShariahCriteria = {
  debtThreshold: 33,
  interestIncomeThreshold: 5,
  liquidAssetsThreshold: 33,
  marketCapType: 'market'
};

export async function analyzeStock(
  symbol: string, 
  name: string, 
  criteria: ShariahCriteria = DEFAULT_CRITERIA
): Promise<AIAnalysis> {
  const model = "gemini-3-flash-preview";
  
  const prompt = `Analyze the Indian stock "${name}" (${symbol}) for Shariah compliance, fundamental health, technical outlook, and recent news/events.
  Provide the response in JSON format with the following structure:
  {
    "summary": "General overview of the company",
    "sector": "Primary industry sector (e.g., IT, Banking, FMCG, Energy, etc.)",
    "shariahCompliance": {
      "status": "Halal" | "Non-Halal" | "Doubtful",
      "reasons": ["Reason 1", "Reason 2"],
      "complianceScore": 0-10 (number)
    },
    "fundamentals": {
      "peRatio": "Value",
      "pbRatio": "Value",
      "roe": "Value",
      "debtToEquity": "Value",
      "dividendYield": "Value",
      "marketCap": "Value",
      "analysis": "Detailed fundamental analysis like Finology"
    },
    "technicals": {
      "rsi": "Value",
      "macd": "Value and interpretation",
      "bollingerBands": "Value and interpretation",
      "stochastic": "Value and interpretation",
      "movingAverages": "Status",
      "supportResistance": "Levels",
      "trend": "Bullish/Bearish/Neutral",
      "analysis": "Detailed technical analysis and chart patterns"
    },
    "investmentOutlook": {
      "shortTerm": "Outlook for daily/weekly",
      "mediumTerm": "Outlook for monthly/quarterly",
      "longTerm": "Outlook for 1-5 years"
    },
    "news": [
      {
        "title": "Recent news headline",
        "summary": "Brief summary of the news",
        "sentiment": "positive" | "negative" | "neutral",
        "date": "Approximate date",
        "source": "Source name"
      }
    ]
  }
  
  CRITICAL: Evaluate Shariah compliance using the following CUSTOM criteria provided by the user:
  1. Total Debt / ${criteria.marketCapType === 'market' ? 'Market Capitalization' : 'Total Assets'} must be less than ${criteria.debtThreshold}%.
  2. Interest Income / Total Revenue must be less than ${criteria.interestIncomeThreshold}%.
  3. Liquid Assets / ${criteria.marketCapType === 'market' ? 'Market Capitalization' : 'Total Assets'} must be less than ${criteria.liquidAssetsThreshold}%.
  4. Business activity must not involve interest-based finance, alcohol, gambling, tobacco, or non-halal food.
  
  Use your knowledge of the Indian market, recent financial reports, and technical trends.`;

  try {
    const response = await genAI.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        responseMimeType: "application/json",
      }
    });

    const text = response.text;
    if (!text) throw new Error("No response from Gemini");
    return JSON.parse(text) as AIAnalysis;
  } catch (error) {
    console.error("Error analyzing stock:", error);
    throw error;
  }
}

export async function getHalalRecommendations(horizon: string): Promise<any[]> {
  const model = "gemini-3-flash-preview";
  const prompt = `List 5 top Shariah-compliant (Halal) stocks in the Indian market (NSE/BSE) for ${horizon} investment.
  Provide the response as a JSON array of objects:
  [{ "symbol": "SYMBOL", "name": "Company Name", "sector": "Sector", "reason": "Why it's good for this horizon" }]`;

  try {
    const response = await genAI.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        responseMimeType: "application/json",
      }
    });

    const text = response.text;
    if (!text) return [];
    return JSON.parse(text);
  } catch (error) {
    console.error("Error getting recommendations:", error);
    return [];
  }
}

export async function getMarketNews(): Promise<NewsItem[]> {
  const model = "gemini-3-flash-preview";
  const prompt = "Get the latest 10 financial news headlines and summaries relevant to the Indian stock market (NSE/BSE) for today. Include sentiment analysis for each. Focus on market trends, regulatory updates, and major corporate actions.";
  
  try {
    const response = await genAI.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        tools: [{ googleSearch: {} }],
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
              sentiment: { type: Type.STRING },
              date: { type: Type.STRING },
              source: { type: Type.STRING }
            },
            required: ["title", "summary", "sentiment", "date", "source"]
          }
        }
      }
    });

    const text = response.text;
    if (!text) return [];
    return JSON.parse(text);
  } catch (error) {
    console.error("Error getting market news:", error);
    return [];
  }
}

export async function getPersonalizedRecommendations(
  portfolio: any[],
  watchlist: any[],
  horizon: string
): Promise<any[]> {
  const model = "gemini-3-flash-preview";
  
  const portfolioSummary = portfolio.map(p => `${p.name} (${p.symbol}) in ${p.sector}`).join(", ");
  const watchlistSummary = watchlist.map(w => `${w.name} (${w.symbol})`).join(", ");
  
  const prompt = `Based on the user's current portfolio of Indian stocks: [${portfolioSummary}] and their watchlist: [${watchlistSummary}], 
  provide 5 personalized Shariah-compliant (Halal) stock recommendations for a ${horizon} investment horizon.
  The recommendations should:
  1. Complement their existing portfolio (consider diversification).
  2. Include stocks from their watchlist if they are currently good buys.
  3. Suggest new stocks that fit their apparent investment style.
  
  Provide the response as a JSON array of objects:
  [{ "symbol": "SYMBOL", "name": "Company Name", "sector": "Sector", "reason": "Personalized reason why it fits their portfolio/watchlist" }]`;

  try {
    const response = await genAI.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        responseMimeType: "application/json",
      }
    });

    const text = response.text;
    if (!text) return [];
    return JSON.parse(text);
  } catch (error) {
    console.error("Error getting personalized recommendations:", error);
    return [];
  }
}
