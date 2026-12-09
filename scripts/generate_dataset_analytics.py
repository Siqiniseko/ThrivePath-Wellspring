"""
Exploratory data analysis of the University Student Stress Dataset
(research paper section 3.6). Writes data/dataset_analytics.json, which the
"Dataset & model" page displays.

Only columns that exist in data/university_student_stress_dataset.csv are used.
(The published dataset describes 18 attributes; this copy contains 14 columns
and has no age, gender, university-type or income columns, so none are shown.)

Usage:  python scripts/generate_dataset_analytics.py
"""

import json
import os

import pandas as pd

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SRC = os.path.join(ROOT, "data", "university_student_stress_dataset.csv")
OUT = os.path.join(ROOT, "data", "dataset_analytics.json")

LEVELS = ["Low", "Moderate", "High"]
DISPLAY = {"Low": "Low", "Moderate": "Medium", "High": "High"}
COLORS = {"Low": "#16A34A", "Moderate": "#F59E0B", "High": "#DC2626"}

FEATURES = {
    "Study_Hours_Per_Day": "Study hours / day",
    "Class_Attendance_Percent": "Class attendance %",
    "Exam_Frequency": "Exam frequency (1-9)",
    "Assignment_Load": "Assignment load (1-9)",
    "Sleep_Hours_Per_Night": "Sleep hours / night",
    "Physical_Exercise": "Physical exercise (yes)",
    "Screen_Time_Hours_Per_Day": "Screen time / day",
    "Social_Media_Hours_Per_Day": "Social media / day",
    "Family_Support": "Family support (1-9)",
    "Peer_Pressure": "Peer pressure (1-9)",
    "Anxiety_Level": "Anxiety level (1-9)",
}


def binned(df: pd.DataFrame, col: str, bins, labels):
    cut = pd.cut(df[col], bins=bins, labels=labels, include_lowest=True)
    rows = []
    for label in labels:
        sub = df[cut == label]
        if len(sub) == 0:
            continue
        rows.append(
            {
                "range": label,
                "count": int(len(sub)),
                "avgStressScore": round(float(sub["Stress_Score"].mean()), 1),
                "highStressPercent": round(float((sub["Stress_Level"] == "High").mean() * 100), 1),
                "lowStressPercent": round(float((sub["Stress_Level"] == "Low").mean() * 100), 1),
            }
        )
    return rows


def main():
    df = pd.read_csv(SRC)
    df["Physical_Exercise"] = (df["Physical_Exercise"] == "Yes").astype(int)
    n = len(df)

    class_distribution = [
        {
            "level": lvl,
            "name": f"{DISPLAY[lvl]} stress",
            "count": int((df["Stress_Level"] == lvl).sum()),
            "percentage": round(float((df["Stress_Level"] == lvl).mean() * 100), 1),
            "color": COLORS[lvl],
        }
        for lvl in LEVELS
    ]

    corr = df[list(FEATURES) + ["Stress_Score"]].corr()["Stress_Score"].drop("Stress_Score")
    correlations = sorted(
        [
            {
                "feature": FEATURES[c],
                "column": c,
                "coefficient": round(float(v), 3),
                "type": "risk" if v > 0 else "protective",
            }
            for c, v in corr.items()
        ],
        key=lambda r: -abs(r["coefficient"]),
    )

    means_by_level = []
    for c, label in FEATURES.items():
        row = {"feature": label, "column": c}
        for lvl in LEVELS:
            row[DISPLAY[lvl]] = round(float(df.loc[df["Stress_Level"] == lvl, c].mean()), 2)
        means_by_level.append(row)

    exercise = []
    for v, label in [(1, "Exercises"), (0, "No exercise")]:
        sub = df[df["Physical_Exercise"] == v]
        exercise.append(
            {
                "range": label,
                "count": int(len(sub)),
                "avgStressScore": round(float(sub["Stress_Score"].mean()), 1),
                "highStressPercent": round(float((sub["Stress_Level"] == "High").mean() * 100), 1),
                "lowStressPercent": round(float((sub["Stress_Level"] == "Low").mean() * 100), 1),
            }
        )

    raw = pd.read_csv(SRC)
    sample = raw.head(60).to_dict(orient="records")

    out = {
        "source": "University Student Stress Dataset (Paul et al., 2025, Mendeley Data, doi:10.17632/rc5htd5dfr.1)",
        "note": "Computed directly from data/university_student_stress_dataset.csv by scripts/generate_dataset_analytics.py.",
        "totalRecords": int(n),
        "columns": list(raw.columns),
        "missingValues": int(raw.isna().sum().sum()),
        "duplicateRows": int(raw.drop(columns=["Student_ID"]).duplicated().sum()),
        "stressScoreRanges": {
            DISPLAY[lvl]: {
                "min": float(df.loc[df["Stress_Level"] == lvl, "Stress_Score"].min()),
                "max": float(df.loc[df["Stress_Level"] == lvl, "Stress_Score"].max()),
            }
            for lvl in LEVELS
        },
        "classDistribution": class_distribution,
        "correlations": correlations,
        "meansByLevel": means_by_level,
        "screenTimeVsStress": binned(df, "Screen_Time_Hours_Per_Day", [0, 4, 6, 8, 10, 24], ["<4h", "4-6h", "6-8h", "8-10h", "10h+"]),
        "sleepHoursVsStress": binned(df, "Sleep_Hours_Per_Night", [0, 5, 6, 7, 8, 24], ["<5h", "5-6h", "6-7h", "7-8h", "8h+"]),
        "familySupportVsStress": binned(df, "Family_Support", [0, 2, 4, 6, 8, 9], ["1-2", "3-4", "5-6", "7-8", "9"]),
        "anxietyVsStress": binned(df, "Anxiety_Level", [0, 2, 4, 6, 8, 9], ["1-2", "3-4", "5-6", "7-8", "9"]),
        "exerciseVsStress": exercise,
        "sampleRecords": sample,
    }
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=1)
    print(f"Wrote {os.path.relpath(OUT, ROOT)} from {n} records")


if __name__ == "__main__":
    main()
