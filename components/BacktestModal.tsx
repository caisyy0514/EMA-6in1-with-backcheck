
import React, { useState } from 'react';
import { X, Play, TrendingUp, TrendingDown, DollarSign, Activity, Percent, BarChart3, Clock, ShieldCheck, Target, Sparkles, AlertCircle, Info, Zap, ChevronDown, ChevronUp } from 'lucide-react';
import { BacktestConfig, BacktestResult } from '../types';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, Brush } from 'recharts';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  coin: string;
}

const BacktestModal: React.FC<Props> = ({ isOpen, onClose, coin }) => {
  const [config, setConfig] = useState<BacktestConfig>({
    coin,
    initialBalance: 1000,
    leverage: 20,
    days: 30, // Default to 30 days for 3.0
    slippage: 0.0005
  });
  
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [aiReport, setAiReport] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'trades' | 'events'>('trades');

  if (!isOpen) return null;

  const startBacktest = async () => {
    setLoading(true);
    setResult(null);
    setAiReport(null);
    try {
      const res = await fetch('/api/backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config)
      });
      const data = await res.json();
      setResult(data);
      // Automatically trigger AI analysis
      analyzeResult(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const analyzeResult = async (data: BacktestResult) => {
    setAnalyzing(true);
    try {
      const res = await fetch('/api/backtest/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      const resJson = await res.json();
      if (resJson.error) {
          setAiReport(`诊断失败: ${resJson.error}`);
      } else {
          setAiReport(resJson.analysis);
      }
    } catch (e) {
      console.error(e);
      setAiReport("连接分析接口失败，请检查网络或 DeepSeek API 配置。");
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
      <div className="bg-okx-card w-full max-w-7xl h-[95vh] rounded-2xl border border-okx-border shadow-2xl flex flex-col overflow-hidden">
        
        <div className="p-6 border-b border-okx-border flex justify-between items-center bg-okx-bg/50">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <BarChart3 className="text-okx-primary" /> Backtest Engine 3.0 (Cloud Intelligence)
            </h2>
            <p className="text-xs text-okx-subtext mt-1">深度回测引擎：支持 365+ 天高频模拟 & DeepSeek 智能诊断</p>
          </div>
          <button onClick={onClose} className="text-okx-subtext hover:text-white transition-colors">
            <X size={24} />
          </button>
        </div>

        <div className="flex-1 flex overflow-hidden">
          {/* Settings */}
          <div className="w-80 border-r border-okx-border p-6 flex flex-col gap-6 bg-[#0c0c0e]">
             <div className="space-y-5">
                <div className="space-y-2">
                    <label className="text-[10px] text-okx-subtext font-bold uppercase tracking-widest">初始资金 (USDT)</label>
                    <input type="number" className="w-full bg-okx-bg border border-okx-border rounded px-3 py-2 text-white font-mono focus:border-okx-primary outline-none" value={config.initialBalance} onChange={e => setConfig({...config, initialBalance: parseFloat(e.target.value)})}/>
                </div>
                <div className="space-y-2">
                    <label className="text-[10px] text-okx-subtext font-bold uppercase tracking-widest">逐仓杠杆</label>
                    <div className="flex items-center gap-4">
                      <input type="range" min="1" max="100" className="flex-1" value={config.leverage} onChange={e => setConfig({...config, leverage: parseInt(e.target.value)})}/>
                      <span className="font-mono text-white text-sm">{config.leverage}x</span>
                    </div>
                </div>
                <div className="space-y-2">
                    <label className="text-[10px] text-okx-subtext font-bold uppercase tracking-widest">回测周期 (Days)</label>
                    <div className="relative">
                      <input type="number" min="1" max="730" className="w-full bg-okx-bg border border-okx-border rounded px-3 py-2 text-white font-mono focus:border-okx-primary outline-none" value={config.days} onChange={e => setConfig({...config, days: parseInt(e.target.value)})}/>
                      {config.days >= 365 && <span className="absolute right-3 top-2 text-[9px] text-yellow-500 font-bold bg-yellow-500/10 px-1 rounded animate-pulse">LONG-TERM</span>}
                    </div>
                </div>
             </div>

             <button onClick={startBacktest} disabled={loading} className="mt-auto w-full py-4 bg-okx-primary hover:bg-blue-600 disabled:opacity-50 text-white rounded-xl font-bold flex items-center justify-center gap-2 shadow-lg transition-all">
                {loading ? <Activity className="animate-spin" /> : <Play size={20} />}
                {loading ? '大数据处理中...' : '启动 3.0 回测'}
             </button>
          </div>

          {/* Results Area */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-6 bg-okx-bg">
             {!result && !loading && (
                 <div className="h-full flex flex-col items-center justify-center text-okx-subtext">
                    <Sparkles size={64} className="opacity-10 mb-4 text-okx-primary" />
                    <p className="max-w-xs text-center">输入回测参数，引擎将从 OKX 服务器抓取历史 K 线并进行逐秒复盘推演。</p>
                 </div>
             )}

             {loading && (
                 <div className="h-full flex flex-col items-center justify-center space-y-6">
                    <div className="relative">
                      <div className="w-20 h-20 border-4 border-okx-primary/20 rounded-full animate-ping absolute"></div>
                      <div className="w-20 h-20 border-4 border-okx-primary border-t-transparent rounded-full animate-spin"></div>
                    </div>
                    <div className="text-center space-y-2">
                        <p className="text-white font-bold text-lg">正在重构时空数据...</p>
                        <p className="text-xs text-okx-subtext font-mono">抓取历史数据 @ 3m Precision | 计算 EMA 矩阵</p>
                    </div>
                 </div>
             )}

             {result && (
                 <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
                    {/* Metrics Dashboard */}
                    <div className="grid grid-cols-4 gap-4">
                        <div className="col-span-1 bg-okx-card p-4 rounded-xl border border-okx-border">
                            <div className="text-[10px] text-okx-subtext font-bold uppercase mb-1">净盈亏 (Net PnL)</div>
                            <div className={`text-2xl font-black font-mono ${result.totalPnl > 0 ? 'text-okx-up' : 'text-okx-down'}`}>
                                {result.totalPnl > 0 ? '+' : ''}{result.totalPnl.toFixed(2)}U
                            </div>
                            <div className="text-[10px] text-gray-500 mt-1">ROI: {(result.totalPnl/config.initialBalance*100).toFixed(2)}%</div>
                        </div>
                        <div className="col-span-1 bg-okx-card p-4 rounded-xl border border-okx-border">
                            <div className="text-[10px] text-okx-subtext font-bold uppercase mb-1">最大回撤 (Max DD)</div>
                            <div className="text-2xl font-black font-mono text-okx-down">
                                {(result.maxDrawdown*100).toFixed(2)}%
                            </div>
                            <div className="text-[10px] text-gray-500 mt-1">Peak-to-Valley Risk</div>
                        </div>
                        <div className="col-span-1 bg-okx-card p-4 rounded-xl border border-okx-border">
                            <div className="text-[10px] text-okx-subtext font-bold uppercase mb-1">盈亏因子 (PF)</div>
                            <div className={`text-2xl font-black font-mono ${result.profitFactor > 1.5 ? 'text-okx-up' : 'text-white'}`}>
                                {result.profitFactor.toFixed(2)}
                            </div>
                            <div className="text-[10px] text-gray-500 mt-1">Profit / Loss Ratio</div>
                        </div>
                        <div className="col-span-1 bg-okx-card p-4 rounded-xl border border-okx-border">
                            <div className="text-[10px] text-okx-subtext font-bold uppercase mb-1">交易频率</div>
                            <div className="text-2xl font-black font-mono text-blue-400">
                                {result.totalTrades} <span className="text-sm">笔</span>
                            </div>
                            <div className="text-[10px] text-gray-500 mt-1">Avg 1 per {(config.days / result.totalTrades).toFixed(1)} days</div>
                        </div>
                    </div>

                    {/* AI Analysis Card */}
                    <div className="bg-okx-primary/5 border border-okx-primary/20 rounded-2xl overflow-hidden shadow-xl">
                        <div className="px-5 py-3 border-b border-okx-primary/20 flex items-center justify-between bg-okx-primary/10">
                            <div className="flex items-center gap-2 text-okx-primary font-bold text-xs uppercase tracking-widest">
                                <Sparkles size={16} /> DeepSeek AI 深度量化诊断
                            </div>
                            {analyzing && <Activity className="animate-spin text-okx-primary" size={16} />}
                        </div>
                        <div className="p-5">
                            {analyzing ? (
                                <div className="space-y-2 animate-pulse">
                                    <div className="h-4 bg-okx-primary/10 rounded w-3/4"></div>
                                    <div className="h-4 bg-okx-primary/10 rounded w-1/2"></div>
                                    <div className="h-4 bg-okx-primary/10 rounded w-5/6"></div>
                                </div>
                            ) : aiReport ? (
                                <div className="text-sm text-gray-200 leading-relaxed font-sans whitespace-pre-wrap">
                                    {aiReport}
                                </div>
                            ) : (
                                <div className="text-xs text-okx-subtext italic">等待 AI 注入决策建议...</div>
                            )}
                        </div>
                    </div>

                    {/* Chart with Brush */}
                    <div className="bg-okx-card p-6 rounded-2xl border border-okx-border">
                        <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2 mb-6">
                            <Activity size={14} className="text-okx-primary" /> 账户权益全量透视 (Time Machine)
                        </h4>
                        <div className="h-80 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={result.equityCurve}>
                                    <defs>
                                        <linearGradient id="eqGradientBack" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#2563eb" stopOpacity={0.4}/>
                                            <stop offset="95%" stopColor="#2563eb" stopOpacity={0}/>
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#1f1f23" vertical={false} />
                                    <XAxis dataKey="time" hide />
                                    <YAxis domain={['auto', 'auto']} stroke="#52525b" tick={{fontSize: 10}} tickFormatter={(v) => `${v.toFixed(0)}U`} orientation="right" axisLine={false} tickLine={false} />
                                    <Tooltip contentStyle={{backgroundColor: '#09090b', borderColor: '#27272a', borderRadius: '8px', fontSize: '11px', color: '#fff'}} labelFormatter={(t) => new Date(t).toLocaleString()} />
                                    <Area type="monotone" dataKey="equity" stroke="#2563eb" strokeWidth={2} fill="url(#eqGradientBack)" animationDuration={1000} />
                                    <Brush dataKey="time" height={30} stroke="#2563eb" fill="#09090b" tickFormatter={(t) => new Date(t).toLocaleDateString()}/>
                                </AreaChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    {/* Tabs for detailed view */}
                    <div className="bg-okx-card rounded-2xl border border-okx-border overflow-hidden">
                        <div className="flex border-b border-okx-border">
                            <button 
                                onClick={() => setActiveTab('trades')}
                                className={`flex-1 py-4 text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition-all ${activeTab === 'trades' ? 'bg-okx-primary text-white' : 'text-okx-subtext hover:bg-white/5'}`}
                            >
                                <Zap size={14} /> 交易回溯 ({result.trades.length})
                            </button>
                            <button 
                                onClick={() => setActiveTab('events')}
                                className={`flex-1 py-4 text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition-all ${activeTab === 'events' ? 'bg-orange-600 text-white' : 'text-okx-subtext hover:bg-white/5'}`}
                            >
                                <Activity size={14} /> 关键指令流 ({result.events.length})
                            </button>
                        </div>

                        <div className="max-h-[400px] overflow-y-auto custom-scrollbar">
                            {activeTab === 'trades' ? (
                                <table className="w-full text-[11px] text-left">
                                    <thead className="bg-[#121214] text-gray-500 sticky top-0 uppercase font-bold">
                                        <tr>
                                            <th className="px-5 py-3">离场时刻</th>
                                            <th className="px-5 py-3">仓位</th>
                                            <th className="px-5 py-3">成交范围</th>
                                            <th className="px-5 py-3">收益率 (ROI)</th>
                                            <th className="px-5 py-3">执行摘要</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                        {result.trades.map((t, idx) => (
                                            <tr key={idx} className="hover:bg-white/5 transition-colors">
                                                <td className="px-5 py-4 font-mono text-gray-400">{new Date(t.exitTime).toLocaleString()}</td>
                                                <td className="px-5 py-4">
                                                    <span className={`px-2 py-0.5 rounded font-black text-[10px] ${t.type === 'LONG' ? 'bg-okx-up/10 text-okx-up' : 'bg-okx-down/10 text-okx-down'}`}>
                                                        {t.type}
                                                    </span>
                                                </td>
                                                <td className="px-5 py-4 font-mono text-gray-200">
                                                    {t.entryPrice.toFixed(2)} <span className="text-gray-600 mx-1">→</span> {t.exitPrice.toFixed(2)}
                                                </td>
                                                <td className={`px-5 py-4 font-bold font-mono ${(t.roi >= 0) ? 'text-okx-up' : 'text-okx-down'}`}>
                                                    {(t.roi * 100).toFixed(2)}%
                                                </td>
                                                <td className="px-5 py-4 text-okx-subtext italic">{t.exitReason}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            ) : (
                                <div className="divide-y divide-white/5">
                                    {result.events.map((e, idx) => (
                                        <div key={idx} className="p-4 hover:bg-white/5 flex items-center justify-between group transition-all">
                                            <div className="flex items-center gap-4">
                                                <div className="font-mono text-[10px] text-gray-600 w-32 shrink-0">{new Date(e.time).toLocaleString()}</div>
                                                <div className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                                    e.action === 'OPEN' ? 'bg-okx-up/20 text-okx-up' :
                                                    e.action === 'CLOSE' ? 'bg-okx-down/20 text-okx-down' :
                                                    e.action === 'MOVE_SL' ? 'bg-yellow-500/20 text-yellow-500' :
                                                    e.action === 'TREND_FLIP' ? 'bg-purple-500/20 text-purple-400' :
                                                    'bg-gray-800 text-gray-400'
                                                }`}>
                                                    {e.action}
                                                </div>
                                                <div className="text-xs text-gray-300 group-hover:text-white transition-colors">{e.message}</div>
                                            </div>
                                            <div className="font-mono text-xs text-gray-500">{e.price.toFixed(2)}</div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                 </div>
             )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default BacktestModal;
