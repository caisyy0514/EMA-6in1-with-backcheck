
import React, { useState } from 'react';
import { X, Play, TrendingUp, TrendingDown, DollarSign, Activity, Percent, Layers, BarChart3, Clock } from 'lucide-react';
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
    leverage: 10,
    days: 7,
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
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-okx-card w-full max-w-6xl h-[90vh] rounded-2xl border border-okx-border shadow-2xl flex flex-col overflow-hidden">
        
        {/* Header */}
        <div className="p-6 border-b border-okx-border flex justify-between items-center shrink-0 bg-okx-bg/50">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <BarChart3 className="text-okx-primary" /> 时空复刻回测引擎
            </h2>
            <p className="text-xs text-okx-subtext mt-1">基于 OKX 真实历史 K 线 & 逐根模拟</p>
          </div>
          <button onClick={onClose} className="text-okx-subtext hover:text-white transition-colors">
            <X size={24} />
          </button>
        </div>

        <div className="flex-1 flex overflow-hidden">
          {/* Settings Sidebar */}
          <div className="w-80 border-r border-okx-border p-6 flex flex-col gap-6 shrink-0 bg-[#0c0c0e]">
             <div className="space-y-4">
                <div className="space-y-2">
                    <label className="text-xs text-okx-subtext font-bold uppercase tracking-widest">回测币种</label>
                    <div className="bg-okx-bg border border-okx-border rounded p-2 text-white font-mono">{config.coin}</div>
                </div>
                <div className="space-y-2">
                    <label className="text-xs text-okx-subtext font-bold uppercase tracking-widest">初始资金 (USDT)</label>
                    <input 
                        type="number" 
                        className="w-full bg-okx-bg border border-okx-border rounded p-2 text-white focus:outline-none focus:border-okx-primary"
                        value={config.initialBalance}
                        onChange={e => setConfig({...config, initialBalance: parseFloat(e.target.value)})}
                    />
                </div>
                <div className="space-y-2">
                    <label className="text-xs text-okx-subtext font-bold uppercase tracking-widest">使用杠杆 (X)</label>
                    <input 
                        type="number" 
                        className="w-full bg-okx-bg border border-okx-border rounded p-2 text-white focus:outline-none focus:border-okx-primary"
                        value={config.leverage}
                        onChange={e => setConfig({...config, leverage: parseFloat(e.target.value)})}
                    />
                </div>
                <div className="space-y-2">
                    <label className="text-xs text-okx-subtext font-bold uppercase tracking-widest">回测天数 (Max 30)</label>
                    <input 
                        type="number" 
                        className="w-full bg-okx-bg border border-okx-border rounded p-2 text-white focus:outline-none focus:border-okx-primary"
                        value={config.days}
                        max={30}
                        onChange={e => setConfig({...config, days: Math.min(30, parseFloat(e.target.value))})}
                    />
                </div>
                <div className="space-y-2">
                    <label className="text-xs text-okx-subtext font-bold uppercase tracking-widest">模拟滑点 (%)</label>
                    <input 
                        type="number" 
                        step="0.01"
                        className="w-full bg-okx-bg border border-okx-border rounded p-2 text-white focus:outline-none focus:border-okx-primary"
                        value={config.slippage * 100}
                        onChange={e => setConfig({...config, slippage: parseFloat(e.target.value) / 100})}
                    />
                </div>
             </div>

             <button 
                onClick={startBacktest}
                disabled={loading}
                className="mt-auto w-full py-4 bg-okx-primary hover:bg-blue-600 disabled:opacity-50 text-white rounded-xl font-bold flex items-center justify-center gap-2 shadow-lg shadow-okx-primary/20 transition-all"
             >
                {loading ? <Activity className="animate-spin" /> : <Play size={20} />}
                {loading ? '回测执行中...' : '开始回测'}
             </button>
          </div>

          {/* Results Area */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-6 bg-okx-bg">
             {!result && !loading && (
                 <div className="h-full flex flex-col items-center justify-center text-okx-subtext">
                    <BarChart3 size={64} className="opacity-10 mb-4" />
                    <p>设置参数并点击“开始回测”</p>
                 </div>
             )}

             {loading && (
                 <div className="h-full flex flex-col items-center justify-center space-y-4">
                    <div className="w-16 h-16 border-4 border-okx-primary border-t-transparent rounded-full animate-spin"></div>
                    <div className="text-center">
                        <p className="text-white font-bold">正在拉取历史数据...</p>
                        <p className="text-xs text-okx-subtext mt-1">这可能需要几秒钟，请稍候</p>
                    </div>
                 </div>
             )}

             {result && (
                 <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
                    {/* Metrics Grid */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div className="bg-okx-card p-4 rounded-xl border border-okx-border">
                            <div className="text-xs text-okx-subtext mb-1 flex items-center gap-1"><TrendingUp size={12}/> 总收益</div>
                            <div className={`text-2xl font-black font-mono ${result.totalPnl >= 0 ? 'text-okx-up' : 'text-okx-down'}`}>
                                {result.totalPnl >= 0 ? '+' : ''}{result.totalPnl.toFixed(2)}U
                            </div>
                            <div className="text-[10px] text-gray-500 mt-1">ROI: {(result.totalPnl / result.config.initialBalance * 100).toFixed(2)}%</div>
                        </div>
                        <div className="bg-okx-card p-4 rounded-xl border border-okx-border">
                            <div className="text-xs text-okx-subtext mb-1 flex items-center gap-1"><Percent size={12}/> 胜率</div>
                            <div className="text-2xl font-black font-mono text-white">{(result.winRate * 100).toFixed(1)}%</div>
                            <div className="text-[10px] text-gray-500 mt-1">交易次数: {result.totalTrades}</div>
                        </div>
                        <div className="bg-okx-card p-4 rounded-xl border border-okx-border">
                            <div className="text-xs text-okx-subtext mb-1 flex items-center gap-1"><TrendingDown size={12}/> 最大回撤</div>
                            <div className="text-2xl font-black font-mono text-okx-down">{(result.maxDrawdown * 100).toFixed(2)}%</div>
                            <div className="text-[10px] text-gray-500 mt-1">MDD (Equity)</div>
                        </div>
                        <div className="bg-okx-card p-4 rounded-xl border border-okx-border">
                            <div className="text-xs text-okx-subtext mb-1 flex items-center gap-1"><DollarSign size={12}/> 盈亏比</div>
                            <div className="text-2xl font-black font-mono text-blue-400">{result.profitFactor.toFixed(2)}</div>
                            <div className="text-[10px] text-gray-500 mt-1">Profit Factor</div>
                        </div>
                    </div>

                    {/* Chart Area */}
                    <div className="bg-okx-card p-6 rounded-2xl border border-okx-border">
                        <h4 className="text-sm font-bold text-white mb-6">权益增长曲线 (Equity Curve)</h4>
                        <div className="h-64 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={result.equityCurve}>
                                    <defs>
                                        <linearGradient id="colorEq" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#2563eb" stopOpacity={0.3}/>
                                            <stop offset="95%" stopColor="#2563eb" stopOpacity={0}/>
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                                    <XAxis 
                                        dataKey="time" 
                                        hide
                                    />
                                    <YAxis 
                                        domain={['auto', 'auto']} 
                                        stroke="#52525b" 
                                        tick={{fontSize: 10}} 
                                        tickFormatter={(v) => `${v.toFixed(0)}U`}
                                    />
                                    <Tooltip 
                                        contentStyle={{backgroundColor: '#18181b', borderColor: '#27272a', fontSize: '12px'}}
                                        labelFormatter={(t) => new Date(t).toLocaleString()}
                                        formatter={(v: any) => [`${v.toFixed(2)} USDT`, '权益']}
                                    />
                                    <Area type="monotone" dataKey="equity" stroke="#2563eb" fillOpacity={1} fill="url(#colorEq)" />
                                </AreaChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    {/* Trade List */}
                    <div className="bg-okx-card rounded-2xl border border-okx-border overflow-hidden">
                        <div className="px-6 py-4 border-b border-okx-border bg-okx-bg/30 font-bold text-sm">交易记录明细</div>
                        <table className="w-full text-xs text-left">
                            <thead className="bg-[#121214] text-okx-subtext font-bold uppercase tracking-wider">
                                <tr>
                                    <th className="px-6 py-3">时间</th>
                                    <th className="px-6 py-3">类型</th>
                                    <th className="px-6 py-3">进场/出场</th>
                                    <th className="px-6 py-3">盈亏 (U)</th>
                                    <th className="px-6 py-3">收益率</th>
                                    <th className="px-6 py-3">出场理由</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-800">
                                {result.trades.map((t, idx) => (
                                    <tr key={idx} className="hover:bg-white/5 transition-colors">
                                        <td className="px-6 py-4 font-mono text-gray-400">
                                            {new Date(t.exitTime).toLocaleString()}
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className={`px-2 py-0.5 rounded font-bold ${t.type === 'LONG' ? 'bg-okx-up/10 text-okx-up' : 'bg-okx-down/10 text-okx-down'}`}>
                                                {t.type}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 font-mono">
                                            {t.entryPrice.toFixed(2)} → {t.exitPrice.toFixed(2)}
                                        </td>
                                        <td className={`px-6 py-4 font-bold ${t.pnl >= 0 ? 'text-okx-up' : 'text-okx-down'}`}>
                                            {t.pnl >= 0 ? '+' : ''}{t.pnl.toFixed(2)}
                                        </td>
                                        <td className={`px-6 py-4 font-bold ${t.roi >= 0 ? 'text-okx-up' : 'text-okx-down'}`}>
                                            {(t.roi * 100).toFixed(2)}%
                                        </td>
                                        <td className="px-6 py-4 text-okx-subtext">
                                            {t.exitReason}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {result.trades.length === 0 && (
                            <div className="p-12 text-center text-okx-subtext">回测期间无成交记录</div>
                        )}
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
