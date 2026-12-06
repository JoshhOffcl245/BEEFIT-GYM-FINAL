import { ResponsiveContainer, ComposedChart, Line, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { fmtShortDate, fmtDate } from '../lib/format.js';

// FR 3: weight (line, left axis) and workout duration (bars, right axis) over time
export default function ProgressChart({ records, height = 300 }) {
  const data = records.map((r) => ({
    date: r.date_recorded,
    weight: r.weight_kg,
    minutes: r.workout_duration_min,
  }));

  return (
    <div className="chart" role="img" aria-label="Chart of weight and workout duration over time">
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -8 }}>
          <CartesianGrid stroke="#eceef1" vertical={false} />
          <XAxis dataKey="date" tickFormatter={fmtShortDate} tick={{ fontSize: 12, fill: '#5e646c' }} tickLine={false} axisLine={false} minTickGap={16} />
          <YAxis yAxisId="w" domain={['dataMin - 1', 'dataMax + 1']} tickFormatter={(v) => +v.toFixed(1)} tick={{ fontSize: 12, fill: '#5e646c' }} tickLine={false} axisLine={false} unit=" kg" width={58} />
          <YAxis yAxisId="m" orientation="right" tick={{ fontSize: 12, fill: '#5e646c' }} tickLine={false} axisLine={false} unit="m" width={44} />
          <Tooltip
            labelFormatter={fmtDate}
            formatter={(value, name) => (name === 'Weight' ? [`${value} kg`, name] : [`${value} min`, name])}
            contentStyle={{ borderRadius: 10, border: '1px solid #dfe2e6', fontSize: 13 }}
            itemStyle={{ color: '#3f444b' }}
          />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 13 }} formatter={(v) => <span style={{ color: '#3f444b' }}>{v}</span>} />
          <Bar yAxisId="m" dataKey="minutes" name="Workout (min)" fill="#b9cdec" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          <Line yAxisId="w" type="monotone" dataKey="weight" name="Weight" stroke="#17191c" strokeWidth={2.5} dot={{ r: 3.5, fill: '#ffffff', stroke: '#17191c', strokeWidth: 2 }} connectNulls isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
