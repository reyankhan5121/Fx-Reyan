import { ArrowRight, CandlestickChart } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Candle, FeedStatus, MarketOhlcvResponse, MarketQuote } from '../domain/types';
import { BrandLogo } from './BrandLogo';
import './intro-splash.css';

interface IntroSplashProps {
  onEnter: () => void;
  onOpenChart: () => void;
}

const WATCH = [
  { symbol: 'BTCUSD', pair: 'BTC/USDT', precision: 2 },
  { symbol: 'ETHUSD', pair: 'ETH/USDT', precision: 2 },
  { symbol: 'EURUSD', pair: 'EUR/USD', precision: 5 },
  { symbol: 'XAUUSD', pair: 'XAU/USD', precision: 2 },
];
const WATCH_SYMBOLS = WATCH.map(({ symbol }) => symbol).join(',');

const utcTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const utcClock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC' });

function formatPrice(price: number, precision = 2) {
  return price.toLocaleString('en-US', { minimumFractionDigits: precision, maximumFractionDigits: precision });
}

async function readMarket<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Market feed unavailable');
  return response.json() as Promise<T>;
}

function FeedBadge({ status }: { status: FeedStatus | 'loading' }) {
  const labels = { live: 'Live', delayed: 'Delayed', unavailable: 'Unavailable', loading: 'Connecting' };
  return <span className={`entry-feed entry-feed--${status}`}>{labels[status]}</span>;
}

