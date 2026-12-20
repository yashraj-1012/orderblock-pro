import { useEffect, useRef, useState } from 'react';
import { createChart, type IChartApi, type ISeriesApi, type UTCTimestamp, type Time } from 'lightweight-charts';
import type { Candle, OrderBlock, StructureBreak } from './lib/order-block';
import type { FairValueGap } from './lib/fair-value-gap';
import type { LiquidityLevel } from './lib/liquidity';

type Props = { candles: Candle[]; blocks: OrderBlock[]; gaps: FairValueGap[]; breaks: StructureBreak[]; liquidity: LiquidityLevel[] };

function chartTimeToDate(time: Time): Date {
  if (typeof time === 'number') return new Date(time * 1000);
  if (typeof time === 'string') return new Date(time);
  return new Date(Date.UTC(time.year, time.month - 1, time.day));
}

type ZonePosition = { id: string; side: 'demand' | 'supply' | 'bullish-fvg' | 'bearish-fvg' | 'buy-liquidity' | 'sell-liquidity'; state: string; left: number; top: number; width: number; height: number };

export default function OrderBlockChart({ candles, blocks, gaps, breaks, liquidity }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const [zones, setZones] = useState<ZonePosition[]>([]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || candles.length === 0) return;
    const chart = createChart(host, {
      width: host.clientWidth,
      height: 420,
      layout: { background: { color: '#101825' }, textColor: '#91a0b5', fontFamily: 'Inter, sans-serif' },
      grid: { vertLines: { color: '#1b2939' }, horzLines: { color: '#1b2939' } },
      rightPriceScale: { borderColor: '#2a394b' },
      timeScale: { borderColor: '#2a394b', timeVisible: true, secondsVisible: false, tickMarkFormatter: (time: Time) => chartTimeToDate(time).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) },
      localization: { timeFormatter: (time: Time) => chartTimeToDate(time).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) },
      crosshair: { mode: 1 },
    });
    const series = chart.addCandlestickSeries({
      upColor: '#54c99c', downColor: '#e87983',
      borderUpColor: '#54c99c', borderDownColor: '#e87983',
      wickUpColor: '#54c99c', wickDownColor: '#e87983',
    });
    series.setMarkers(breaks.map(item => ({ time: Math.floor(item.detectedAt / 1000) as UTCTimestamp, position: item.side === 'bullish' ? 'belowBar' : 'aboveBar', color: item.classification === 'CHoCH' ? '#e8b45b' : (item.side === 'bullish' ? '#54c99c' : '#e87983'), shape: item.side === 'bullish' ? 'arrowUp' : 'arrowDown', text: item.classification })));
    series.setData(candles.map(candle => ({
      time: Math.floor(candle.timestamp / 1000) as UTCTimestamp,
      open: candle.open, high: candle.high, low: candle.low, close: candle.close,
    })));
    chart.timeScale().fitContent();
    chartRef.current = chart;
    seriesRef.current = series;

    const updateZones = () => {
      const timeScale = chart.timeScale();
      const visibleRange = timeScale.getVisibleLogicalRange();
      const lastIndex = candles.length - 1;
      if (!visibleRange || visibleRange.from > lastIndex) { setZones([]); return; }
      const rightIndex = Math.max(0, Math.min(lastIndex, Math.ceil(visibleRange.to)));
      const rightTime = Math.floor(candles[rightIndex].timestamp / 1000) as UTCTimestamp;
      const rightCoordinate = timeScale.timeToCoordinate(rightTime);
      if (rightCoordinate === null) { setZones([]); return; }
      const right = Math.min(host.clientWidth, rightCoordinate);
      const blockZones = blocks.flatMap(block => {
        const startTime = Math.floor(block.detectedAt / 1000) as UTCTimestamp;
        const left = timeScale.timeToCoordinate(startTime);
        const high = series.priceToCoordinate(block.high);
        const low = series.priceToCoordinate(block.low);
        if (left === null || high === null || low === null) return [];
        const x = Math.max(0, left);
        const y = Math.min(high, low);
        const width = Math.max(0, right - x);
        const height = Math.max(1, Math.abs(low - high));
        if (width <= 0) return [];
        return [{ id: block.id, side: block.side, state: block.status, left: x, top: y, width, height } as ZonePosition];
      });
      const gapZones = gaps.flatMap(gap => {
        const startTime = Math.floor(gap.detectedAt / 1000) as UTCTimestamp;
        const left = timeScale.timeToCoordinate(startTime);
        const high = series.priceToCoordinate(gap.high);
        const low = series.priceToCoordinate(gap.low);
        if (left === null || high === null || low === null) return [];
        const x = Math.max(0, left);
        const y = Math.min(high, low);
        const width = Math.max(0, right - x);
        if (width <= 0) return [];
        return [{ id: gap.id, side: gap.side === 'bullish' ? 'bullish-fvg' : 'bearish-fvg', state: gap.status, left: x, top: y, width, height: Math.max(1, Math.abs(low-high)) } as ZonePosition];
      });
      const liquidityZones = liquidity.flatMap(level => {
        const startTime = Math.floor(level.detectedAt / 1000) as UTCTimestamp;
        const left = timeScale.timeToCoordinate(startTime);
        const y = series.priceToCoordinate(level.price);
        if (left === null || y === null) return [];
        const x = Math.max(0, left);
        const width = Math.max(0, right - x);
        if (width <= 0) return [];
        return [{ id: level.id, side: level.side === 'buy-side' ? 'buy-liquidity' : 'sell-liquidity', state: level.status, left: x, top: y - 1, width, height: 2 } as ZonePosition];
      });
      setZones([...blockZones, ...gapZones, ...liquidityZones]);
    };
    updateZones();
    chart.timeScale().subscribeVisibleTimeRangeChange(updateZones);
    chart.timeScale().subscribeVisibleLogicalRangeChange(updateZones);
    const resize = new ResizeObserver(() => {
      if (!host.isConnected) return;
      chart.applyOptions({ width: host.clientWidth });
      updateZones();
    });
    resize.observe(host);
    return () => {
      resize.disconnect();
      chart.timeScale().unsubscribeVisibleTimeRangeChange(updateZones);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(updateZones);
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, [candles, blocks, gaps, breaks, liquidity]);

  if (candles.length === 0) {
    return <div className="chart-empty"><div className="chart-glyph">⌁</div><b>No historical candles loaded</b><span>Open Data import and upload an OHLCV CSV to populate this chart.</span></div>;
  }

  return <div className="chart-visual-wrap">
    <div className="chart-legend"><span className="legend-demand"/> Demand zone <span className="legend-supply"/> Supply zone <span className="legend-bull-fvg"/> Bullish FVG <span className="legend-bear-fvg"/> Bearish FVG <span className="legend-structure"/> BOS / CHoCH <span className="legend-buy-liquidity"/> Buy-side liquidity <span className="legend-sell-liquidity"/> Sell-side liquidity <small>Opacity and dotted borders indicate later zone lifecycle</small></div>
    <div className="chart-host" ref={hostRef}>
      <div className="zone-overlay" aria-hidden="true">
        {zones.map(zone => <div key={zone.id} className={`zone-rectangle ${zone.side} ${zone.state}`} style={{ left: zone.left, top: zone.top, width: zone.width, height: zone.height }} />)}
      </div>
    </div>
    <p className="chart-note">Order blocks and FVGs are algorithmic candidate zones derived from uploaded OHLC data, not confirmed institutional orders. Liquidity lines are estimated equal-high/low pools.</p>
  </div>;
}
