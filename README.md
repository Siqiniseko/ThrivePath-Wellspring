# ThrivePath Wellspring

A machine-learning-assisted student stress screening tool built into university registration.
It is the prototype for the research project *Machine-Learning-Based Student Stress Screening*.

The care cycle it implements:

**Registration → well-being screening (optional) → ML stress assessment → feedback → counselling booking → attendance → follow-up → re-screening and feedback**

The screening is **not a diagnosis**, it **never blocks registration**, and counsellors make all care decisions.

---

## Quick start

Requirements: Node.js 20+ (22 recommended). Python 3.10+ is only needed to retrain the model.

```bash
npm install
npm run dev          # http://localhost:3000  (API + Vite dev server)
```

Production:

```bash
npm run build
npm start            # serves dist/ and the API on $PORT
```

Tests (an end-to-end run of the whole care cycle, access control and the clinical-safety checks):

```bash
npm test
npm run lint         # TypeScript type-check
```

### Demo accounts

Demo mode is on by default (`DEMO_MODE=true`). All accounts use the password **`Demo@1234`**. The sign-in window also has one-click demo buttons.

| Role | Sign in with |
|---|---|
| Student | `lethabo@campus.ac.za` or student number `ZA-2026-8512` |
| Student | `ayanda@campus.ac.za` (`ZA-2026-7731`), `kagiso@campus.ac.za` (`ZA-2026-6640`) |
| Counsellor | `dr.khumalo@campus.ac.za`, `sipho.dlamini@campus.ac.za` |
| Admin | `admin@campus.ac.za` |

`dr.zola@campus.ac.za` is a counsellor application waiting for admin approval. The **Demo Controller** button (bottom right) resets the demo data.

### Configuration (`.env`, see `.env.example`)

| Variable | Purpose |
|---|---|
| `PORT` | Server port (default 3000) |
| `DEMO_MODE` | `false` disables demo accounts, role switching and the demo reset |
| `DB_PATH` | JSON data file (default `data/runtime_db.json`, created from the seed `data/thrivepath_db.json`) |
| `GEMINI_API_KEY` | Optional AI-written summary of a result. No name, student number or free text is sent, and output containing diagnostic terms is discarded. |
| `FIREBASE_PROJECT_ID`, `GOOGLE_SIGN_IN` | Optional Google sign-in. ID tokens are verified on the server. |
| `CORS_ORIGINS` | Only needed when the frontend is hosted separately (e.g. Netlify + `VITE_API_URL`) |

---

## How it works

```
src/                React 19 + Tailwind frontend
  App.tsx           session, role-based views, modals
  lib/api.ts        typed API client (bearer-token auth)
  lib/stressModel.ts  model inference (shared by server and tests)
server/
  app.ts            Express API: auth, RBAC, screenings, appointments, analytics
  store.ts          JSON persistence, password hashing, screening records
  safety.ts         clinical-safety checks (real checks, run by the API and npm test)
server.ts           entry point (Vite middleware in dev, static dist/ in production)
ml/train_model.py   trains and evaluates the model, exports ml/models/stress_classifier.json
scripts/            dataset analytics and the end-to-end test
```

### Roles and privacy

- **Students** see only their own screenings and appointments.
- **Counsellors** see only the students who booked with them. They record attendance and session notes, request re-screening and book follow-ups.
- **Admins** see aggregated analytics only. They never see individual results.
  - Faculty groups, weekly averages and re-screening outcomes are hidden when fewer than 3 students are involved.
  - Admins also approve counsellor accounts.
- Passwords are hashed with scrypt. Sessions expire after 12 hours. Login is rate-limited.
- Free-text answers that mention self-harm set a safety flag. Crisis contacts are then shown first: SADAG 0800 567 567, emergency services 10111.

### The model

Trained on the *University Student Stress Dataset* (Paul et al., 2025, Mendeley Data, doi:10.17632/rc5htd5dfr.1).

- **Data:** 3,000 records with 11 input features. `Stress_Score` is excluded because the label is derived from it, so including it would leak the answer.
- **Model selection:** five algorithms were compared with stratified 5-fold cross-validation on the 80% training split.

| Model (5-fold CV) | Macro F1 |
|---|---|
| **Logistic regression (multinomial)** | **0.885** |
| SVM (RBF) | 0.835 |
| Gradient boosting | 0.717 |
| Random forest | 0.641 |
| Decision tree | 0.594 |

Held-out test set (600 records):

- Accuracy: **90.8%**
- Macro F1: **86.4%**

| Class | Precision | Recall | F1 |
|---|---|---|---|
| Low | 0.942 | 0.948 | 0.945 |
| Medium | 0.892 | 0.873 | 0.883 |
| High | 0.738 | 0.795 | 0.765 |

Confusion matrix (rows = actual, columns = predicted, order Low / Medium / High):
`[[307, 17, 0], [19, 207, 11], [0, 8, 31]]`.
No High-stress student was classified as Low.

The exported coefficients run in TypeScript on the server. Reference cases confirm the server matches scikit-learn to within 1e-6.

To retrain, or to regenerate the dataset charts:

```bash
pip install -r ml/requirements.txt
npm run train
npm run analytics
```

### Limitations

- The training data comes from Bangladeshi undergraduates. It is not representative of South African students, so the model needs validation or retraining on properly collected local data before real use.
- The labels are survey-derived stress categories, not clinical assessments. The model makes false positives and false negatives (High recall is about 80%). This is why every result links to counselling and crisis support.
- The JSON file store suits a prototype or pilot. A production deployment would need a managed database, institutional single sign-on and a POPIA impact assessment.
- Changes seen in re-screening describe association over time. They do not show that counselling caused the change.
