import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MarksStat } from '../types';

export default function MarksChart({ data }: { data: MarksStat[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 22, right: 12, left: -18, bottom: 4 }} barCategoryGap="28%">
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e9e2d5" />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tick={{ fill: '#68746e', fontSize: 12 }}
          tickFormatter={(value) => `${value}`}
        />
        <YAxis
          allowDecimals={false}
          tickLine={false}
          axisLine={false}
          tick={{ fill: '#8a938e', fontSize: 12 }}
        />
        <Tooltip
          cursor={{ fill: 'rgba(20, 84, 70, 0.05)' }}
          contentStyle={{
            borderRadius: 12,
            border: '1px solid #e4ded1',
            boxShadow: '0 8px 24px rgba(21, 37, 31, 0.08)',
            fontSize: 13,
          }}
          formatter={(value) => [`${value} questions`, 'Count']}
          labelFormatter={(label) => `${label} questions`}
        />
        <Bar dataKey="questions" fill="#226b58" radius={[9, 9, 0, 0]} barSize={64}>
          <LabelList dataKey="questions" position="top" fill="#173d34" fontSize={13} fontWeight={700} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
