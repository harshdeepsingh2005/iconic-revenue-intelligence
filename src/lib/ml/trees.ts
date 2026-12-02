/**
 * Pure TypeScript tree ensembles (CART Decision Tree, Random Forest, and Second-Order GBDT).
 * Zero external runtime dependencies, strictly seeded determinism, and bounded leaf regularization.
 */

export interface TreeNode {
  leaf: boolean;
  value: number;
  featureIndex?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

export interface RandomForestArtifact {
  task: 'regression' | 'binary';
  trees: TreeNode[];
  featureNames: string[];
}

export interface GradientBoostedArtifact {
  task: 'regression' | 'binary';
  baseScore: number;
  learningRate: number;
  trees: TreeNode[];
  featureNames: string[];
}

function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sigmoid(z: number): number {
  const c = Math.max(-20, Math.min(20, z));
  return 1 / (1 + Math.exp(-c));
}

function sampleIndices(n: number, count: number, replace: boolean, rng: () => number): number[] {
  if (replace) {
    const out: number[] = [];
    for (let i = 0; i < count; i++) out.push(Math.floor(rng() * n));
    return out;
  }
  const pool = Array.from({ length: n }, (_, i) => i);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, Math.min(count, n));
}

function buildCartNode(params: {
  X: number[][];
  grads: number[];
  hess: number[];
  indices: number[];
  depth: number;
  maxDepth: number;
  minSamplesLeaf: number;
  l2Leaf: number;
  featureSubsample: number;
  rng: () => number;
}): TreeNode {
  const { X, grads, hess, indices, depth, maxDepth, minSamplesLeaf, l2Leaf, featureSubsample, rng } = params;
  let sumG = 0;
  let sumH = 0;
  for (const idx of indices) {
    sumG += grads[idx];
    sumH += hess[idx];
  }
  const leafValue = sumG / (sumH + l2Leaf);

  if (depth >= maxDepth || indices.length < minSamplesLeaf * 2) {
    return { leaf: true, value: leafValue };
  }

  const p = X[0]?.length ?? 0;
  if (p === 0) return { leaf: true, value: leafValue };

  const parentScore = (sumG * sumG) / (sumH + l2Leaf);
  const featCandidates = sampleIndices(p, Math.max(1, Math.min(p, featureSubsample)), false, rng);

  let bestGain = 1e-6;
  let bestFeat = -1;
  let bestThreshold = 0;
  let bestLeft: number[] = [];
  let bestRight: number[] = [];

  for (const f of featCandidates) {
    // Extract sorted values for fast quantile candidate thresholds (up to 12 splits)
    const vals = indices.map((idx) => X[idx][f]).sort((a, b) => a - b);
    const uniqueThresholds: number[] = [];
    const bins = 12;
    for (let b = 1; b < bins; b++) {
      const pos = Math.floor((b * vals.length) / bins);
      const t = vals[pos];
      if (uniqueThresholds.length === 0 || t > uniqueThresholds[uniqueThresholds.length - 1] + 1e-9) {
        uniqueThresholds.push(t);
      }
    }

    for (const threshold of uniqueThresholds) {
      let leftG = 0;
      let leftH = 0;
      let leftCount = 0;
      for (const idx of indices) {
        if (X[idx][f] <= threshold) {
          leftG += grads[idx];
          leftH += hess[idx];
          leftCount++;
        }
      }
      const rightCount = indices.length - leftCount;
      if (leftCount < minSamplesLeaf || rightCount < minSamplesLeaf) continue;

      const rightG = sumG - leftG;
      const rightH = sumH - leftH;
      const gain =
        (leftG * leftG) / (leftH + l2Leaf) +
        (rightG * rightG) / (rightH + l2Leaf) -
        parentScore;

      if (gain > bestGain) {
        bestGain = gain;
        bestFeat = f;
        bestThreshold = threshold;
      }
    }
  }

  if (bestFeat === -1) {
    return { leaf: true, value: leafValue };
  }

  bestLeft = [];
  bestRight = [];
  for (const idx of indices) {
    if (X[idx][bestFeat] <= bestThreshold) bestLeft.push(idx);
    else bestRight.push(idx);
  }

  if (bestLeft.length < minSamplesLeaf || bestRight.length < minSamplesLeaf) {
    return { leaf: true, value: leafValue };
  }

  return {
    leaf: false,
    value: leafValue,
    featureIndex: bestFeat,
    threshold: bestThreshold,
    left: buildCartNode({ ...params, indices: bestLeft, depth: depth + 1 }),
    right: buildCartNode({ ...params, indices: bestRight, depth: depth + 1 }),
  };
}

export function predictTree(node: TreeNode, x: number[]): number {
  let cur: TreeNode | undefined = node;
  while (cur && !cur.leaf) {
    const idx: number = cur.featureIndex ?? 0;
    const v: number = x[idx] ?? 0;
    cur = v <= (cur.threshold ?? 0) ? cur.left : cur.right;
  }
  return cur?.value ?? 0;
}

