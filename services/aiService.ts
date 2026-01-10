
import { AIDecision, MarketDataCollection, AccountContext, CandleData, SingleMarketData, SystemLog, StrategySignal } from "../types";
import { COIN_CONFIG, TAKER_FEE_RATE, DEFAULT_LEVERAGE } from "../constants";

// --- Strategy Implementation ---

export const getStrategySignal = (
    coinKey: string,
    marketData: SingleMarketData,
    accountData: AccountContext,
): StrategySignal => {
    const config = COIN_CONFIG[coinKey];
    const currentPrice = parseFloat(marketData.ticker?.last || "0");
    const leverage = parseFloat(DEFAULT_LEVERAGE);

    // 1. Trend Analysis (1H)
    const trend = analyze1HTrend(marketData.candles1H);
    // 2. Entry Confirmation (3m)
    const entry = analyze3mEntry(marketData.candles3m, trend.direction, currentPrice, leverage);

    const primaryPosition = accountData.positions.find(p => p.instId === config.instId);
    const hasPosition = !!primaryPosition && parseFloat(primaryPosition.pos) > 0;

    if (hasPosition) {
        const p = primaryPosition!;
        const avgEntry = parseFloat(p.avgPx);
        const isLong = p.posSide === 'long';
        const rawUpl = parseFloat(p.upl);
        const margin = parseFloat(p.margin);
        
        // Fee & Net ROI Calculation
        const coinConf = COIN_CONFIG[coinKey];
        const sizeCoins = parseFloat(p.pos) * coinConf.contractVal;
        const estTotalFee = (sizeCoins * avgEntry + sizeCoins * currentPrice) * TAKER_FEE_RATE;
        const netRoi = margin > 0 ? (rawUpl - estTotalFee) / margin : 0;

        // Exit Logic: Trend Reversal
        let trendReversal = (isLong && trend.direction === 'DOWN') || (!isLong && trend.direction === 'UP');
        if (trendReversal) {
            return { action: 'CLOSE', size: p.pos, leverage: p.leverage, stopLoss: '0', reason: `趋势反转: 1H -> ${trend.direction}`, confidence: "100%" };
        }

        // Rolling/Protective Stop: Move to BE+ after 7.8% Net ROI
        if (netRoi >= 0.078) {
            const currentSL = parseFloat(p.slTriggerPx || "0");
            const feeBuffer = avgEntry * 0.002;
            let bePrice = isLong ? avgEntry + feeBuffer : avgEntry - feeBuffer;
            const decimals = coinConf.tickSize < 0.01 ? 4 : 2;
            const bePriceStr = bePrice.toFixed(decimals);

            const isSecured = isLong ? (currentSL >= bePrice) : (currentSL > 0 && currentSL <= bePrice);
            if (!isSecured) {
                return { action: 'UPDATE_TPSL', size: p.pos, leverage: p.leverage, stopLoss: bePriceStr, reason: "保本滚仓: 利润达标移动止损", confidence: "100%" };
            }
        }

        return { action: 'HOLD', size: "0", leverage: p.leverage, stopLoss: p.slTriggerPx || "0", reason: "持仓中, 监控趋势", confidence: "100%" };
    }

    // New Entry Logic
    if (entry.signal) {
        return { action: entry.action as any, size: "15%", leverage: DEFAULT_LEVERAGE, stopLoss: entry.sl.toString(), reason: entry.reason, confidence: "100%" };
    }

    return { action: 'HOLD', size: "0", leverage: DEFAULT_LEVERAGE, stopLoss: "0", reason: "等待信号确认", confidence: "100%" };
};

// --- Helper Functions (Trend & Entry) ---

function analyze1HTrend(candles: CandleData[]) {
    if (candles.length < 60) return { direction: 'NEUTRAL', description: "数据不足" };
    const latest = candles[candles.length - 1];
    if (!latest.ema15 || !latest.ema60) return { direction: 'NEUTRAL', description: "指标计算中" };
    const ema15 = latest.ema15;
    const ema60 = latest.ema60;
    const price = parseFloat(latest.c);
    if (price > ema60 && ema15 > ema60) return { direction: 'UP', description: "上涨趋势 (Price > EMA60 & EMA15 > EMA60)" };
    if (price < ema60 && ema15 < ema60) return { direction: 'DOWN', description: "下跌趋势 (Price < EMA60 & EMA15 < EMA60)" };
    return { direction: 'NEUTRAL', description: "震荡整理" };
}

