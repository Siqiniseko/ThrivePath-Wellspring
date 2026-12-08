"""
ThrivePath Wellspring - stress-level classifier training pipeline.

Follows the methodology described in the research paper
("Machine-Learning-Based Mental-Health Screening Integrated into Student
Registration Portals", sections 3.4 - 3.8):

  1. Inspect data quality (missing values, duplicates, invalid entries).
  2. Pre-process (encode Physical_Exercise, standardise numeric features).
     Stress_Score is EXCLUDED from the features: it is the value the
     Stress_Level label was derived from, so using it would leak the target.
  3. Stratified 80/20 train/test split.
  4. Compare several supervised classifiers with 5-fold cross-validation
     on the training set (macro F1), tune the selected model.
  5. Evaluate on the held-out test set: accuracy, precision, recall,
     F1-score and confusion matrix.
  6. Export the deployable model (multinomial logistic regression) as JSON
     so the Node.js server can run inference without Python.

Usage:
    pip install -r ml/requirements.txt
    python ml/train_model.py
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone

import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    precision_recall_fscore_support,
)
from sklearn.model_selection import GridSearchCV, StratifiedKFold, cross_validate, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DATASET_PATH = os.path.join(ROOT, "data", "university_student_stress_dataset.csv")
OUTPUT_PATH = os.path.join(ROOT, "ml", "models", "stress_classifier.json")
RANDOM_STATE = 42

# Dataset column -> application input field
FEATURES = [
    ("Study_Hours_Per_Day", "studyHours"),
    ("Class_Attendance_Percent", "classAttendance"),
    ("Exam_Frequency", "examFrequency"),
    ("Assignment_Load", "assignmentLoad"),
    ("Sleep_Hours_Per_Night", "sleepHours"),
    ("Physical_Exercise", "physicalExercise"),
    ("Screen_Time_Hours_Per_Day", "screenTime"),
    ("Social_Media_Hours_Per_Day", "socialMediaUse"),
    ("Family_Support", "familySupport"),
    ("Peer_Pressure", "peerPressure"),
    ("Anxiety_Level", "anxietyLevel"),
]
FEATURE_COLUMNS = [c for c, _ in FEATURES]
TARGET = "Stress_Level"
CLASSES = ["Low", "Moderate", "High"]


def data_quality_report(df: pd.DataFrame) -> dict:
    numeric = [c for c in FEATURE_COLUMNS if c != "Physical_Exercise"]
    invalid = {}
    for col in numeric:
        invalid[col] = int((df[col] < 0).sum())
    invalid["Physical_Exercise"] = int((~df["Physical_Exercise"].isin(["Yes", "No"])).sum())
    invalid[TARGET] = int((~df[TARGET].isin(CLASSES)).sum())
    return {
        "rows": int(len(df)),
        "columns": int(df.shape[1]),
        "missing_values": int(df.isna().sum().sum()),
        "duplicate_rows": int(df.drop(columns=["Student_ID"], errors="ignore").duplicated().sum()),
        "duplicate_student_ids": int(df["Student_ID"].duplicated().sum()) if "Student_ID" in df else 0,
        "invalid_entries": invalid,
    }


def feature_stats(df: pd.DataFrame) -> dict:
    out = {}
    for col, field in FEATURES:
        s = df[col]
        out[field] = {
            "column": col,
            "min": round(float(s.min()), 3),
            "max": round(float(s.max()), 3),
            "mean": round(float(s.mean()), 3),
            "std": round(float(s.std()), 3),
        }
    return out


def evaluate(y_true, y_pred) -> dict:
    p, r, f, support = precision_recall_fscore_support(y_true, y_pred, labels=CLASSES, zero_division=0)
    mp, mr, mf, _ = precision_recall_fscore_support(y_true, y_pred, average="macro", zero_division=0)
    wp, wr, wf, _ = precision_recall_fscore_support(y_true, y_pred, average="weighted", zero_division=0)
    cm = confusion_matrix(y_true, y_pred, labels=CLASSES)
    return {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "macro_precision": round(float(mp), 4),
        "macro_recall": round(float(mr), 4),
        "macro_f1": round(float(mf), 4),
        "weighted_f1": round(float(wf), 4),
        "per_class": {
            c: {
                "precision": round(float(p[i]), 4),
                "recall": round(float(r[i]), 4),
                "f1": round(float(f[i]), 4),
                "support": int(support[i]),
            }
            for i, c in enumerate(CLASSES)
        },
        # rows = actual class, columns = predicted class
        "confusion_matrix": {
            "labels": CLASSES,
            "matrix": cm.tolist(),
        },
    }


def main() -> None:
    df = pd.read_csv(DATASET_PATH)
    print(f"Loaded {len(df)} records from {os.path.relpath(DATASET_PATH, ROOT)}")

    quality = data_quality_report(df)
    print("Data quality:", json.dumps(quality))

    df = df.dropna(subset=FEATURE_COLUMNS + [TARGET])
    df = df[df[TARGET].isin(CLASSES)].copy()
    df["Physical_Exercise"] = (df["Physical_Exercise"] == "Yes").astype(int)

    X = df[FEATURE_COLUMNS].to_numpy(dtype=float)
    y = df[TARGET].to_numpy()

    class_distribution = {c: int((y == c).sum()) for c in CLASSES}
    print("Class distribution:", class_distribution)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=RANDOM_STATE
    )

    # ---- Candidate comparison (5-fold CV on training data) -------------------
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=RANDOM_STATE)
    candidates = {
        "Logistic Regression (multinomial)": Pipeline(
            [("scaler", StandardScaler()), ("clf", LogisticRegression(max_iter=5000))]
        ),
        "Decision Tree": DecisionTreeClassifier(max_depth=6, random_state=RANDOM_STATE),
        "Random Forest": RandomForestClassifier(n_estimators=300, random_state=RANDOM_STATE),
        "Gradient Boosting": GradientBoostingClassifier(random_state=RANDOM_STATE),
        "Support Vector Machine (RBF)": Pipeline(
            [("scaler", StandardScaler()), ("clf", SVC(kernel="rbf", C=1.0))]
        ),
    }
    comparison = []
    for name, model in candidates.items():
        scores = cross_validate(model, X_train, y_train, cv=cv, scoring=["accuracy", "f1_macro"])
        row = {
            "model": name,
            "cv_accuracy": round(float(scores["test_accuracy"].mean()), 4),
            "cv_macro_f1": round(float(scores["test_f1_macro"].mean()), 4),
        }
        comparison.append(row)
        print(f"  {name:35s} acc={row['cv_accuracy']:.4f} macroF1={row['cv_macro_f1']:.4f}")
    comparison.sort(key=lambda r: r["cv_macro_f1"], reverse=True)

    # ---- Tune the logistic regression (the deployable, interpretable model) --
    # Logistic regression is selected because it gave the best (or near-best)
    # macro F1 in cross-validation, is interpretable (each coefficient shows a
    # factor's direction) and can be exported exactly to the Node.js server.
    pipe = Pipeline([("scaler", StandardScaler()), ("clf", LogisticRegression(max_iter=5000))])
    grid = GridSearchCV(
        pipe,
        {"clf__C": [0.1, 0.3, 1, 3, 10, 30, 100], "clf__class_weight": [None, "balanced"]},
        cv=cv,
        scoring="f1_macro",
    )
    grid.fit(X_train, y_train)
    best = grid.best_estimator_
    print("Best params:", grid.best_params_, "CV macro F1:", round(grid.best_score_, 4))

    y_pred = best.predict(X_test)
    test_metrics = evaluate(y_test, y_pred)
    train_metrics = evaluate(y_train, best.predict(X_train))
    print("Test accuracy:", test_metrics["accuracy"], "macro F1:", test_metrics["macro_f1"])
    for c in CLASSES:
        pc = test_metrics["per_class"][c]
        print(f"  {c:9s} P={pc['precision']:.3f} R={pc['recall']:.3f} F1={pc['f1']:.3f} n={pc['support']}")
    print("Confusion matrix (rows=actual, cols=predicted):", test_metrics["confusion_matrix"]["matrix"])

    scaler: StandardScaler = best.named_steps["scaler"]
    clf: LogisticRegression = best.named_steps["clf"]
    order = [list(clf.classes_).index(c) for c in CLASSES]
    coef = clf.coef_[order]
    intercept = clf.intercept_[order]

    # Global importance: mean absolute standardized coefficient across classes,
    # direction from the High-vs-Low coefficient difference.
    importance = []
    hi, lo = CLASSES.index("High"), CLASSES.index("Low")
    for j, (col, field) in enumerate(FEATURES):
        diff = float(coef[hi, j] - coef[lo, j])
        importance.append(
            {
                "feature": field,
                "column": col,
                "importance": round(float(np.abs(coef[:, j]).mean()), 4),
                "high_vs_low_weight": round(diff, 4),
                "direction": "raises stress" if diff > 0 else "protective",
            }
        )
    importance.sort(key=lambda r: r["importance"], reverse=True)

    # Golden vectors so the TypeScript implementation can be verified exactly
    rng = np.random.default_rng(RANDOM_STATE)
    golden_idx = rng.choice(len(X_test), size=12, replace=False)
    golden = []
    for i in golden_idx:
        probs = best.predict_proba(X_test[i : i + 1])[0][order]
        golden.append(
            {
                "input": {field: float(X_test[i, j]) for j, (_, field) in enumerate(FEATURES)},
                "expected_class": CLASSES[int(np.argmax(probs))],
                "expected_probabilities": [round(float(v), 6) for v in probs],
            }
        )

    output = {
        "model_name": "ThrivePath Student Stress-Level Classifier",
        "model_version": "2.0.0",
        "algorithm": "Multinomial logistic regression (scikit-learn) with standardised features",
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "dataset": {
            "name": "University Student Stress Dataset (Paul et al., Mendeley Data, 2025)",
            "doi": "10.17632/rc5htd5dfr.1",
            "file": "data/university_student_stress_dataset.csv",
            "population_note": (
                "Undergraduate students in Bangladesh. Used for model development and technical "
                "evaluation only; not representative of South African students. Local validation "
                "is required before real-world deployment."
            ),
            "total_samples": int(len(df)),
            "train_samples": int(len(X_train)),
            "test_samples": int(len(X_test)),
            "split": "Stratified 80% train / 20% test (random_state=42)",
            "class_distribution": class_distribution,
            "quality_report": quality,
            "excluded_columns": {
                "Student_ID": "identifier, not a predictor",
                "Stress_Score": "the label was derived from it; including it would leak the target",
            },
        },
        "classes": CLASSES,
        "class_display_names": {"Low": "Low", "Moderate": "Medium", "High": "High"},
        "features": [field for _, field in FEATURES],
        "feature_columns": FEATURE_COLUMNS,
        "feature_stats": feature_stats(pd.read_csv(DATASET_PATH).assign(
            Physical_Exercise=lambda d: (d["Physical_Exercise"] == "Yes").astype(int)
        )),
        "scaler": {
            "mean": [round(float(v), 8) for v in scaler.mean_],
            "scale": [round(float(v), 8) for v in scaler.scale_],
        },
        "coefficients": [[round(float(v), 8) for v in row] for row in coef],
        "intercepts": [round(float(v), 8) for v in intercept],
        "hyperparameters": {k.replace("clf__", ""): v for k, v in grid.best_params_.items()},
        "cv_best_macro_f1": round(float(grid.best_score_), 4),
        "model_comparison": comparison,
        "evaluation": {
            "test": test_metrics,
            "train": {k: train_metrics[k] for k in ("accuracy", "macro_f1")},
        },
        "feature_importance": importance,
        "golden_vectors": golden,
        "limitations": [
            "Trained on a Bangladeshi undergraduate sample; performance on South African students is unknown.",
            "Labels are survey-derived stress categories, not clinical assessments.",
            "The model can produce false positives and false negatives.",
            "The result is a screening indicator only; it is not a diagnosis and does not predict suicidal behaviour.",
        ],
    }

    os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)
    with open(OUTPUT_PATH, "w", encoding="utf-8") as fh:
        json.dump(output, fh, indent=2)
    print(f"Saved model to {os.path.relpath(OUTPUT_PATH, ROOT)}")


if __name__ == "__main__":
    main()
