// =============================================================================
// EODHD API Integration with IndexedDB Caching
// =============================================================================

class DataCache {
    constructor() {
        this.dbName = 'StockAnalyzerCache';
        this.dbVersion = 1;
        this.db = null;
    }

    async open() {
        if (this.db) return this.db;
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.dbVersion);
            request.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains('components')) {
                    db.createObjectStore('components');
                }
                if (!db.objectStoreNames.contains('historical')) {
                    db.createObjectStore('historical');
                }
            };
            request.onsuccess = (e) => {
                this.db = e.target.result;
                resolve(this.db);
            };
            request.onerror = (e) => reject(e.target.error);
        });
    }

    async get(store, key) {
        const db = await this.open();
        return new Promise((resolve) => {
            const tx = db.transaction(store, 'readonly');
            const req = tx.objectStore(store).get(key);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
        });
    }

    async set(store, key, value) {
        const db = await this.open();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(store, 'readwrite');
            tx.objectStore(store).put(value, key);
            tx.oncomplete = () => resolve();
            tx.onerror = (e) => reject(e.target.error);
        });
    }

    async clear() {
        const db = await this.open();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(['components', 'historical'], 'readwrite');
            tx.objectStore('components').clear();
            tx.objectStore('historical').clear();
            tx.oncomplete = () => resolve();
            tx.onerror = (e) => reject(e.target.error);
        });
    }
}

class EODHDApi {
    constructor() {
        this.baseUrl = 'https://eodhd.com/api';
        this.apiKey = localStorage.getItem('eodhd_api_key') || '';
        this.cache = new DataCache();
        this.requestQueue = [];
        this.activeRequests = 0;
        this.maxConcurrent = 5;
    }

    setApiKey(key) {
        this.apiKey = key;
        localStorage.setItem('eodhd_api_key', key);
    }

    getApiKey() {
        return this.apiKey;
    }

    async apiFetch(endpoint, params = {}) {
        const url = new URL(`${this.baseUrl}${endpoint}`);
        params.api_token = this.apiKey;
        params.fmt = 'json';
        Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));

        const response = await this.throttledFetch(url.toString());
        if (!response.ok) {
            const text = await response.text();
            throw new Error(`API Error ${response.status}: ${text}`);
        }
        return response.json();
    }

    throttledFetch(url) {
        return new Promise((resolve, reject) => {
            const execute = async () => {
                this.activeRequests++;
                try {
                    const response = await fetch(url);
                    resolve(response);
                } catch (err) {
                    reject(err);
                } finally {
                    this.activeRequests--;
                    this.processQueue();
                }
            };

            if (this.activeRequests < this.maxConcurrent) {
                execute();
            } else {
                this.requestQueue.push(execute);
            }
        });
    }

    processQueue() {
        while (this.requestQueue.length > 0 && this.activeRequests < this.maxConcurrent) {
            const next = this.requestQueue.shift();
            next();
        }
    }

    async getIndexComponents(indexSymbol) {
        const cached = await this.cache.get('components', indexSymbol);
        if (cached) return cached;

        const data = await this.apiFetch(`/fundamentals/${indexSymbol}`);
        const components = data.Components || {};
        const result = Object.values(components).map(c => ({
            code: c.Code,
            exchange: c.Exchange,
            name: c.Name,
            sector: c.Sector || '',
            industry: c.Industry || ''
        }));

        await this.cache.set('components', indexSymbol, result);
        return result;
    }

    async getHistoricalData(symbol, exchange, from, to) {
        const cacheKey = `${symbol}.${exchange}_${from}_${to}`;
        const cached = await this.cache.get('historical', cacheKey);
        if (cached) return cached;

        const data = await this.apiFetch(`/eod/${symbol}.${exchange}`, {
            from: from,
            to: to,
            period: 'd'
        });

        if (Array.isArray(data) && data.length > 0) {
            await this.cache.set('historical', cacheKey, data);
        }
        return data;
    }

    async loadAllStockData(components, from, to, maxStocks, onProgress) {
        const stocks = components.slice(0, maxStocks);
        const results = [];
        let completed = 0;
        let errors = 0;

        const loadOne = async (stock) => {
            try {
                const data = await this.getHistoricalData(
                    stock.code, stock.exchange, from, to
                );
                if (Array.isArray(data) && data.length > 10) {
                    results.push({
                        symbol: stock.code,
                        exchange: stock.exchange,
                        name: stock.name,
                        sector: stock.sector,
                        data: data
                    });
                }
            } catch (err) {
                errors++;
                console.warn(`Failed to load ${stock.code}.${stock.exchange}:`, err.message);
            } finally {
                completed++;
                if (onProgress) {
                    onProgress(completed, stocks.length, errors);
                }
            }
        };

        await Promise.all(stocks.map(s => loadOne(s)));
        return results;
    }

    async clearCache() {
        await this.cache.clear();
    }
}
