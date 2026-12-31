import { useEffect, useRef } from 'react';
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  type ChartConfiguration,
  type ChartType,
} from 'chart.js';

Chart.register(
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  DoughnutController,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip
);

interface ChartCanvasProps {
  type: ChartType;
  data: ChartConfiguration['data'];
  options?: ChartConfiguration['options'];
  height?: number;
  ariaLabel: string;
}

export function ChartCanvas({
  type,
  data,
  options,
  height = 240,
  ariaLabel,
}: ChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (chartRef.current) {
      chartRef.current.destroy();
    }

    const isDark = document.documentElement.classList.contains('dark');
    const tickColor = isDark ? '#94A3B8' : '#475569';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)';
    const legendColor = isDark ? '#CBD5E1' : '#334155';

    const mergedOptions: ChartConfiguration['options'] = {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 220 },
      plugins: {
        legend: {
          labels: {
            color: legendColor,
            font: { family: 'DM Sans, sans-serif', size: 12 },
            boxWidth: 10,
            boxHeight: 10,
            usePointStyle: true,
          },
        },
        tooltip: {
          backgroundColor: isDark ? '#1E293B' : '#0F172A',
          titleColor: '#F8FAFC',
          bodyColor: '#E2E8F0',
          padding: 10,
          cornerRadius: 6,
          titleFont: { family: 'Plus Jakarta Sans, sans-serif', size: 12, weight: 'bold' },
          bodyFont: { family: 'JetBrains Mono, monospace', size: 11 },
        },
        ...((options?.plugins as Record<string, unknown>) || {}),
      },
      ...(type !== 'doughnut' && type !== 'pie'
        ? {
            scales: {
              x: {
                ticks: { color: tickColor, font: { family: 'DM Sans, sans-serif', size: 11 } },
                grid: { display: false },
                border: { color: gridColor },
                ...(((options?.scales as Record<string, Record<string, unknown>>)?.x) || {}),
              },
              y: {
                beginAtZero: true,
                ticks: {
                  color: tickColor,
                  precision: 0,
                  font: { family: 'JetBrains Mono, monospace', size: 11 },
                },
                grid: { color: gridColor },
                border: { display: false },
                ...(((options?.scales as Record<string, Record<string, unknown>>)?.y) || {}),
              },
            },
          }
        : {}),
      ...options,
    };

    chartRef.current = new Chart(canvas, {
      type,
      data,
      options: mergedOptions,
    });

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [type, data, options]);

  return (
    <div style={{ height }} className="relative w-full" role="img" aria-label={ariaLabel}>
      <canvas ref={canvasRef} />
    </div>
  );
}
