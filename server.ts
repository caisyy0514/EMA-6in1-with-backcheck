
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { MarketDataCollection, AccountContext, AIDecision, SystemLog, AppConfig, BacktestConfig, BacktestResult } from './types';
import { DEFAULT_CONFIG, COIN_CONFIG } from './constants';
import * as okxService from './services/okxService';
import * as aiService from './services/aiService';
import { runBacktest } from './services/backtestEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors() as any);
app.use(express.json({ limit: '50mb' }) as any);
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
        if (!isRunning) return;
        const now = Date.now();
        let intervalMs = 15000; 
        if (now - lastAnalysisTime < intervalMs) return;
        lastAnalysisTime = now;
        if (!marketData || !accountData) return;
        
        const enabledCoins = config.enabledCoins || [];
        const decisions = await aiService.getTradingDecision(config.deepseekApiKey, marketData, accountData, logs, enabledCoins);
        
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
    res.json({ recent: decisionHistory.slice(0, 50), actions: decisionHistory.filter(d => d.action !== 'HOLD').slice(0, 50) });
});

app.post('/api/config', (req, res) => {
    const newConfig = req.body;
    config = { ...config, ...newConfig };
    res.json({ success: true });
});

app.post('/api/toggle', (req, res) => {
    isRunning = req.body.running;
    res.json({ success: true, isRunning });
});

app.post('/api/backtest', async (req, res) => {
    const btConfig: BacktestConfig = req.body;
    try {
        addLog('INFO', `[引擎3.0] 启动深度回测: ${btConfig.coin} | 周期: ${btConfig.days}天`);
        const instId = COIN_CONFIG[btConfig.coin].instId;
        const candles3m = await okxService.fetchDeepHistory(instId, '3m', btConfig.days);
        const candles1H = await okxService.fetchDeepHistory(instId, '1H', btConfig.days);
        const result = await runBacktest(btConfig, candles3m, candles1H);
        addLog('SUCCESS', `[引擎3.0] 回测完毕 | 盈利: ${result.totalPnl.toFixed(2)}U`);
        res.json(result);
    } catch (e: any) {
        addLog('ERROR', `回测失败: ${e.message}`);
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/backtest/analyze', async (req, res) => {
    const result: BacktestResult = req.body;
    const apiKey = config.deepseekApiKey;

    if (!apiKey) {
        return res.status(400).json({ error: "未配置 DeepSeek API Key，无法进行 AI 诊断" });
    }

    try {
        const prompt = `
        作为加密货币量化专家，请深度诊断以下 ETH 滚仓策略回测结果：
        - 标的: ${result.config.coin}
        - 周期: ${result.config.days} 天
        - 盈亏因子: ${result.profitFactor.toFixed(2)}
        - 胜率: ${(result.winRate * 100).toFixed(1)}%
        - 最大回撤: ${(result.maxDrawdown * 100).toFixed(2)}%
        - 总收益: ${result.totalPnl.toFixed(2)} USDT
        - 关键交易摘要 (最后5笔): ${JSON.stringify(result.trades.slice(0, 5))}

        请分析：
        1. 策略在该周期的核心瓶颈（回撤原因）。
        2. 给针对性执行建议（如是否适合实盘）。
        3. 参数优化建议（EMA周期、杠杆等）。
        回答请简洁有力，直接使用中文。
        `;

        const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: 'deepseek-chat',
                messages: [
                    { role: 'system', content: '你是一位专业的加密货币量化交易策略分析师。' },
                    { role: 'user', content: prompt }
                ],
                temperature: 0.7
            })
        });

        const data = await response.json();
        if (data.error) throw new Error(data.error.message || "DeepSeek API Error");

        res.json({ analysis: data.choices[0].message.content });
    } catch (e: any) {
        console.error("Backtest Analysis Error:", e);
        res.status(500).json({ error: `AI 诊断失败: ${e.message}` });
    }
});

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'dist', 'index.html')));

app.listen(PORT, () => console.log(`Trading Server running on port ${PORT}`));
