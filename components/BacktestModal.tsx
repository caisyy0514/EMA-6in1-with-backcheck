
import React, { useState } from 'react';
import { X, Play, TrendingUp, TrendingDown, DollarSign, Activity, Percent, BarChart3, Clock, ShieldCheck, Target } from 'lucide-react';
import { BacktestConfig, BacktestResult } from '../types';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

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
    days: 14,
    slippage: 0.0005
  });
  
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<BacktestResult | null>(null);

  if (!isOpen) return null;

  const startBacktest = async () => {
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch('/api/backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config)
      });
      const data = await res.json();
      setResult(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
      <div className="bg-okx-card w-full max-w-7xl h-[95vh] rounded-2xl border border-okx-border shadow-2xl flex flex-col overflow-hidden">
        
        {/* Header */}
        <div className="p-6 border-b border-okx-border flex justify-between items-center bg-okx-bg/50">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <BarChart3 className="text-okx-primary" /> Backtest Engine 2.0 (High-Fidelity)
            </h2>
            <p className="text-xs text-okx-subtext mt-1">EMA 逐仓滚仓策略深度回测系统</p>
          </div>
          <button onClick={onClose} className="text-okx-subtext hover:text-white transition-colors">
            <X size={24} />
          </button>
        </div>

        <div className="flex-1 flex overflow-hidden">
          {/* Settings Sidebar */}
          <div className="w-80 border-r border-okx-border p-6 flex flex-col gap-6 bg-[#0c0c0e]">
             <div className="space-y-5">
                <div className="space-y-2">
                    <label className="text-[10px] text-okx-subtext font-bold uppercase tracking-widest">回测资产</label>
                    <div className="bg-okx-bg border border-okx-border rounded p-3 text-white font-mono flex items-center justify-between">
                        {config.coin} <span className="text-[10px] text-okx-primary bg-okx-primary/10 px-1 rounded">SWAP</span>
                    </div>
                </div>
                <div className="space-y-2">
                    <label className="text-[10px] text-okx-subtext font-bold uppercase tracking-widest">初始资金 (USDT)</label>
                    <div className="relative">
                        <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={14} />
                        <input type="number" className="w-full bg-okx-bg border border-okx-border rounded pl-8 pr-3 py-2 text-white font-mono focus:border-okx-primary outline-none" value={config.initialBalance} onChange={e => setConfig({...config, initialBalance: parseFloat(e.target.value)})}/>
                    </div>
                </div>
                <div className="space-y-2">
                    <label className="text-[10px] text-okx-subtext font-bold uppercase tracking-widest">逐仓杠杆 (Leverage)</label>
                    <input type="range" min="1" max="50" className="w-full" value={config.leverage} onChange={e => setConfig({...config, leverage: parseInt(e.target.value)})}/>
                    <div className="text-right text-xs text-white font-mono">{config.leverage}x</div>
                </div>
                <div className="space-y-2">
                    <label className="text-[10px] text-okx-subtext font-bold uppercase tracking-widest">回测周期 (Days)</label>
                    <input type="number" className="w-full bg-okx-bg border border-okx-border rounded px-3 py-2 text-white font-mono focus:border-okx-primary outline-none" value={config.days} onChange={e => setConfig({...config, days: parseInt(e.target.value)})}/>
                </div>
             </div>

             <button onClick={startBacktest} disabled={loading} className="mt-auto w-full py-4 bg-okx-primary hover:bg-blue-600 disabled:opacity-50 text-white rounded-xl font-bold flex items-center justify-center gap-2 shadow-lg transition-all">
                {loading ? <Activity className="animate-spin" /> : <Play size={20} />}
                {loading ? '回测计算中...' : '启动时空复刻'}
             </button>
          </div>

          {/* Results Area */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-6 bg-okx-bg">
             {!result && !loading && (
                 <div className="h-full flex flex-col items-center justify-center text-okx-subtext">
                    <BarChart3 size={64} className="opacity-10 mb-4" />
                    <p>等待策略指令集生成...</p>
                 </div>
             )}

             {loading && (
                 <div className="h-full flex flex-col items-center justify-center space-y-4">
                    <div className="w-12 h-12 border-4 border-okx-primary border-t-transparent rounded-full animate-spin"></div>
                    <p className="text-sm font-mono animate-pulse">Scanning Historical Data @ 3m Precision...</p>
                 </div>
             )}

             {result && (
                 <div className="space-y-6">
                    {/* Strategy Status Indicator */}
                    <div className={`p-4 rounded-xl border flex items-center justify-between ${result.totalPnl > 0 ? 'bg-okx-up/5 border-okx-up/20' : 'bg-okx-down/5 border-okx-down/20'}`}>
                        <div className="flex items-center gap-3">
                            <div className={`p-2 rounded-full ${result.totalPnl > 0 ? 'bg-okx-up text-white' : 'bg-okx-down text-white'}`}>
                                {result.totalPnl > 0 ? <TrendingUp size={20}/> : <TrendingDown size={20}/>}
                            </div>
                            <div>
                                <h3 className="font-bold text-white">策略绩效：{result.totalPnl > 0 ? '具备实战潜力' : '当前周期不稳定'}</h3>
                                <p className="text-xs text-okx-subtext">基于过去 {config.days} 天历史推演，盈亏因子 {result.profitFactor.toFixed(2)}</p>
                            </div>
                        </div>
                        <div className="text-right">
                            <div className="text-xs text-okx-subtext uppercase">预期单笔利润</div>
                            <div className="text-xl font-black font-mono text-white">{result.expectancy.toFixed(2)} U</div>
                        </div>
                    </div>

                    {/* Metrics Grid */}
                    <div className="grid grid-cols-4 gap-4">
                        {[
                            { label: '累计净利润', val: `${result.totalPnl.toFixed(2)}U`, sub: `ROI: ${(result.totalPnl/config.initialBalance*100).toFixed(1)}%`, color: result.totalPnl > 0 ? 'text-okx-up' : 'text-okx-down' },
                            { label: '最大资产回撤', val: `${(result.maxDrawdown*100).toFixed(2)}%`, sub: 'Peak-to-Valley', color: 'text-okx-down' },
                            { label: '胜率 (Win Rate)', val: `${(result.winRate*100).toFixed(1)}%`, sub: `${result.totalTrades} 总交易`, color: 'text-white' },
                            { label: '回撤修复天数', val: `${result.recoveryDays} Days`, sub: 'Est. Recovery', color: 'text-blue-400' }
                        ].map((m, i) => (
                            <div key={i} className="bg-okx-card p-4 rounded-xl border border-okx-border">
                                <div className="text-[10px] text-okx-subtext font-bold uppercase mb-1">{m.label}</div>
                                <div className={`text-xl font-black font-mono ${m.color}`}>{m.val}</div>
                                <div className="text-[10px] text-gray-500 mt-1">{m.sub}</div>
                            </div>
                        ))}
                    </div>

                    {/* Equity Chart */}
                    <div className="bg-okx-card p-6 rounded-2xl border border-okx-border">
                        <div className="flex items-center justify-between mb-6">
                            <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                                <Activity size={14} className="text-okx-primary" /> 账户权益增长曲线
                            </h4>
                        </div>
                        <div className="h-72 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={result.equityCurve}>
                                    <defs>
                                        <linearGradient id="eqGradient" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#2563eb" stopOpacity={0.3}/>
                                            <stop offset="95%" stopColor="#2563eb" stopOpacity={0}/>
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="2 2" stroke="#27272a" vertical={false} />
                                    <XAxis dataKey="time" hide />
                                    <YAxis domain={['auto', 'auto']} stroke="#52525b" tick={{fontSize: 10}} tickFormatter={(v) => `${v.toFixed(0)}U`} orientation="right" axisLine={false} tickLine={false} />
                                    <Tooltip contentStyle={{backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: '8px', fontSize: '11px'}} labelFormatter={(t) => new Date(t).toLocaleString()} />
                                    <Area type="monotone" dataKey="equity" stroke="#2563eb" strokeWidth={2} fill="url(#eqGradient)" animationDuration={1000} />
                                </AreaChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    {/* Trade Log */}
                    <div className="bg-okx-card rounded-xl border border-okx-border overflow-hidden">
                        <div className="px-5 py-4 border-b border-okx-border bg-okx-bg/30 font-bold text-xs flex items-center gap-2 uppercase tracking-widest text-okx-subtext">
                            <Clock size={14} /> 交易指令历史回溯
                        </div>
                        <div className="max-h-60 overflow-y-auto custom-scrollbar">
                            <table className="w-full text-[11px] text-left">
                                <thead className="bg-[#121214] text-gray-500 sticky top-0 uppercase">
                                    <tr>
                                        <th className="px-5 py-3">时间</th>
                                        <th className="px-5 py-3">类型</th>
                                        <th className="px-5 py-3">成交价格</th>
                                        <th className="px-5 py-3">净盈亏</th>
                                        <th className="px-5 py-3">执行原因</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-white/5">
                                    {result.trades.map((t, idx) => (
                                        <tr key={idx} className="hover:bg-white/5 transition-colors">
                                            <td className="px-5 py-3 font-mono text-gray-400">{new Date(t.exitTime).toLocaleString()}</td>
                                            <td className="px-5 py-3">
                                                <span className={`px-2 py-0.5 rounded font-black text-[10px] ${t.type === 'LONG' ? 'bg-okx-up/10 text-okx-up' : 'bg-okx-down/10 text-okx-down'}`}>
                                                    {t.type}
                                                </span>
                                            </td>
                                            <td className="px-5 py-3 font-mono">{t.entryPrice.toFixed(2)} → {t.exitPrice.toFixed(2)}</td>
                                            <td className={`px-5 py-3 font-bold font-mono ${t.pnl >= 0 ? 'text-okx-up' : 'text-okx-down'}`}>
                                                {t.pnl >= 0 ? '+' : ''}{t.pnl.toFixed(2)}U
                                            </td>
                                            <td className="px-5 py-3 text-okx-subtext italic">{t.exitReason}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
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
