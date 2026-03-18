"""
FinRobot Portfolio Analysis & Rebalancing Service
Uses yfinance, pandas, numpy for portfolio calculations.
"""

import numpy as np
import pandas as pd
import yfinance as yf


def analyze_portfolio(assets: list[dict]) -> dict:

    symbols = [a["symbol"].strip().upper() for a in assets]
    weights = np.array([a["weight"] for a in assets])

    # Normalize weights to sum to 1
    weights = weights / weights.sum()

    # Fetch 1 year of historical data
    data = yf.download(symbols, period="1y", auto_adjust=True, progress=False)

    if data.empty:
        raise ValueError("Could not fetch data for the provided symbols.")

    # Extract close prices
    if len(symbols) == 1:
        close = data[["Close"]].copy()
        close.columns = symbols
    else:
        close = data["Close"][symbols].copy()

    # Drop rows with NaN
    close = close.dropna()

    if len(close) < 20:
        raise ValueError("Insufficient data for portfolio analysis. Check symbols.")

    # Daily returns
    returns = close.pct_change().dropna()

    # Annualized metrics (252 trading days)
    mean_returns = returns.mean() * 252
    cov_matrix = returns.cov() * 252

    # Portfolio return
    portfolio_return = float(np.dot(weights, mean_returns))

    # Portfolio volatility
    portfolio_volatility = float(
        np.sqrt(np.dot(weights.T, np.dot(cov_matrix.values, weights)))
    )

    # Sharpe ratio (assuming risk-free rate of 4%)
    risk_free_rate = 0.04
    sharpe_ratio = (portfolio_return - risk_free_rate) / portfolio_volatility if portfolio_volatility > 0 else 0

    # Diversification score: 1 - average correlation
    corr_matrix = returns.corr()
    if len(symbols) > 1:
        # Get upper triangle of correlation matrix (excluding diagonal)
        upper_tri = corr_matrix.values[np.triu_indices_from(corr_matrix.values, k=1)]
        avg_correlation = float(np.mean(upper_tri))
        diversification_score = max(0, 1 - avg_correlation)
    else:
        avg_correlation = 1.0
        diversification_score = 0.0

    # Per-asset metrics
    asset_details = []
    for i, sym in enumerate(symbols):
        asset_details.append({
            "symbol": sym,
            "weight": round(float(weights[i]), 4),
            "annual_return": round(float(mean_returns.iloc[i] if hasattr(mean_returns, 'iloc') else mean_returns[i]), 4),
            "annual_volatility": round(float(np.sqrt(cov_matrix.iloc[i, i] if hasattr(cov_matrix, 'iloc') else cov_matrix[i][i])), 4),
        })

    return {
        "portfolio_return": round(portfolio_return, 4),
        "portfolio_volatility": round(portfolio_volatility, 4),
        "sharpe_ratio": round(sharpe_ratio, 4),
        "diversification_score": round(diversification_score, 4),
        "avg_correlation": round(avg_correlation, 4),
        "asset_details": asset_details,
    }


def rebalance_portfolio(assets: list[dict]) -> dict:
    """
    Suggest improved portfolio allocation based on risk-return optimization.

    Uses an equal-risk-contribution heuristic and Sharpe-adjusted weights.

    Args:
        assets: [{"symbol": "AAPL", "weight": 0.4}, ...]

    Returns:
        Rebalancing suggestions with current vs suggested weights.
    """
    symbols = [a["symbol"].strip().upper() for a in assets]
    current_weights = np.array([a["weight"] for a in assets])
    current_weights = current_weights / current_weights.sum()

    # Fetch data
    data = yf.download(symbols, period="1y", auto_adjust=True, progress=False)

    if data.empty:
        raise ValueError("Could not fetch data for rebalancing.")

    if len(symbols) == 1:
        close = data[["Close"]].copy()
        close.columns = symbols
    else:
        close = data["Close"][symbols].copy()

    close = close.dropna()
    returns = close.pct_change().dropna()

    # Calculate per-asset Sharpe ratios
    mean_returns = returns.mean() * 252
    volatilities = returns.std() * np.sqrt(252)

    risk_free_rate = 0.04
    sharpe_ratios = (mean_returns - risk_free_rate) / volatilities

    # Inverse volatility weights (risk-parity-ish)
    inv_vol = 1.0 / volatilities
    inv_vol_weights = inv_vol / inv_vol.sum()

    # Sharpe-adjusted weights
    # Shift Sharpe ratios so they are all positive for weighting
    shifted_sharpe = sharpe_ratios - sharpe_ratios.min() + 0.1
    sharpe_weights = shifted_sharpe / shifted_sharpe.sum()

    # Blend: 50% inverse-vol, 50% sharpe-adjusted
    suggested_weights = 0.5 * inv_vol_weights + 0.5 * sharpe_weights
    suggested_weights = suggested_weights / suggested_weights.sum()

    # Generate suggestions
    suggestions = []
    for i, sym in enumerate(symbols):
        curr = float(current_weights[i])
        sugg = float(suggested_weights.iloc[i] if hasattr(suggested_weights, 'iloc') else suggested_weights[i])
        diff = sugg - curr

        if abs(diff) < 0.02:
            action = f"Keep {sym} at {curr*100:.0f}%"
        elif diff > 0:
            action = f"Increase {sym} from {curr*100:.0f}% to {sugg*100:.0f}%"
        else:
            action = f"Reduce {sym} from {curr*100:.0f}% to {sugg*100:.0f}%"

        suggestions.append({
            "symbol": sym,
            "current_weight": round(curr, 4),
            "suggested_weight": round(sugg, 4),
            "action": action,
        })

    # Add defensive asset suggestion if portfolio is highly correlated
    corr_matrix = returns.corr()
    if len(symbols) > 1:
        upper_tri = corr_matrix.values[np.triu_indices_from(corr_matrix.values, k=1)]
        avg_corr = float(np.mean(upper_tri))
    else:
        avg_corr = 1.0

    overall_advice = []
    if avg_corr > 0.7:
        overall_advice.append("Consider adding a defensive asset (e.g., bonds ETF like BND or gold ETF like GLD) to reduce portfolio correlation.")
    if any(float(volatilities.iloc[i] if hasattr(volatilities, 'iloc') else volatilities[i]) > 0.4 for i in range(len(symbols))):
        overall_advice.append("Some assets have high volatility. Consider reducing exposure to high-risk positions.")

    return {
        "suggestions": suggestions,
        "overall_advice": overall_advice,
    }
