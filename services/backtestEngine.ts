
import { BacktestConfig, BacktestResult, BacktestTrade, CandleData, AIDecision, AccountContext } from "../types";
import { COIN_CONFIG, TAKER_FEE_RATE } from "../constants";
import { analyzeCoin } from "./aiService";
import { enrichCandlesWithEMA } from "./okxService";

export const runBacktest = async (
    config: BacktestConfig, 
    allCandles3m: CandleData[], 
    allCandles1H: CandleData[],
    deepseekApiKey: string
): Promise<BacktestResult> => {
    
    let balance = config.initialBalance;
    const initialBalance = balance;
    let position: { side: 'long' | 'short', avgPrice: number, size: number, sl: number, margin: number } | null = null;
    const trades: BacktestTrade[] = [];
    const equityCurve: { time: number; equity: number }[] = [];
    
    const coinConf = COIN_CONFIG[config.coin];
    const contractVal = coinConf.contractVal;
    
    // 找出 3m 数据中对应 1H 数据的索引点
    // 简化处理：回测时策略逻辑会自己根据输入的 candles 计算 EMA
    
    // 模拟循环起点：确保有足够的预热数据 (100根)
    const WARMUP = 100;
    
    for (let i = WARMUP; i < allCandles3m.length; i++) {
        const currentCandle = allCandles3m[i];
        const currentTime = parseInt(currentCandle.ts);
        const currentHigh = parseFloat(currentCandle.h);
        const currentLow = parseFloat(currentCandle.l);
        const currentPrice = parseFloat(currentCandle.c);

        // --- 1. 风险与止损校验 (OHLC 穿仓模拟) ---
        if (position) {
            let isStoppedOut = false;
            let exitPrice = 0;
            let exitReason = "";

            if (position.side === 'long') {
                if (currentLow <= position.sl) {
                    isStoppedOut = true;
                    exitPrice = position.sl;
                    exitReason = "Stop Loss Hit (Long)";
                }
            } else {
                if (currentHigh >= position.sl) {
                    isStoppedOut = true;
                    exitPrice = position.sl;
                    exitReason = "Stop Loss Hit (Short)";
                }
            }

            if (isStoppedOut) {
                const sizeCoins = position.size * contractVal;
                const pnl = position.side === 'long' 
                    ? (exitPrice - position.avgPrice) * sizeCoins 
                    : (position.avgPrice - exitPrice) * sizeCoins;
                
                const closeFee = sizeCoins * exitPrice * TAKER_FEE_RATE;
                const netPnl = pnl - closeFee;
                
                balance += position.margin + netPnl;
                
                trades.push({
                    id: Math.random().toString(),
                    type: position.side.toUpperCase() as any,
                    entryTime: 0, // 可以在开仓时记录
                    exitTime: currentTime,
                    entryPrice: position.avgPrice,
                    exitPrice: exitPrice,
                    size: position.size,
                    pnl: netPnl,
                    roi: netPnl / position.margin,
                    exitReason: exitReason
                });
                position = null;
            }
        }

        // --- 2. 构造策略上下文 (时空复刻，只给当前及之前的数据) ---
        const history3m = allCandles3m.slice(0, i + 1).slice(-300);
        // 聚合 1H 数据 (模拟实盘获取到的最新 1H K线)
        const history1H = allCandles1H.filter(c => parseInt(c.ts) <= currentTime).slice(-300);
        
        const mockAccount: AccountContext = {
            balance: { totalEq: balance.toString(), availEq: balance.toString(), uTime: currentTime.toString() },
            positions: position ? [{
                instId: coinConf.instId, posSide: position.side, pos: position.size.toString(),
                avgPx: position.avgPrice.toString(), breakEvenPx: position.avgPrice.toString(),
                upl: "0", uplRatio: "0", mgnMode: "isolated", margin: position.margin.toString(),
                liqPx: "0", cTime: "0", leverage: config.leverage.toString(),
                slTriggerPx: position.sl.toString()
            }] : []
        };

        const mockMarket = {
            ticker: { last: currentPrice.toString(), instId: coinConf.instId } as any,
            candles3m: enrichCandlesWithEMA(history3m),
            candles1H: enrichCandlesWithEMA(history1H),
            candles5m: [], candles15m: [], fundingRate: "0", openInterest: "0", orderbook: {}, trades: []
        };

        // --- 3. 运行 AI 决策逻辑 ---
        const decision: AIDecision = await analyzeCoin(config.coin, deepseekApiKey, mockMarket, mockAccount, []);

        // --- 4. 执行决策 ---
        if (decision.action === 'BUY' || decision.action === 'SELL') {
            const isEntry = !position;
            const side = decision.action === 'BUY' ? 'long' : 'short';
            
            if (isEntry) {
                const entryPrice = currentPrice * (side === 'long' ? (1 + config.slippage) : (1 - config.slippage));
                const leverage = config.leverage;
                const size = parseFloat(decision.size);
                const sizeCoins = size * contractVal;
                
                const margin = (sizeCoins * entryPrice) / leverage;
                const openFee = sizeCoins * entryPrice * TAKER_FEE_RATE;
                
                if (balance >= margin + openFee) {
                    balance -= (margin + openFee);
                    position = {
                        side,
                        avgPrice: entryPrice,
                        size,
                        sl: parseFloat(decision.trading_decision.stop_loss),
                        margin
                    };
                }
            } else if (decision.action === (position?.side === 'long' ? 'SELL' : 'BUY')) {
                // 如果反向信号，这里回测逻辑简化为平仓（实盘会平仓后开反向）
                const exitPrice = currentPrice * (position!.side === 'long' ? (1 - config.slippage) : (1 + config.slippage));
                const sizeCoins = position!.size * contractVal;
                const pnl = position!.side === 'long' 
                    ? (exitPrice - position!.avgPrice) * sizeCoins 
                    : (position!.avgPrice - exitPrice) * sizeCoins;
                const closeFee = sizeCoins * exitPrice * TAKER_FEE_RATE;
                const netPnl = pnl - closeFee;
                
                balance += position!.margin + netPnl;
                trades.push({
                    id: Math.random().toString(),
                    type: position!.side.toUpperCase() as any,
                    entryTime: 0,
                    exitTime: currentTime,
                    entryPrice: position!.avgPrice,
                    exitPrice: exitPrice,
                    size: position!.size,
                    pnl: netPnl,
                    roi: netPnl / position!.margin,
                    exitReason: "Trend Reversal / Signal"
                });
                position = null;
            }
        } else if (decision.action === 'CLOSE' && position) {
             const exitPrice = currentPrice * (position.side === 'long' ? (1 - config.slippage) : (1 + config.slippage));
             const sizeCoins = position.size * contractVal;
             const pnl = position.side === 'long' ? (exitPrice - position.avgPrice) * sizeCoins : (position.avgPrice - exitPrice) * sizeCoins;
             const closeFee = sizeCoins * exitPrice * TAKER_FEE_RATE;
             const netPnl = pnl - closeFee;
             balance += position.margin + netPnl;
             trades.push({
                 id: Math.random().toString(), type: position.side.toUpperCase() as any, entryTime: 0, exitTime: currentTime,
                 entryPrice: position.avgPrice, exitPrice: exitPrice, size: position.size, pnl: netPnl, roi: netPnl / position.margin, exitReason: "AI Close Signal"
             });
             position = null;
        } else if (decision.action === 'UPDATE_TPSL' && position) {
            position.sl = parseFloat(decision.trading_decision.stop_loss);
        }

        // --- 5. 记录权益曲线 ---
        let currentUPL = 0;
        if (position) {
            const sizeCoins = position.size * contractVal;
            currentUPL = position.side === 'long' 
                ? (currentPrice - position.avgPrice) * sizeCoins 
                : (position.avgPrice - currentPrice) * sizeCoins;
        }
        equityCurve.push({ time: currentTime, equity: balance + (position ? position.margin : 0) + currentUPL });
    }

    // --- 6. 计算统计指标 ---
    const totalPnl = balance - initialBalance;
    const winTrades = trades.filter(t => t.pnl > 0);
    const lossTrades = trades.filter(t => t.pnl <= 0);
    const winRate = trades.length > 0 ? winTrades.length / trades.length : 0;
    
    const grossProfit = winTrades.reduce((sum, t) => sum + t.pnl, 0);
    const grossLoss = Math.abs(lossTrades.reduce((sum, t) => sum + t.pnl, 0));
    const profitFactor = grossLoss === 0 ? grossProfit : grossProfit / grossLoss;

    let maxDD = 0;
    let peak = initialBalance;
    equityCurve.forEach(e => {
        if (e.equity > peak) peak = e.equity;
        const dd = (peak - e.equity) / peak;
        if (dd > maxDD) maxDD = dd;
    });

    return {
        config,
        totalTrades: trades.length,
        winRate,
        profitFactor,
        totalPnl,
        maxDrawdown: maxDD,
        sharpeRatio: 0, // 简化计算
        finalBalance: balance + (position ? position.margin : 0),
        trades,
        equityCurve
    };
};
