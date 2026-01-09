
export interface CandleData {
  ts: string;
  o: string;
  h: string;
  l: string;
  c: string;
  vol: string;
  ema15?: number;
  ema60?: number;
}

export interface TickerData {
  instId: string;
  last: string;
  lastSz: string;
  askPx: string;
  bidPx: string;
  open24h: string;
  high24h: string;
  low24h: string;
  volCcy24h: string;
  ts: string;
}

export interface PositionData {
  instId: string;
  posSide: string;
  pos: string;
  avgPx: string;
  breakEvenPx: string;
  upl: string;
  uplRatio: string;
  mgnMode: string;
  margin: string;
  liqPx: string;
  cTime: string;
  leverage: string;
  slTriggerPx?: string;
  tpTriggerPx?: string;
}

export interface AccountBalance {
  totalEq: string;
  availEq: string;
  uTime: string;
}

export interface AccountContext {
  balance: AccountBalance;
  positions: PositionData[];
}

export interface SingleMarketData {
  ticker: TickerData;
  candles5m: CandleData[];
  candles15m: CandleData[];
  candles1H: CandleData[];
  candles3m: CandleData[];
  fundingRate: string;
  openInterest: string;
  orderbook: any;
  trades: any[];
}

export type MarketDataCollection = Record<string, SingleMarketData>;

// --- Strategy Interface 2.0 ---
export type OrderAction = 'BUY' | 'SELL' | 'HOLD' | 'UPDATE_TPSL' | 'CLOSE';

export interface StrategySignal {
  action: OrderAction;
  size: string; // "15%" or absolute "1.5"
  leverage: string;
  stopLoss: string;
  takeProfit?: string;
  reason: string;
  confidence: string;
}

export interface AIDecision {
  coin: string;
  instId: string;
  stage_analysis: string;
  market_assessment: string;
  hot_events_overview: string;
  coin_analysis: string;
  trading_decision: {
    action: OrderAction;
    confidence: string;
    position_size: string;
    leverage: string;
    profit_target: string;
    stop_loss: string;
    invalidation_condition: string;
  };
  reasoning: string;
  action: OrderAction;
  size: string;
  leverage: string;
  timestamp?: number;
}

export interface AppConfig {
  okxApiKey: string;
  okxSecretKey: string;
  okxPassphrase: string;
  deepseekApiKey: string;
  isSimulation: boolean;
}

export interface SystemLog {
  id: string;
  timestamp: Date;
  type: 'ERROR' | 'SUCCESS' | 'WARNING' | 'TRADE' | 'INFO';
  message: string;
}

// --- Backtest Types ---
export interface BacktestConfig {
  coin: string;
  initialBalance: number;
  leverage: number;
  days: number;
  slippage: number; // e.g. 0.0005 (0.05%)
}

export interface BacktestTrade {
  id: string;
  type: 'LONG' | 'SHORT';
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  size: number;
  pnl: number;
  roi: number;
  exitReason: string;
}

export interface BacktestResult {
  config: BacktestConfig;
  totalTrades: number;
  winRate: number;
  profitFactor: number;
  totalPnl: number;
  maxDrawdown: number;
  sharpeRatio: number;
  recoveryDays: number;
  expectancy: number;
  finalBalance: number;
  trades: BacktestTrade[];
  equityCurve: { time: number; equity: number }[];
}
