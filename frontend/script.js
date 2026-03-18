/**
 * FinRobot JavaScript Controller v2.0
 * Handles frontend-to-backend communication and UI state
 * Features: Analysis, Ticker Search, Charts, Comparison, Sentiment, Portfolio, Rebalancing
 */

const API_BASE = "http://127.0.0.1:8000";
let stockChart = null; // Chart.js instance

// ============================================================
// STEP 1 — SMART TICKER SEARCH (Autocomplete)
// ============================================================

let searchTimeout = null;

document.getElementById("companyInput").addEventListener("input", function () {
    const query = this.value.trim();
    clearTimeout(searchTimeout);

    if (query.length < 1) {
        hideAutocomplete();
        return;
    }

    searchTimeout = setTimeout(async () => {
        try {
            const res = await fetch(`${API_BASE}/search?q=${encodeURIComponent(query)}`);
            if (!res.ok) return;
            const results = await res.json();
            showAutocomplete(results);
        } catch (e) {
            console.warn("Search error:", e);
        }
    }, 250); // 250ms debounce
});

function showAutocomplete(results) {
    const list = document.getElementById("autocomplete-list");
    list.innerHTML = "";

    if (results.length === 0) {
        list.classList.add("hidden");
        return;
    }

    results.forEach((item) => {
        const div = document.createElement("div");
        div.className = "autocomplete-item";
        div.innerHTML = `<span class="ac-symbol">${item.symbol}</span> <span class="ac-name">${item.name}</span>`;
        div.addEventListener("click", () => {
            document.getElementById("companyInput").value = item.symbol;
            hideAutocomplete();
        });
        list.appendChild(div);
    });

    list.classList.remove("hidden");
}

function hideAutocomplete() {
    document.getElementById("autocomplete-list").classList.add("hidden");
}

// Close autocomplete when clicking outside
document.addEventListener("click", function (e) {
    if (!e.target.closest(".autocomplete-wrapper")) {
        hideAutocomplete();
    }
});

// ============================================================
// EXISTING — SINGLE STOCK ANALYSIS (unchanged logic)
// ============================================================

async function analyze() {
    const companyInput = document.getElementById("companyInput");
    const company = companyInput.value.trim().toUpperCase();

    // UI Elements
    const resultCard = document.getElementById("result");
    const placeholder = document.getElementById("placeholder-text");
    const loader = document.getElementById("loader");
    const metricsCard = document.getElementById("metrics-card");
    const metricsGrid = document.getElementById("metrics-grid");
    const badge = document.getElementById("decision-badge");
    const reportTitle = document.getElementById("report-title");
    const explanationText = document.getElementById("explanation-text");

    // Validation
    if (!company) {
        alert("Please enter a stock ticker (e.g., AAPL or TCS.NS)");
        return;
    }

    hideAutocomplete();

    // 1. UI State: Loading
    placeholder.classList.add("hidden");
    resultCard.classList.add("hidden");
    metricsCard.classList.add("hidden");
    document.getElementById("chart-card").classList.add("hidden");
    document.getElementById("sentiment-card").classList.add("hidden");
    loader.classList.remove("hidden");

    try {
        // 2. API Request
        const response = await fetch(`${API_BASE}/analyze`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ company: company }),
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.detail || "Backend server error");
        }

        const data = await response.json();

        // 3. Update Performance Metrics
        metricsGrid.innerHTML = `
            <div class="metric-item">
                Avg Daily Return 
                <div class="metric-value">${(data.metrics.avg_return * 100).toFixed(4)}%</div>
            </div>
            <div class="metric-item">
                Annual Volatility 
                <div class="metric-value">${data.metrics.volatility.toFixed(4)}</div>
            </div>
            <div class="metric-item">
                1Y Total Return 
                <div class="metric-value">${(data.metrics.total_return * 100).toFixed(2)}%</div>
            </div>
        `;

        // 4. Update Decision Badge & Styling
        badge.innerText = data.decision.toUpperCase();
        badge.className = ""; // Reset previous classes
        badge.style.backgroundColor = "";
        badge.style.color = "";

        if (data.decision === "INVEST") {
            badge.classList.add("buy-bg");
        } else if (data.decision === "AVOID") {
            badge.classList.add("sell-bg");
        } else {
            badge.style.backgroundColor = "#fbbf24";
            badge.style.color = "#000";
        }

        // 5. Update Report Title and AI Explanation
        reportTitle.innerText = `Investment Report: ${data.metrics.symbol}`;
        explanationText.innerHTML = `
            <div style="margin-bottom: 15px; font-weight: bold; color: var(--accent);">
                Source: Live Market Data (FinRobot Online Engine)
            </div>
            <p>${data.explanation}</p>
        `;

        // 6. UI State: Success
        loader.classList.add("hidden");
        resultCard.classList.remove("hidden");
        metricsCard.classList.remove("hidden");

        // 7. Fetch chart data and sentiment in parallel
        fetchChartData(company);
        fetchSentiment(company);

    } catch (e) {
        console.error("FinRobot Error:", e);
        loader.classList.add("hidden");
        placeholder.classList.remove("hidden");
        alert(`Analysis Failed: ${e.message}. Ensure the backend is running at ${API_BASE}`);
    }
}

