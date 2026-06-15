'use client';

import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from 'recharts';

interface ChartVariant {
  name: string;
  conversionRate: number;
}

interface ConversionChartProps {
  variants: ChartVariant[];
}

const COLORS = ['#4a90d9', '#27ae60'];

export default function ConversionChart({ variants }: ConversionChartProps) {
  const data = variants.map((v) => ({
    name: v.name,
    'Conversion Rate (%)': parseFloat((v.conversionRate * 100).toFixed(2)),
  }));

  return (
    <div style={{ width: '100%', height: 280 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis dataKey="name" tick={{ fontSize: 12 }} />
          <YAxis
            tickFormatter={(v) => `${v}%`}
            tick={{ fontSize: 12 }}
            domain={[0, 'auto']}
          />
          <Tooltip formatter={(value) => [`${value}%`, 'Conversion Rate']} />
          <Bar dataKey="Conversion Rate (%)">
            {data.map((_, index) => (
              <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
