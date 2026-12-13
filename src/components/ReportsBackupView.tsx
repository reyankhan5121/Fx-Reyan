import { Download, FileSpreadsheet, Printer, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useMemo, useState, type ChangeEvent } from 'react';
import { generatePeriodReport } from '../domain/analytics';
import type { AoiAnalysisResult, PsychologyLog, TradeRecord } from '../domain/types';

interface ReportsBackupViewProps {
  trades: TradeRecord[];
  psychLogs: PsychologyLog[];
  aoiScanResults: AoiAnalysisResult[];
  watchlistCount: number;
  onExportBackupJson: () => string;
  onImportBackupJson: (jsonText: string) => { ok: boolean; error?: string };
  onClearAllData: () => void;
  onResetSeedData: () => void;
}

export function ReportsBackupView({
  trades,
  psychLogs,
  aoiScanResults,
  watchlistCount,
  onExportBackupJson,
  onImportBackupJson,
  onClearAllData,
  onResetSeedData,
}: ReportsBackupViewProps) {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('monthly');
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const report = useMemo(
    () => generatePeriodReport(period, trades, psychLogs),
    [period, trades, psychLogs],
  );

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportReportCsv = () => {
    const lines = [
      `FX REYAN Performance Report - ${report.periodLabel}`,
      `Generated,${new Date().toISOString()}`,
      `Trades Recorded,${report.tradesRecorded}`,
      `Win Rate (%),${report.winRate}`,
      `Net R,${report.netR}`,
      `Net PnL ($),${report.netPnl}`,
      `Max Drawdown (R),${report.maxDrawdownR}`,
      `Rule Violations,${report.ruleViolations}`,
      `Average Adherence,${report.averageAdherence}/10`,
      '',
      'Instrument,Trades,Win Rate (%),Profit Factor,Net R',
      ...report.instrumentBreakdown.map(
        (r) => `${r.key},${r.trades},${r.winRate},${r.profitFactor},${r.netR}`,
      ),
    ];
    downloadFile(
      `fx-reyan-${period}-report-${new Date().toISOString().slice(0, 10)}.csv`,
      lines.join('\n'),
      'text/csv;charset=utf-8;',
    );
  };

  const handleExportBackup = () => {
    downloadFile(
      `fx-reyan-backup-${new Date().toISOString().slice(0, 10)}.json`,
      onExportBackupJson(),
      'application/json',
    );
  };

  const handleImportBackup = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const res = onImportBackupJson(reader.result);
        setImportStatus(res.ok ? 'Backup restored successfully.' : `Import failed: ${res.error}`);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      {/* Report Period Selector & Export Buttons */}
      <section className="p-5 rounded-xl bg-[#0D1118] border border-white/[0.08] flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-[#D4AF37]" />
          <h2 className="font-display text-lg font-bold text-white">Automated Performance Reviews</h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg bg-[#070A0F] p-1 border border-white/[0.08]">
            {(['daily', 'weekly', 'monthly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-3.5 py-1.5 rounded text-xs font-semibold capitalize cursor-pointer ${
                  period === p ? 'bg-[#D4AF37] text-[#07090D]' : 'text-slate-400 hover:text-white'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportReportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs font-medium text-white cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4AF37] text-[#07090D] text-xs font-semibold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </section>

      {/* Automated Report Content */}
      <section className="p-6 rounded-xl bg-[#0D1118] border border-white/[0.08] space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/[0.08] pb-4">
          <div>
            <h3 className="font-display text-xl font-bold text-white">
              FX REYAN · {report.periodLabel}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Markets Monitored: {watchlistCount} · AOI Setups Evaluated: {aoiScanResults.length}
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">
            Generated {new Date().toISOString().slice(0, 10)}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-xs font-mono">
          <div className="p-3.5 rounded-lg bg-[#080B10]">
            <div className="text-slate-400">Trades Recorded</div>
            <div className="text-xl font-bold text-white mt-1">{report.tradesRecorded}</div>
          </div>
          <div className="p-3.5 rounded-lg bg-[#080B10]">
            <div className="text-slate-400">Win Rate</div>
            <div className="text-xl font-bold text-emerald-400 mt-1">{report.winRate}%</div>
          </div>
          <div className="p-3.5 rounded-lg bg-[#080B10]">
            <div className="text-slate-400">Net R</div>
            <div
              className={`text-xl font-bold mt-1 ${
                report.netR >= 0 ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {report.netR >= 0 ? '+' : ''}
              {report.netR}R
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-[#080B10]">
            <div className="text-slate-400">Max Drawdown</div>
            <div className="text-xl font-bold text-red-400 mt-1">-{report.maxDrawdownR}R</div>
          </div>
          <div className="p-3.5 rounded-lg bg-[#080B10]">
            <div className="text-slate-400">Rule Violations</div>
            <div className="text-xl font-bold text-white mt-1">{report.ruleViolations}</div>
          </div>
          <div className="p-3.5 rounded-lg bg-[#080B10]">
            <div className="text-slate-400">Adherence Avg</div>
            <div className="text-xl font-bold text-[#F3E3AD] mt-1">{report.averageAdherence}/10</div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-lg bg-[#080B10] border border-white/[0.06]">
            <div className="text-slate-400 mb-1">Best & Worst Executions</div>
            <div className="space-y-1 font-mono">
              <div className="text-emerald-400">
                Best:{' '}
                {report.bestTrade
                  ? `${report.bestTrade.market} (${report.bestTrade.direction}) +${report.bestTrade.rMultiple}R`
                  : 'None in period'}
              </div>
              <div className="text-red-400">
                Worst:{' '}
                {report.worstTrade
                  ? `${report.worstTrade.market} (${report.worstTrade.direction}) ${report.worstTrade.rMultiple}R`
                  : 'None in period'}
              </div>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-[#080B10] border border-white/[0.06]">
            <div className="text-slate-400 mb-1">Improvement Areas</div>
            <ul className="space-y-1 text-slate-300">
              {report.improvementNotes.map((n) => (
                <li key={n}>• {n}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Database Backup, Export / Import & Data Management */}
      <section className="p-6 rounded-xl bg-[#0D1118] border border-white/[0.08] space-y-4 no-print">
        <div>
          <h3 className="font-display text-base font-semibold text-white">
            Database Backups & Data Management
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Export your entire FX REYAN trading database (journal, backtests, psychology logs, drawings, alerts, watchlist) as portable JSON or restore from a backup.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 text-[#05140E] font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON Backup</span>
          </button>

          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-white font-medium cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Import JSON Backup</span>
            <input type="file" accept="application/json" onChange={handleImportBackup} className="hidden" />
          </label>

          <button
            type="button"
            onClick={onResetSeedData}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restore Sample Portfolio</span>
          </button>

          <button
            type="button"
            onClick={onClearAllData}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear All Journal & Logs</span>
          </button>
        </div>

        {importStatus && (
          <div className="text-xs font-mono text-[#F3E3AD]">{importStatus}</div>
        )}
      </section>
    </div>
  );
}