// Allow pressing "Enter" key to trigger analysis
document.getElementById("companyInput").addEventListener("keypress", function (event) {
    if (event.key === "Enter") {
        hideAutocomplete();
        analyze();
    }
});

// ============================================================
// STEP 2 — INTERACTIVE STOCK CHARTS
// ============================================================

async function fetchChartData(symbol) {
    const chartCard = document.getElementById("chart-card");

    try {
        const res = await fetch(`${API_BASE}/chart/${encodeURIComponent(symbol)}`);
        if (!res.ok) return;

        const data = await res.json();
        renderChart(data);
        chartCard.classList.remove("hidden");
    } catch (e) {
        console.warn("Chart fetch error:", e);
    }
}

function renderChart(data) {
    const ctx = document.getElementById("stockChart").getContext("2d");

    // Destroy previous chart if exists
    if (stockChart) {
        stockChart.destroy();
    }

    const priceGradient = ctx.createLinearGradient(0, 0, 0, 300);
    priceGradient.addColorStop(0, "rgba(59, 130, 246, 0.3)");
    priceGradient.addColorStop(1, "rgba(59, 130, 246, 0.0)");

    stockChart = new Chart(ctx, {
        type: "line",
        data: {
            labels: data.dates,
            datasets: [
                {
                    label: `${data.symbol} Price`,
                    data: data.prices,
                    borderColor: "#3b82f6",
                    backgroundColor: priceGradient,
                    borderWidth: 2,
                    fill: true,
                    tension: 0.3,
                    pointRadius: 0,
                    pointHitRadius: 10,
                },
                {
                    label: "20-Day MA",
                    data: data.ma20,
                    borderColor: "#f59e0b",
                    borderWidth: 1.5,
                    borderDash: [5, 5],
                    fill: false,
                    tension: 0.3,
                    pointRadius: 0,
                },
            ],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                intersect: false,
                mode: "index",
            },
            plugins: {
                legend: {
                    labels: { color: "#94a3b8", font: { size: 12 } },
                },
                tooltip: {
                    backgroundColor: "rgba(15, 23, 42, 0.95)",
                    titleColor: "#f8fafc",
                    bodyColor: "#94a3b8",
                    borderColor: "rgba(59, 130, 246, 0.3)",
                    borderWidth: 1,
                    padding: 12,
                },
            },
            scales: {
                x: {
                    ticks: {
                        color: "#64748b",
                        maxTicksLimit: 12,
                        font: { size: 10 },
                    },
                    grid: { color: "rgba(255,255,255,0.05)" },
                },
                y: {
                    ticks: {
                        color: "#64748b",
                        font: { size: 10 },
                        callback: (v) => "$" + v.toFixed(0),
                    },
                    grid: { color: "rgba(255,255,255,0.05)" },
                },
            },
        },
    });
}

// ============================================================
// STEP 3 — COMPANY COMPARISON
// ============================================================

