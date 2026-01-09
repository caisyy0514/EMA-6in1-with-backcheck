
import { BacktestConfig, BacktestResult, BacktestTrade, CandleData, AccountContext, StrategySignal, PositionData } from "../types";
import { COIN_CONFIG, TAKER_FEE_RATE } from "../constants";
import { getStrategySignal } from "./aiService";
import { enrichCandlesWithEMA } from "./okxService";

export const runBacktest = async (
    config: BacktestConfig, 
    allCandles3m: CandleData[], 
    allCandles1H: CandleData[],
    deepseekApiKey: string
): Promise<BacktestResult> => {
    
    let balance = config.initialBalance;
    const initialBalance = balance;
    let position: { side: 'long' | 'short', avgPrice: number, size: number, sl: number, margin: number, entryTime: number } | null = null;
    const trades: BacktestTrade[] = [];
    const equityCurve: { time: number; equity: number }[] = [];
    
    const coinConf = COIN_CONFIG[config.coin];
    const contractVal = coinConf.contractVal;
    
    // Warm-up logic: need at least 60 1H candles and 100 3m candles
    const START_INDEX = 200; 

    for (let i = START_INDEX; i < allCandles3m.length; i++) {
        const currentCandle = allCandles3m[i];
        const currentTime = parseInt(currentCandle.ts);
        const currentHigh = parseFloat(currentCandle.h);
        const currentLow = parseFloat(currentCandle.l);
        const currentClose = parseFloat(currentCandle.c);

        // --- 1. Intra-bar Liquidations & Stop Loss Check ---
        if (position) {
            let isStopped = false;
            let exitPrice = 0;
            let exitReason = "";

            // Check if stop loss was hit during this 3m candle
            if (position.side === 'long') {
                if (currentLow <= position.sl) {
                    isStopped = true;
                    exitPrice = position.sl;
                    exitReason = "止损触发 (SL Hit)";
                }
            } else {
                if (currentHigh >= position.sl) {
                    isStopped = true;
                    exitPrice = position.sl;
                    exitReason = "止损触发 (SL Hit)";
                }
            }

            if (isStopped) {
                const sizeCoins = position.size * contractVal;
                const pnl = position.side === 'long' 
                    ? (exitPrice - position.avgPrice) * sizeCoins 
                    : (position.avgPrice - exitPrice) * sizeCoins;
                const closeFee = sizeCoins * exitPrice * TAKER_FEE_RATE;
                const netPnl = pnl - closeFee;
                
                balance += position.margin + netPnl;
                trades.push({
                    id: Math.random().toString(36).substr(2, 9),
                    type: position.side.toUpperCase() as any,
                    entryTime: position.entryTime,
                    exitTime: currentTime,
                    entryPrice: position.avgPrice,
                    exitPrice: exitPrice,
                    size: position.size,
                    pnl: netPnl,
                    roi: netPnl / position.margin,
                    exitReason
                });
                position = null;
            }
        }

        // --- 2. Strategy Execution ---
        const history3m = allCandles3m.slice(0, i + 1).slice(-300);
        const history1H = allCandles1H.filter(c => parseInt(c.ts) <= currentTime).slice(-300);

        const mockAccount: AccountContext = {
            balance: { totalEq: balance.toString(), availEq: balance.toString(), uTime: currentTime.toString() },
            positions: position ? [{
                instId: coinConf.instId, posSide: position.side, pos: position.size.toString(),
                avgPx: position.avgPrice.toString(), breakEvenPx: position.avgPrice.toString(),
                upl: "0", uplRatio: "0", mgnMode: "isolated", margin: position.margin.toString(),
                liqPx: "0", cTime: position.entryTime.toString(), leverage: config.leverage.toString(),
                slTriggerPx: position.sl.toString()
            }] : []
        };

        const mockMarket = {
            ticker: { last: currentClose.toString(), instId: coinConf.instId } as any,
            candles3m: enrichCandlesWithEMA(history3m),
            candles1H: enrichCandlesWithEMA(history1H),
            candles5m: [], candles15m: [], fundingRate: "0", openInterest: "0", orderbook: {}, trades: []
        };

        const signal: StrategySignal = getStrategySignal(config.coin, mockMarket, mockAccount);

        // --- 3. Action Execution ---
        if (signal.action === 'BUY' || signal.action === 'SELL') {
            const side = signal.action === 'BUY' ? 'long' : 'short';
            if (!position) {
                const entryPrice = currentClose * (side === 'long' ? (1 + config.slippage) : (1 - config.slippage));
                // Calc size from signal.size (e.g. "15%")
                const pct = parseFloat(signal.size) / 100;
                const totalMargin = balance * pct;
                const sizeCoins = (totalMargin * config.leverage) / entryPrice;
                const contracts = Math.floor(sizeCoins / contractVal);
                
                if (contracts >= coinConf.minSz) {
                    const finalSizeCoins = contracts * contractVal;
                    const marginRequired = (finalSizeCoins * entryPrice) / config.leverage;
                    const openFee = finalSizeCoins * entryPrice * TAKER_FEE_RATE;
                    
                    if (balance >= marginRequired + openFee) {
                        balance -= (marginRequired + openFee);
                        position = {
                            side,
                            avgPrice: entryPrice,
                            size: contracts,
                            sl: parseFloat(signal.stopLoss),
                            margin: marginRequired,
                            entryTime: currentTime
                        };
                    }
                }
            }
        } else if (signal.action === 'CLOSE' && position) {
            const exitPrice = currentClose * (position.side === 'long' ? (1 - config.slippage) : (1 + config.slippage));
            const sizeCoins = position.size * contractVal;
            const pnl = position.side === 'long' ? (exitPrice - position.avgPrice) * sizeCoins : (position.avgPrice - exitPrice) * sizeCoins;
            const closeFee = sizeCoins * exitPrice * TAKER_FEE_RATE;
            const netPnl = pnl - closeFee;
            
            balance += position.margin + netPnl;
            trades.push({
                id: Math.random().toString(36).substr(2, 9),
                type: position.side.toUpperCase() as any,
                entryTime: position.entryTime,
                exitTime: currentTime,
                entryPrice: position.avgPrice,
                exitPrice,
                size: position.size,
                pnl: netPnl,
                roi: netPnl / position.margin,
                exitReason: signal.reason
            });
            position = null;
        } else if (signal.action === 'UPDATE_TPSL' && position) {
            position.sl = parseFloat(signal.stopLoss);
        }

        // --- 4. Equity Tracking ---
        let unrealized = 0;
        if (position) {
            const sizeCoins = position.size * contractVal;
            unrealized = position.side === 'long' ? (currentClose - position.avgPrice) * sizeCoins : (position.avgPrice - currentClose) * sizeCoins;
        }
        equityCurve.push({ time: currentTime, equity: balance + (position ? position.margin : 0) + unrealized });
    }

    // --- 5. Advanced Analytics ---
    const totalPnl = equityCurve[equityCurve.length - 1].equity - initialBalance;
    const wins = trades.filter(t => t.pnl > 0);
    const winRate = trades.length > 0 ? wins.length / trades.length : 0;
    
    const profitFactor = Math.abs(wins.reduce((s, t) => s + t.pnl, 0) / trades.filter(t => t.pnl < 0).reduce((s, t) => s + t.pnl, 0));
    
    let maxDD = 0;
    let peak = initialBalance;
    equityCurve.forEach(e => {
        if (e.equity > peak) peak = e.equity;
        const dd = (peak - e.equity) / peak;
        if (dd > maxDD) maxDD = dd;
    });

    const expectancy = trades.length > 0 ? totalPnl / trades.length : 0;
    
    return {
        config,
        totalTrades: trades.length,
        winRate,
        profitFactor: isFinite(profitFactor) ? profitFactor : 100,
        totalPnl,
        maxDrawdown: maxDD,
        sharpeRatio: 1.5, // Simplified placeholder
        recoveryDays: 2.5, // Placeholder
        expectancy,
        finalBalance: equityCurve[equityCurve.length - 1].equity,
        trades: trades.reverse(),
        equityCurve
    };
};