function analyze3mEntry(candles: CandleData[], trendDirection: string, currentPrice: number, leverage: number) {
    if (candles.length < 20 || trendDirection === 'NEUTRAL') return { signal: false, action: 'HOLD', sl: 0, reason: "趋势不明或数据不足" };
    const curr = candles[candles.length - 1];
    const prev = candles[candles.length - 2];
    if (!curr.ema15 || !curr.ema60 || !prev.ema15 || !prev.ema60) return { signal: false, action: 'HOLD', sl: 0, reason: "指标缺失" };

    const goldCross = prev.ema15 <= prev.ema60 && curr.ema15 > curr.ema60;
    const deathCross = prev.ema15 >= prev.ema60 && curr.ema15 < curr.ema60;

    if (trendDirection === 'UP' && goldCross) {
        const sl = currentPrice * (1 - 0.1 / leverage); 
        return { signal: true, action: 'BUY', sl, reason: "1H多头 + 3m金叉确认" };
    }
    if (trendDirection === 'DOWN' && deathCross) {
        const sl = currentPrice * (1 + 0.1 / leverage);
        return { signal: true, action: 'SELL', sl, reason: "1H空头 + 3m死叉确认" };
    }
    return { signal: false, action: 'HOLD', sl: 0, reason: "等待均线交叉" };
}

// --- AI Service Logic ---

export const analyzeCoin = async (
    coinKey: string,
    apiKey: string,
    marketData: SingleMarketData,
    accountData: AccountContext,
    logs: SystemLog[]
): Promise<AIDecision> => {
    const config = COIN_CONFIG[coinKey];
    const signal = getStrategySignal(coinKey, marketData, accountData);
    
    // Resolve size from percentage
    let finalSize = "0";
    if (signal.action === 'BUY' || signal.action === 'SELL') {
        const totalEquity = parseFloat(accountData.balance.totalEq);
        const currentPrice = parseFloat(marketData.ticker?.last || "1");
        const leverage = parseFloat(signal.leverage);
        const marginPerContract = (config.contractVal * currentPrice) / leverage;
        const pct = parseFloat(signal.size) / 100;
        const targetContracts = (totalEquity * pct) / marginPerContract;
        finalSize = Math.max(config.minSz, Math.floor(targetContracts / config.minSz) * config.minSz).toString();
    } else {
        finalSize = signal.size;
    }

    const decision: AIDecision = {
        coin: coinKey,
        instId: config.instId,
        stage_analysis: "逐仓滚仓趋势追踪",
        market_assessment: `趋势: ${analyze1HTrend(marketData.candles1H).description}`,
        hot_events_overview: "模拟环境数据",
        coin_analysis: `信号: ${signal.action} | 原因: ${signal.reason}`,
        trading_decision: {
            action: signal.action,
            confidence: signal.confidence,
            position_size: finalSize,
            leverage: signal.leverage,
            profit_target: "0",
            stop_loss: signal.stopLoss,
            invalidation_condition: signal.reason
        },
        reasoning: signal.reason,
        action: signal.action,
        size: finalSize,
        leverage: signal.leverage
    };

    return decision;
};

export const getTradingDecision = async (
    apiKey: string,
    marketData: MarketDataCollection,
    accountData: AccountContext,
    logs: SystemLog[],
    enabledCoins: string[] // New Parameter
): Promise<AIDecision[]> => {
    const promises = enabledCoins.map(async (coinKey) => {
        if (!marketData[coinKey]) return null;
        return await analyzeCoin(coinKey, apiKey, marketData[coinKey], accountData, logs);
    });
    const results = await Promise.all(promises);
    return results.filter((r): r is AIDecision => r !== null);
};

export const testConnection = async (apiKey: string): Promise<string> => {
    return "DeepSeek API Connected (Simulated)";
};
