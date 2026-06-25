"""Automatic difficulty classification from GPX-derived metrics.

Scale (see briefing section 7):

    Level        | D+ (elevation gain) | Average slope
    -------------|---------------------|---------------
    easy         | < 200 m             | < 5%
    moderate     | 200 - 600 m         | 5 - 12%
    hard         | 600 - 1200 m        | 12 - 20%
    very_hard    | > 1200 m            | > 20%

The final difficulty is the *more demanding* of the two criteria (elevation
gain and average slope), so a short but very steep route is not labelled easy.
"""
from __future__ import annotations

EASY = "easy"
MODERATE = "moderate"
HARD = "hard"
VERY_HARD = "very_hard"

# Ordered from least to most demanding so we can take the max.
_ORDER = [EASY, MODERATE, HARD, VERY_HARD]

DIFFICULTY_CHOICES = [
    (EASY, "Easy"),
    (MODERATE, "Moderate"),
    (HARD, "Hard"),
    (VERY_HARD, "Very hard"),
]


def _level_from_elevation(elevation_gain_m: float) -> str:
    if elevation_gain_m < 200:
        return EASY
    if elevation_gain_m < 600:
        return MODERATE
    if elevation_gain_m < 1200:
        return HARD
    return VERY_HARD


def _level_from_slope(avg_slope_pct: float) -> str:
    if avg_slope_pct < 5:
        return EASY
    if avg_slope_pct < 12:
        return MODERATE
    if avg_slope_pct < 20:
        return HARD
    return VERY_HARD


def average_slope_pct(elevation_gain_m: float, distance_km: float) -> float:
    """Average slope as a percentage: D+ over horizontal distance."""
    if distance_km <= 0:
        return 0.0
    return (elevation_gain_m / (distance_km * 1000.0)) * 100.0


def calculate_difficulty(elevation_gain_m: float, distance_km: float) -> str:
    """Return one of the difficulty constants for the given metrics."""
    slope = average_slope_pct(elevation_gain_m, distance_km)
    by_elevation = _level_from_elevation(elevation_gain_m)
    by_slope = _level_from_slope(slope)
    return max(by_elevation, by_slope, key=_ORDER.index)
