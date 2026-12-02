/**
 * Self-contained numerical linear algebra & evaluation utilities for time-series ML baselines.
 * Zero external runtime dependencies; deterministic & unit-tested.
 */

export interface StandardizedFeatureMatrix {
  means: number[];
  stds: number[];
  X: number[][];
}

export function standardizeFeatures(rawX: number[][], fitStats?: { means: number[]; stds: number[] }): StandardizedFeatureMatrix {
  const n = rawX.length;
  const p = rawX[0]?.length ?? 0;
  if (n === 0 || p === 0) return { means: [], stds: [], X: [] };

  const means = fitStats ? fitStats.means : new Array(p).fill(0);
  const stds = fitStats ? fitStats.stds : new Array(p).fill(1);

  if (!fitStats) {
    for (let j = 0; j < p; j++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += rawX[i][j];
      means[j] = s / n;

      let v = 0;
      for (let i = 0; i < n; i++) {
        const d = rawX[i][j] - means[j];
        v += d * d;
      }
      const sd = Math.sqrt(v / Math.max(1, n));
      stds[j] = sd > 1e-8 ? sd : 1;
    }
  }

  const X = rawX.map((row) => row.map((val, j) => (val - means[j]) / stds[j]));
  return { means, stds, X };
}

/**
 * Solves A * x = b via Gaussian elimination with partial pivoting.
 */
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > maxVal) {
        maxVal = Math.abs(M[r][col]);
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const diag = Math.abs(M[col][col]) > 1e-10 ? M[col][col] : 1e-10;
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / diag;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    const diag = Math.abs(M[i][i]) > 1e-10 ? M[i][i] : 1e-10;
    x[i] = sum / diag;
  }
  return x;
}

export interface RidgeModelArtifact {
  bias: number;
  weights: number[];
  means: number[];
  stds: number[];
  lambda: number;
}

/**
 * Closed-form L2-regularized linear regression: w = (X^T X + lambda I)^-1 X^T y.
 * Feature 0..k are standardized; intercept is unregularized.
 */
export function fitRidgeRegression(rawX: number[][], y: number[], lambda = 5.0): RidgeModelArtifact {
  const { means, stds, X } = standardizeFeatures(rawX);
  const n = X.length;
  const p = X[0]?.length ?? 0;
  const dim = p + 1; // index 0 = intercept

  const XtX: number[][] = Array.from({ length: dim }, () => new Array(dim).fill(0));
  const Xty: number[] = new Array(dim).fill(0);

  for (let i = 0; i < n; i++) {
    const row = [1, ...X[i]];
    const yi = y[i];
    for (let j = 0; j < dim; j++) {
      Xty[j] += row[j] * yi;
      for (let k = j; k < dim; k++) {
        XtX[j][k] += row[j] * row[k];
      }
    }
  }

  for (let j = 0; j < dim; j++) {
    for (let k = 0; k < j; k++) {
      XtX[j][k] = XtX[k][j];
    }
    if (j > 0) XtX[j][j] += lambda;
  }

  const coef = solveLinearSystem(XtX, Xty);
  return {
    bias: coef[0] ?? 0,
    weights: coef.slice(1),
    means,
    stds,
    lambda,
  };
}

export function predictRidge(model: RidgeModelArtifact, rawX: number[]): number {
  let out = model.bias;
  for (let j = 0; j < model.weights.length; j++) {
    const stdVal = ((rawX[j] ?? 0) - (model.means[j] ?? 0)) / (model.stds[j] || 1);
    out += model.weights[j] * stdVal;
  }
  return out;
}

export interface LogisticModelArtifact {
  bias: number;
  weights: number[];
  means: number[];
  stds: number[];
  lambda: number;
}

function sigmoid(z: number): number {
  const clamped = Math.max(-25, Math.min(25, z));
  return 1 / (1 + Math.exp(-clamped));
}

export function fitLogisticRegression(
  rawX: number[][],
  y: number[],
  options?: { lambda?: number; lr?: number; epochs?: number }
): LogisticModelArtifact {
  const lambda = options?.lambda ?? 2.0;
  const lr = options?.lr ?? 0.25;
  const epochs = options?.epochs ?? 220;
  const { means, stds, X } = standardizeFeatures(rawX);
  const n = X.length;
  const p = X[0]?.length ?? 0;

  let bias = 0;
  const weights = new Array(p).fill(0);
  if (n === 0) return { bias, weights, means, stds, lambda };

  for (let ep = 0; ep < epochs; ep++) {
    let gradBias = 0;
    const gradW = new Array(p).fill(0);

    for (let i = 0; i < n; i++) {
      let z = bias;
      for (let j = 0; j < p; j++) z += weights[j] * X[i][j];
      const err = sigmoid(z) - y[i];
      gradBias += err;
      for (let j = 0; j < p; j++) gradW[j] += err * X[i][j];
    }

    bias -= (lr * gradBias) / n;
    for (let j = 0; j < p; j++) {
      weights[j] -= lr * (gradW[j] / n + (lambda * weights[j]) / n);
    }
  }

  return { bias, weights, means, stds, lambda };
}

export function predictLogisticProb(model: LogisticModelArtifact, rawX: number[]): number {
  let z = model.bias;
  for (let j = 0; j < model.weights.length; j++) {
    const stdVal = ((rawX[j] ?? 0) - (model.means[j] ?? 0)) / (model.stds[j] || 1);
    z += model.weights[j] * stdVal;
  }
  return sigmoid(z);
}

export function computeRegressionMetrics(actuals: number[], preds: number[]) {
  const n = actuals.length;
  if (n === 0) return { mae: 0, rmse: 0, bias: 0, r2: 0, count: 0 };
  let absSum = 0;
  let sqSum = 0;
  let errSum = 0;
  let meanActual = 0;
  for (let i = 0; i < n; i++) meanActual += actuals[i];
  meanActual /= n;

  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    const err = preds[i] - actuals[i];
    absSum += Math.abs(err);
    sqSum += err * err;
    errSum += err;
    const dev = actuals[i] - meanActual;
    ssTot += dev * dev;
  }

  return {
    mae: Number((absSum / n).toFixed(2)),
    rmse: Number(Math.sqrt(sqSum / n).toFixed(2)),
    bias: Number((errSum / n).toFixed(2)),
    r2: ssTot > 1e-8 ? Number((1 - sqSum / ssTot).toFixed(3)) : 0,
    count: n,
  };
}

export function computeBinaryMetrics(actuals: number[], probs: number[]) {
  const n = actuals.length;
  if (n === 0) return { brierScore: 0, accuracy: 0, positiveRate: 0, count: 0 };
  let brier = 0;
  let correct = 0;
  let pos = 0;
  for (let i = 0; i < n; i++) {
    const p = probs[i];
    const y = actuals[i] >= 0.5 ? 1 : 0;
    brier += (p - y) * (p - y);
    if ((p >= 0.5 ? 1 : 0) === y) correct++;
    pos += y;
  }
  return {
    brierScore: Number((brier / n).toFixed(4)),
    accuracy: Number((correct / n).toFixed(3)),
    positiveRate: Number((pos / n).toFixed(3)),
    count: n,
  };
}

