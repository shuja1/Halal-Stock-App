import React, { useState, useEffect } from 'react';
import { 
  Search, 
  TrendingUp, 
  ShieldCheck, 
  ShieldAlert, 
  Info, 
  ChevronRight, 
  BarChart3, 
  Clock, 
  RefreshCw,
  ArrowUpRight,
  Menu,
  X,
  LogIn,
  LogOut,
  Star,
  Trash2,
  AlertCircle,
  Settings,
  Sliders,
  Wallet,
  Plus,
  PieChart as PieChartIcon,
  Newspaper,
  Bell,
  BellOff,
  Download
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { io, Socket } from 'socket.io-client';
import { Toaster, toast } from 'sonner';
import { 
  ComposedChart, 
  Bar, 
  Line,
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell,
  PieChart,
  Pie
} from 'recharts';
import { analyzeStock, getHalalRecommendations, getMarketNews, getPersonalizedRecommendations } from './services/geminiService';
import { AIAnalysis, InvestmentHorizon, ShariahCriteria, PortfolioItem, PortfolioSummary, NewsItem, Alert } from './types';
import { cn } from './lib/utils';
import { 
  auth, 
  db, 
  googleProvider, 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged, 
  collection, 
  doc, 
  setDoc, 
  query, 
  where, 
  onSnapshot, 
  addDoc, 
  deleteDoc,
  getDoc,
  updateDoc,
  serverTimestamp,
  User,
  OperationType,
  handleFirestoreError
} from './firebase';

const HORIZONS = [
  { id: 'short', label: 'Short Term', desc: 'Daily/Weekly' },
  { id: 'medium', label: 'Medium Term', desc: 'Monthly/Quarterly' },
  { id: 'long', label: 'Long Term', desc: '1-5 Years' }
];

// Error Boundary Component
class ErrorBoundary extends React.Component<{children: React.ReactNode}, {hasError: boolean, error: any}> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
          <div className="bg-white p-8 rounded-3xl shadow-xl max-w-md w-full text-center space-y-4">
            <AlertCircle className="w-16 h-16 text-rose-500 mx-auto" />
            <h2 className="text-2xl font-bold text-slate-900">Something went wrong</h2>
            <p className="text-slate-600 text-sm">
              An unexpected error occurred. Please try refreshing the page.
            </p>
            <button 
              onClick={() => window.location.reload()}
              className="w-full bg-emerald-600 text-white py-3 rounded-xl font-bold hover:bg-emerald-700 transition-all"
            >
              Refresh Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function HalalStockApp() {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedHorizon, setSelectedHorizon] = useState<InvestmentHorizon>('short');
  const [recommendations, setRecommendations] = useState<any[]>([]);
  const [watchlist, setWatchlist] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [historicalData, setHistoricalData] = useState<any[]>([]);
  const [loadingHistorical, setLoadingHistorical] = useState(false);
  const [selectedRange, setSelectedRange] = useState<string>('1m');
  const [analysisResult, setAnalysisResult] = useState<AIAnalysis | null>(null);
  const [selectedStock, setSelectedStock] = useState<{symbol: string, name: string} | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [prices, setPrices] = useState<Record<string, any>>({});
  const [socket, setSocket] = useState<Socket | null>(null);
  const [activeTab, setActiveTab] = useState<'explore' | 'portfolio' | 'news'>('explore');
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>([]);
  const [portfolioSummary, setPortfolioSummary] = useState<PortfolioSummary | null>(null);
  const [isAddingToPortfolio, setIsAddingToPortfolio] = useState(false);
  const [portfolioInput, setPortfolioInput] = useState<{quantity: string, price: string} | null>(null);
  const [marketNews, setMarketNews] = useState<NewsItem[]>([]);
  const [loadingNews, setLoadingNews] = useState(false);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [isAddingAlert, setIsAddingAlert] = useState(false);
  const [alertInput, setAlertInput] = useState<{targetPrice: string, condition: 'above' | 'below'} | null>(null);
  const triggeredAlerts = React.useRef<Set<string>>(new Set());
  const [shariahCriteria, setShariahCriteria] = useState<ShariahCriteria>({
    debtThreshold: 33,
    interestIncomeThreshold: 5,
    liquidAssetsThreshold: 33,
    marketCapType: 'market'
  });

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);
      if (currentUser) {
        // Sync user profile to Firestore
        try {
          const userDoc = await getDoc(doc(db, 'users', currentUser.uid));
          let existingData: any = {};
          if (userDoc.exists()) {
            existingData = userDoc.data();
            if (existingData.shariahCriteria) {
              setShariahCriteria(existingData.shariahCriteria);
            }
          }

          await setDoc(doc(db, 'users', currentUser.uid), {
            uid: currentUser.uid,
            email: currentUser.email,
            displayName: currentUser.displayName,
            photoURL: currentUser.photoURL,
            lastLogin: serverTimestamp(),
            createdAt: userDoc.exists() ? existingData.createdAt : serverTimestamp()
          }, { merge: true });
        } catch (err) {
          console.error("Error syncing user profile:", err);
        }
      }
    });
    return () => unsubscribe();
  }, []);

  // Alerts Listener
  useEffect(() => {
    if (!user) {
      setAlerts([]);
      return;
    }

    const q = query(collection(db, 'alerts'), where('uid', '==', user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const alertsData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Alert[];
      setAlerts(alertsData);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'alerts');
    });

    return () => unsubscribe();
  }, [user]);

  // Alert Checker
  useEffect(() => {
    alerts.forEach(alert => {
      if (!alert.isActive) return;
      
      const currentPrice = prices[alert.symbol]?.price;
      if (!currentPrice) return;

      const alertKey = `${alert.id}_${currentPrice}`;
      if (triggeredAlerts.current.has(alertKey)) return;

      let triggered = false;
      if (alert.condition === 'above' && currentPrice >= alert.targetPrice) {
        triggered = true;
      } else if (alert.condition === 'below' && currentPrice <= alert.targetPrice) {
        triggered = true;
      }

      if (triggered) {
        toast.info(`Price Alert: ${alert.symbol}`, {
          description: `${alert.symbol} has gone ${alert.condition} ₹${alert.targetPrice.toLocaleString()}. Current price: ₹${currentPrice.toLocaleString()}`,
          duration: 10000,
          action: {
            label: 'Dismiss',
            onClick: () => {}
          }
        });
        triggeredAlerts.current.add(alertKey);
        
        // Deactivate alert in Firestore to prevent repeated triggers
        updateDoc(doc(db, 'alerts', alert.id), { isActive: false })
          .catch(err => console.error("Error deactivating alert:", err));
      }
    });
  }, [prices, alerts]);

  // WebSocket Setup
  useEffect(() => {
    const newSocket = io();
    setSocket(newSocket);

    newSocket.on('price_updates', (updates) => {
      setPrices(prev => ({ ...prev, ...updates }));
    });

    return () => {
      newSocket.disconnect();
    };
  }, []);

  useEffect(() => {
    const fetchNews = async () => {
      setLoadingNews(true);
      try {
        const news = await getMarketNews();
        setMarketNews(news);
      } catch (err) {
        console.error("Error fetching market news:", err);
      } finally {
        setLoadingNews(false);
      }
    };
    fetchNews();
  }, []);

  // Subscribe to symbols
  useEffect(() => {
    if (!socket) return;

    const symbols = Array.from(new Set([
      ...recommendations.map(r => r.symbol),
      ...watchlist.map(w => w.symbol),
      ...(selectedStock ? [selectedStock.symbol] : [])
    ]));

    if (symbols.length > 0) {
      socket.emit('subscribe', symbols);
    }
  }, [socket, recommendations, watchlist, selectedStock]);

  // Watchlist Listener
  useEffect(() => {
    if (!user || !isAuthReady) {
      setWatchlist([]);
      return;
    }

    const q = query(collection(db, 'watchlists'), where('uid', '==', user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const items = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setWatchlist(items);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'watchlists');
    });

    return () => unsubscribe();
  }, [user, isAuthReady]);

  useEffect(() => {
    fetchRecommendations();
  }, [selectedHorizon, user, portfolio.length, watchlist.length]);

  const fetchRecommendations = async () => {
    setLoading(true);
    try {
      let data;
      if (user && (portfolio.length > 0 || watchlist.length > 0)) {
        data = await getPersonalizedRecommendations(portfolio, watchlist, selectedHorizon);
      } else {
        data = await getHalalRecommendations(selectedHorizon);
      }
      setRecommendations(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error("Login failed:", err);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error("Logout failed:", err);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery) return;
    
    setAnalyzing(true);
    setAnalysisResult(null);
    setHistoricalData([]);
    const symbol = searchQuery.toUpperCase();
    setSelectedStock({ symbol, name: searchQuery });
    
    try {
      const [result] = await Promise.all([
        analyzeStock(symbol, searchQuery, shariahCriteria),
        fetchHistorical(symbol)
      ]);
      setAnalysisResult(result);
    } catch (err) {
      console.error(err);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleStockClick = async (stock: any) => {
    setAnalyzing(true);
    setAnalysisResult(null);
    setHistoricalData([]);
    setSelectedStock({ symbol: stock.symbol, name: stock.name });
    try {
      const [result] = await Promise.all([
        analyzeStock(stock.symbol, stock.name, shariahCriteria),
        fetchHistorical(stock.symbol)
      ]);
      setAnalysisResult(result);
      if (window.innerWidth < 768) {
        document.getElementById('analysis-section')?.scrollIntoView({ behavior: 'smooth' });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setAnalyzing(false);
    }
  };

  const fetchHistorical = async (symbol: string, range: string = selectedRange) => {
    setLoadingHistorical(true);
    try {
      const response = await fetch(`/api/historical/${symbol}?range=${range}`);
      if (!response.ok) throw new Error("Failed to fetch historical data");
      const data = await response.json();
      
      // Calculate SMA 20
      const smaPeriod = 20;
      const dataWithSMA = data.map((d: any, i: number) => {
        if (i < smaPeriod - 1) return { ...d, sma: null };
        const sum = data.slice(i - (smaPeriod - 1), i + 1).reduce((acc: number, curr: any) => acc + curr.close, 0);
        return { ...d, sma: sum / smaPeriod };
      });
      
      setHistoricalData(dataWithSMA);
    } catch (err) {
      console.error("Error fetching historical data:", err);
      setHistoricalData([]);
    } finally {
      setLoadingHistorical(false);
    }
  };

  useEffect(() => {
    if (selectedStock) {
      fetchHistorical(selectedStock.symbol, selectedRange);
    }
  }, [selectedRange]);

  const saveSettings = async (newCriteria: ShariahCriteria) => {
    setShariahCriteria(newCriteria);
    if (user) {
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          shariahCriteria: newCriteria
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, 'users');
      }
    }
    setIsSettingsOpen(false);
  };

  const addToWatchlist = async () => {
    if (!user || !selectedStock) return;
    try {
      await addDoc(collection(db, 'watchlists'), {
        uid: user.uid,
        symbol: selectedStock.symbol,
        name: selectedStock.name,
        addedAt: serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'watchlists');
    }
  };

  const addToPortfolio = async (quantity: number, averagePrice: number) => {
    if (!user || !selectedStock || !analysisResult) return;
    setIsAddingToPortfolio(true);
    try {
      await addDoc(collection(db, 'portfolios'), {
        uid: user.uid,
        symbol: selectedStock.symbol,
        name: selectedStock.name,
        quantity,
        averagePrice,
        sector: analysisResult.sector || 'Unknown',
        isHalal: analysisResult.shariahCompliance.status === 'Halal',
        addedAt: serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'portfolios');
    } finally {
      setIsAddingToPortfolio(false);
    }
  };

  const removeFromPortfolio = async (id: string) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'portfolios', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'portfolios');
    }
  };

  const exportToCSV = () => {
    if (portfolio.length === 0) {
      toast.error("Portfolio is empty");
      return;
    }

    const headers = ["Symbol", "Name", "Quantity", "Average Price (₹)", "Sector", "Shariah Status", "Current Price (₹)", "Current Value (₹)", "P/L (₹)", "P/L (%)"];
    const rows = portfolio.map(item => {
      const currentPrice = prices[item.symbol]?.price || item.averagePrice;
      const value = currentPrice * item.quantity;
      const investment = item.averagePrice * item.quantity;
      const pl = value - investment;
      const plPercent = investment > 0 ? (pl / investment) * 100 : 0;

      return [
        item.symbol,
        `"${item.name.replace(/"/g, '""')}"`,
        item.quantity,
        item.averagePrice.toFixed(2),
        item.sector,
        item.isHalal ? "Halal" : "Non-Halal",
        currentPrice.toFixed(2),
        value.toFixed(2),
        pl.toFixed(2),
        `${plPercent.toFixed(2)}%`
      ];
    });

    const csvContent = [
      headers.join(","),
      ...rows.map(row => row.join(","))
    ].join("\n");

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `halalstock_portfolio_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("Portfolio exported successfully");
  };

  useEffect(() => {
    if (!user) {
      setPortfolio([]);
      return;
    }

    const q = query(collection(db, 'portfolios'), where('uid', '==', user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const items = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as PortfolioItem[];
      setPortfolio(items);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'portfolios');
    });

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (portfolio.length === 0) {
      setPortfolioSummary(null);
      return;
    }

    let totalValue = 0;
    let totalInvestment = 0;
    let halalValue = 0;
    const sectorMap: Record<string, number> = {};

    portfolio.forEach(item => {
      const currentPrice = prices[item.symbol]?.price || item.averagePrice;
      const value = currentPrice * item.quantity;
      const investment = item.averagePrice * item.quantity;

      totalValue += value;
      totalInvestment += investment;
      if (item.isHalal) halalValue += value;

      sectorMap[item.sector] = (sectorMap[item.sector] || 0) + value;
    });

    const totalProfitLoss = totalValue - totalInvestment;
    const profitLossPercentage = totalInvestment > 0 ? (totalProfitLoss / totalInvestment) * 100 : 0;
    const halalPercentage = totalValue > 0 ? (halalValue / totalValue) * 100 : 0;

    const sectorDiversification = Object.entries(sectorMap).map(([sector, value]) => ({
      sector,
      value
    }));

    setPortfolioSummary({
      totalValue,
      totalInvestment,
      totalProfitLoss,
      profitLossPercentage,
      halalPercentage,
      sectorDiversification
    });
  }, [portfolio, prices]);

  const removeFromWatchlist = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'watchlists', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'watchlists');
    }
  };

  const createAlert = async (symbol: string, targetPrice: number, condition: 'above' | 'below') => {
    if (!user) return;
    try {
      await addDoc(collection(db, 'alerts'), {
        uid: user.uid,
        symbol,
        targetPrice,
        condition,
        isActive: true,
        createdAt: serverTimestamp()
      });
      setIsAddingAlert(false);
      setAlertInput(null);
      toast.success(`Alert set for ${symbol} at ₹${targetPrice.toLocaleString()}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'alerts');
    }
  };

  const deleteAlert = async (alertId: string) => {
    try {
      await deleteDoc(doc(db, 'alerts', alertId));
      toast.success("Alert removed");
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'alerts');
    }
  };

  const toggleAlert = async (alertId: string, currentStatus: boolean) => {
    try {
      await updateDoc(doc(db, 'alerts', alertId), { isActive: !currentStatus });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'alerts');
    }
  };

  const isInWatchlist = selectedStock && watchlist.some(item => item.symbol === selectedStock.symbol);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1E293B] font-sans">
      <Toaster position="top-right" richColors />
      {/* Navigation */}
      <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <div className="flex items-center gap-2">
              <div className="bg-emerald-600 p-2 rounded-lg">
                <ShieldCheck className="text-white w-6 h-6" />
              </div>
              <span className="text-xl font-bold tracking-tight text-emerald-900">HalalStock AI</span>
            </div>
            
            <div className="hidden md:flex items-center space-x-6">
              <a href="#" className="text-sm font-medium text-emerald-700">Dashboard</a>
              <button 
                onClick={() => setIsSettingsOpen(true)}
                className="text-sm font-medium text-slate-500 hover:text-emerald-600 transition-colors flex items-center gap-1.5"
              >
                <Settings className="w-4 h-4" />
                Settings
              </button>
              
              {user ? (
                <div className="flex items-center gap-4 border-l border-slate-200 pl-6">
                  <div className="flex items-center gap-2">
                    <img src={user.photoURL || ''} alt="" className="w-8 h-8 rounded-full border border-emerald-100" />
                    <span className="text-sm font-semibold text-slate-700">{user.displayName?.split(' ')[0]}</span>
                  </div>
                  <button 
                    onClick={handleLogout}
                    className="p-2 text-slate-400 hover:text-rose-500 transition-colors"
                  >
                    <LogOut className="w-5 h-5" />
                  </button>
                </div>
              ) : (
                <button 
                  onClick={handleLogin}
                  className="flex items-center gap-2 bg-emerald-600 text-white px-5 py-2 rounded-full text-sm font-bold hover:bg-emerald-700 transition-all shadow-sm"
                >
                  <LogIn className="w-4 h-4" />
                  Login
                </button>
              )}
            </div>

            <div className="md:hidden">
              <button onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)} className="p-2">
                {isMobileMenuOpen ? <X /> : <Menu />}
              </button>
            </div>
          </div>
        </div>
        
        {/* Mobile Menu */}
        <AnimatePresence>
          {isMobileMenuOpen && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="md:hidden bg-white border-b border-slate-200 overflow-hidden"
            >
              <div className="px-4 pt-2 pb-6 space-y-2">
                <a href="#" className="block px-3 py-2 rounded-md text-base font-medium text-emerald-700 bg-emerald-50">Dashboard</a>
                <a href="#" className="block px-3 py-2 rounded-md text-base font-medium text-slate-600">Screener</a>
                {user ? (
                  <button onClick={handleLogout} className="w-full text-left px-3 py-2 text-base font-medium text-rose-600">Logout</button>
                ) : (
                  <button onClick={handleLogin} className="w-full text-left px-3 py-2 text-base font-medium text-emerald-600">Login</button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Tab Switcher */}
        <div className="flex items-center gap-4 mb-8">
          <button 
            onClick={() => setActiveTab('explore')}
            className={cn(
              "px-6 py-2.5 rounded-2xl text-sm font-bold transition-all flex items-center gap-2",
              activeTab === 'explore' 
                ? "bg-emerald-600 text-white shadow-lg shadow-emerald-200" 
                : "bg-white text-slate-500 hover:bg-slate-50 border border-slate-200"
            )}
          >
            <Search className="w-4 h-4" />
            Explore
          </button>
          <button 
            onClick={() => setActiveTab('portfolio')}
            className={cn(
              "px-6 py-2.5 rounded-2xl text-sm font-bold transition-all flex items-center gap-2",
              activeTab === 'portfolio' 
                ? "bg-emerald-600 text-white shadow-lg shadow-emerald-200" 
                : "bg-white text-slate-500 hover:bg-slate-50 border border-slate-200"
            )}
          >
            <Wallet className="w-4 h-4" />
            Portfolio
          </button>
          <button 
            onClick={() => setActiveTab('news')}
            className={cn(
              "px-6 py-2.5 rounded-2xl text-sm font-bold transition-all flex items-center gap-2",
              activeTab === 'news' 
                ? "bg-emerald-600 text-white shadow-lg shadow-emerald-200" 
                : "bg-white text-slate-500 hover:bg-slate-50 border border-slate-200"
            )}
          >
            <Newspaper className="w-4 h-4" />
            Market News
          </button>
        </div>

        {activeTab === 'explore' ? (
          <>
            {/* Hero / Search Section */}
        <div className="mb-12 text-center md:text-left">
          <h1 className="text-3xl md:text-5xl font-extrabold text-slate-900 mb-4 tracking-tight">
            Find <span className="text-emerald-600">Halal</span> Wealth in the Indian Market
          </h1>
          <p className="text-lg text-slate-600 mb-8 max-w-2xl">
            AI-driven Shariah screening and investment analysis for NSE & BSE stocks. 
            Invest with confidence and peace of mind.
          </p>
          
          <form onSubmit={handleSearch} className="relative max-w-2xl group">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
              <Search className="h-5 w-5 text-slate-400 group-focus-within:text-emerald-500 transition-colors" />
            </div>
            <input
              type="text"
              className="block w-full pl-12 pr-32 py-4 bg-white border border-slate-200 rounded-2xl shadow-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all text-lg"
              placeholder="Search stock (e.g. RELIANCE, TCS, INFOSYS)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <button 
              type="submit"
              className="absolute right-2 top-2 bottom-2 px-6 bg-emerald-600 text-white rounded-xl font-semibold hover:bg-emerald-700 transition-all active:scale-95"
            >
              Analyze
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left Column: Recommendations & Watchlist */}
          <div className="lg:col-span-1 space-y-6">
            {/* Top Picks */}
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                  <TrendingUp className="w-5 h-5 text-emerald-600" />
                  {user && (portfolio.length > 0 || watchlist.length > 0) ? 'Personalized Picks' : 'Top Picks'}
                </h2>
                <button 
                  onClick={fetchRecommendations}
                  className="p-2 hover:bg-slate-100 rounded-full transition-colors"
                >
                  <RefreshCw className={cn("w-4 h-4 text-slate-400", loading && "animate-spin")} />
                </button>
              </div>

              <div className="flex p-1 bg-slate-100 rounded-xl mb-6">
                {HORIZONS.map((h) => (
                  <button
                    key={h.id}
                    onClick={() => setSelectedHorizon(h.id as InvestmentHorizon)}
                    className={cn(
                      "flex-1 py-2 text-xs font-bold rounded-lg transition-all",
                      selectedHorizon === h.id 
                        ? "bg-white text-emerald-700 shadow-sm" 
                        : "text-slate-500 hover:text-slate-700"
                    )}
                  >
                    {h.label}
                  </button>
                ))}
              </div>

              <div className="space-y-3">
                {loading ? (
                  Array(3).fill(0).map((_, i) => (
                    <div key={i} className="h-16 bg-slate-50 animate-pulse rounded-2xl" />
                  ))
                ) : (
                  recommendations.map((stock, i) => (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.1 }}
                      key={stock.symbol}
                      onClick={() => handleStockClick(stock)}
                      className="group p-4 bg-slate-50 hover:bg-emerald-50 border border-transparent hover:border-emerald-100 rounded-2xl cursor-pointer transition-all"
                    >
                      <div className="flex justify-between items-center">
                        <div>
                          <span className="font-bold text-slate-900 group-hover:text-emerald-700 block">{stock.symbol}</span>
                          <span className="text-[10px] text-slate-500 block">{stock.name}</span>
                          {stock.reason && (
                            <span className="text-[9px] text-slate-400 mt-1 block leading-tight italic line-clamp-2">
                              {stock.reason}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-col items-end">
                          {prices[stock.symbol] && (
                            <>
                              <span className="text-xs font-mono font-bold text-slate-900">
                                ₹{prices[stock.symbol].price.toLocaleString()}
                              </span>
                              <span className={cn(
                                "text-[10px] font-bold",
                                prices[stock.symbol].change >= 0 ? "text-emerald-600" : "text-rose-600"
                              )}>
                                {prices[stock.symbol].change >= 0 ? '+' : ''}{prices[stock.symbol].changePercent.toFixed(2)}%
                              </span>
                            </>
                          )}
                          <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-emerald-400 mt-1" />
                        </div>
                      </div>
                    </motion.div>
                  ))
                )}
              </div>
            </div>

            {/* Real-time Watchlist */}
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
              <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2 mb-6">
                <Star className="w-5 h-5 text-amber-500 fill-amber-500" />
                My Watchlist
              </h2>
              
              {!user ? (
                <div className="text-center py-8 px-4 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  <p className="text-sm text-slate-500 mb-4">Login to save your favorite stocks and track them in real-time.</p>
                  <button 
                    onClick={handleLogin}
                    className="text-sm font-bold text-emerald-600 hover:text-emerald-700"
                  >
                    Login with Google
                  </button>
                </div>
              ) : watchlist.length === 0 ? (
                <div className="text-center py-8 px-4 bg-slate-50 rounded-2xl">
                  <p className="text-sm text-slate-400 italic">Your watchlist is empty.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {watchlist.map((item) => (
                    <div 
                      key={item.id}
                      className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl group"
                    >
                      <div 
                        className="cursor-pointer flex-1"
                        onClick={() => handleStockClick(item)}
                      >
                        <span className="font-bold text-slate-900 block">{item.symbol}</span>
                        <span className="text-[10px] text-slate-500">{item.name}</span>
                      </div>
                      <div className="flex items-center gap-4">
                        {prices[item.symbol] && (
                          <div className="text-right">
                            <div className="text-xs font-mono font-bold text-slate-900">
                              ₹{prices[item.symbol].price.toLocaleString()}
                            </div>
                            <div className={cn(
                              "text-[10px] font-bold",
                              prices[item.symbol].change >= 0 ? "text-emerald-600" : "text-rose-600"
                            )}>
                              {prices[item.symbol].change >= 0 ? '+' : ''}{prices[item.symbol].changePercent.toFixed(2)}%
                            </div>
                          </div>
                        )}
                        <button 
                          onClick={() => removeFromWatchlist(item.id)}
                          className="p-2 text-slate-300 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-all"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Analysis */}
          <div id="analysis-section" className="lg:col-span-2">
            <AnimatePresence mode="wait">
              {analyzing ? (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="bg-white p-12 rounded-3xl shadow-sm border border-slate-100 flex flex-col items-center justify-center text-center space-y-6 min-h-[500px]"
                >
                  <div className="relative">
                    <div className="w-20 h-20 border-4 border-emerald-100 border-t-emerald-600 rounded-full animate-spin" />
                    <ShieldCheck className="absolute inset-0 m-auto w-8 h-8 text-emerald-600" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-slate-800">Analyzing {selectedStock?.symbol}</h3>
                    <p className="text-slate-500">Checking Shariah compliance and market data...</p>
                  </div>
                </motion.div>
              ) : analysisResult ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="space-y-6"
                >
                  {/* Stock Header Card */}
                  <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                      <div>
                        <div className="flex items-center gap-3 mb-1 flex-wrap">
                          <h2 className="text-3xl font-black text-slate-900">{selectedStock?.symbol}</h2>
                          <div className="flex items-center gap-2">
                            <div className={cn(
                              "px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5",
                              analysisResult.shariahCompliance.status === 'Halal' 
                                ? "bg-emerald-100 text-emerald-700" 
                                : "bg-rose-100 text-rose-700"
                            )}>
                              {analysisResult.shariahCompliance.status === 'Halal' ? <ShieldCheck className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
                              {analysisResult.shariahCompliance.status}
                            </div>
                            
                            <div className="flex items-center gap-2 bg-slate-50 px-3 py-1 rounded-full border border-slate-100">
                              <div className="w-16 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <motion.div 
                                  initial={{ width: 0 }}
                                  animate={{ width: `${(analysisResult.shariahCompliance.complianceScore / 10) * 100}%` }}
                                  className={cn(
                                    "h-full transition-all duration-1000",
                                    analysisResult.shariahCompliance.complianceScore >= 8 ? "bg-emerald-500" :
                                    analysisResult.shariahCompliance.complianceScore >= 5 ? "bg-amber-500" :
                                    "bg-rose-500"
                                  )}
                                />
                              </div>
                              <span className="text-[10px] font-black text-slate-600">
                                {analysisResult.shariahCompliance.complianceScore}/10
                              </span>
                            </div>
                          </div>
                          
                          <div className="flex items-center gap-2">
                            <button 
                              onClick={() => user ? addToWatchlist() : handleLogin()}
                              disabled={isInWatchlist}
                              className={cn(
                                "p-2 rounded-full transition-all",
                                isInWatchlist 
                                  ? "text-amber-500 bg-amber-50" 
                                  : "text-slate-300 hover:text-amber-500 hover:bg-amber-50"
                              )}
                              title={user ? "Add to Watchlist" : "Login to Watchlist"}
                            >
                              <Star className={cn("w-5 h-5", isInWatchlist && "fill-amber-500")} />
                            </button>
                            <button 
                              onClick={() => {
                                if (!user) {
                                  handleLogin();
                                  return;
                                }
                                setIsAddingAlert(true);
                                setAlertInput({ targetPrice: (prices[selectedStock?.symbol || '']?.price || 0).toString(), condition: 'above' });
                              }}
                              className="p-2 rounded-full text-slate-300 hover:text-blue-500 hover:bg-blue-50 transition-all"
                              title={user ? "Set Price Alert" : "Login to Set Alert"}
                            >
                              <Bell className="w-5 h-5" />
                            </button>
                            <button 
                              onClick={() => user ? setPortfolioInput({ quantity: '', price: prices[selectedStock?.symbol || '']?.price.toString() || '' }) : handleLogin()}
                              className="p-2 rounded-full text-slate-300 hover:text-emerald-500 hover:bg-emerald-50 transition-all"
                              title={user ? "Add to Portfolio" : "Login to Track Portfolio"}
                            >
                              <Plus className="w-5 h-5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-slate-500 font-medium">{selectedStock?.name}</p>
                      </div>

                      {/* Portfolio Input Modal-like Form */}
                      <AnimatePresence>
                        {portfolioInput && (
                          <motion.div 
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.95 }}
                            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
                          >
                            <div className="bg-white p-8 rounded-3xl shadow-2xl max-w-sm w-full space-y-6">
                              <div className="flex justify-between items-center">
                                <h3 className="text-xl font-bold text-slate-900">Add to Portfolio</h3>
                                <button onClick={() => setPortfolioInput(null)} className="p-2 hover:bg-slate-100 rounded-full">
                                  <X className="w-5 h-5 text-slate-400" />
                                </button>
                              </div>
                              <div className="space-y-4">
                                <div>
                                  <label className="block text-xs font-bold text-slate-400 uppercase mb-1.5">Quantity</label>
                                  <input 
                                    type="number" 
                                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                                    placeholder="e.g. 10"
                                    value={portfolioInput.quantity}
                                    onChange={(e) => setPortfolioInput({ ...portfolioInput, quantity: e.target.value })}
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-bold text-slate-400 uppercase mb-1.5">Avg. Buy Price (₹)</label>
                                  <input 
                                    type="number" 
                                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                                    placeholder="e.g. 1245.50"
                                    value={portfolioInput.price}
                                    onChange={(e) => setPortfolioInput({ ...portfolioInput, price: e.target.value })}
                                  />
                                </div>
                              </div>
                              <button 
                                onClick={() => {
                                  addToPortfolio(Number(portfolioInput.quantity), Number(portfolioInput.price));
                                  setPortfolioInput(null);
                                }}
                                disabled={!portfolioInput.quantity || !portfolioInput.price || isAddingToPortfolio}
                                className="w-full bg-emerald-600 text-white py-4 rounded-2xl font-bold hover:bg-emerald-700 transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg shadow-emerald-200"
                              >
                                {isAddingToPortfolio ? <RefreshCw className="w-5 h-5 animate-spin" /> : <Plus className="w-5 h-5" />}
                                Add {selectedStock?.symbol}
                              </button>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      <AnimatePresence>
                        {isAddingAlert && alertInput && selectedStock && (
                          <motion.div 
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.95 }}
                            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
                          >
                            <div className="bg-white p-8 rounded-3xl shadow-2xl max-w-sm w-full space-y-6">
                              <div className="flex justify-between items-center">
                                <h3 className="text-xl font-bold text-slate-900">Set Price Alert</h3>
                                <button onClick={() => setIsAddingAlert(false)} className="p-2 hover:bg-slate-100 rounded-full">
                                  <X className="w-5 h-5 text-slate-400" />
                                </button>
                              </div>
                              <div className="space-y-4">
                                <div>
                                  <label className="block text-xs font-bold text-slate-400 uppercase mb-1.5">Condition</label>
                                  <div className="grid grid-cols-2 gap-2">
                                    <button 
                                      onClick={() => setAlertInput({...alertInput, condition: 'above'})}
                                      className={cn(
                                        "py-2.5 rounded-xl font-bold border-2 transition-all",
                                        alertInput.condition === 'above' ? "bg-emerald-50 border-emerald-500 text-emerald-700" : "bg-slate-50 border-slate-100 text-slate-500"
                                      )}
                                    >
                                      Above
                                    </button>
                                    <button 
                                      onClick={() => setAlertInput({...alertInput, condition: 'below'})}
                                      className={cn(
                                        "py-2.5 rounded-xl font-bold border-2 transition-all",
                                        alertInput.condition === 'below' ? "bg-rose-50 border-rose-500 text-rose-700" : "bg-slate-50 border-slate-100 text-slate-500"
                                      )}
                                    >
                                      Below
                                    </button>
                                  </div>
                                </div>
                                <div>
                                  <label className="block text-xs font-bold text-slate-400 uppercase mb-1.5">Target Price (₹)</label>
                                  <input 
                                    type="number" 
                                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                                    placeholder="e.g. 1300.00"
                                    value={alertInput.targetPrice}
                                    onChange={(e) => setAlertInput({ ...alertInput, targetPrice: e.target.value })}
                                  />
                                </div>
                              </div>
                              <button 
                                onClick={() => createAlert(selectedStock.symbol, Number(alertInput.targetPrice), alertInput.condition)}
                                disabled={!alertInput.targetPrice}
                                className="w-full bg-emerald-600 text-white py-4 rounded-2xl font-bold hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-200"
                              >
                                Set Alert for {selectedStock.symbol}
                              </button>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                      <div className="text-right">
                        {prices[selectedStock?.symbol || ''] ? (
                          <>
                            <div className="text-2xl font-mono font-bold text-slate-900">
                              ₹{prices[selectedStock?.symbol || ''].price.toLocaleString()}
                            </div>
                            <div className={cn(
                              "font-bold flex items-center justify-end gap-1",
                              prices[selectedStock?.symbol || ''].change >= 0 ? "text-emerald-600" : "text-rose-600"
                            )}>
                              {prices[selectedStock?.symbol || ''].change >= 0 ? <ArrowUpRight className="w-4 h-4" /> : <TrendingUp className="w-4 h-4 rotate-180" />}
                              {prices[selectedStock?.symbol || ''].change >= 0 ? '+' : ''}{prices[selectedStock?.symbol || ''].changePercent.toFixed(2)}%
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="text-2xl font-mono font-bold text-slate-900">₹1,245.00</div>
                            <div className="text-emerald-600 font-bold flex items-center justify-end gap-1">
                              <ArrowUpRight className="w-4 h-4" /> +2.4%
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Candlestick Chart */}
                    <div className="mt-8 mb-12 bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
                      <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4">
                        <div className="space-y-1">
                          <h4 className="text-sm font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                            <TrendingUp className="w-4 h-4 text-emerald-600" />
                            Price History
                          </h4>
                          <div className="flex gap-4 text-[10px] font-bold uppercase tracking-wider">
                            <div className="flex items-center gap-1.5">
                              <div className="w-2 h-2 rounded-full bg-emerald-500" />
                              <span className="text-slate-500">Bullish</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <div className="w-2 h-2 rounded-full bg-rose-500" />
                              <span className="text-slate-500">Bearish</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <div className="w-2 h-2 rounded-full bg-amber-500" />
                              <span className="text-slate-500">SMA 20</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex p-1 bg-slate-100 rounded-xl">
                          {['1w', '1m', '3m', '1y'].map((r) => (
                            <button
                              key={r}
                              onClick={() => setSelectedRange(r)}
                              className={cn(
                                "px-4 py-1.5 text-xs font-bold rounded-lg transition-all",
                                selectedRange === r 
                                  ? "bg-white text-emerald-700 shadow-sm" 
                                  : "text-slate-500 hover:text-slate-700"
                              )}
                            >
                              {r.toUpperCase()}
                            </button>
                          ))}
                        </div>
                      </div>
                      
                      <div className="h-[300px] w-full">
                        {loadingHistorical ? (
                          <div className="h-full w-full flex items-center justify-center bg-slate-50 rounded-2xl animate-pulse">
                            <RefreshCw className="w-6 h-6 text-slate-300 animate-spin" />
                          </div>
                        ) : historicalData.length > 0 ? (
                          <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart data={historicalData.map(d => ({
                              ...d,
                              dateStr: new Date(d.date).toLocaleDateString('en-IN', { 
                                day: '2-digit', 
                                month: selectedRange === '1y' ? 'short' : '2-digit',
                                year: selectedRange === '1y' ? '2-digit' : undefined
                              }),
                              openClose: [d.open, d.close],
                              lowHigh: [d.low, d.high]
                            }))}>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                              <XAxis 
                                dataKey="dateStr" 
                                axisLine={false} 
                                tickLine={false} 
                                tick={{ fontSize: 10, fill: '#94A3B8' }}
                                minTickGap={30}
                              />
                              <YAxis 
                                domain={['auto', 'auto']} 
                                axisLine={false} 
                                tickLine={false} 
                                tick={{ fontSize: 10, fill: '#94A3B8' }}
                                orientation="right"
                                tickFormatter={(val) => `₹${val.toLocaleString()}`}
                              />
                              <Tooltip 
                                contentStyle={{ 
                                  borderRadius: '16px', 
                                  border: 'none', 
                                  boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)',
                                  padding: '12px'
                                }}
                                labelStyle={{ fontWeight: 'bold', color: '#1E293B', marginBottom: '4px' }}
                                formatter={(value: any, name: string, props: any) => {
                                  if (name === 'openClose') {
                                    const [open, close] = value;
                                    return [`Open: ₹${open.toFixed(2)}, Close: ₹${close.toFixed(2)}`, 'Price'];
                                  }
                                  if (name === 'lowHigh') {
                                    const [low, high] = value;
                                    return [`Low: ₹${low.toFixed(2)}, High: ₹${high.toFixed(2)}`, 'Range'];
                                  }
                                  if (name === 'sma') {
                                    return [`₹${value.toFixed(2)}`, 'SMA 20'];
                                  }
                                  return [value, name];
                                }}
                              />
                              <Bar dataKey="lowHigh" fill="#CBD5E1" barSize={1} />
                              <Bar dataKey="openClose">
                                {historicalData.map((entry, index) => (
                                  <Cell 
                                    key={`cell-${index}`} 
                                    fill={entry.close > entry.open ? '#10B981' : '#EF4444'} 
                                  />
                                ))}
                              </Bar>
                              <Line 
                                type="monotone" 
                                dataKey="sma" 
                                stroke="#F59E0B" 
                                dot={false} 
                                strokeWidth={2} 
                                connectNulls
                              />
                            </ComposedChart>
                          </ResponsiveContainer>
                        ) : (
                          <div className="h-full w-full flex flex-col items-center justify-center bg-slate-50 rounded-2xl text-slate-400">
                            <Info className="w-8 h-8 mb-2 opacity-20" />
                            <p className="text-sm font-medium">Historical data unavailable</p>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      <div className="space-y-4">
                        <h4 className="text-sm font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                          <Info className="w-4 h-4" />
                          Compliance Details
                        </h4>
                        <ul className="space-y-3">
                          {analysisResult.shariahCompliance.reasons.map((reason, i) => (
                            <li key={i} className="flex items-start gap-3 text-sm text-slate-600">
                              <div className="mt-1 w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                              {reason}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="bg-slate-50 p-6 rounded-2xl">
                        <h4 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-4">AI Summary</h4>
                        <p className="text-sm text-slate-600 leading-relaxed">
                          {analysisResult.summary}
                        </p>
                      </div>
                    </div>

                    {/* Fundamentals Section */}
                    <div className="mt-12">
                      <h3 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
                        <BarChart3 className="w-5 h-5 text-emerald-600" />
                        Fundamental Analysis
                      </h3>
                      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-6">
                        {[
                          { label: 'P/E Ratio', value: analysisResult.fundamentals.peRatio },
                          { label: 'P/B Ratio', value: analysisResult.fundamentals.pbRatio },
                          { label: 'ROE', value: analysisResult.fundamentals.roe },
                          { label: 'Debt/Equity', value: analysisResult.fundamentals.debtToEquity },
                          { label: 'Div. Yield', value: analysisResult.fundamentals.dividendYield },
                          { label: 'Market Cap', value: analysisResult.fundamentals.marketCap },
                        ].map((stat, i) => (
                          <div key={i} className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                            <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">{stat.label}</div>
                            <div className="text-sm font-bold text-slate-900">{stat.value}</div>
                          </div>
                        ))}
                      </div>
                      <div className="bg-emerald-50/50 p-6 rounded-2xl border border-emerald-100">
                        <p className="text-sm text-slate-700 leading-relaxed italic">
                          "{analysisResult.fundamentals.analysis}"
                        </p>
                      </div>
                    </div>

                    {/* Technical Analysis Section */}
                    <div className="mt-12">
                      <h3 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
                        <TrendingUp className="w-5 h-5 text-blue-600" />
                        Technical Analysis
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                        <div className="space-y-4">
                          <div className="flex justify-between items-center p-4 bg-slate-50 rounded-2xl">
                            <span className="text-sm font-medium text-slate-500">RSI (14)</span>
                            <span className="text-sm font-bold text-slate-900">{analysisResult.technicals.rsi}</span>
                          </div>
                          <div className="flex justify-between items-center p-4 bg-slate-50 rounded-2xl">
                            <span className="text-sm font-medium text-slate-500">MACD</span>
                            <span className="text-sm font-bold text-slate-900">{analysisResult.technicals.macd}</span>
                          </div>
                          <div className="flex justify-between items-center p-4 bg-slate-50 rounded-2xl">
                            <span className="text-sm font-medium text-slate-500">Trend</span>
                            <span className={cn(
                              "text-sm font-bold px-3 py-1 rounded-full",
                              analysisResult.technicals.trend.toLowerCase().includes('bullish') ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                            )}>
                              {analysisResult.technicals.trend}
                            </span>
                          </div>
                        </div>
                        <div className="space-y-4">
                          <div className="flex justify-between items-center p-4 bg-slate-50 rounded-2xl">
                            <span className="text-sm font-medium text-slate-500">Bollinger Bands</span>
                            <span className="text-sm font-bold text-slate-900 text-right">{analysisResult.technicals.bollingerBands}</span>
                          </div>
                          <div className="flex justify-between items-center p-4 bg-slate-50 rounded-2xl">
                            <span className="text-sm font-medium text-slate-500">Stochastic</span>
                            <span className="text-sm font-bold text-slate-900">{analysisResult.technicals.stochastic}</span>
                          </div>
                          <div className="flex justify-between items-center p-4 bg-slate-50 rounded-2xl">
                            <span className="text-sm font-medium text-slate-500">Moving Averages</span>
                            <span className="text-sm font-bold text-slate-900">{analysisResult.technicals.movingAverages}</span>
                          </div>
                          <div className="flex justify-between items-center p-4 bg-slate-50 rounded-2xl">
                            <span className="text-sm font-medium text-slate-500">Support/Resistance</span>
                            <span className="text-sm font-bold text-slate-900">{analysisResult.technicals.supportResistance}</span>
                          </div>
                        </div>
                      </div>
                      <div className="bg-blue-50/50 p-6 rounded-2xl border border-blue-100">
                        <p className="text-sm text-slate-700 leading-relaxed italic">
                          "{analysisResult.technicals.analysis}"
                        </p>
                      </div>
                    </div>

                    {/* News & Events Section */}
                    {analysisResult.news && analysisResult.news.length > 0 && (
                      <div className="mt-12">
                        <h3 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
                          <Info className="w-5 h-5 text-amber-600" />
                          Recent News & Events
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {analysisResult.news.map((item, i) => (
                            <div key={i} className="bg-slate-50 p-5 rounded-2xl border border-slate-100 hover:border-amber-200 transition-colors">
                              <div className="flex justify-between items-start mb-2">
                                <span className={cn(
                                  "text-[10px] font-bold px-2 py-0.5 rounded-full uppercase",
                                  item.sentiment === 'positive' ? "bg-emerald-100 text-emerald-700" :
                                  item.sentiment === 'negative' ? "bg-rose-100 text-rose-700" :
                                  "bg-slate-200 text-slate-700"
                                )}>
                                  {item.sentiment}
                                </span>
                                <span className="text-[10px] text-slate-400 font-medium">{item.date}</span>
                              </div>
                              <h4 className="text-sm font-bold text-slate-900 mb-2 leading-tight">{item.title}</h4>
                              <p className="text-xs text-slate-600 mb-3 line-clamp-2">{item.summary}</p>
                              <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Source: {item.source}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Outlook Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
                      <div className="flex items-center gap-2 mb-4 text-emerald-600">
                        <Clock className="w-5 h-5" />
                        <span className="font-bold">Short Term</span>
                      </div>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {analysisResult.investmentOutlook.shortTerm}
                      </p>
                    </div>
                    <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
                      <div className="flex items-center gap-2 mb-4 text-blue-600">
                        <BarChart3 className="w-5 h-5" />
                        <span className="font-bold">Medium Term</span>
                      </div>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {analysisResult.investmentOutlook.mediumTerm}
                      </p>
                    </div>
                    <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
                      <div className="flex items-center gap-2 mb-4 text-purple-600">
                        <TrendingUp className="w-5 h-5" />
                        <span className="font-bold">Long Term</span>
                      </div>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {analysisResult.investmentOutlook.longTerm}
                      </p>
                    </div>
                  </div>
                </motion.div>
              ) : (
                <div className="bg-white p-12 rounded-3xl shadow-sm border border-slate-100 flex flex-col items-center justify-center text-center space-y-6 min-h-[500px]">
                  <div className="bg-slate-50 p-6 rounded-full">
                    <BarChart3 className="w-12 h-12 text-slate-300" />
                  </div>
                  <div className="max-w-sm">
                    <h3 className="text-xl font-bold text-slate-800">No Stock Selected</h3>
                    <p className="text-slate-500 mt-2">
                      Search for a stock or select one from our top picks to see detailed Shariah analysis and investment outlook.
                    </p>
                  </div>
                </div>
              )}
            </AnimatePresence>
              </div>
            </div>
          </>
        ) : activeTab === 'portfolio' ? (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-8"
          >
            {!user ? (
              <div className="bg-white p-12 rounded-3xl shadow-sm border border-slate-100 text-center space-y-6">
                <div className="bg-slate-50 p-6 rounded-full w-24 h-24 mx-auto flex items-center justify-center">
                  <Wallet className="w-12 h-12 text-slate-300" />
                </div>
                <div className="max-w-md mx-auto">
                  <h3 className="text-2xl font-bold text-slate-900">Track Your Portfolio</h3>
                  <p className="text-slate-500 mt-4 mb-8">
                    Login to securely track your stock holdings, monitor real-time P/L, and ensure your entire portfolio stays Shariah-compliant.
                  </p>
                  <button 
                    onClick={handleLogin}
                    className="w-full bg-emerald-600 text-white py-4 rounded-2xl font-bold hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-200 flex items-center justify-center gap-2"
                  >
                    <LogIn className="w-5 h-5" />
                    Login with Google
                  </button>
                </div>
              </div>
            ) : portfolio.length === 0 ? (
              <div className="bg-white p-12 rounded-3xl shadow-sm border border-slate-100 text-center space-y-6">
                <div className="bg-slate-50 p-6 rounded-full w-24 h-24 mx-auto flex items-center justify-center">
                  <Plus className="w-12 h-12 text-slate-300" />
                </div>
                <div className="max-w-md mx-auto">
                  <h3 className="text-2xl font-bold text-slate-900">Your Portfolio is Empty</h3>
                  <p className="text-slate-500 mt-4 mb-8">
                    Start by searching for stocks in the "Explore" tab and adding them to your portfolio to track performance and compliance.
                  </p>
                  <button 
                    onClick={() => setActiveTab('explore')}
                    className="w-full bg-emerald-600 text-white py-4 rounded-2xl font-bold hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-200"
                  >
                    Go to Explore
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Portfolio Summary Cards */}
                {portfolioSummary && (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                    <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
                      <div className="text-[10px] font-bold text-slate-400 uppercase mb-2">Total Value</div>
                      <div className="text-2xl font-black text-slate-900">₹{portfolioSummary.totalValue.toLocaleString()}</div>
                      <div className="text-xs text-slate-500 mt-1 italic">Current market value</div>
                    </div>
                    <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
                      <div className="text-[10px] font-bold text-slate-400 uppercase mb-2">Total P/L</div>
                      <div className={cn(
                        "text-2xl font-black",
                        portfolioSummary.totalProfitLoss >= 0 ? "text-emerald-600" : "text-rose-600"
                      )}>
                        {portfolioSummary.totalProfitLoss >= 0 ? '+' : ''}₹{Math.abs(portfolioSummary.totalProfitLoss).toLocaleString()}
                      </div>
                      <div className={cn(
                        "text-xs font-bold mt-1",
                        portfolioSummary.totalProfitLoss >= 0 ? "text-emerald-500" : "text-rose-500"
                      )}>
                        {portfolioSummary.totalProfitLoss >= 0 ? '+' : ''}{portfolioSummary.profitLossPercentage.toFixed(2)}%
                      </div>
                    </div>
                    <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
                      <div className="text-[10px] font-bold text-slate-400 uppercase mb-2">Shariah Compliance</div>
                      <div className="text-2xl font-black text-emerald-600">{portfolioSummary.halalPercentage.toFixed(1)}%</div>
                      <div className="text-xs text-slate-500 mt-1">Halal portion of portfolio</div>
                    </div>
                    <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
                      <div className="text-[10px] font-bold text-slate-400 uppercase mb-2">Holdings</div>
                      <div className="text-2xl font-black text-slate-900">{portfolio.length}</div>
                      <div className="text-xs text-slate-500 mt-1">Active stock positions</div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                  {/* Holdings List */}
                  <div className="lg:col-span-2 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                        <Wallet className="w-5 h-5 text-emerald-600" />
                        Your Holdings
                      </h3>
                      <button 
                        onClick={exportToCSV}
                        className="flex items-center gap-2 px-3 py-1.5 text-xs font-bold text-slate-600 hover:text-emerald-600 bg-white border border-slate-200 rounded-xl transition-all hover:border-emerald-200"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Export CSV
                      </button>
                    </div>
                    <div className="space-y-4">
                      {portfolio.map((item) => {
                        const currentPrice = prices[item.symbol]?.price || item.averagePrice;
                        const value = currentPrice * item.quantity;
                        const pl = value - (item.averagePrice * item.quantity);
                        const plPercent = ((currentPrice - item.averagePrice) / item.averagePrice) * 100;

                        return (
                          <div key={item.id} className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 hover:border-emerald-100 transition-all group">
                            <div className="flex flex-col md:flex-row justify-between gap-4">
                              <div className="flex items-start gap-4">
                                <div className={cn(
                                  "p-3 rounded-2xl",
                                  item.isHalal ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"
                                )}>
                                  {item.isHalal ? <ShieldCheck className="w-6 h-6" /> : <ShieldAlert className="w-6 h-6" />}
                                </div>
                                <div>
                                  <div className="flex items-center gap-2">
                                    <h4 className="text-lg font-bold text-slate-900">{item.symbol}</h4>
                                    <span className="text-[10px] font-bold px-2 py-0.5 bg-slate-100 text-slate-500 rounded-full uppercase">{item.sector}</span>
                                  </div>
                                  <p className="text-sm text-slate-500">{item.name}</p>
                                  <div className="flex gap-4 mt-2">
                                    <div>
                                      <div className="text-[10px] font-bold text-slate-400 uppercase">Qty</div>
                                      <div className="text-xs font-bold text-slate-700">{item.quantity}</div>
                                    </div>
                                    <div>
                                      <div className="text-[10px] font-bold text-slate-400 uppercase">Avg. Price</div>
                                      <div className="text-xs font-bold text-slate-700">₹{item.averagePrice.toLocaleString()}</div>
                                    </div>
                                  </div>
                                </div>
                              </div>
                              <div className="flex flex-row md:flex-col justify-between md:items-end gap-2">
                                <div className="text-right">
                                  <div className="text-lg font-black text-slate-900">₹{value.toLocaleString()}</div>
                                  <div className={cn(
                                    "text-xs font-bold flex items-center justify-end gap-1",
                                    pl >= 0 ? "text-emerald-600" : "text-rose-600"
                                  )}>
                                    {pl >= 0 ? <ArrowUpRight className="w-3 h-3" /> : <TrendingUp className="w-3 h-3 rotate-180" />}
                                    {pl >= 0 ? '+' : ''}{plPercent.toFixed(2)}%
                                  </div>
                                </div>
                                <button 
                                  onClick={() => removeFromPortfolio(item.id)}
                                  className="p-2 text-slate-300 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-all"
                                >
                                  <Trash2 className="w-5 h-5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Diversification Chart */}
                  <div className="lg:col-span-1 space-y-6">
                    <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
                      <h3 className="text-xl font-bold text-slate-900 mb-8 flex items-center gap-2">
                        <PieChartIcon className="w-5 h-5 text-emerald-600" />
                        Diversification
                      </h3>
                      {portfolioSummary && (
                        <div className="space-y-8">
                          <div className="h-[250px] w-full">
                            <ResponsiveContainer width="100%" height="100%">
                              <PieChart>
                                <Pie
                                  data={portfolioSummary.sectorDiversification}
                                  cx="50%"
                                  cy="50%"
                                  innerRadius={60}
                                  outerRadius={80}
                                  paddingAngle={5}
                                  dataKey="value"
                                  nameKey="sector"
                                >
                                  {portfolioSummary.sectorDiversification.map((entry, index) => (
                                    <Cell key={`cell-${index}`} fill={['#10B981', '#3B82F6', '#8B5CF6', '#F59E0B', '#EF4444', '#EC4899'][index % 6]} />
                                  ))}
                                </Pie>
                                <Tooltip 
                                  contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)' }}
                                  formatter={(value: number) => [`₹${value.toLocaleString()}`, 'Value']}
                                />
                              </PieChart>
                            </ResponsiveContainer>
                          </div>
                          <div className="space-y-3">
                            {portfolioSummary.sectorDiversification.map((item, i) => (
                              <div key={i} className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <div className="w-2 h-2 rounded-full" style={{ backgroundColor: ['#10B981', '#3B82F6', '#8B5CF6', '#F59E0B', '#EF4444', '#EC4899'][i % 6] }} />
                                  <span className="text-xs font-medium text-slate-600">{item.sector}</span>
                                </div>
                                <span className="text-xs font-bold text-slate-900">{((item.value / portfolioSummary.totalValue) * 100).toFixed(1)}%</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Price Alerts Section */}
                <div className="mt-12 space-y-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                      <Bell className="w-5 h-5 text-emerald-600" />
                      Price Alerts
                    </h3>
                    <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">{alerts.length} Active Alerts</span>
                  </div>
                  
                  {alerts.length === 0 ? (
                    <div className="bg-white p-8 rounded-3xl border border-dashed border-slate-200 text-center">
                      <p className="text-slate-400 text-sm">No active price alerts. Set alerts from the Explore tab to get notified.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {alerts.map((alert) => (
                        <div key={alert.id} className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex items-center justify-between group">
                          <div className="flex items-center gap-4">
                            <div className={cn(
                              "p-2.5 rounded-xl",
                              alert.isActive ? "bg-emerald-50 text-emerald-600" : "bg-slate-50 text-slate-400"
                            )}>
                              {alert.isActive ? <Bell className="w-5 h-5" /> : <BellOff className="w-5 h-5" />}
                            </div>
                            <div>
                              <div className="font-bold text-slate-900">{alert.symbol}</div>
                              <div className="text-xs text-slate-500">
                                {alert.condition === 'above' ? 'Above' : 'Below'} ₹{alert.targetPrice.toLocaleString()}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button 
                              onClick={() => toggleAlert(alert.id, alert.isActive)}
                              className={cn(
                                "text-[10px] font-black px-2 py-1 rounded-lg uppercase transition-all",
                                alert.isActive 
                                  ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200" 
                                  : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                              )}
                            >
                              {alert.isActive ? 'Active' : 'Paused'}
                            </button>
                            <button 
                              onClick={() => deleteAlert(alert.id)}
                              className="p-2 text-slate-300 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-all"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </motion.div>
        ) : (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-8"
          >
            <div className="flex flex-col md:flex-row justify-between items-end gap-4 mb-8">
              <div>
                <h2 className="text-3xl font-black text-slate-900 tracking-tight">Market News</h2>
                <p className="text-slate-500 mt-1">Stay updated with the latest financial news from the Indian market.</p>
              </div>
              <button 
                onClick={async () => {
                  setLoadingNews(true);
                  const news = await getMarketNews();
                  setMarketNews(news);
                  setLoadingNews(false);
                }}
                disabled={loadingNews}
                className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-50 transition-all disabled:opacity-50"
              >
                <RefreshCw className={cn("w-4 h-4", loadingNews && "animate-spin")} />
                Refresh News
              </button>
            </div>

            {loadingNews && marketNews.length === 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3, 4, 5, 6].map(i => (
                  <div key={i} className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 animate-pulse space-y-4">
                    <div className="h-4 bg-slate-100 rounded w-1/4" />
                    <div className="h-6 bg-slate-100 rounded w-3/4" />
                    <div className="h-20 bg-slate-100 rounded w-full" />
                    <div className="h-4 bg-slate-100 rounded w-1/2" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {marketNews.map((item, i) => (
                  <motion.div 
                    key={i}
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: i * 0.05 }}
                    className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 hover:border-emerald-100 transition-all flex flex-col h-full"
                  >
                    <div className="flex justify-between items-start mb-4">
                      <span className={cn(
                        "text-[10px] font-bold px-2 py-0.5 rounded-full uppercase",
                        item.sentiment === 'positive' ? "bg-emerald-100 text-emerald-700" :
                        item.sentiment === 'negative' ? "bg-rose-100 text-rose-700" :
                        "bg-slate-200 text-slate-700"
                      )}>
                        {item.sentiment}
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium">{item.date}</span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 mb-3 leading-tight flex-grow">{item.title}</h3>
                    <p className="text-sm text-slate-600 mb-6 line-clamp-3 leading-relaxed">{item.summary}</p>
                    <div className="pt-4 border-t border-slate-50 flex justify-between items-center">
                      <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Source: {item.source}</span>
                      <div className="flex items-center gap-1 text-emerald-600">
                        <span className="text-[10px] font-bold uppercase">Read More</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-12 mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="col-span-1 md:col-span-2">
              <div className="flex items-center gap-2 mb-4">
                <ShieldCheck className="text-emerald-600 w-6 h-6" />
                <span className="text-xl font-bold text-emerald-900">HalalStock AI</span>
              </div>
              <p className="text-slate-500 text-sm max-w-sm">
                Empowering ethical investors with AI-driven insights. Our platform helps you navigate the Indian stock market while staying true to your values.
              </p>
            </div>
            <div>
              <h4 className="font-bold text-slate-900 mb-4">Quick Links</h4>
              <ul className="space-y-2 text-sm text-slate-500">
                <li><a href="#" className="hover:text-emerald-600">About Us</a></li>
                <li><a href="#" className="hover:text-emerald-600">Shariah Board</a></li>
                <li><a href="#" className="hover:text-emerald-600">Methodology</a></li>
                <li><a href="#" className="hover:text-emerald-600">Contact</a></li>
              </ul>
            </div>
            <div>
              <h4 className="font-bold text-slate-900 mb-4">Legal</h4>
              <ul className="space-y-2 text-sm text-slate-500">
                <li><a href="#" className="hover:text-emerald-600">Privacy Policy</a></li>
                <li><a href="#" className="hover:text-emerald-600">Terms of Service</a></li>
                <li><a href="#" className="hover:text-emerald-600">Disclaimer</a></li>
              </ul>
            </div>
          </div>
          <div className="border-t border-slate-100 mt-12 pt-8 text-center text-slate-400 text-xs">
            © 2026 HalalStock AI. All rights reserved. Investment in securities market are subject to market risks.
          </div>
        </div>
      </footer>

      {/* Settings Modal */}
      <AnimatePresence>
        {isSettingsOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsSettingsOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden"
            >
              <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-emerald-50/50">
                <div className="flex items-center gap-3">
                  <div className="bg-emerald-600 p-2 rounded-lg">
                    <Sliders className="text-white w-5 h-5" />
                  </div>
                  <h3 className="text-xl font-bold text-slate-900">Shariah Criteria</h3>
                </div>
                <button onClick={() => setIsSettingsOpen(false)} className="p-2 hover:bg-white rounded-full transition-colors">
                  <X className="w-5 h-5 text-slate-400" />
                </button>
              </div>
              
              <div className="p-8 space-y-8">
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <label className="text-sm font-bold text-slate-700">Debt Threshold</label>
                    <span className="text-sm font-black text-emerald-600 bg-emerald-50 px-3 py-1 rounded-full">{shariahCriteria.debtThreshold}%</span>
                  </div>
                  <input 
                    type="range" 
                    min="5" max="50" step="1"
                    value={shariahCriteria.debtThreshold}
                    onChange={(e) => setShariahCriteria({...shariahCriteria, debtThreshold: parseInt(e.target.value)})}
                    className="w-full h-2 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-emerald-600"
                  />
                  <p className="text-[10px] text-slate-400 italic">Maximum debt allowed relative to {shariahCriteria.marketCapType === 'market' ? 'Market Cap' : 'Total Assets'}.</p>
                </div>

                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <label className="text-sm font-bold text-slate-700">Interest Income Threshold</label>
                    <span className="text-sm font-black text-emerald-600 bg-emerald-50 px-3 py-1 rounded-full">{shariahCriteria.interestIncomeThreshold}%</span>
                  </div>
                  <input 
                    type="range" 
                    min="1" max="15" step="1"
                    value={shariahCriteria.interestIncomeThreshold}
                    onChange={(e) => setShariahCriteria({...shariahCriteria, interestIncomeThreshold: parseInt(e.target.value)})}
                    className="w-full h-2 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-emerald-600"
                  />
                  <p className="text-[10px] text-slate-400 italic">Maximum non-halal income allowed relative to Total Revenue.</p>
                </div>

                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <label className="text-sm font-bold text-slate-700">Liquid Assets Threshold</label>
                    <span className="text-sm font-black text-emerald-600 bg-emerald-50 px-3 py-1 rounded-full">{shariahCriteria.liquidAssetsThreshold}%</span>
                  </div>
                  <input 
                    type="range" 
                    min="5" max="50" step="1"
                    value={shariahCriteria.liquidAssetsThreshold}
                    onChange={(e) => setShariahCriteria({...shariahCriteria, liquidAssetsThreshold: parseInt(e.target.value)})}
                    className="w-full h-2 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-emerald-600"
                  />
                  <p className="text-[10px] text-slate-400 italic">Maximum cash and interest-bearing securities allowed.</p>
                </div>

                <div className="space-y-4">
                  <label className="text-sm font-bold text-slate-700 block">Valuation Base</label>
                  <div className="flex p-1 bg-slate-100 rounded-xl">
                    <button 
                      onClick={() => setShariahCriteria({...shariahCriteria, marketCapType: 'market'})}
                      className={cn(
                        "flex-1 py-2.5 text-xs font-bold rounded-lg transition-all",
                        shariahCriteria.marketCapType === 'market' ? "bg-white text-emerald-700 shadow-sm" : "text-slate-500"
                      )}
                    >
                      Market Capitalization
                    </button>
                    <button 
                      onClick={() => setShariahCriteria({...shariahCriteria, marketCapType: 'total'})}
                      className={cn(
                        "flex-1 py-2.5 text-xs font-bold rounded-lg transition-all",
                        shariahCriteria.marketCapType === 'total' ? "bg-white text-emerald-700 shadow-sm" : "text-slate-500"
                      )}
                    >
                      Total Assets
                    </button>
                  </div>
                </div>

                <div className="pt-4 flex gap-3">
                  <button 
                    onClick={() => setIsSettingsOpen(false)}
                    className="flex-1 py-4 text-sm font-bold text-slate-600 bg-slate-50 rounded-2xl hover:bg-slate-100 transition-all"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={() => saveSettings(shariahCriteria)}
                    className="flex-1 py-4 text-sm font-bold text-white bg-emerald-600 rounded-2xl hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-200"
                  >
                    Save Changes
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <HalalStockApp />
    </ErrorBoundary>
  );
}
