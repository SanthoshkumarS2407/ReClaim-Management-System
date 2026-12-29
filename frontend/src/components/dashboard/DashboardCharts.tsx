import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { DashboardChartsPayload } from '../../types/auth';

interface DashboardChartsProps {
  charts?: DashboardChartsPayload;
  title?: string;
}

export function DashboardCharts({
  charts,
  title = 'Live Database Analytics',
}: DashboardChartsProps) {
  if (!charts) {
    return null;
  }

  const hasCategories = charts.categoryBreakdown.length > 0;
  const hasDaily = charts.dailyActivity.some(
    (d) => d.lost > 0 || d.found > 0 || d.claims > 0,
  );

  return (
    <section className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-swiss-line pb-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 shrink-0 text-swiss-red" />
          <h2 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-swiss-black">
            {title}
          </h2>
        </div>
        <span className="font-mono text-[10px] uppercase text-swiss-muted">
          PostgreSQL Real-Time Aggregation
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-2">
        <div className="min-w-0 border border-swiss-black bg-white p-4 sm:p-5">
          <p className="mb-3 font-display text-xs font-bold uppercase tracking-[0.12em] text-swiss-black">
            Items by Category
          </p>
          {hasCategories ? (
            <div className="h-60 w-full min-w-0 sm:h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={charts.categoryBreakdown}
                  margin={{ top: 8, right: 8, left: -20, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E5E5" />
                  <XAxis
                    dataKey="category"
                    tick={{ fontSize: 10, fill: '#0A0A0A' }}
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                    height={46}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#0A0A0A' }} />
                  <Tooltip
                    contentStyle={{
                      border: '1px solid #0A0A0A',
                      borderRadius: 0,
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="found" name="Found" fill="#EE3A24" />
                  <Bar dataKey="lost" name="Lost" fill="#0A0A0A" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-52 items-center justify-center border border-swiss-line bg-swiss-surface px-4 text-center font-mono text-xs text-swiss-muted">
              No category records in scope yet.
            </div>
          )}
        </div>

        <div className="min-w-0 border border-swiss-black bg-white p-4 sm:p-5">
          <p className="mb-3 font-display text-xs font-bold uppercase tracking-[0.12em] text-swiss-black">
            7-Day Activity Volume
          </p>
          {hasDaily ? (
            <div className="h-60 w-full min-w-0 sm:h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={charts.dailyActivity}
                  margin={{ top: 8, right: 8, left: -20, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E5E5" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#0A0A0A' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#0A0A0A' }} />
                  <Tooltip
                    contentStyle={{
                      border: '1px solid #0A0A0A',
                      borderRadius: 0,
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="found" name="Found" fill="#EE3A24" />
                  <Bar dataKey="lost" name="Lost" fill="#0A0A0A" />
                  <Bar dataKey="claims" name="Claims" fill="#737373" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-52 items-center justify-center border border-swiss-line bg-swiss-surface px-4 text-center font-mono text-xs text-swiss-muted">
              No activity logged during the last 7 days.
            </div>
          )}
        </div>
      </div>

      {charts.statusDistribution.length > 0 && (
        <div className="grid grid-cols-2 border-l border-t border-swiss-black sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          {charts.statusDistribution.map((entry) => (
            <div
              key={entry.status}
              className="min-w-0 border-b border-r border-swiss-black bg-swiss-surface px-3 py-3 sm:px-4"
            >
              <p className="truncate font-mono text-[10px] uppercase tracking-wider text-swiss-muted">
                {entry.status.replace(':', ' · ')}
              </p>
              <p className="mt-1 font-display text-lg font-bold text-swiss-black">
                {entry.count}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
