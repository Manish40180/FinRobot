import uvicorn
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List

from backend.finrobot_service import analyze_company
from backend.llm_agent import explain
from backend.news_service import get_news_sentiment
from backend.portfolio_service import analyze_portfolio, rebalance_portfolio

import yfinance as yf
import pandas as pd

app = FastAPI(
    title="FinRobot API",
    description="Backend engine for AI-driven stock analysis",
    version="2.0.0"
)

# --- CORS CONFIGURATION ---
# This allows your frontend (likely on port 5500) to communicate with this API (port 8000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # For production, replace with specific origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- CURATED TICKER MAP FOR SEARCH ---
TICKER_MAP = [
    {"symbol": "AAPL", "name": "Apple Inc"},
    {"symbol": "MSFT", "name": "Microsoft Corporation"},
    {"symbol": "GOOGL", "name": "Alphabet Inc (Google)"},
    {"symbol": "GOOG", "name": "Alphabet Inc Class C"},
    {"symbol": "AMZN", "name": "Amazon.com Inc"},
    {"symbol": "NVDA", "name": "NVIDIA Corporation"},
    {"symbol": "META", "name": "Meta Platforms Inc"},
    {"symbol": "TSLA", "name": "Tesla Inc"},
    {"symbol": "BRK.B", "name": "Berkshire Hathaway Inc"},
    {"symbol": "JPM", "name": "JPMorgan Chase & Co"},
    {"symbol": "JNJ", "name": "Johnson & Johnson"},
    {"symbol": "V", "name": "Visa Inc"},
    {"symbol": "PG", "name": "Procter & Gamble Co"},
    {"symbol": "UNH", "name": "UnitedHealth Group Inc"},
    {"symbol": "HD", "name": "Home Depot Inc"},
    {"symbol": "MA", "name": "Mastercard Inc"},
    {"symbol": "DIS", "name": "Walt Disney Co"},
    {"symbol": "BAC", "name": "Bank of America Corp"},
    {"symbol": "XOM", "name": "Exxon Mobil Corporation"},
    {"symbol": "PFE", "name": "Pfizer Inc"},
    {"symbol": "KO", "name": "Coca-Cola Co"},
    {"symbol": "PEP", "name": "PepsiCo Inc"},
    {"symbol": "CSCO", "name": "Cisco Systems Inc"},
    {"symbol": "NFLX", "name": "Netflix Inc"},
    {"symbol": "INTC", "name": "Intel Corporation"},
    {"symbol": "AMD", "name": "Advanced Micro Devices Inc"},
    {"symbol": "CRM", "name": "Salesforce Inc"},
    {"symbol": "ADBE", "name": "Adobe Inc"},
    {"symbol": "ORCL", "name": "Oracle Corporation"},
    {"symbol": "PYPL", "name": "PayPal Holdings Inc"},
    {"symbol": "QCOM", "name": "Qualcomm Inc"},
    {"symbol": "T", "name": "AT&T Inc"},
    {"symbol": "VZ", "name": "Verizon Communications Inc"},
    {"symbol": "WMT", "name": "Walmart Inc"},
    {"symbol": "COST", "name": "Costco Wholesale Corp"},
    {"symbol": "MRK", "name": "Merck & Co Inc"},
    {"symbol": "ABBV", "name": "AbbVie Inc"},
    {"symbol": "CVX", "name": "Chevron Corporation"},
    {"symbol": "LLY", "name": "Eli Lilly and Co"},
    {"symbol": "TMO", "name": "Thermo Fisher Scientific Inc"},
    {"symbol": "AVGO", "name": "Broadcom Inc"},
    {"symbol": "NKE", "name": "Nike Inc"},
    {"symbol": "MCD", "name": "McDonald's Corp"},
    {"symbol": "TXN", "name": "Texas Instruments Inc"},
    {"symbol": "UPS", "name": "United Parcel Service Inc"},
    {"symbol": "NEE", "name": "NextEra Energy Inc"},
    {"symbol": "LIN", "name": "Linde plc"},
    {"symbol": "LOW", "name": "Lowe's Companies Inc"},
    {"symbol": "BMY", "name": "Bristol-Myers Squibb Co"},
    {"symbol": "SBUX", "name": "Starbucks Corp"},
    {"symbol": "GS", "name": "Goldman Sachs Group Inc"},
    {"symbol": "BLK", "name": "BlackRock Inc"},
    {"symbol": "ISRG", "name": "Intuitive Surgical Inc"},
    {"symbol": "DE", "name": "Deere & Company"},
    {"symbol": "CAT", "name": "Caterpillar Inc"},
    {"symbol": "BA", "name": "Boeing Co"},
    {"symbol": "GE", "name": "General Electric Co"},
    {"symbol": "IBM", "name": "International Business Machines"},
    {"symbol": "UBER", "name": "Uber Technologies Inc"},
    {"symbol": "SQ", "name": "Block Inc (Square)"},
    {"symbol": "SNAP", "name": "Snap Inc"},
    {"symbol": "SPOT", "name": "Spotify Technology SA"},
    {"symbol": "ZM", "name": "Zoom Video Communications"},
    {"symbol": "SHOP", "name": "Shopify Inc"},
    {"symbol": "ROKU", "name": "Roku Inc"},
    {"symbol": "COIN", "name": "Coinbase Global Inc"},
    {"symbol": "RIVN", "name": "Rivian Automotive Inc"},
    {"symbol": "PLTR", "name": "Palantir Technologies Inc"},
    {"symbol": "SNOW", "name": "Snowflake Inc"},
    {"symbol": "CRWD", "name": "CrowdStrike Holdings Inc"},
    {"symbol": "DDOG", "name": "Datadog Inc"},
    {"symbol": "NET", "name": "Cloudflare Inc"},
    {"symbol": "AAP", "name": "Advance Auto Parts Inc"},
    {"symbol": "TCS.NS", "name": "Tata Consultancy Services"},
    {"symbol": "RELIANCE.NS", "name": "Reliance Industries Ltd"},
    {"symbol": "INFY", "name": "Infosys Ltd"},
    {"symbol": "WIT", "name": "Wipro Ltd"},
    {"symbol": "HDB", "name": "HDFC Bank Ltd"},
    {"symbol": "IBN", "name": "ICICI Bank Ltd"},
    {"symbol": "BND", "name": "Vanguard Total Bond Market ETF"},
    {"symbol": "GLD", "name": "SPDR Gold Shares ETF"},
    {"symbol": "SPY", "name": "SPDR S&P 500 ETF Trust"},
    {"symbol": "QQQ", "name": "Invesco QQQ Trust"},
    {"symbol": "VTI", "name": "Vanguard Total Stock Market ETF"},
    {"symbol": "IWM", "name": "iShares Russell 2000 ETF"},
]

