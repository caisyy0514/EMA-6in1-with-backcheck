
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { MarketDataCollection, AccountContext, AIDecision, SystemLog, AppConfig, BacktestConfig } from './types';
import { DEFAULT_CONFIG, COIN_CONFIG } from './constants';
import * as okxService from './services/okxService';
import * as aiService from './services/aiService';
import { runBacktest } from './services/backtestEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors() as any);
app.use(express.json() as any);
app.use(express.static(path.join(__dirname, 'dist')) as any);

// --- Server State ---
let config: AppConfig = { ...DEFAULT_CONFIG };
let isRunning = false;
let marketData: MarketDataCollection | null = null;
let accountData: AccountContext | null = null;
let latestDecisions: Record<string, AIDecision> = {};
let decisionHistory: AIDecision[] = []; 
let logs: SystemLog[] = [];
let lastAnalysisTime = 0;
let isProcessing = false;

// --- Cleanup State ---
let lastCleanupTime = 0;
const CLEANUP_INTERVAL = 15 * 1000; 

const addLog = (type: SystemLog['type'], message: string) => {
  const log: SystemLog = { 
      id: Date.now().toString() + Math.random(), 
      timestamp: new Date(), 
      type, 
      message 
  };
  logs.push(log);
  if (logs.length > 500) logs = logs.slice(-500); 
  console.log(`[${type}] ${message}`);
};

const runTradingLoop = async () => {
    if (isProcessing) return;
    isProcessing = true;
    try {
        try {
            marketData = await okxService.fetchMarketData(config);
            accountData = await okxService.fetchAccountData(config);
        } catch (e: any) {
            if (isRunning) addLog('ERROR', `数据获取异常: ${e.message}`);
            return;
        }

        if (accountData && !config.isSimulation) {
            const currentActiveInstIds = new Set(
                accountData.positions
                .filter(p => parseFloat(p.pos) > 0)
                .map(p => p.instId)
            );

            if (Date.now() - lastCleanupTime > CLEANUP_INTERVAL) {
                lastCleanupTime = Date.now();
                const allPossibleInstIds = Object.values(COIN_CONFIG).map(c => c.instId);
                let auditedCoins: string[] = [];

                for (const instId of allPossibleInstIds) {
                    const coinName = Object.keys(COIN_CONFIG).find(k => COIN_CONFIG[k].instId === instId) || instId;
                    auditedCoins.push(coinName);
                    if (!currentActiveInstIds.has(instId)) {
                        const purgedAlgos = await okxService.checkAndCancelOrphanedAlgos(instId, config);
                        if (purgedAlgos.length > 0) {
                            addLog('WARNING', `[审计] ${coinName} 发现残留订单！正在执行紧急清理...`);
                        }
                    }
                }
            }
        }

        if (!isRunning) return;
        const now = Date.now();
        let intervalMs = 15000; 
        if (accountData && accountData.positions.length > 0) {
            const hasActivePos = accountData.positions.some(p => parseFloat(p.pos) > 0);
            if (hasActivePos) intervalMs = 10000; 
        }
        
        if (now - lastAnalysisTime < intervalMs) return;
        lastAnalysisTime = now;
        if (!marketData || !accountData) return;

        const decisions = await aiService.getTradingDecision(config.deepseekApiKey, marketData, accountData, logs);
        
        for (const decision of decisions) {
            decision.timestamp = Date.now();
            latestDecisions[decision.coin] = decision;
            decisionHistory.unshift(decision);
            
            const position = accountData.positions.find(p => p.instId === decision.instId);
            
            if (decision.action === 'UPDATE_TPSL') {
                if (position) {
                    const newSL = decision.trading_decision.stop_loss;
                    try {
                        await okxService.updatePositionTPSL(decision.instId, position.posSide as 'long' | 'short', position.pos, newSL, undefined, config);
                    } catch(err: any) {
                        addLog('ERROR', `[${decision.coin}] 止损更新失败: ${err.message}`);
                    }
                }
            } else if (decision.action !== 'HOLD') {
                try {
                    const res = await okxService.executeOrder(decision, config);
                    addLog('SUCCESS', `[${decision.coin}] 指令执行完毕: ${res.msg}`);
                } catch(err: any) {
                    addLog('ERROR', `[${decision.coin}] 指令执行失败: ${err.message}`);
                }
            }
        }
    } catch (e: any) {
        addLog('ERROR', `系统运行崩溃: ${e.message}`);
    } finally {
        isProcessing = false;
    }
};

setInterval(runTradingLoop, 5000);

app.get('/api/status', (req, res) => {
    res.json({ isRunning, config: { ...config, okxSecretKey: '***', okxPassphrase: '***', deepseekApiKey: '***' }, marketData, accountData, latestDecisions, logs });
});

app.get('/api/history', (req, res) => {
    const actions = decisionHistory.filter(d => d.action !== 'HOLD').slice(0, 50);
    res.json({ recent: decisionHistory.slice(0, 50), actions });
});

app.post('/api/config', (req, res) => {
    const newConfig = req.body;
    config = {
        ...config,
        ...newConfig,
        okxSecretKey: newConfig.okxSecretKey === '***' ? config.okxSecretKey : newConfig.okxSecretKey,
        okxPassphrase: newConfig.okxPassphrase === '***' ? config.okxPassphrase : newConfig.okxPassphrase,
        deepseekApiKey: newConfig.deepseekApiKey === '***' ? config.deepseekApiKey : newConfig.deepseekApiKey,
    };
    res.json({ success: true });
});

app.post('/api/toggle', (req, res) => {
    const { running } = req.body;
    isRunning = running;
    res.json({ success: true, isRunning });
});

// --- Backtest Endpoint ---
app.post('/api/backtest', async (req, res) => {
    const btConfig: BacktestConfig = req.body;
    try {
        addLog('INFO', `开始回测: ${btConfig.coin} | 天数: ${btConfig.days} | 初始资金: ${btConfig.initialBalance}`);
        
        const instId = COIN_CONFIG[btConfig.coin].instId;
        const candles3m = await okxService.fetchDeepHistory(instId, '3m', btConfig.days);
        const candles1H = await okxService.fetchDeepHistory(instId, '1H', btConfig.days);
        
        const result = await runBacktest(btConfig, candles3m, candles1H, config.deepseekApiKey);
        
        addLog('SUCCESS', `回测完成: ${btConfig.coin} | 总交易: ${result.totalTrades} | 总收益: ${result.totalPnl.toFixed(2)}U`);
        res.json(result);
    } catch (e: any) {
        addLog('ERROR', `回测失败: ${e.message}`);
        res.status(500).json({ error: e.message });
    }
});

app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

app.listen(PORT, () => {
    console.log(`Trading Server running on port ${PORT}`);
});
