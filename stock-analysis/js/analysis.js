// =============================================================================
// Stock Momentum Analysis Engine
// =============================================================================

class AnalysisEngine {

    // Calculate daily returns from EOD price data using adjusted close
    static calculateDailyReturns(eodData) {
        const returns = [];
        for (let i = 1; i < eodData.length; i++) {
            const prevClose = eodData[i - 1].adjusted_close || eodData[i - 1].close;
            const currClose = eodData[i].adjusted_close || eodData[i].close;
            if (prevClose > 0) {
                returns.push({
                    date: eodData[i].date,
                    close: currClose,
                    returnPct: ((currClose - prevClose) / prevClose) * 100
                });
            }
        }
        return returns;
    }

    // Calculate baseline probability of an up day across all data
    static calculateBaseline(returns) {
        if (returns.length === 0) return { upRate: 0, avgReturn: 0 };
        const upDays = returns.filter(r => r.returnPct > 0).length;
        const avgReturn = returns.reduce((s, r) => s + r.returnPct, 0) / returns.length;
        return {
            upRate: (upDays / returns.length) * 100,
            avgReturn
        };
    }

    // Analyze daily momentum for a single stock
    // Signal: today's return >= threshold
    // Outcome: next day's return
    static analyzeDailyMomentum(returns, threshold) {
        let signals = 0;
        let wins = 0;
        let totalNextReturn = 0;
        const trades = [];

        for (let i = 0; i < returns.length - 1; i++) {
            if (returns[i].returnPct >= threshold) {
                signals++;
                const nextReturn = returns[i + 1].returnPct;
                if (nextReturn > 0) wins++;
                totalNextReturn += nextReturn;
                trades.push({
                    signalDate: returns[i].date,
                    signalReturn: returns[i].returnPct,
                    nextDate: returns[i + 1].date,
                    nextReturn: nextReturn,
                    win: nextReturn > 0
                });
            }
        }

        return {
            signals,
            wins,
            losses: signals - wins,
            winRate: signals > 0 ? (wins / signals) * 100 : 0,
            avgNextReturn: signals > 0 ? totalNextReturn / signals : 0,
            totalReturn: totalNextReturn,
            trades
        };
    }

    // Group daily returns into calendar quarters
    static groupByQuarter(returns) {
        const quarters = {};
        returns.forEach(r => {
            const date = new Date(r.date);
            const year = date.getFullYear();
            const quarter = Math.floor(date.getMonth() / 3) + 1;
            const key = `${year}-Q${quarter}`;
            if (!quarters[key]) {
                quarters[key] = [];
            }
            quarters[key].push(r);
        });

        const quarterlyData = Object.entries(quarters)
            .sort(([a], [b]) => a.localeCompare(b))
            .filter(([, data]) => data.length >= 10) // need at least 10 trading days
            .map(([key, data]) => {
                const firstPrice = data[0].close / (1 + data[0].returnPct / 100);
                const lastPrice = data[data.length - 1].close;
                return {
                    quarter: key,
                    returnPct: ((lastPrice - firstPrice) / firstPrice) * 100,
                    tradingDays: data.length,
                    startDate: data[0].date,
                    endDate: data[data.length - 1].date
                };
            });

        return quarterlyData;
    }

    // Analyze quarterly momentum for a single stock
    // Signal: this quarter's return >= threshold
    // Outcome: next quarter's return
    static analyzeQuarterlyMomentum(quarterlyData, threshold) {
        let signals = 0;
        let wins = 0;
        let totalNextReturn = 0;
        const trades = [];

        for (let i = 0; i < quarterlyData.length - 1; i++) {
            if (quarterlyData[i].returnPct >= threshold) {
                signals++;
                const nextReturn = quarterlyData[i + 1].returnPct;
                if (nextReturn > 0) wins++;
                totalNextReturn += nextReturn;
                trades.push({
                    signalQuarter: quarterlyData[i].quarter,
                    signalReturn: quarterlyData[i].returnPct,
                    nextQuarter: quarterlyData[i + 1].quarter,
                    nextReturn: nextReturn,
                    win: nextReturn > 0
                });
            }
        }

        return {
            signals,
            wins,
            losses: signals - wins,
            winRate: signals > 0 ? (wins / signals) * 100 : 0,
            avgNextReturn: signals > 0 ? totalNextReturn / signals : 0,
            totalReturn: totalNextReturn,
            trades
        };
    }