async function compareCompanies() {
    const c1 = document.getElementById("compare1").value.trim().toUpperCase();
    const c2 = document.getElementById("compare2").value.trim().toUpperCase();

    if (!c1 || !c2) {
        alert("Please enter both ticker symbols for comparison.");
        return;
    }

    const btn = document.getElementById("compareBtn");
    btn.disabled = true;
    btn.innerText = "Comparing...";

    // Show loader in comparison area
    const compResult = document.getElementById("comparison-result");
    const compContent = document.getElementById("comparison-content");
    compContent.innerHTML = '<div class="loader"><div class="spinner"></div><p>Analyzing both companies...</p></div>';
    compResult.classList.remove("hidden");
    document.getElementById("placeholder-text").classList.add("hidden");

    try {
        const res = await fetch(`${API_BASE}/compare`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ company1: c1, company2: c2 }),
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || "Comparison failed");
        }

        const data = await res.json();
        renderComparison(data);
    } catch (e) {
        compContent.innerHTML = `<p style="color:var(--danger);">❌ ${e.message}</p>`;
    } finally {
        btn.disabled = false;
        btn.innerText = "Compare Stocks";
    }
}

function renderComparison(data) {
    const m1 = data.company1;
    const m2 = data.company2;
    const winner = data.winner;

    const winnerClass1 = winner === m1.symbol ? "winner-highlight" : "";
    const winnerClass2 = winner === m2.symbol ? "winner-highlight" : "";

    document.getElementById("comparison-content").innerHTML = `
        <div class="comparison-table">
            <div class="comp-header">
                <div>Metric</div>
                <div class="${winnerClass1}">${m1.symbol} ${winner === m1.symbol ? "🏆" : ""}</div>
                <div class="${winnerClass2}">${m2.symbol} ${winner === m2.symbol ? "🏆" : ""}</div>
            </div>
            <div class="comp-row">
                <div>Current Price</div>
                <div>$${m1.current_price.toFixed(2)}</div>
                <div>$${m2.current_price.toFixed(2)}</div>
            </div>
            <div class="comp-row">
                <div>1Y Total Return</div>
                <div class="${m1.total_return > m2.total_return ? 'text-success' : ''}">${(m1.total_return * 100).toFixed(2)}%</div>
                <div class="${m2.total_return > m1.total_return ? 'text-success' : ''}">${(m2.total_return * 100).toFixed(2)}%</div>
            </div>
            <div class="comp-row">
                <div>Avg Daily Return</div>
                <div>${(m1.avg_return * 100).toFixed(4)}%</div>
                <div>${(m2.avg_return * 100).toFixed(4)}%</div>
            </div>
            <div class="comp-row">
                <div>Volatility</div>
                <div class="${m1.volatility < m2.volatility ? 'text-success' : ''}">${m1.volatility.toFixed(4)}</div>
                <div class="${m2.volatility < m1.volatility ? 'text-success' : ''}">${m2.volatility.toFixed(4)}</div>
            </div>
            <div class="comp-row">
                <div>Decision</div>
                <div><span class="mini-badge ${m1.decision === 'INVEST' ? 'buy-bg' : m1.decision === 'AVOID' ? 'sell-bg' : 'hold-bg'}">${m1.decision}</span></div>
                <div><span class="mini-badge ${m2.decision === 'INVEST' ? 'buy-bg' : m2.decision === 'AVOID' ? 'sell-bg' : 'hold-bg'}">${m2.decision}</span></div>
            </div>
        </div>
        <div class="winner-banner">
            🏆 Winner: <strong>${winner === "TIE" ? "It's a tie!" : winner}</strong>
            <span style="color:var(--text-secondary); font-size:0.85rem;">(based on return-to-risk composite)</span>
        </div>
    `;
}

// ============================================================
// STEP 4 — NEWS SENTIMENT
// ============================================================

async function fetchSentiment(symbol) {
    const card = document.getElementById("sentiment-card");
    const content = document.getElementById("sentiment-content");

    try {
        const res = await fetch(`${API_BASE}/sentiment/${encodeURIComponent(symbol)}`);
        if (!res.ok) return;

        const data = await res.json();
        renderSentiment(data);
        card.classList.remove("hidden");
    } catch (e) {
        console.warn("Sentiment fetch error:", e);
    }
}

