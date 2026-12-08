import React, { useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell, ReferenceLine } from 'recharts';
import { Database, AlertTriangle, ArrowRight } from 'lucide-react';
import { DATASET_ANALYTICS as D, type BinnedRow } from '../lib/datasetAnalytics.ts';

interface DatasetDashboardViewProps {
  onStartScreening?: () => void;
  onOpenMLInfo?: () => void;
}

const LEVEL_LABEL: Record<string, string> = { Low: 'Low', Moderate: 'Medium', High: 'High' };

const BinChart: React.FC<{ title: string; data: BinnedRow[]; xLabel: string }> = ({ title, data, xLabel }) => (
  <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-2">
    <h3 className="text-sm font-bold font-heading text-[#172033]">{title}</h3>
    <p className="text-[11px] text-[#64748B]">Share of students in the High stress class, by {xLabel}</p>
    <div className="h-48">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
          <XAxis dataKey="range" stroke="#94a3b8" fontSize={11} tickLine={false} />
          <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} unit="%" />
          <Tooltip
            formatter={(v: any, _n, p: any) => [`${v}% high stress · avg score ${p.payload.avgStressScore} · n=${p.payload.count}`, xLabel]}
          />
          <Bar dataKey="highStressPercent" fill="#DC2626" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  </div>
);

export const DatasetDashboardView: React.FC<DatasetDashboardViewProps> = ({ onStartScreening, onOpenMLInfo }) => {
  const [levelFilter, setLevelFilter] = useState<'All' | 'Low' | 'Moderate' | 'High'>('All');
  const rows = D.sampleRecords.filter((r) => levelFilter === 'All' || r.Stress_Level === levelFilter);
  const columns = D.columns;

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      <div className="bg-[#0B3B2C] text-white rounded-2xl p-6 sm:p-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-800/80 text-emerald-200 mb-3">
          <Database className="w-3.5 h-3.5" /> {D.totalRecords.toLocaleString()} records · {columns.length} columns
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold font-heading mb-2">Training dataset: exploratory analysis</h1>
        <p className="text-sm text-emerald-100/90 leading-relaxed max-w-3xl">{D.source}. All figures below are computed from the dataset file used to train the model.</p>
        <div className="flex flex-wrap gap-2 mt-4">
          {onOpenMLInfo && (
            <button type="button" onClick={onOpenMLInfo} className="px-4 py-2 rounded-lg bg-white text-[#0B3B2C] text-xs font-bold">
              Model evaluation
            </button>
          )}
          {onStartScreening && (
            <button type="button" onClick={onStartScreening} className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-bold flex items-center gap-1">
              Try the well-being check <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
        <p className="leading-relaxed">
          The data comes from undergraduate students in <strong>Bangladesh</strong>. It is used to develop and technically evaluate the
          model, not to describe South African students. The model would need validation or retraining on appropriately collected South
          African data before real-world use.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {D.classDistribution.map((c) => (
          <div key={c.level} className="bg-white rounded-2xl border border-slate-200 p-5">
            <div className="text-3xl font-bold font-heading tabular-nums" style={{ color: c.color }}>
              {c.percentage}%
            </div>
            <div className="text-xs font-semibold text-[#172033]">{c.name}</div>
            <div className="text-[11px] text-[#64748B]">
              {c.count.toLocaleString()} students · score {D.stressScoreRanges[LEVEL_LABEL[c.level]].min}–{D.stressScoreRanges[LEVEL_LABEL[c.level]].max}
            </div>
          </div>
        ))}
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-3xl font-bold font-heading text-[#173B57]">{D.missingValues + D.duplicateRows}</div>
          <div className="text-xs font-semibold text-[#172033]">Data-quality issues</div>
          <div className="text-[11px] text-[#64748B]">
            {D.missingValues} missing values · {D.duplicateRows} duplicates
          </div>
        </div>
      </div>
      <p className="text-xs text-[#64748B] -mt-4">
        The classes are imbalanced: only 6.5% of records are High stress, which is why per-class recall (not just accuracy) is reported for the model.
      </p>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-2">
        <h2 className="text-base font-bold font-heading text-[#172033]">Correlation of each factor with the stress score</h2>
        <p className="text-xs text-[#64748B]">Pearson correlation. Positive (orange) = higher values go with more stress; negative (green) = protective.</p>
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={D.correlations} layout="vertical" margin={{ top: 5, right: 20, left: 60, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
              <XAxis type="number" domain={[-0.5, 0.5]} stroke="#94a3b8" fontSize={11} />
              <YAxis type="category" dataKey="feature" stroke="#64748B" fontSize={11} width={150} />
              <ReferenceLine x={0} stroke="#94a3b8" />
              <Tooltip formatter={(v: any) => [v, 'r']} />
              <Bar dataKey="coefficient" radius={4}>
                {D.correlations.map((c) => (
                  <Cell key={c.column} fill={c.coefficient > 0 ? '#F59E0B' : '#16A34A'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <BinChart title="Screen time" data={D.screenTimeVsStress} xLabel="screen hours per day" />
        <BinChart title="Sleep" data={D.sleepHoursVsStress} xLabel="sleep hours per night" />
        <BinChart title="Family support" data={D.familySupportVsStress} xLabel="family support (1-9)" />
        <BinChart title="Anxiety level" data={D.anxietyVsStress} xLabel="anxiety level (1-9)" />
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-3">
        <h2 className="text-base font-bold font-heading text-[#172033]">Average value of each factor by stress class</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-[#64748B] border-b border-slate-200">
              <tr>
                <th className="text-left py-2">Factor</th>
                <th className="text-right py-2 text-[#15803D]">Low</th>
                <th className="text-right py-2 text-[#B45309]">Medium</th>
                <th className="text-right py-2 text-[#B91C1C]">High</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {D.meansByLevel.map((r) => (
                <tr key={r.column}>
                  <td className="py-2">{r.feature}</td>
                  <td className="py-2 text-right">{r.Low}</td>
                  <td className="py-2 text-right">{r.Medium}</td>
                  <td className="py-2 text-right">{r.High}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base font-bold font-heading text-[#172033]">First {D.sampleRecords.length} records</h2>
          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value as typeof levelFilter)}
            className="text-xs p-2 rounded-lg border border-slate-200"
            aria-label="Filter by stress level"
          >
            <option value="All">All levels</option>
            <option value="Low">Low</option>
            <option value="Moderate">Medium</option>
            <option value="High">High</option>
          </select>
        </div>
        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-xs whitespace-nowrap">
            <thead className="sticky top-0 bg-slate-50 text-[#64748B]">
              <tr>
                {columns.map((c) => (
                  <th key={c} className="py-2 px-2 text-left font-semibold">
                    {c.replace(/_/g, ' ')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {rows.map((r) => (
                <tr key={String(r.Student_ID)}>
                  {columns.map((c) => (
                    <td key={c} className="py-1.5 px-2">
                      {c === 'Stress_Level' ? LEVEL_LABEL[String(r[c])] : String(r[c])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
