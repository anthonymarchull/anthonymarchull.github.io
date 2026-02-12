// =============================================================================
// Chart Manager - Chart.js Wrapper for Financial Visualizations
// =============================================================================

class ChartManager {
    constructor() {
        this.charts = {};
    }

    destroy(id) {
        if (this.charts[id]) {
            this.charts[id].destroy();
            delete this.charts[id];
        }
    }

    destroyAll() {
        Object.keys(this.charts).forEach(id => this.destroy(id));
    }

    getOrCreate(canvasId, config) {
        this.destroy(canvasId);
        const ctx = document.getElementById(canvasId);
        if (!ctx) return null;
        this.charts[canvasId] = new Chart(ctx, config);
        return this.charts[canvasId];
    }

    // Win rate by stock - horizontal bar chart
    renderWinRateByStock(canvasId, stockResults, baseline) {
        const filtered = stockResults.filter(s => s.signals >= 5);
        const sorted = [...filtered].sort((a, b) => b.winRate - a.winRate).slice(0, 30);

        const datasets = [{
            label: 'Win Rate (%)',
            data: sorted.map(s => s.winRate),
            backgroundColor: sorted.map(s =>
                s.winRate >= 55 ? 'rgba(34, 197, 94, 0.7)' :
                s.winRate >= 50 ? 'rgba(250, 204, 21, 0.7)' :
                'rgba(239, 68, 68, 0.7)'
            ),
            borderColor: sorted.map(s =>
                s.winRate >= 55 ? 'rgb(34, 197, 94)' :
                s.winRate >= 50 ? 'rgb(250, 204, 21)' :
                'rgb(239, 68, 68)'
            ),
            borderWidth: 1
        }];

        const annotation = baseline ? {
            annotation: {
                annotations: {
                    baseline: {
                        type: 'line',
                        xMin: baseline.upRate,
                        xMax: baseline.upRate,
                        borderColor: 'rgba(148, 163, 184, 0.8)',
                        borderWidth: 2,
                        borderDash: [5, 5],
                        label: {
                            display: true,
                            content: `Baseline: ${baseline.upRate.toFixed(1)}%`,
                            position: 'start'
                        }
                    }
                }
            }
        } : {};

        return this.getOrCreate(canvasId, {
            type: 'bar',
            data: {
                labels: sorted.map(s => s.symbol),
                datasets
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    title: {
                        display: true,
                        text: 'Win Rate by Stock (min 5 signals)',
                        color: '#e2e8f0'
                    },
                    tooltip: {
                        callbacks: {
                            afterLabel: (ctx) => {
                                const stock = sorted[ctx.dataIndex];
                                return `Signals: ${stock.signals} | Avg Return: ${stock.avgNextReturn.toFixed(2)}%`;
                            }
                        }
                    },
                    ...annotation
                },
                scales: {
                    x: {
                        min: 0,
                        max: 100,
                        title: { display: true, text: 'Win Rate (%)', color: '#94a3b8' },
                        ticks: { color: '#94a3b8' },
                        grid: { color: 'rgba(148, 163, 184, 0.1)' }
                    },
                    y: {
                        ticks: { color: '#e2e8f0', font: { size: 11 } },
                        grid: { display: false }
                    }
                }
            }
        });
    }

    // Equity curve from backtest
    renderEquityCurve(canvasId, equityCurve, title = 'Equity Curve') {
        // Sample if too many points
        let data = equityCurve;
        if (data.length > 500) {
            const step = Math.ceil(data.length / 500);
            data = data.filter((_, i) => i === 0 || i === data.length - 1 || i % step === 0);
        }

        return this.getOrCreate(canvasId, {
            type: 'line',
            data: {
                labels: data.map(d => d.label),
                datasets: [{
                    label: 'Portfolio Value ($)',
                    data: data.map(d => d.equity),
                    borderColor: 'rgb(59, 130, 246)',
                    backgroundColor: 'rgba(59, 130, 246, 0.1)',
                    fill: true,
                    pointRadius: 0,
                    borderWidth: 2,
                    tension: 0.1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    title: { display: true, text: title, color: '#e2e8f0' },
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: (ctx) => `$${ctx.parsed.y.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                        }
                    }
                },
                scales: {
                    x: {
                        display: true,
                        ticks: {
                            color: '#94a3b8',
                            maxTicksLimit: 12,
                            maxRotation: 45
                        },
                        grid: { color: 'rgba(148, 163, 184, 0.1)' }
                    },
                    y: {
                        title: { display: true, text: 'Portfolio Value ($)', color: '#94a3b8' },
                        ticks: {
                            color: '#94a3b8',
                            callback: (v) => '$' + v.toLocaleString()
                        },
                        grid: { color: 'rgba(148, 163, 184, 0.1)' }
                    }
                }
            }
        });
    }

    // Optimizer results: profit vs threshold
    renderOptimizationChart(canvasId, results, bestThreshold) {
        return this.getOrCreate(canvasId, {
            type: 'bar',
            data: {
                labels: results.map(r => r.threshold.toFixed(2) + '%'),
                datasets: [
                    {
                        label: 'Total P&L ($)',
                        data: results.map(r => r.totalPnL),
                        backgroundColor: results.map(r =>
                            r.threshold === bestThreshold
                                ? 'rgba(250, 204, 21, 0.8)'
                                : r.totalPnL >= 0
                                    ? 'rgba(34, 197, 94, 0.6)'
                                    : 'rgba(239, 68, 68, 0.6)'
                        ),
                        borderColor: results.map(r =>
                            r.threshold === bestThreshold
                                ? 'rgb(250, 204, 21)'
                                : r.totalPnL >= 0
                                    ? 'rgb(34, 197, 94)'
                                    : 'rgb(239, 68, 68)'
                        ),
                        borderWidth: 1,
                        yAxisID: 'y'
                    },
                    {
                        label: 'Win Rate (%)',
                        data: results.map(r => r.winRate),
                        type: 'line',
                        borderColor: 'rgb(168, 85, 247)',
                        backgroundColor: 'rgba(168, 85, 247, 0.1)',
                        pointRadius: 3,
                        borderWidth: 2,
                        yAxisID: 'y1'
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    title: {
                        display: true,
                        text: `Profit by Threshold (Best: ${bestThreshold.toFixed(2)}%)`,
                        color: '#e2e8f0'
                    },
                    legend: { labels: { color: '#e2e8f0' } },
                    tooltip: {
                        callbacks: {
                            afterBody: (items) => {
                                const idx = items[0].dataIndex;
                                const r = results[idx];
                                return [
                                    `Signals: ${r.totalSignals}`,
                                    `Trades: ${r.numTrades}`,
                                    `Sharpe: ${r.sharpeRatio.toFixed(2)}`,
                                    `Max DD: ${r.maxDrawdown.toFixed(1)}%`
                                ];
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        ticks: { color: '#94a3b8', maxRotation: 45 },
                        grid: { color: 'rgba(148, 163, 184, 0.1)' }
                    },
                    y: {
                        position: 'left',
                        title: { display: true, text: 'Total P&L ($)', color: '#94a3b8' },
                        ticks: {
                            color: '#94a3b8',
                            callback: (v) => '$' + v.toLocaleString()
                        },
                        grid: { color: 'rgba(148, 163, 184, 0.1)' }
                    },
                    y1: {
                        position: 'right',
                        title: { display: true, text: 'Win Rate (%)', color: '#94a3b8' },
                        ticks: { color: '#94a3b8' },
                        grid: { display: false },
                        min: 0,
                        max: 100
                    }
                }
            }
        });
    }

    // Sector breakdown pie chart
    renderSectorBreakdown(canvasId, stockResults) {
        const sectors = {};
        stockResults.forEach(s => {
            const sector = s.sector || 'Unknown';
            if (!sectors[sector]) sectors[sector] = { count: 0, totalWinRate: 0 };
            sectors[sector].count++;
            sectors[sector].totalWinRate += s.winRate;
        });

        const labels = Object.keys(sectors);
        const data = labels.map(l => sectors[l].count);
        const colors = [
            '#3b82f6', '#ef4444', '#22c55e', '#f59e0b', '#8b5cf6',
            '#ec4899', '#06b6d4', '#f97316', '#14b8a6', '#6366f1',
            '#84cc16', '#e11d48'
        ];

        return this.getOrCreate(canvasId, {
            type: 'doughnut',
            data: {
                labels,
                datasets: [{
                    data,
                    backgroundColor: colors.slice(0, labels.length),
                    borderColor: '#1e293b',
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    title: { display: true, text: 'Stocks by Sector', color: '#e2e8f0' },
                    legend: {
                        position: 'right',
                        labels: { color: '#e2e8f0', font: { size: 11 } }
                    }
                }
            }
        });
    }

    // Distribution histogram of next-day returns
    renderReturnDistribution(canvasId, trades, title = 'Next-Period Return Distribution') {
        if (trades.length === 0) return;

        // Build histogram
        const returns = trades.map(t => t.nextReturn);
        const min = Math.min(...returns);
        const max = Math.max(...returns);
        const binCount = 30;
        const binSize = (max - min) / binCount;
        const bins = Array(binCount).fill(0);
        const binLabels = [];

        for (let i = 0; i < binCount; i++) {
            const start = min + i * binSize;
            binLabels.push(start.toFixed(1) + '%');
        }

        returns.forEach(r => {
            let idx = Math.floor((r - min) / binSize);
            if (idx >= binCount) idx = binCount - 1;
            if (idx < 0) idx = 0;
            bins[idx]++;
        });

        return this.getOrCreate(canvasId, {
            type: 'bar',
            data: {
                labels: binLabels,
                datasets: [{
                    label: 'Frequency',
                    data: bins,
                    backgroundColor: binLabels.map((_, i) => {
                        const midpoint = min + (i + 0.5) * binSize;
                        return midpoint >= 0 ? 'rgba(34, 197, 94, 0.6)' : 'rgba(239, 68, 68, 0.6)';
                    }),
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    title: { display: true, text: title, color: '#e2e8f0' },
                    legend: { display: false }
                },
                scales: {
                    x: {
                        ticks: { color: '#94a3b8', maxTicksLimit: 10, maxRotation: 45 },
                        grid: { color: 'rgba(148, 163, 184, 0.1)' }
                    },
                    y: {
                        title: { display: true, text: 'Count', color: '#94a3b8' },
                        ticks: { color: '#94a3b8' },
                        grid: { color: 'rgba(148, 163, 184, 0.1)' }
                    }
                }
            }
        });
    }
}
