// =============================================================================
// Main Application Controller
// =============================================================================

class App {
    constructor() {
        this.api = new EODHDApi();
        this.charts = new ChartManager();
        this.stocksData = null;
        this.currentDailyResult = null;
        this.currentQuarterlyResult = null;
        this.init();
    }

    init() {
        this.bindTabs();
        this.bindSetup();
        this.bindDailyControls();
        this.bindQuarterlyControls();
        this.bindOptimizerControls();
        this.restoreApiKey();
        this.setDefaultDates();
    }

    // ---- Tab Navigation ----
    bindTabs() {
        document.querySelectorAll('[data-tab]').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('[data-tab]').forEach(b => b.classList.remove('active'));
                document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
                btn.classList.add('active');
                document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
            });
        });
    }

    // ---- Setup Tab ----
    restoreApiKey() {
        const key = this.api.getApiKey();
        if (key) {
            document.getElementById('api-key').value = key;
            this.showStatus('api-status', 'API key loaded from storage', 'success');
        }
    }

    setDefaultDates() {
        const today = new Date();
        const fiveYearsAgo = new Date(today);
        fiveYearsAgo.setFullYear(today.getFullYear() - 5);
        document.getElementById('date-to').value = today.toISOString().split('T')[0];
        document.getElementById('date-from').value = fiveYearsAgo.toISOString().split('T')[0];
    }

    bindSetup() {
        document.getElementById('save-key').addEventListener('click', () => {
            const key = document.getElementById('api-key').value.trim();
            if (!key) {
                this.showStatus('api-status', 'Please enter an API key', 'error');
                return;
            }
            this.api.setApiKey(key);
            this.showStatus('api-status', 'API key saved', 'success');
        });

        document.getElementById('load-data').addEventListener('click', () => this.loadData());
        document.getElementById('clear-cache').addEventListener('click', () => this.clearCache());
    }

    async loadData() {
        const key = document.getElementById('api-key').value.trim();
        if (!key) {
            this.showStatus('api-status', 'Please enter and save your API key first', 'error');
            return;
        }
        this.api.setApiKey(key);

        const indexSymbol = document.getElementById('index-select').value;
        const maxStocks = parseInt(document.getElementById('max-stocks').value) || 100;
        const from = document.getElementById('date-from').value;
        const to = document.getElementById('date-to').value;

        if (!from || !to) {
            this.showStatus('load-status', 'Please set a date range', 'error');
            return;
        }

        const loadBtn = document.getElementById('load-data');
        loadBtn.disabled = true;
        const progress = document.getElementById('load-progress');
        progress.style.display = 'block';

        try {
            this.showProgress(0, 1, 'Fetching index components...');
            const components = await this.api.getIndexComponents(indexSymbol);

            if (!components || components.length === 0) {
                throw new Error('No components found for this index. Check your API key and subscription.');
            }

            this.showProgress(0, Math.min(components.length, maxStocks),
                `Loading data for ${Math.min(components.length, maxStocks)} stocks...`);

            this.stocksData = await this.api.loadAllStockData(
                components, from, to, maxStocks,
                (done, total, errors) => {
                    this.showProgress(done, total,
                        `Loaded ${done}/${total} stocks${errors > 0 ? ` (${errors} errors)` : ''}`);
                }
            );

            this.showDataSummary();
            this.showStatus('load-status',
                `Successfully loaded ${this.stocksData.length} stocks`, 'success');

        } catch (err) {
            this.showStatus('load-status', `Error: ${err.message}`, 'error');
        } finally {
            loadBtn.disabled = false;
            setTimeout(() => { progress.style.display = 'none'; }, 2000);
        }
    }

    showDataSummary() {
        const summary = document.getElementById('data-summary');
        summary.style.display = 'block';

        if (!this.stocksData || this.stocksData.length === 0) {
            document.getElementById('summary-content').innerHTML = '<p>No data loaded.</p>';
            return;
        }

        const totalDays = this.stocksData.reduce((s, d) => s + d.data.length, 0);
        const sectors = {};
        this.stocksData.forEach(s => {
            const sec = s.sector || 'Unknown';
            sectors[sec] = (sectors[sec] || 0) + 1;
        });

        const dateRange = this.stocksData[0].data;
        const firstDate = dateRange[0]?.date || 'N/A';
        const lastDate = dateRange[dateRange.length - 1]?.date || 'N/A';

        document.getElementById('summary-content').innerHTML = `
            <div class="summary-grid">
                <div class="stat-card">
                    <div class="stat-value">${this.stocksData.length}</div>
                    <div class="stat-label">Stocks Loaded</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${totalDays.toLocaleString()}</div>
                    <div class="stat-label">Total Data Points</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${firstDate}</div>
                    <div class="stat-label">Start Date</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${lastDate}</div>
                    <div class="stat-label">End Date</div>
                </div>
            </div>
            <div class="sector-list">
                <strong>Sectors:</strong>
                ${Object.entries(sectors).sort((a, b) => b[1] - a[1])
                    .map(([s, c]) => `<span class="sector-tag">${s} (${c})</span>`).join(' ')}
            </div>
        `;
    }

    async clearCache() {
        await this.api.clearCache();
        this.stocksData = null;
        document.getElementById('data-summary').style.display = 'none';
        this.showStatus('load-status', 'Cache cleared', 'success');
    }

    // ---- Daily Analysis Tab ----
    bindDailyControls() {
        const slider = document.getElementById('daily-threshold');
        const display = document.getElementById('daily-threshold-val');
        slider.addEventListener('input', () => {
            display.textContent = slider.value + '%';
        });

        document.getElementById('run-daily').addEventListener('click', () => this.runDailyAnalysis());
    }

    runDailyAnalysis() {
        if (!this.stocksData) {
            this.showStatus('daily-status', 'Load data first from the Setup tab', 'error');
            return;
        }

        const threshold = parseFloat(document.getElementById('daily-threshold').value);
        const result = AnalysisEngine.analyzePortfolio(this.stocksData, 'daily', threshold);
        this.currentDailyResult = result;

        const bt = AnalysisEngine.backtest(result.allTrades);

        // Summary stats
        document.getElementById('daily-results').style.display = 'block';
        document.getElementById('daily-stats').innerHTML = `
            <div class="summary-grid">
                <div class="stat-card">
                    <div class="stat-value">${result.aggregate.totalSignals.toLocaleString()}</div>
                    <div class="stat-label">Total Signals</div>
                </div>
                <div class="stat-card ${result.aggregate.winRate >= 50 ? 'positive' : 'negative'}">
                    <div class="stat-value">${result.aggregate.winRate.toFixed(1)}%</div>
                    <div class="stat-label">Win Rate</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${result.baseline ? result.baseline.upRate.toFixed(1) + '%' : 'N/A'}</div>
                    <div class="stat-label">Baseline Up Rate</div>
                </div>
                <div class="stat-card ${result.aggregate.edge > 0 ? 'positive' : 'negative'}">
                    <div class="stat-value">${result.aggregate.edge !== null ? (result.aggregate.edge > 0 ? '+' : '') + result.aggregate.edge.toFixed(2) + 'pp' : 'N/A'}</div>
                    <div class="stat-label">Edge vs Baseline</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${result.aggregate.avgNextReturn >= 0 ? '+' : ''}${result.aggregate.avgNextReturn.toFixed(3)}%</div>
                    <div class="stat-label">Avg Next-Day Return</div>
                </div>
                <div class="stat-card ${bt.totalPnL >= 0 ? 'positive' : 'negative'}">
                    <div class="stat-value">$${bt.totalPnL.toLocaleString(undefined, { maximumFractionDigits: 0 })}</div>
                    <div class="stat-label">Backtest P&L ($100k, 10%/trade)</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${bt.sharpeRatio.toFixed(2)}</div>
                    <div class="stat-label">Sharpe Ratio (Ann.)</div>
                </div>
                <div class="stat-card negative">
                    <div class="stat-value">${bt.maxDrawdown.toFixed(1)}%</div>
                    <div class="stat-label">Max Drawdown</div>
                </div>
            </div>
        `;

        // Strategy description
        document.getElementById('daily-strategy-text').innerHTML = `
            <p>Over the analyzed period, when a stock rose <strong>${threshold}%+</strong> in a day,
            it went up again the next day <strong>${result.aggregate.winRate.toFixed(1)}%</strong> of the time
            (vs. baseline of <strong>${result.baseline ? result.baseline.upRate.toFixed(1) : '?'}%</strong>).
            Average next-day return after signal: <strong>${result.aggregate.avgNextReturn >= 0 ? '+' : ''}${result.aggregate.avgNextReturn.toFixed(3)}%</strong>.
            ${result.aggregate.edge > 0
                ? `This suggests a <strong>positive momentum edge of ${result.aggregate.edge.toFixed(2)} percentage points</strong>.`
                : `This <strong>does not show a clear momentum edge</strong> at this threshold.`
            }</p>
        `;

        // Charts
        this.charts.renderWinRateByStock('chart-daily-winrate', result.stockResults, result.baseline);
        this.charts.renderEquityCurve('chart-daily-equity', bt.equityCurve, 'Daily Momentum Strategy - Equity Curve');
        this.charts.renderReturnDistribution('chart-daily-dist', result.allTrades, 'Distribution of Next-Day Returns After Signal');

        // Stock table
        this.renderStockTable('daily-table-body', result.stockResults);

        this.showStatus('daily-status', `Analysis complete: ${result.aggregate.totalSignals} signals found`, 'success');
    }

    // ---- Quarterly Analysis Tab ----
    bindQuarterlyControls() {
        const slider = document.getElementById('quarterly-threshold');
        const display = document.getElementById('quarterly-threshold-val');
        slider.addEventListener('input', () => {
            display.textContent = slider.value + '%';
        });

        document.getElementById('run-quarterly').addEventListener('click', () => this.runQuarterlyAnalysis());
    }

    runQuarterlyAnalysis() {
        if (!this.stocksData) {
            this.showStatus('quarterly-status', 'Load data first from the Setup tab', 'error');
            return;
        }

        const threshold = parseFloat(document.getElementById('quarterly-threshold').value);
        const result = AnalysisEngine.analyzePortfolio(this.stocksData, 'quarterly', threshold);
        this.currentQuarterlyResult = result;

        const bt = AnalysisEngine.backtest(result.allTrades);

        document.getElementById('quarterly-results').style.display = 'block';
        document.getElementById('quarterly-stats').innerHTML = `
            <div class="summary-grid">
                <div class="stat-card">
                    <div class="stat-value">${result.aggregate.totalSignals.toLocaleString()}</div>
                    <div class="stat-label">Total Signals</div>
                </div>
                <div class="stat-card ${result.aggregate.winRate >= 50 ? 'positive' : 'negative'}">
                    <div class="stat-value">${result.aggregate.winRate.toFixed(1)}%</div>
                    <div class="stat-label">Win Rate (Good Next Q)</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${result.aggregate.avgNextReturn >= 0 ? '+' : ''}${result.aggregate.avgNextReturn.toFixed(2)}%</div>
                    <div class="stat-label">Avg Next-Quarter Return</div>
                </div>
                <div class="stat-card ${bt.totalPnL >= 0 ? 'positive' : 'negative'}">
                    <div class="stat-value">$${bt.totalPnL.toLocaleString(undefined, { maximumFractionDigits: 0 })}</div>
                    <div class="stat-label">Backtest P&L ($100k, 10%/trade)</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${bt.profitFactor === Infinity ? '∞' : bt.profitFactor.toFixed(2)}</div>
                    <div class="stat-label">Profit Factor</div>
                </div>
                <div class="stat-card negative">
                    <div class="stat-value">${bt.maxDrawdown.toFixed(1)}%</div>
                    <div class="stat-label">Max Drawdown</div>
                </div>
            </div>
        `;

        document.getElementById('quarterly-strategy-text').innerHTML = `
            <p>When a stock gained <strong>${threshold}%+</strong> in a quarter, the following quarter was positive
            <strong>${result.aggregate.winRate.toFixed(1)}%</strong> of the time with an average return of
            <strong>${result.aggregate.avgNextReturn >= 0 ? '+' : ''}${result.aggregate.avgNextReturn.toFixed(2)}%</strong>.
            ${result.aggregate.winRate >= 55
                ? `This suggests <strong>quarterly momentum may be a viable strategy</strong> at this threshold.`
                : `This threshold <strong>does not show strong quarterly momentum</strong>.`
            }</p>
        `;

        this.charts.renderWinRateByStock('chart-quarterly-winrate', result.stockResults, null);
        this.charts.renderEquityCurve('chart-quarterly-equity', bt.equityCurve, 'Quarterly Momentum Strategy - Equity Curve');
        this.charts.renderReturnDistribution('chart-quarterly-dist', result.allTrades, 'Distribution of Next-Quarter Returns After Signal');
        this.renderStockTable('quarterly-table-body', result.stockResults);

        this.showStatus('quarterly-status', `Analysis complete: ${result.aggregate.totalSignals} signals found`, 'success');
    }

    // ---- Optimizer Tab ----
    bindOptimizerControls() {
        document.getElementById('run-optimizer').addEventListener('click', () => this.runOptimizer());
    }

    runOptimizer() {
        if (!this.stocksData) {
            this.showStatus('optimizer-status', 'Load data first from the Setup tab', 'error');
            return;
        }

        const type = document.getElementById('opt-type').value;
        const minT = parseFloat(document.getElementById('opt-min').value);
        const maxT = parseFloat(document.getElementById('opt-max').value);
        const step = parseFloat(document.getElementById('opt-step').value);

        if (minT >= maxT || step <= 0) {
            this.showStatus('optimizer-status', 'Invalid range or step', 'error');
            return;
        }

        const btn = document.getElementById('run-optimizer');
        btn.disabled = true;
        btn.textContent = 'Optimizing...';
        document.getElementById('optimizer-results').style.display = 'none';

        // Use setTimeout to let UI update
        setTimeout(() => {
            try {
                const result = AnalysisEngine.optimize(
                    this.stocksData, type, minT, maxT, step,
                    (done, total) => {
                        btn.textContent = `Optimizing... ${Math.round(done / total * 100)}%`;
                    }
                );

                this.displayOptimizerResults(result, type);
                this.showStatus('optimizer-status', 'Optimization complete', 'success');
            } catch (err) {
                this.showStatus('optimizer-status', `Error: ${err.message}`, 'error');
            } finally {
                btn.disabled = false;
                btn.textContent = 'Run Optimizer';
            }
        }, 50);
    }

    displayOptimizerResults(result, type) {
        document.getElementById('optimizer-results').style.display = 'block';

        const best = result.bestByPnL;
        const typeLabel = type === 'daily' ? 'Daily' : 'Quarterly';

        document.getElementById('opt-best-stats').innerHTML = `
            <h3>Optimal ${typeLabel} Threshold: ${best.threshold.toFixed(2)}%</h3>
            <div class="summary-grid">
                <div class="stat-card highlight">
                    <div class="stat-value">${best.threshold.toFixed(2)}%</div>
                    <div class="stat-label">Best Threshold (by P&L)</div>
                </div>
                <div class="stat-card ${best.totalPnL >= 0 ? 'positive' : 'negative'}">
                    <div class="stat-value">$${best.totalPnL.toLocaleString(undefined, { maximumFractionDigits: 0 })}</div>
                    <div class="stat-label">Total P&L</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${best.winRate.toFixed(1)}%</div>
                    <div class="stat-label">Win Rate</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${best.totalSignals}</div>
                    <div class="stat-label">Total Signals</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${best.sharpeRatio.toFixed(2)}</div>
                    <div class="stat-label">Sharpe Ratio</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${best.maxDrawdown.toFixed(1)}%</div>
                    <div class="stat-label">Max Drawdown</div>
                </div>
            </div>
            ${result.bestByWinRate ? `
                <p class="opt-note">Highest win rate: <strong>${result.bestByWinRate.threshold.toFixed(2)}%</strong> threshold
                (${result.bestByWinRate.winRate.toFixed(1)}% win rate, ${result.bestByWinRate.totalSignals} signals)</p>
            ` : ''}
            ${result.bestBySharpe ? `
                <p class="opt-note">Best risk-adjusted (Sharpe): <strong>${result.bestBySharpe.threshold.toFixed(2)}%</strong> threshold
                (Sharpe: ${result.bestBySharpe.sharpeRatio.toFixed(2)})</p>
            ` : ''}
        `;

        this.charts.renderOptimizationChart('chart-optimization', result.results, best.threshold);

        // Results table
        const tbody = document.getElementById('opt-table-body');
        tbody.innerHTML = result.results.map(r => `
            <tr class="${r.threshold === best.threshold ? 'highlight-row' : ''}">
                <td>${r.threshold.toFixed(2)}%</td>
                <td>${r.totalSignals}</td>
                <td>${r.winRate.toFixed(1)}%</td>
                <td class="${r.avgNextReturn >= 0 ? 'text-green' : 'text-red'}">${r.avgNextReturn >= 0 ? '+' : ''}${r.avgNextReturn.toFixed(3)}%</td>
                <td class="${r.totalPnL >= 0 ? 'text-green' : 'text-red'}">$${r.totalPnL.toLocaleString(undefined, { maximumFractionDigits: 0 })}</td>
                <td>${r.sharpeRatio.toFixed(2)}</td>
                <td>${r.maxDrawdown.toFixed(1)}%</td>
                <td>${r.profitFactor === Infinity ? '∞' : r.profitFactor.toFixed(2)}</td>
            </tr>
        `).join('');
    }

    // ---- Shared Helpers ----
    renderStockTable(tbodyId, stockResults) {
        const tbody = document.getElementById(tbodyId);
        tbody.innerHTML = stockResults
            .filter(s => s.signals > 0)
            .map(s => `
                <tr>
                    <td><strong>${s.symbol}</strong></td>
                    <td class="name-cell">${s.name || ''}</td>
                    <td>${s.sector || ''}</td>
                    <td>${s.signals}</td>
                    <td>${s.wins}</td>
                    <td>${s.losses}</td>
                    <td class="${s.winRate >= 50 ? 'text-green' : 'text-red'}">${s.winRate.toFixed(1)}%</td>
                    <td class="${s.avgNextReturn >= 0 ? 'text-green' : 'text-red'}">${s.avgNextReturn >= 0 ? '+' : ''}${s.avgNextReturn.toFixed(3)}%</td>
                </tr>
            `).join('');
    }

    showStatus(elementId, message, type) {
        const el = document.getElementById(elementId);
        if (!el) return;
        el.textContent = message;
        el.className = 'status-msg ' + type;
        el.style.display = 'block';
        if (type === 'success') {
            setTimeout(() => { el.style.display = 'none'; }, 5000);
        }
    }

    showProgress(done, total, text) {
        const fill = document.querySelector('#load-progress .progress-fill');
        const label = document.querySelector('#load-progress .progress-text');
        if (fill) fill.style.width = (total > 0 ? (done / total) * 100 : 0) + '%';
        if (label) label.textContent = text;
    }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.app = new App();
});