function renderSentiment(data) {
    const score = data.sentiment_score;
    const label = data.sentiment_label;

    let color, icon;
    if (label === "Positive") {
        color = "var(--success)";
        icon = "🟢";
    } else if (label === "Negative") {
        color = "var(--danger)";
        icon = "🔴";
    } else {
        color = "#fbbf24";
        icon = "🟡";
    }

    let headlinesHtml = "";
    if (data.top_headlines && data.top_headlines.length > 0) {
        headlinesHtml = `
            <div style="margin-top:12px; font-size:0.8rem; color:var(--text-secondary);">
                <strong>Recent Headlines:</strong>
                <ul style="margin:6px 0; padding-left:16px;">
                    ${data.top_headlines.map((h) => `<li style="margin:4px 0;">${h}</li>`).join("")}
                </ul>
            </div>
        `;
    }

    document.getElementById("sentiment-content").innerHTML = `
        <div class="sentiment-indicator">
            <div class="sentiment-main">
                <span class="sentiment-icon">${icon}</span>
                <div>
                    <div class="sentiment-label" style="color:${color}; font-weight:700; font-size:1.1rem;">${label}</div>
                    <div style="font-size:0.85rem; color:var(--text-secondary);">Score: ${score.toFixed(2)} / 1.00</div>
                </div>
            </div>
            <div class="sentiment-bar-track">
                <div class="sentiment-bar-fill" style="width:${score * 100}%; background:${color};"></div>
            </div>
            <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:4px;">
                ${data.headlines_analyzed} headlines analyzed
            </div>
            ${headlinesHtml}
        </div>
    `;
}

// ============================================================
// STEP 5 — PORTFOLIO ANALYSIS
// ============================================================

function addAssetRow() {
    const container = document.getElementById("portfolio-assets");
    const row = document.createElement("div");
    row.className = "portfolio-row";
    row.innerHTML = `
        <input type="text" class="portfolio-symbol" placeholder="Symbol" />
        <input type="number" class="portfolio-weight" placeholder="Weight" step="0.05" min="0" max="1" />
        <button class="remove-asset-btn" onclick="removeAssetRow(this)" title="Remove">✕</button>
    `;
    container.appendChild(row);
}

function removeAssetRow(btn) {
    const container = document.getElementById("portfolio-assets");
    if (container.children.length > 1) {
        btn.parentElement.remove();
    }
}

async function analyzePortfolio() {
    const symbolInputs = document.querySelectorAll(".portfolio-symbol");
    const weightInputs = document.querySelectorAll(".portfolio-weight");

    const assets = [];
    for (let i = 0; i < symbolInputs.length; i++) {
        const sym = symbolInputs[i].value.trim().toUpperCase();
        const wt = parseFloat(weightInputs[i].value);
        if (sym && !isNaN(wt) && wt > 0) {
            assets.push({ symbol: sym, weight: wt });
        }
    }

    if (assets.length < 1) {
        alert("Please add at least one asset with a valid symbol and weight.");
        return;
    }

    const totalWeight = assets.reduce((sum, a) => sum + a.weight, 0);
    if (Math.abs(totalWeight - 1.0) > 0.01) {
        alert(`Weights must sum to 1.0 (currently ${totalWeight.toFixed(2)}). Please adjust.`);
        return;
    }

    const btn = document.getElementById("portfolioBtn");
    btn.disabled = true;
    btn.innerText = "Analyzing...";

    const portResult = document.getElementById("portfolio-result");
    const portContent = document.getElementById("portfolio-content");
    portContent.innerHTML = '<div class="loader"><div class="spinner"></div><p>Analyzing portfolio...</p></div>';
    portResult.classList.remove("hidden");
    document.getElementById("placeholder-text").classList.add("hidden");

    try {
        const res = await fetch(`${API_BASE}/portfolio`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ assets }),
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || "Portfolio analysis failed");
        }

        const data = await res.json();
        renderPortfolioResult(data);

        // Auto-trigger rebalancing
        fetchRebalancing(assets);
    } catch (e) {
        portContent.innerHTML = `<p style="color:var(--danger);">❌ ${e.message}</p>`;
    } finally {
        btn.disabled = false;
        btn.innerText = "Analyze";
    }
}