function DeskClock() {
  const [time, setTime] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setTime(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  return <time className="entry-clock" dateTime={new Date(time).toISOString()}>{utcClock.format(time)} <span>UTC</span></time>;
}

function CandlePlot({ candles }: { candles: Candle[] }) {
  const firstX = 16;
  const lastX = 520;
  const stride = (lastX - firstX) / candles.length;
  const candleWidth = Math.min(stride * 0.64, 15);
  const low = Math.min(...candles.map((candle) => candle.low));
  const high = Math.max(...candles.map((candle) => candle.high));
  const roughStep = Math.max((high - low) / 4, 1);
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const step = Math.ceil(roughStep / magnitude) * magnitude;
  const bottom = Math.floor(low / step) * step;
  const top = Math.max(Math.ceil(high / step) * step, bottom + step);
  const ticks = Array.from({ length: Math.round((top - bottom) / step) + 1 }, (_, index) => top - index * step);
  const maxVolume = Math.max(1, ...candles.map(({ volume }) => volume));
  const last = candles[candles.length - 1];
  const timeLabels = [...new Set([0, Math.floor(candles.length / 3), Math.floor(candles.length * 2 / 3), candles.length - 1])];
  const priceY = (price: number) => 15 + (top - price) / (top - bottom) * 172;
  const candleX = (index: number) => firstX + (index + 0.5) * stride;

  return (
    <svg className="entry-plot" viewBox="0 0 608 248" role="img" aria-label="Bitcoin to Tether, 30-minute candlestick chart with volume">
      {ticks.map((price) => (
        <g key={price} className="entry-plot-axis">
          <line x1={firstX} x2={lastX + 10} y1={priceY(price)} y2={priceY(price)} />
          <text x="546" y={priceY(price)} dominantBaseline="central">{formatPrice(price, 0)}</text>
        </g>
      ))}
      {timeLabels.map((index) => (
        <g key={index} className="entry-plot-axis">
          <line x1={candleX(index)} x2={candleX(index)} y1="15" y2="220" />
          <text x={candleX(index)} y="242" textAnchor={index === 0 ? 'start' : index === candles.length - 1 ? 'end' : 'middle'}>
            {utcTime.format(candles[index].time * 1000)}
          </text>
        </g>
      ))}
      {candles.map((candle, index) => {
        const center = candleX(index);
        const left = center - candleWidth / 2;
        const body = Math.max(1.6, Math.abs(priceY(candle.open) - priceY(candle.close)));
        const volume = candle.volume / maxVolume * 22;
        return (
          <g key={candle.time} className={candle.close >= candle.open ? 'entry-candle--up' : 'entry-candle--down'}>
            <line x1={center} x2={center} y1={priceY(candle.high)} y2={priceY(candle.low)} />
            <rect x={left} y={priceY(Math.max(candle.open, candle.close))} width={candleWidth} height={body} rx="0.7" />
            <rect x={left} y={220 - volume} width={candleWidth} height={volume} opacity="0.26" />
          </g>
        );
      })}
      <line className="entry-plot-last" x1={firstX} x2={lastX + 10} y1={priceY(last.close)} y2={priceY(last.close)} />
      <circle className="entry-plot-marker" cx={lastX + 10} cy={priceY(last.close)} r="3" />
    </svg>
  );
}

function MarketPreview({ feed, quote }: { feed: MarketOhlcvResponse | null | undefined; quote?: MarketQuote }) {
  const candles = feed?.status !== 'unavailable' ? feed?.candles.slice(-44) : undefined;
  const last = candles?.[candles.length - 1];
  const price = quote?.price ?? last?.close;
  const status = feed && last ? feed.status : feed === undefined ? 'loading' : 'unavailable';

  return (
    <section className="entry-market" aria-label="Bitcoin market preview">
      <div className="entry-market-bar">
        <span className="entry-label"><CandlestickChart size={15} aria-hidden="true" /> Market preview</span>
        <FeedBadge status={status} />
      </div>

      <div className="entry-market-heading">
        <div>
          <h2>BTC <span>/</span> USDT</h2>
          <p>Bitcoin spot <span>·</span> 30-minute candles</p>
        </div>
        <div className="entry-market-price">{price === undefined ? '—' : formatPrice(price)} <span>USDT</span></div>
      </div>

      {candles?.length ? <CandlePlot candles={candles} /> : (
        <div className="entry-plot-empty">
          <span>{status === 'loading' ? 'Connecting to Binance Spot…' : 'Chart feed unavailable · retrying'}</span>
        </div>
      )}

      <div className="entry-market-footer entry-label">
        <span>Binance Spot</span>
        <span>{feed && last ? `Updated ${utcTime.format(new Date(feed.fetchedAt))} UTC` : 'Times in UTC'}</span>
      </div>
    </section>
  );
}

export function IntroSplash({ onEnter, onOpenChart }: IntroSplashProps) {
  const [feed, setFeed] = useState<MarketOhlcvResponse | null>();
  const [quotes, setQuotes] = useState<MarketQuote[]>();

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    const refresh = async () => {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]);
      await Promise.all([
        readMarket<MarketOhlcvResponse>('/api/market/ohlcv?symbol=BTCUSD&timeframe=30M', signal)
          .then((result) => {
            if (!controller.signal.aborted) setFeed(Array.isArray(result.candles) ? result : null);
          })
          .catch(() => {
            if (!controller.signal.aborted) setFeed(null);
          }),
        readMarket<{ quotes: MarketQuote[] }>(`/api/market/quotes?symbols=${WATCH_SYMBOLS}`, signal)
          .then((result) => {
            if (!controller.signal.aborted) setQuotes(Array.isArray(result.quotes) ? result.quotes : []);
          })
          .catch(() => {
            if (!controller.signal.aborted) setQuotes([]);
          }),
      ]);
      if (!controller.signal.aborted) timer = setTimeout(refresh, 12_000);
    };

    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  return (
    <div data-testid="fx-reyan-intro-splash" className="entry-screen">
      <header className="entry-masthead">
        <BrandLogo />
        <div className="entry-masthead-meta">
          <span className="entry-label">Global markets</span>
          <DeskClock />
        </div>
      </header>

      <main className="entry-content">
        <div className="entry-hero">
          <section className="entry-copy" aria-labelledby="entry-title">
            <p className="entry-kicker entry-label">The multi-market terminal</p>
            <h1 id="entry-title">Trade with <em>precision.</em></h1>
            <p className="entry-description">Read market structure, plan your risk, and review every trade in one workspace.</p>
            <div className="entry-actions">
              <button type="button" className="entry-primary" onClick={onEnter}>
                Enter Terminal <ArrowRight size={17} aria-hidden="true" />
              </button>
              <button type="button" className="entry-secondary" onClick={onOpenChart}>
                Open BTC chart <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </section>

          <MarketPreview feed={feed} quote={quotes?.find(({ symbol }) => symbol === 'BTCUSD')} />
        </div>

        <section className="entry-watch" aria-labelledby="entry-watch-title">
          <div className="entry-watch-heading">
            <h2 id="entry-watch-title" className="entry-label">Market watch</h2>
            <span>Spot &amp; benchmarks</span>
          </div>

          {WATCH.map(({ symbol, pair, precision }) => {
            const quote = quotes?.find((item) => item.symbol === symbol);
            const change = quote?.changePercent;
            return (
              <div className="entry-quote" key={symbol}>
                <div><strong>{pair}</strong><FeedBadge status={quote?.status ?? (quotes ? 'unavailable' : 'loading')} /></div>
                <div>
                  <span className="entry-quote-price">{quote?.price != null ? formatPrice(quote.price, precision) : '—'}</span>
                  {change != null && <span className={change > 0 ? 'entry-up' : change < 0 ? 'entry-down' : ''}>
                    {change > 0 ? '+' : ''}{change.toFixed(2)}%
                  </span>}
                </div>
              </div>
            );
          })}
        </section>
      </main>

      <footer className="entry-footer entry-label">
        <span>FX Reyan <span aria-hidden="true">/</span> Trading workspace</span>
        <span>Market data: Binance Spot &amp; Yahoo Finance</span>
      </footer>
    </div>
  );
}
