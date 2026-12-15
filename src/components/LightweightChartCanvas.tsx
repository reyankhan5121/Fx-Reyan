import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type Logical,
  type LogicalRange,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts';
import { useEffect, useRef } from 'react';
import { computeEma } from '../domain/aoiEngine';
import type {
  AoiTradePlan,
  AoiZone,
  Candle,
  ChartDrawing,
  ChartSettings,
  LiquidityLevel,
  StructureEvent,
} from '../domain/types';

export type ActiveCanvasTool =
  | 'cursor'
  | 'horizontal'
  | 'vertical'
  | 'trendline'
  | 'ray'
  | 'rectangle'
  | 'fibonacci'
  | 'aoi_box'
  | 'buy_setup'
  | 'sell_setup';

export interface ChartPoint {
  time: number;
  price: number;
}

interface LightweightChartCanvasProps {
  candles: Candle[];
  precision?: number;
  height?: number;
  fillHeight?: boolean;
  preserveVisibleRange?: boolean;
  backgroundColor?: string;
  settings: ChartSettings;
  zones?: AoiZone[];
  liquidityLevels?: LiquidityLevel[];
  structureEvents?: StructureEvent[];
  tradePlan?: AoiTradePlan | null;
  drawings?: ChartDrawing[];
  activeTool?: ActiveCanvasTool;
  activeColor?: string;
  pendingPoint?: ChartPoint | null;
  interactiveDrawActive?: boolean;
  onChartClick?: (point: ChartPoint) => void;
  onTwoPointDraw?: (p1: ChartPoint, p2: ChartPoint) => void;
  onHoverCandle?: (candle: Candle | null) => void;
  testId?: string;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(212, 175, 55, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return `rgba(212, 175, 55, ${alpha})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const FIB_RATIOS = [
  { ratio: 0, label: '0.0%' },
  { ratio: 0.236, label: '23.6%' },
  { ratio: 0.382, label: '38.2%' },
  { ratio: 0.5, label: '50.0%' },
  { ratio: 0.618, label: '61.8%' },
  { ratio: 0.786, label: '78.6%' },
  { ratio: 1, label: '100.0%' },
];

function isTwoPointTool(tool: ActiveCanvasTool): boolean {
  return (
    tool === 'trendline' ||
    tool === 'ray' ||
    tool === 'rectangle' ||
    tool === 'aoi_box' ||
    tool === 'fibonacci'
  );
}

export function LightweightChartCanvas({
  candles,
  precision = 5,
  height = 460,
  fillHeight = false,
  preserveVisibleRange = false,
  backgroundColor,
  settings,
  zones = [],
  liquidityLevels = [],
  structureEvents = [],
  tradePlan = null,
  drawings = [],
  activeTool = 'cursor',
  activeColor = '#D4AF37',
  pendingPoint = null,
  interactiveDrawActive = false,
  onChartClick,
  onTwoPointDraw,
  onHoverCandle,
  testId = 'lightweight-chart-canvas',
}: LightweightChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const uniqueCandlesRef = useRef<Candle[]>([]);
  const previousViewRef = useRef<{ range: LogicalRange; candleCount: number } | null>(null);
  const hoverPointRef = useRef<ChartPoint | null>(null);
  const dragPreviewAnchorRef = useRef<ChartPoint | null>(null);
  const dragStartRef = useRef<{ clientX: number; clientY: number; point: ChartPoint } | null>(null);
  const chartSizeRef = useRef<{ width: number; height: number }>({ width: 800, height });

  const onChartClickRef = useRef(onChartClick);
  const onTwoPointDrawRef = useRef(onTwoPointDraw);
  const onHoverCandleRef = useRef(onHoverCandle);
  const interactiveRef = useRef(interactiveDrawActive);
  const drawingsRef = useRef(drawings);
  const activeToolRef = useRef(activeTool);
  const activeColorRef = useRef(activeColor);
  const pendingPointRef = useRef(pendingPoint);
  const precisionRef = useRef(precision);
  const redrawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    onChartClickRef.current = onChartClick;
  }, [onChartClick]);

  useEffect(() => {
    onTwoPointDrawRef.current = onTwoPointDraw;
  }, [onTwoPointDraw]);

  useEffect(() => {
    onHoverCandleRef.current = onHoverCandle;
  }, [onHoverCandle]);

  useEffect(() => {
    interactiveRef.current = interactiveDrawActive;
    if (!interactiveDrawActive) {
      dragPreviewAnchorRef.current = null;
      dragStartRef.current = null;
      hoverPointRef.current = null;
    }
    const chart = chartRef.current;
    if (chart) {
      try {
        chart.applyOptions({
          handleScroll: !interactiveDrawActive,
          handleScale: !interactiveDrawActive,
        });
      } catch {
        // Ignore if chart is already disposed
      }
    }
    redrawRef.current?.();
  }, [interactiveDrawActive]);

  useEffect(() => {
    drawingsRef.current = drawings;
    redrawRef.current?.();
  }, [drawings]);

  useEffect(() => {
    activeToolRef.current = activeTool;
    activeColorRef.current = activeColor;
    pendingPointRef.current = pendingPoint;
    precisionRef.current = precision;
    if (!pendingPoint) {
      dragPreviewAnchorRef.current = null;
    }
    redrawRef.current?.();
  }, [activeTool, activeColor, pendingPoint, precision]);

  useEffect(() => {
    const el = containerRef.current;
    const overlay = overlayCanvasRef.current;
    if (!el || !overlay) return;

    const initialWidth = el.clientWidth || 800;
    const initialHeight = fillHeight ? Math.max(420, el.clientHeight || height) : height;
    chartSizeRef.current = { width: initialWidth, height: initialHeight };

    const chart = createChart(el, {
      width: initialWidth,
      height: initialHeight,
      handleScroll: !interactiveRef.current,
      handleScale: !interactiveRef.current,
      layout: {
        background: {
          type: ColorType.Solid,
          color: backgroundColor ?? (getComputedStyle(el).getPropertyValue('--color-terminal').trim() || '#0a1425'),
        },
        textColor: '#8B97AA',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(255, 255, 255, 0.04)' },
        horzLines: { color: 'rgba(255, 255, 255, 0.04)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(212, 175, 55, 0.4)',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#1B2230',
        },
        horzLine: {
          color: 'rgba(212, 175, 55, 0.4)',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#1B2230',
        },
      },
      rightPriceScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
        scaleMargins: {
          top: 0.08,
          bottom: settings.showVolume ? 0.22 : 0.08,
        },
      },
      timeScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    chartRef.current = chart;

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10B981',
      downColor: '#EF4444',
      borderUpColor: '#10B981',
      borderDownColor: '#EF4444',
      wickUpColor: '#10B981',
      wickDownColor: '#EF4444',
      priceFormat: {
        type: 'price',
        precision,
        minMove: Math.pow(10, -precision),
      },
    });
    candleSeriesRef.current = candleSeries;

    const sortedCandles = [...candles].sort((a, b) => a.time - b.time);
    const uniqueCandles: Candle[] = [];
    let lastTime = -1;
    for (const c of sortedCandles) {
      if (c.time > lastTime) {
        uniqueCandles.push(c);
        lastTime = c.time;
      }
    }
    uniqueCandlesRef.current = uniqueCandles;

    const findLogicalIndexForTime = (t: number): number | null => {
      if (uniqueCandles.length === 0) return null;
      if (t <= uniqueCandles[0].time) {
        const dt = uniqueCandles.length > 1 ? uniqueCandles[1].time - uniqueCandles[0].time : 3600;
        return (t - uniqueCandles[0].time) / Math.max(1, dt);
      }
      const lastIdx = uniqueCandles.length - 1;
      if (t >= uniqueCandles[lastIdx].time) {
        const dt =
          uniqueCandles.length > 1
            ? uniqueCandles[lastIdx].time - uniqueCandles[lastIdx - 1].time
            : 3600;
        return lastIdx + (t - uniqueCandles[lastIdx].time) / Math.max(1, dt);
      }
      let lo = 0;
      let hi = lastIdx;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (uniqueCandles[mid].time === t) return mid;
        if (uniqueCandles[mid].time < t) lo = mid + 1;
        else hi = mid - 1;
      }
      const left = Math.max(0, hi);
      const right = Math.min(lastIdx, lo);
      if (left === right) return left;
      const span = uniqueCandles[right].time - uniqueCandles[left].time;
      return left + (t - uniqueCandles[left].time) / Math.max(1, span);
    };

    const resolveTimeFromLogical = (logical: number): number | null => {
      if (uniqueCandles.length === 0) return null;
      const lastIdx = uniqueCandles.length - 1;
      if (logical <= 0) {
        const dt = uniqueCandles.length > 1 ? uniqueCandles[1].time - uniqueCandles[0].time : 3600;
        return Math.round(uniqueCandles[0].time + logical * dt);
      }
      if (logical >= lastIdx) {
        const dt =
          uniqueCandles.length > 1
            ? uniqueCandles[lastIdx].time - uniqueCandles[lastIdx - 1].time
            : 3600;
        return Math.round(uniqueCandles[lastIdx].time + (logical - lastIdx) * dt);
      }
      const left = Math.floor(logical);
      const right = Math.min(lastIdx, left + 1);
      const frac = logical - left;
      return Math.round(
        uniqueCandles[left].time + (uniqueCandles[right].time - uniqueCandles[left].time) * frac,
      );
    };

    const timeToX = (t: number): number | null => {
      const exact = chart.timeScale().timeToCoordinate(t as Time);
      if (exact !== null) return exact;
      const logical = findLogicalIndexForTime(t);
      if (logical === null) return null;
      return chart.timeScale().logicalToCoordinate(logical as Logical);
    };

    const clientPointToChartPoint = (
      clientX: number,
      clientY: number,
      clampToPlot = false,
    ): ChartPoint | null => {
      const rect = el.getBoundingClientRect();
      let rightScaleWidth = 60;
      try {
        rightScaleWidth = chart.priceScale('right').width() || 60;
      } catch {
        rightScaleWidth = 60;
      }
      const plotWidth = Math.max(100, rect.width - rightScaleWidth);
      const plotHeight = Math.max(80, rect.height - 28);

      let x = clientX - rect.left;
      let y = clientY - rect.top;

      if (clampToPlot) {
        x = Math.max(2, Math.min(plotWidth - 2, x));
        y = Math.max(2, Math.min(plotHeight - 2, y));
      } else if (x < 0 || y < 0 || x > plotWidth || y > plotHeight) {
        return null;
      }

      const price = candleSeries.coordinateToPrice(y);
      const logical = chart.timeScale().coordinateToLogical(x);
      const resolvedTime = logical !== null ? resolveTimeFromLogical(logical) : null;

      if (uniqueCandles.length > 0 && logical !== null) {
        const clampedIdx = Math.max(0, Math.min(uniqueCandles.length - 1, Math.round(logical)));
        onHoverCandleRef.current?.(uniqueCandles[clampedIdx] ?? null);
      }

      if (price === null || resolvedTime === null) return null;
      return { time: resolvedTime, price: Number(price) };
    };

    let isDisposed = false;

    const redrawOverlay = () => {
      if (isDisposed) return;
      const width = el.clientWidth || chartSizeRef.current.width || 800;
      const liveHeight = fillHeight
        ? Math.max(420, el.clientHeight || chartSizeRef.current.height || height)
        : chartSizeRef.current.height || height;
      chartSizeRef.current = { width, height: liveHeight };

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (
        overlay.width !== Math.floor(width * dpr) ||
        overlay.height !== Math.floor(liveHeight * dpr)
      ) {
        overlay.width = Math.floor(width * dpr);
        overlay.height = Math.floor(liveHeight * dpr);
      }
      const ctx = overlay.getContext('2d');
      if (!ctx) return;

      let rightScaleWidth = 60;
      try {
        rightScaleWidth = chart.priceScale('right').width() || 60;
      } catch {
        rightScaleWidth = 60;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, liveHeight);

      // Clip inside plot area (leave right price axis & bottom timescale clean)
      const plotWidth = Math.max(100, width - rightScaleWidth);
      const plotHeight = Math.max(80, liveHeight - 28);
      ctx.beginPath();
      ctx.rect(0, 0, plotWidth, plotHeight);
      ctx.clip();

      const prec = precisionRef.current;

      const renderDrawingShape = (d: ChartDrawing, isPreview = false) => {
        ctx.save();
        if (isPreview) ctx.setLineDash([5, 4]);

        if (d.type === 'horizontal') {
          const y = candleSeries.priceToCoordinate(d.price1);
          if (y !== null) {
            ctx.strokeStyle = d.color;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(plotWidth, y);
            ctx.stroke();

            ctx.fillStyle = hexToRgba(d.color, 0.85);
            ctx.font = '600 10px "JetBrains Mono", monospace';
            const tag = `${d.label} (${d.price1.toFixed(prec)})`;
            const tw = ctx.measureText(tag).width + 10;
            ctx.fillRect(8, Math.max(4, y - 18), tw, 15);
            ctx.fillStyle = '#07090D';
            ctx.fillText(tag, 13, Math.max(15, y - 7));
          }
        } else if (d.type === 'vertical' && d.time1 !== undefined) {
          const x = timeToX(d.time1);
          if (x !== null) {
            ctx.strokeStyle = d.color;
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, plotHeight);
            ctx.stroke();

            ctx.setLineDash([]);
            ctx.fillStyle = hexToRgba(d.color, 0.9);
            ctx.font = '600 10px "JetBrains Mono", monospace';
            const tag = d.label || 'V-Line';
            const tw = ctx.measureText(tag).width + 10;
            ctx.fillRect(Math.min(plotWidth - tw - 4, Math.max(4, x + 4)), 8, tw, 15);
            ctx.fillStyle = '#07090D';
            ctx.fillText(tag, Math.min(plotWidth - tw + 1, Math.max(9, x + 9)), 19);
          }
        } else if (
          (d.type === 'trendline' || d.type === 'ray') &&
          d.time1 !== undefined &&
          d.time2 !== undefined &&
          d.price2 !== undefined
        ) {
          const x1 = timeToX(d.time1);
          const x2 = timeToX(d.time2);
          const y1 = candleSeries.priceToCoordinate(d.price1);
          const y2 = candleSeries.priceToCoordinate(d.price2);
          if (x1 !== null && x2 !== null && y1 !== null && y2 !== null) {
            ctx.strokeStyle = d.color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            if (d.type === 'ray' && Math.abs(x2 - x1) > 0.5) {
              const targetX = x2 > x1 ? plotWidth : 0;
              const slope = (y2 - y1) / (x2 - x1);
              const targetY = y1 + slope * (targetX - x1);
              ctx.lineTo(targetX, targetY);
            } else {
              ctx.lineTo(x2, y2);
            }
            ctx.stroke();

            ctx.setLineDash([]);
            ctx.fillStyle = d.color;
            for (const [px, py] of [
              [x1, y1],
              [x2, y2],
            ]) {
              ctx.beginPath();
              ctx.arc(px, py, 3.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        } else if (
          (d.type === 'rectangle' || d.type === 'aoi_box') &&
          d.time1 !== undefined &&
          d.time2 !== undefined &&
          d.price2 !== undefined
        ) {
          const x1 = timeToX(d.time1);
          const x2 = timeToX(d.time2);
          const y1 = candleSeries.priceToCoordinate(d.price1);
          const y2 = candleSeries.priceToCoordinate(d.price2);
          if (x1 !== null && x2 !== null && y1 !== null && y2 !== null) {
            const left = Math.min(x1, x2);
            const top = Math.min(y1, y2);
            const rectW = Math.max(4, Math.abs(x2 - x1));
            const rectH = Math.max(4, Math.abs(y2 - y1));

            ctx.fillStyle = hexToRgba(d.color, isPreview ? 0.14 : 0.2);
            ctx.fillRect(left, top, rectW, rectH);
            ctx.strokeStyle = d.color;
            ctx.lineWidth = 1.75;
            ctx.strokeRect(left, top, rectW, rectH);

            ctx.setLineDash([]);
            ctx.font = '600 10px "JetBrains Mono", monospace';
            const tag = d.label || (d.type === 'aoi_box' ? 'AOI Zone' : 'Rect');
            const tw = ctx.measureText(tag).width + 10;
            ctx.fillStyle = hexToRgba('#070A0F', 0.88);
            ctx.fillRect(left + 4, top + 4, tw, 15);
            ctx.fillStyle = d.color;
            ctx.fillText(tag, left + 9, top + 15);
          }
        } else if (
          d.type === 'fibonacci' &&
          d.time1 !== undefined &&
          d.time2 !== undefined &&
          d.price2 !== undefined
        ) {
          const x1 = timeToX(d.time1);
          const x2 = timeToX(d.time2);
          if (x1 !== null && x2 !== null) {
            const left = Math.min(x1, x2);
            const right = Math.max(left + 40, Math.max(x1, x2));
            const diff = d.price2 - d.price1;

            const y50 = candleSeries.priceToCoordinate(d.price1 + diff * 0.5);
            const y618 = candleSeries.priceToCoordinate(d.price1 + diff * 0.618);
            if (y50 !== null && y618 !== null) {
              ctx.fillStyle = hexToRgba('#D4AF37', 0.12);
              ctx.fillRect(left, Math.min(y50, y618), right - left, Math.abs(y618 - y50));
            }

            ctx.font = '600 10px "JetBrains Mono", monospace';
            for (const fib of FIB_RATIOS) {
              const levelPrice = d.price1 + diff * fib.ratio;
              const y = candleSeries.priceToCoordinate(levelPrice);
              if (y === null) continue;
              const isGolden = fib.ratio === 0.5 || fib.ratio === 0.618;
              ctx.strokeStyle = isGolden ? '#D4AF37' : hexToRgba(d.color, 0.7);
              ctx.lineWidth = isGolden ? 1.5 : 1;
              ctx.beginPath();
              ctx.moveTo(left, y);
              ctx.lineTo(right, y);
              ctx.stroke();

              ctx.fillStyle = isGolden ? '#F3E3AD' : '#CBD5E1';
              ctx.fillText(`${fib.label} (${levelPrice.toFixed(prec)})`, left + 4, y - 3);
            }
          }
        } else if (d.type === 'entry_sl_tp') {
          const yEntry = candleSeries.priceToCoordinate(d.price1);
          const ySl = d.stopLoss ? candleSeries.priceToCoordinate(d.stopLoss) : null;
          const yTp = d.takeProfit ? candleSeries.priceToCoordinate(d.takeProfit) : null;
          const anchorX =
            d.time1 !== undefined ? Math.max(20, Math.min(plotWidth - 180, timeToX(d.time1) ?? 40)) : 40;
          const boxWidth = Math.min(220, plotWidth - anchorX - 10);

          if (yEntry !== null && yTp !== null && boxWidth > 30) {
            ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
            ctx.fillRect(anchorX, Math.min(yEntry, yTp), boxWidth, Math.abs(yTp - yEntry));
            ctx.strokeStyle = 'rgba(16, 185, 129, 0.7)';
            ctx.lineWidth = 1;
            ctx.strokeRect(anchorX, Math.min(yEntry, yTp), boxWidth, Math.abs(yTp - yEntry));
          }
          if (yEntry !== null && ySl !== null && boxWidth > 30) {
            ctx.fillStyle = 'rgba(239, 68, 68, 0.15)';
            ctx.fillRect(anchorX, Math.min(yEntry, ySl), boxWidth, Math.abs(ySl - yEntry));
            ctx.strokeStyle = 'rgba(239, 68, 68, 0.7)';
            ctx.lineWidth = 1;
            ctx.strokeRect(anchorX, Math.min(yEntry, ySl), boxWidth, Math.abs(ySl - yEntry));
          }
          if (yEntry !== null) {
            ctx.strokeStyle = '#D4AF37';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(anchorX, yEntry);
            ctx.lineTo(anchorX + boxWidth, yEntry);
            ctx.stroke();

            const rr =
              d.stopLoss && d.takeProfit && Math.abs(d.price1 - d.stopLoss) > 0
                ? (Math.abs(d.takeProfit - d.price1) / Math.abs(d.price1 - d.stopLoss)).toFixed(2)
                : '2.00';
            ctx.font = '600 10px "JetBrains Mono", monospace';
            const tag = `${d.direction ?? 'Buy'} Setup · ${rr}R`;
            ctx.fillStyle = '#070A0F';
            ctx.fillRect(anchorX + 6, yEntry - 18, ctx.measureText(tag).width + 10, 15);
            ctx.fillStyle = '#F3E3AD';
            ctx.fillText(tag, anchorX + 11, yEntry - 7);
          }
        }

        ctx.restore();
      };

      for (const drawing of drawingsRef.current) {
        renderDrawingShape(drawing, false);
      }

      // Live rubberband hover / drag preview for 2-point tools
      const anchor = pendingPointRef.current ?? dragPreviewAnchorRef.current;
      const hover = hoverPointRef.current;
      const tool = activeToolRef.current;
      if (anchor && hover && isTwoPointTool(tool)) {
        renderDrawingShape(
          {
            id: '__preview__',
            symbol: '',
            type: tool as ChartDrawing['type'],
            label: 'Drawing...',
            color: activeColorRef.current,
            price1: anchor.price,
            price2: hover.price,
            time1: anchor.time,
            time2: hover.time,
          },
          true,
        );
      }

      ctx.restore();
    };

    redrawRef.current = redrawOverlay;

    if (uniqueCandles.length > 0) {
      candleSeries.setData(
        uniqueCandles.map((c) => ({
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })),
      );

      if (settings.showVolume) {
        const volSeries = chart.addSeries(HistogramSeries, {
          priceFormat: { type: 'volume' },
          priceScaleId: '',
          lastValueVisible: false,
          priceLineVisible: false,
        });
        volSeries.priceScale().applyOptions({
          scaleMargins: { top: 0.82, bottom: 0 },
        });
        volSeries.setData(
          uniqueCandles.map((c) => ({
            time: c.time as Time,
            value: c.volume,
            color: c.close >= c.open ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.25)',
          })),
        );
      }

      const closes = uniqueCandles.map((c) => c.close);
      if (settings.showEma20 && uniqueCandles.length >= 20) {
        const ema20 = computeEma(closes, 20);
        const s20 = chart.addSeries(LineSeries, {
          color: '#D4AF37',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        s20.setData(
          uniqueCandles.map((c, idx) => ({
            time: c.time as Time,
            value: ema20[idx],
          })),
        );
      }

      if (settings.showEma50 && uniqueCandles.length >= 50) {
        const ema50 = computeEma(closes, 50);
        const s50 = chart.addSeries(LineSeries, {
          color: '#60A5FA',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        s50.setData(
          uniqueCandles.map((c, idx) => ({
            time: c.time as Time,
            value: ema50[idx],
          })),
        );
      }

      if (settings.showAoiZones) {
        for (const zone of zones.slice(0, 3)) {
          const isBull = zone.type === 'Bullish AOI';
          const color = isBull ? 'rgba(16, 185, 129, 0.65)' : 'rgba(239, 68, 68, 0.65)';
          candleSeries.createPriceLine({
            price: zone.high,
            color,
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: false,
            title: `${zone.timeframe} ${isBull ? 'Bull AOI' : 'Bear AOI'} High`,
          });
          candleSeries.createPriceLine({
            price: zone.low,
            color,
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: false,
            title: `${zone.timeframe} ${isBull ? 'Bull AOI' : 'Bear AOI'} Low`,
          });
        }
      }

      if (settings.showLiquidity) {
        for (const liq of liquidityLevels.slice(0, 4)) {
          candleSeries.createPriceLine({
            price: liq.price,
            color: liq.swept ? '#D4AF37' : 'rgba(148, 163, 184, 0.5)',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: false,
            title: `${liq.timeframe} ${liq.side === 'Buy-Side Liquidity' ? 'BSL' : 'SSL'}${
              liq.swept ? ' (Swept)' : ''
            }`,
          });
        }
      }

      if (settings.showTradeLevels && tradePlan) {
        candleSeries.createPriceLine({
          price: tradePlan.entry,
          color: '#D4AF37',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: `ENTRY (${tradePlan.direction})`,
        });
        candleSeries.createPriceLine({
          price: tradePlan.stopLoss,
          color: '#EF4444',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: 'SL',
        });
        candleSeries.createPriceLine({
          price: tradePlan.takeProfit1,
          color: '#10B981',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: `TP1 (${tradePlan.riskReward1}R)`,
        });
      }

      if (settings.showBosMarkers && structureEvents.length > 0) {
        const markers: SeriesMarker<Time>[] = [];
        for (const ev of structureEvents) {
          let closest = uniqueCandles[uniqueCandles.length - 1];
          let minDiff = Infinity;
          for (const c of uniqueCandles) {
            const diff = Math.abs(c.time - ev.time);
            if (diff < minDiff) {
              minDiff = diff;
              closest = c;
            }
          }
          markers.push({
            time: closest.time as Time,
            position: ev.direction === 'Bullish' ? 'belowBar' : 'aboveBar',
            color: ev.direction === 'Bullish' ? '#10B981' : '#EF4444',
            shape: ev.direction === 'Bullish' ? 'arrowUp' : 'arrowDown',
            text: ev.label,
          });
        }
        markers.sort((a, b) => Number(a.time) - Number(b.time));
        createSeriesMarkers(candleSeries, markers);
      }

      const previousView = previousViewRef.current;
      if (preserveVisibleRange && previousView && uniqueCandles.length >= previousView.candleCount) {
        const { range, candleCount } = previousView;
        const shift = range.to >= candleCount - 1 ? uniqueCandles.length - candleCount : 0;
        chart.timeScale().setVisibleLogicalRange({ from: range.from + shift, to: range.to + shift });
      } else {
        chart.timeScale().fitContent();
      }
    }

    chart.timeScale().subscribeVisibleTimeRangeChange(() => redrawOverlay());
    chart.timeScale().subscribeVisibleLogicalRangeChange(() => redrawOverlay());

    chart.subscribeCrosshairMove((param) => {
      if (!param.point) {
        if (!dragStartRef.current) {
          hoverPointRef.current = null;
          onHoverCandleRef.current?.(null);
          if (pendingPointRef.current) redrawOverlay();
        }
        return;
      }
      const price = candleSeries.coordinateToPrice(param.point.y);
      let resolvedTime: number | null = typeof param.time === 'number' ? param.time : null;
      const logical = chart.timeScale().coordinateToLogical(param.point.x);
      if (resolvedTime === null && logical !== null) {
        resolvedTime = resolveTimeFromLogical(logical);
      }
      if (uniqueCandles.length > 0 && logical !== null) {
        const clampedIdx = Math.max(0, Math.min(uniqueCandles.length - 1, Math.round(logical)));
        onHoverCandleRef.current?.(uniqueCandles[clampedIdx] ?? null);
      }
      if (price !== null && resolvedTime !== null) {
        hoverPointRef.current = { time: resolvedTime, price: Number(price) };
        if (pendingPointRef.current || dragPreviewAnchorRef.current) redrawOverlay();
      }
    });

    // Dedicated interactive drawing surface listeners (supports BOTH click-move-click AND press-drag-release!)
    const handleOverlayPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || !interactiveRef.current || isDisposed) return;
      const pt = clientPointToChartPoint(e.clientX, e.clientY, true);
      if (!pt) return;
      try {
        overlay.setPointerCapture(e.pointerId);
      } catch {
        // Ignore pointer capture errors
      }
      dragStartRef.current = { clientX: e.clientX, clientY: e.clientY, point: pt };
      hoverPointRef.current = pt;
      if (isTwoPointTool(activeToolRef.current) && !pendingPointRef.current) {
        dragPreviewAnchorRef.current = pt;
      }
      redrawOverlay();
    };

    const handleOverlayPointerMove = (e: PointerEvent) => {
      if (!interactiveRef.current || isDisposed) return;
      const pt = clientPointToChartPoint(e.clientX, e.clientY, Boolean(dragStartRef.current));
      if (!pt) return;
      hoverPointRef.current = pt;
      if (pendingPointRef.current || dragPreviewAnchorRef.current) {
        redrawOverlay();
      }
    };

    const handleOverlayPointerUp = (e: PointerEvent) => {
      if (!interactiveRef.current || isDisposed) return;
      try {
        if (overlay.hasPointerCapture(e.pointerId)) {
          overlay.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      const start = dragStartRef.current;
      dragStartRef.current = null;
      if (!start) return;

      const endPt = clientPointToChartPoint(e.clientX, e.clientY, true) ?? start.point;
      const dist = Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY);
      const tool = activeToolRef.current;

      if (isTwoPointTool(tool)) {
        if (dist > 10 && !pendingPointRef.current) {
          // Single-gesture drag-to-draw completed!
          dragPreviewAnchorRef.current = null;
          hoverPointRef.current = null;
          onTwoPointDrawRef.current?.(start.point, endPt);
          redrawOverlay();
          return;
        }
        // Clean click (< 10px): 1st click locks anchor, 2nd click completes
        dragPreviewAnchorRef.current = null;
        onChartClickRef.current?.(dist <= 10 ? start.point : endPt);
        redrawOverlay();
      } else {
        // 1-click placement (horizontal, vertical, buy_setup, sell_setup)
        dragPreviewAnchorRef.current = null;
        onChartClickRef.current?.(start.point);
        redrawOverlay();
      }
    };

    const handleOverlayPointerCancel = () => {
      dragStartRef.current = null;
      dragPreviewAnchorRef.current = null;
      redrawOverlay();
    };

    overlay.addEventListener('pointerdown', handleOverlayPointerDown);
    overlay.addEventListener('pointermove', handleOverlayPointerMove);
    overlay.addEventListener('pointerup', handleOverlayPointerUp);
    overlay.addEventListener('pointercancel', handleOverlayPointerCancel);

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nextW = Math.floor(entry.contentRect.width);
        const nextH = fillHeight
          ? Math.max(420, Math.floor(entry.contentRect.height))
          : chartSizeRef.current.height;
        if (nextW > 0 && (nextW !== chartSizeRef.current.width || nextH !== chartSizeRef.current.height)) {
          chartSizeRef.current = { width: nextW, height: nextH };
          chart.applyOptions({ width: nextW, height: nextH });
          redrawOverlay();
        }
      }
    });
    observer.observe(el);

    requestAnimationFrame(() => {
      if (!isDisposed) redrawOverlay();
    });

    return () => {
      isDisposed = true;
      redrawRef.current = null;
      overlay.removeEventListener('pointerdown', handleOverlayPointerDown);
      overlay.removeEventListener('pointermove', handleOverlayPointerMove);
      overlay.removeEventListener('pointerup', handleOverlayPointerUp);
      overlay.removeEventListener('pointercancel', handleOverlayPointerCancel);
      observer.disconnect();
      if (preserveVisibleRange) {
        const range = chart.timeScale().getVisibleLogicalRange();
        previousViewRef.current = range ? { range, candleCount: uniqueCandles.length } : null;
      }
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
    };
  }, [
    candles,
    precision,
    height,
    fillHeight,
    preserveVisibleRange,
    backgroundColor,
    settings,
    zones,
    liquidityLevels,
    structureEvents,
    tradePlan,
  ]);

  return (
    <div
      className={`relative w-full select-none ${fillHeight ? 'h-full min-h-[420px]' : ''} ${
        interactiveDrawActive ? 'cursor-crosshair' : ''
      }`}
      style={fillHeight ? undefined : { height }}
      data-drawing-count={drawings.length}
      data-active-tool={activeTool}
    >
      <div ref={containerRef} data-testid={testId} className="w-full h-full" />
      <canvas
        ref={overlayCanvasRef}
        data-testid={`${testId}-overlay`}
        aria-hidden="true"
        className={`absolute inset-0 w-full h-full z-20 ${
          interactiveDrawActive ? 'pointer-events-auto cursor-crosshair touch-none' : 'pointer-events-none'
        }`}
      />
    </div>
  );
}