    // Run analysis across all loaded stocks
    static analyzePortfolio(stocksData, type, threshold) {
        const stockResults = [];
        let allTrades = [];
        let allReturns = [];

        for (const stock of stocksData) {
            const returns = this.calculateDailyReturns(stock.data);
            let analysis;

            if (type === 'daily') {
                analysis = this.analyzeDailyMomentum(returns, threshold);
                allReturns = allReturns.concat(returns);
            } else {
                const quarterly = this.groupByQuarter(returns);
                analysis = this.analyzeQuarterlyMomentum(quarterly, threshold);
            }

            stockResults.push({
                symbol: stock.symbol,
                name: stock.name,
                sector: stock.sector || '',
                ...analysis
            });

            allTrades = allTrades.concat(
                analysis.trades.map(t => ({ ...t, symbol: stock.symbol }))
            );
        }

        // Sort trades chronologically
        allTrades.sort((a, b) => {
            const dateA = a.signalDate || a.signalQuarter;
            const dateB = b.signalDate || b.signalQuarter;
            return dateA.localeCompare(dateB);
        });

        // Calculate baseline (for daily only)
        let baseline = null;
        if (type === 'daily' && allReturns.length > 0) {
            baseline = this.calculateBaseline(allReturns);
        }

        // Aggregate stats
        const totalSignals = stockResults.reduce((s, r) => s + r.signals, 0);
        const totalWins = stockResults.reduce((s, r) => s + r.wins, 0);
        const avgNextReturn = allTrades.length > 0
            ? allTrades.reduce((s, t) => s + t.nextReturn, 0) / allTrades.length
            : 0;

        return {
            stockResults: stockResults.sort((a, b) => b.signals - a.signals),
            allTrades,
            baseline,
            aggregate: {
                totalSignals,
                totalWins,
                totalLosses: totalSignals - totalWins,
                winRate: totalSignals > 0 ? (totalWins / totalSignals) * 100 : 0,
                avgNextReturn,
                edge: baseline ? ((totalWins / totalSignals) * 100 - baseline.upRate) : null
            }
        };
    }

    // Backtest a momentum strategy
    static backtest(trades, startingCapital = 100000, positionPct = 10) {
        const positionSize = startingCapital * (positionPct / 100);
        let capital = startingCapital;
        let peak = capital;
        let maxDrawdown = 0;
        const tradeReturns = [];
        const equityCurve = [{ label: 'Start', equity: capital }];

        for (const trade of trades) {
            const pnl = positionSize * (trade.nextReturn / 100);
            capital += pnl;
            tradeReturns.push(trade.nextReturn);

            if (capital > peak) peak = capital;
            const drawdown = ((peak - capital) / peak) * 100;
            if (drawdown > maxDrawdown) maxDrawdown = drawdown;

            equityCurve.push({
                label: trade.signalDate || trade.signalQuarter,
                equity: capital,
                symbol: trade.symbol
            });
        }

        const avgReturn = tradeReturns.length > 0
            ? tradeReturns.reduce((s, r) => s + r, 0) / tradeReturns.length
            : 0;
        const stdDev = tradeReturns.length > 1
            ? Math.sqrt(tradeReturns.reduce((s, r) => s + Math.pow(r - avgReturn, 2), 0) / (tradeReturns.length - 1))
            : 0;

        const grossProfit = tradeReturns.filter(r => r > 0).reduce((s, r) => s + r, 0);
        const grossLoss = Math.abs(tradeReturns.filter(r => r < 0).reduce((s, r) => s + r, 0));

        return {
            totalPnL: capital - startingCapital,
            totalReturnPct: ((capital - startingCapital) / startingCapital) * 100,
            finalCapital: capital,
            maxDrawdown,
            sharpeRatio: stdDev > 0 ? (avgReturn / stdDev) * Math.sqrt(252) : 0, // annualized
            profitFactor: grossLoss > 0 ? grossProfit / grossLoss : (grossProfit > 0 ? Infinity : 0),
            numTrades: trades.length,
            avgReturn,
            equityCurve
        };
    }

    // Optimize: sweep through thresholds and find the most profitable
    static optimize(stocksData, type, minThreshold, maxThreshold, step, onProgress) {
        const results = [];
        const steps = [];

        for (let t = minThreshold; t <= maxThreshold + 0.0001; t += step) {
            steps.push(Math.round(t * 1000) / 1000);
        }

        for (let i = 0; i < steps.length; i++) {
            const threshold = steps[i];
            const analysis = this.analyzePortfolio(stocksData, type, threshold);
            const bt = this.backtest(analysis.allTrades);

            results.push({
                threshold,
                totalSignals: analysis.aggregate.totalSignals,
                winRate: analysis.aggregate.winRate,
                avgNextReturn: analysis.aggregate.avgNextReturn,
                edge: analysis.aggregate.edge,
                totalPnL: bt.totalPnL,
                totalReturnPct: bt.totalReturnPct,
                maxDrawdown: bt.maxDrawdown,
                sharpeRatio: bt.sharpeRatio,
                profitFactor: bt.profitFactor,
                numTrades: bt.numTrades
            });

            if (onProgress) onProgress(i + 1, steps.length);
        }

        const bestByPnL = results.reduce((best, r) =>
            r.totalPnL > best.totalPnL ? r : best, results[0]);

        const minSignals = 20;
        const valid = results.filter(r => r.totalSignals >= minSignals);
        const bestByWinRate = valid.length > 0
            ? valid.reduce((best, r) => r.winRate > best.winRate ? r : best, valid[0])
            : null;

        const bestBySharpe = valid.length > 0
            ? valid.reduce((best, r) => r.sharpeRatio > best.sharpeRatio ? r : best, valid[0])
            : null;

        return { results, bestByPnL, bestByWinRate, bestBySharpe };
    }
}