function renderPortfolioResult(data) {
    let sharpeColor = "var(--text-secondary)";
    if (data.sharpe_ratio > 1) sharpeColor = "var(--success)";
    else if (data.sharpe_ratio < 0) sharpeColor = "var(--danger)";

    let divColor = "var(--text-secondary)";
    if (data.diversification_score > 0.5) divColor = "var(--success)";
    else if (data.diversification_score < 0.2) divColor = "var(--danger)";

    let assetsHtml = data.asset_details
        .map(
            (a) => `
        <div class="comp-row">
            <div><strong>${a.symbol}</strong></div>
            <div>${(a.weight * 100).toFixed(0)}%</div>
            <div>${(a.annual_return * 100).toFixed(2)}%</div>
            <div>${(a.annual_volatility * 100).toFixed(2)}%</div>
        </div>
    `
        )
        .join("");

    document.getElementById("portfolio-content").innerHTML = `
        <div class="portfolio-metrics-grid">
            <div class="portfolio-metric-card">
                <div class="pm-label">Portfolio Return</div>
                <div class="pm-value" style="color:${data.portfolio_return >= 0 ? 'var(--success)' : 'var(--danger)'}">
                    ${(data.portfolio_return * 100).toFixed(2)}%
                </div>
            </div>
            <div class="portfolio-metric-card">
                <div class="pm-label">Portfolio Volatility</div>
                <div class="pm-value">${(data.portfolio_volatility * 100).toFixed(2)}%</div>
            </div>
            <div class="portfolio-metric-card">
                <div class="pm-label">Sharpe Ratio</div>
                <div class="pm-value" style="color:${sharpeColor}">${data.sharpe_ratio.toFixed(2)}</div>
            </div>
            <div class="portfolio-metric-card">
                <div class="pm-label">Diversification</div>
                <div class="pm-value" style="color:${divColor}">${(data.diversification_score * 100).toFixed(0)}%</div>
            </div>
        </div>

        <h4 style="margin-top:20px; margin-bottom:10px; color:var(--text-secondary);">Asset Breakdown</h4>
        <div class="comparison-table">
            <div class="comp-header">
                <div>Asset</div>
                <div>Weight</div>
                <div>Return</div>
                <div>Volatility</div>
            </div>
            ${assetsHtml}
        </div>
    `;
}

// ============================================================
// STEP 6 — PORTFOLIO REBALANCING
// ============================================================

async function fetchRebalancing(assets) {
    const rebResult = document.getElementById("rebalance-result");
    const rebContent = document.getElementById("rebalance-content");
    rebContent.innerHTML = '<div class="loader"><div class="spinner"></div><p>Generating suggestions...</p></div>';
    rebResult.classList.remove("hidden");

    try {
        const res = await fetch(`${API_BASE}/portfolio/rebalance`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ assets }),
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || "Rebalancing failed");
        }

        const data = await res.json();
        renderRebalancing(data);
    } catch (e) {
        rebContent.innerHTML = `<p style="color:var(--danger);">❌ ${e.message}</p>`;
    }
}

function renderRebalancing(data) {
    let suggestionsHtml = data.suggestions
        .map((s) => {
            let icon = "↔️";
            let color = "var(--text-secondary)";
            const diff = s.suggested_weight - s.current_weight;
            if (diff > 0.02) {
                icon = "⬆️";
                color = "var(--success)";
            } else if (diff < -0.02) {
                icon = "⬇️";
                color = "var(--danger)";
            }

            return `
            <div class="rebalance-suggestion">
                <div class="reb-header">
                    <span>${icon}</span>
                    <strong>${s.symbol}</strong>
                </div>
                <div class="reb-weights">
                    <span>Current: ${(s.current_weight * 100).toFixed(0)}%</span>
                    <span style="color:var(--accent);">→</span>
                    <span style="color:${color}; font-weight:700;">Suggested: ${(s.suggested_weight * 100).toFixed(0)}%</span>
                </div>
                <div class="reb-action">${s.action}</div>
            </div>
        `;
        })
        .join("");

    let adviceHtml = "";
    if (data.overall_advice && data.overall_advice.length > 0) {
        adviceHtml = `
            <div class="advice-box">
                <strong>💡 Overall Advice:</strong>
                <ul style="margin:8px 0; padding-left:18px;">
                    ${data.overall_advice.map((a) => `<li style="margin:4px 0;">${a}</li>`).join("")}
                </ul>
            </div>
        `;
    }

    document.getElementById("rebalance-content").innerHTML = `
        ${suggestionsHtml}
        ${adviceHtml}
    `;
}