# --- DATA MODELS ---
class AnalyzeRequest(BaseModel):
    company: str

class CompareRequest(BaseModel):
    company1: str
    company2: str

class PortfolioAsset(BaseModel):
    symbol: str
    weight: float

class PortfolioRequest(BaseModel):
    assets: List[PortfolioAsset]

# --- ROUTES ---

@app.get("/")
def health_check():
    return {"status": "online", "message": "FinRobot Backend is running"}

@app.post("/analyze")
def analyze(req: AnalyzeRequest):
    """
    Takes a ticker symbol, fetches live data, calculates metrics,
    and returns an AI-generated explanation.
    """
    ticker = req.company.strip().upper()
    
    try:
        # 1. Run Financial Analysis
        # This calls your yfinance logic in finrobot_service.py
        metrics = analyze_company(ticker)

        # 2. Generate AI Explanation
        try:
            explanation = explain(metrics)
        except Exception as e:
            print(f"LLM Error: {e}")
            explanation = (
                f"Financial analysis for {ticker} is complete, but the AI summary "
                "is currently unavailable. Please check the metrics dashboard."
            )

        # 3. Return consolidated JSON response
        return {
            "status": "success",
            "decision": metrics["decision"],
            "metrics": metrics,
            "explanation": explanation
        }

    except ValueError as ve:
        # Specifically handles "Ticker Not Found" or data errors
        raise HTTPException(status_code=404, detail=str(ve))
    
    except Exception as e:
        # Handles unexpected system errors
        print(f"System Error: {e}")
        raise HTTPException(
            status_code=500, 
            detail="An internal error occurred while processing the market data."
        )

# STEP 1 — SMART TICKER SEARCH

