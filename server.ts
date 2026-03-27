import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import { createServer as createViteServer } from "vite";
import path from "path";
import YahooFinance from 'yahoo-finance2';

const yahooFinance = new (YahooFinance as any)();

async function startServer() {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"]
    }
  });

  const PORT = 3000;

  // Track symbols being watched by clients
  const symbolSubscriptions = new Map<string, Set<string>>(); // socketId -> Set<symbols>
  const activeSymbols = new Set<string>();

  io.on("connection", (socket) => {
    console.log("Client connected:", socket.id);

    socket.on("subscribe", (symbols: string[]) => {
      console.log(`Socket ${socket.id} subscribing to:`, symbols);
      const currentSubs = symbolSubscriptions.get(socket.id) || new Set();
      symbols.forEach(s => {
        const formattedSymbol = s.includes('.') ? s : `${s}.NS`; // Default to NSE for Indian stocks
        currentSubs.add(formattedSymbol);
        activeSymbols.add(formattedSymbol);
      });
      symbolSubscriptions.set(socket.id, currentSubs);
    });

    socket.on("unsubscribe", (symbols: string[]) => {
      const currentSubs = symbolSubscriptions.get(socket.id);
      if (currentSubs) {
        symbols.forEach(s => {
          const formattedSymbol = s.includes('.') ? s : `${s}.NS`;
          currentSubs.delete(formattedSymbol);
        });
      }
    });

    socket.on("disconnect", () => {
      console.log("Client disconnected:", socket.id);
      symbolSubscriptions.delete(socket.id);
      // Recalculate active symbols
      activeSymbols.clear();
      symbolSubscriptions.forEach(subs => {
        subs.forEach(s => activeSymbols.add(s));
      });
    });
  });

  // Background price polling
  setInterval(async () => {
    if (activeSymbols.size === 0) return;

    try {
      const symbolsArray = Array.from(activeSymbols);
      const results = await yahooFinance.quote(symbolsArray);
      const quotes: any[] = Array.isArray(results) ? results : [results];
      
      const priceUpdates: Record<string, any> = {};
      quotes.forEach(quote => {
        const originalSymbol = quote.symbol.replace('.NS', '').replace('.BO', '');
        priceUpdates[originalSymbol] = {
          price: quote.regularMarketPrice,
          change: quote.regularMarketChange,
          changePercent: quote.regularMarketChangePercent,
          currency: quote.currency
        };
      });

      io.emit("price_updates", priceUpdates);
    } catch (err) {
      console.error("Error fetching prices:", err);
    }
  }, 5000); // Update every 5 seconds

  app.get("/api/historical/:symbol", async (req, res) => {
    const { symbol } = req.params;
    const { range = '1m' } = req.query;
    const formattedSymbol = symbol.includes('.') ? symbol : `${symbol}.NS`;
    
    try {
      const endDate = new Date();
      const startDate = new Date();
      let interval: '1d' | '1wk' | '1mo' = '1d';

      switch (range) {
        case '1w':
          startDate.setDate(endDate.getDate() - 7);
          break;
        case '3m':
          startDate.setMonth(endDate.getMonth() - 3);
          break;
        case '1y':
          startDate.setFullYear(endDate.getFullYear() - 1);
          interval = '1wk';
          break;
        case '1m':
        default:
          startDate.setMonth(endDate.getMonth() - 1);
          break;
      }
      
      const result = await yahooFinance.historical(formattedSymbol, {
        period1: startDate,
        period2: endDate,
        interval: interval
      });
      
      res.json(result);
    } catch (err) {
      console.error(`Error fetching historical data for ${symbol}:`, err);
      res.status(500).json({ error: "Failed to fetch historical data" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