export function fitRandomForest(
  X: number[][],
  y: number[],
  featureNames: string[],
  options?: {
    task?: 'regression' | 'binary';
    nTrees?: number;
    maxDepth?: number;
    minSamplesLeaf?: number;
    seed?: number;
  }
): RandomForestArtifact {
  const task = options?.task ?? 'regression';
  const nTrees = options?.nTrees ?? 24;
  const maxDepth = options?.maxDepth ?? 5;
  const minSamplesLeaf = options?.minSamplesLeaf ?? 10;
  const rng = createRng(options?.seed ?? 42);
  const n = X.length;
  const p = X[0]?.length ?? 1;
  const featureSubsample =
    task === 'regression'
      ? Math.max(2, Math.round(p * 0.7))
      : Math.max(2, Math.round(Math.sqrt(p)));
  const unitHess = new Array(n).fill(1);
  const trees: TreeNode[] = [];

  for (let t = 0; t < nTrees; t++) {
    const bootIdx = sampleIndices(n, n, true, rng);
    trees.push(
      buildCartNode({
        X,
        grads: y,
        hess: unitHess,
        indices: bootIdx,
        depth: 0,
        maxDepth,
        minSamplesLeaf,
        l2Leaf: 1.0,
        featureSubsample,
        rng,
      })
    );
  }

  return { task, trees, featureNames };
}

export function predictRandomForest(model: RandomForestArtifact, x: number[]): number {
  if (model.trees.length === 0) return 0;
  let sum = 0;
  for (const t of model.trees) sum += predictTree(t, x);
  const avg = sum / model.trees.length;
  return model.task === 'binary' ? Math.max(0.01, Math.min(0.99, avg)) : avg;
}

/**
 * Second-order L2-regularized Gradient Boosted Decision Trees (XGBoost formulation).
 * Supports both squared-error regression and binomial log-loss classification.
 */
export function fitGradientBoostedTrees(
  X: number[][],
  y: number[],
  featureNames: string[],
  options?: {
    task?: 'regression' | 'binary';
    nEstimators?: number;
    learningRate?: number;
    maxDepth?: number;
    minSamplesLeaf?: number;
    l2Leaf?: number;
    subsample?: number;
    seed?: number;
  }
): GradientBoostedArtifact {
  const task = options?.task ?? 'regression';
  const nEstimators = options?.nEstimators ?? 35;
  const learningRate = options?.learningRate ?? 0.08;
  const maxDepth = options?.maxDepth ?? 3;
  const minSamplesLeaf = options?.minSamplesLeaf ?? 12;
  const l2Leaf = options?.l2Leaf ?? 8.0;
  const subsample = options?.subsample ?? 0.85;
  const rng = createRng(options?.seed ?? 1337);
  const n = X.length;
  const p = X[0]?.length ?? 1;

  if (n === 0) {
    return { task, baseScore: 0, learningRate, trees: [], featureNames };
  }

  const meanY = y.reduce((a, b) => a + b, 0) / n;
  const clampedMean = Math.max(0.02, Math.min(0.98, meanY));
  const baseScore = task === 'binary' ? Math.log(clampedMean / (1 - clampedMean)) : meanY;

  const rawPreds = new Array(n).fill(baseScore);
  const grads = new Array(n).fill(0);
  const hess = new Array(n).fill(1);
  const trees: TreeNode[] = [];
  const subCount = Math.max(1, Math.floor(n * subsample));
  const featureSubsample = Math.max(2, Math.round(p * 0.8));

  for (let m = 0; m < nEstimators; m++) {
    for (let i = 0; i < n; i++) {
      if (task === 'binary') {
        const prob = sigmoid(rawPreds[i]);
        grads[i] = y[i] - prob;
        hess[i] = Math.max(1e-4, prob * (1 - prob));
      } else {
        grads[i] = y[i] - rawPreds[i];
        hess[i] = 1;
      }
    }

    const rowIdx = sampleIndices(n, subCount, false, rng);
    const tree = buildCartNode({
      X,
      grads,
      hess,
      indices: rowIdx,
      depth: 0,
      maxDepth,
      minSamplesLeaf,
      l2Leaf,
      featureSubsample,
      rng,
    });
    trees.push(tree);

    for (let i = 0; i < n; i++) {
      rawPreds[i] += learningRate * predictTree(tree, X[i]);
    }
  }

  return { task, baseScore, learningRate, trees, featureNames };
}

export function predictGradientBoosted(model: GradientBoostedArtifact, x: number[]): number {
  let score = model.baseScore;
  for (const t of model.trees) {
    score += model.learningRate * predictTree(t, x);
  }
  return model.task === 'binary' ? sigmoid(score) : score;
}