@app.get("/search")
def search_ticker(q: str = Query(..., min_length=1)):
    """
    Search for stock tickers by company name or symbol.
    Returns matching results from a curated ticker map.
    """
    query = q.strip().lower()
    results = [
        t for t in TICKER_MAP
        if query in t["symbol"].lower() or query in t["name"].lower()
    ]
    return results[:10]  # Limit to 10 results

# STEP 2 — INTERACTIVE STOCK CHARTS

@app.get("/chart/{symbol}")
def get_chart_data(symbol: str):
    """
    Fetch 1-year price history for a stock symbol.
    Returns dates, prices, and 20-day moving average.
    """
    try:
        ticker = yf.Ticker(symbol.strip().upper())
        df = ticker.history(period="1y")

        if df.empty:
            raise HTTPException(status_code=404, detail=f"No data found for '{symbol}'")

        # Calculate 20-day moving average
        df["MA20"] = df["Close"].rolling(window=20).mean()

        dates = df.index.strftime("%Y-%m-%d").tolist()
        prices = [round(float(p), 2) for p in df["Close"].tolist()]
        ma20 = [round(float(m), 2) if pd.notna(m) else None for m in df["MA20"].tolist()]

        return {
            "symbol": symbol.strip().upper(),
            "dates": dates,
            "prices": prices,
            "ma20": ma20,
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"Chart Error: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch chart data.")

# STEP 3 — COMPANY COMPARISON

@app.post("/compare")
def compare_companies(req: CompareRequest):
    """
    Compare two companies side-by-side using the FinRobot analysis engine.
    Determines a winner based on return and volatility.
    """
    t1 = req.company1.strip().upper()
    t2 = req.company2.strip().upper()

    try:
        metrics1 = analyze_company(t1)
        metrics2 = analyze_company(t2)
    except ValueError as ve:
        raise HTTPException(status_code=404, detail=str(ve))
    except Exception as e:
        print(f"Compare Error: {e}")
        raise HTTPException(status_code=500, detail="Failed to compare companies.")

    # Winner logic: higher return is better, lower volatility is better
    # Score = total_return - volatility (simplified composite)
    score1 = metrics1["total_return"] - metrics1["volatility"]
    score2 = metrics2["total_return"] - metrics2["volatility"]

    if score1 > score2:
        winner = t1
    elif score2 > score1:
        winner = t2
    else:
        winner = "TIE"

    return {
        "company1": metrics1,
        "company2": metrics2,
        "winner": winner,
    }

# NEWS SENTIMENT

@app.get("/sentiment/{symbol}")
def sentiment(symbol: str):
    """
    Get news sentiment analysis for a stock symbol.
    """
    try:
        result = get_news_sentiment(symbol.strip().upper())
        return result
    except Exception as e:
        print(f"Sentiment Error: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch sentiment data.")

# STEP 5 — PORTFOLIO ANALYSIS

@app.post("/portfolio")
def portfolio_analysis(req: PortfolioRequest):
    """
    Analyze a portfolio of assets with specified weights.
    """
    assets = [{"symbol": a.symbol, "weight": a.weight} for a in req.assets]

    # Validate weights sum
    total_weight = sum(a["weight"] for a in assets)
    if abs(total_weight - 1.0) > 0.01:
        raise HTTPException(
            status_code=400,
            detail=f"Weights must sum to 1.0 (currently {total_weight:.2f})"
        )

    try:
        result = analyze_portfolio(assets)
        return {"status": "success", **result}
    except ValueError as ve:
        raise HTTPException(status_code=404, detail=str(ve))
    except Exception as e:
        print(f"Portfolio Error: {e}")
        raise HTTPException(status_code=500, detail="Failed to analyze portfolio.")

# PORTFOLIO REBALANCING
@app.post("/portfolio/rebalance")
def portfolio_rebalancing(req: PortfolioRequest):
    """
    Get rebalancing suggestions for a portfolio.
    """
    assets = [{"symbol": a.symbol, "weight": a.weight} for a in req.assets]

    try:
        result = rebalance_portfolio(assets)
        return {"status": "success", **result}
    except ValueError as ve:
        raise HTTPException(status_code=404, detail=str(ve))
    except Exception as e:
        print(f"Rebalance Error: {e}")
        raise HTTPException(status_code=500, detail="Failed to generate rebalancing suggestions.")

# SERVER START 
if __name__ == "__main__":
   
    uvicorn.run("app:app", host="127.0.0.1", port=8000, reload=True)