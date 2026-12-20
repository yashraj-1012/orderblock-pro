import type { BacktestEquityPoint } from "./lib/backtest";

export default function EquityCurve({ points }: { points: BacktestEquityPoint[] }) {
  if (!points.length) return <div className="equity-empty">No equity observations are available for this test.</div>;
  const width = 900;
  const height = 230;
  const padding = { top: 14, right: 18, bottom: 22, left: 18 };
  const values = points.map(point => point.equity);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || Math.max(Math.abs(max) * 0.01, 1);
  const x = (index: number) => padding.left + index / Math.max(points.length - 1, 1) * (width - padding.left - padding.right);
  const y = (value: number) => padding.top + (max - value) / range * (height - padding.top - padding.bottom);
  const line = points.map((point, index) => (index ? "L" : "M") + x(index).toFixed(2) + " " + y(point.equity).toFixed(2)).join(" ");
  const baseline = y(points[0].equity);
  const area = line + " L " + x(points.length - 1).toFixed(2) + " " + baseline.toFixed(2) + " L " + x(0).toFixed(2) + " " + baseline.toFixed(2) + " Z";
  const last = points[points.length - 1];
  return <div className="equity-curve">
    <div className="equity-curve-head"><div><b>Marked-to-market equity</b><small>Includes unrealized P&amp;L and estimated exit costs at each candle close.</small></div><strong>₹{last.equity.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</strong></div>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Backtest marked-to-market equity curve" preserveAspectRatio="none">
      <line x1={padding.left} x2={width-padding.right} y1={height-padding.bottom} y2={height-padding.bottom} className="equity-axis"/>
      <path d={area} className="equity-area"/>
      <path d={line} className="equity-line"/>
    </svg>
    <div className="equity-curve-foot"><span>Start ₹{points[0].equity.toLocaleString("en-IN",{maximumFractionDigits:2})}</span><span>Max drawdown {Math.max(...points.map(point=>point.drawdownPercent)).toFixed(2)}%</span><span>{points.length.toLocaleString("en-IN")} observations</span></div>
  </div>;
}
