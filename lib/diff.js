// Word-level diff for showing what the optimizer removed or changed.

const TOKEN_RE = /\s+|[\p{L}\p{N}_'’]+|[^\s\p{L}\p{N}_]/gu;

export function tokenize(s) {
  return s ? s.match(TOKEN_RE) || [] : [];
}

/**
 * Diff two strings word by word.
 * @returns {{t: "eq"|"del"|"ins", s: string}[] | null} null when the texts are too
 *   large to diff cheaply (the caller then shows the plain result).
 */
export function diffWords(before, after, maxCells = 4_000_000) {
  const A = tokenize(before);
  const B = tokenize(after);

  // Trim the common prefix and suffix; the LCS table only covers the middle.
  let pre = 0;
  while (pre < A.length && pre < B.length && A[pre] === B[pre]) pre++;
  let suf = 0;
  while (suf < A.length - pre && suf < B.length - pre && A[A.length - 1 - suf] === B[B.length - 1 - suf]) suf++;

  const a = A.slice(pre, A.length - suf);
  const b = B.slice(pre, B.length - suf);
  const n = a.length;
  const m = b.length;
  if ((n + 1) * (m + 1) > maxCells) return null;

  const out = [];
  const push = (t, s) => {
    if (!s) return;
    const last = out[out.length - 1];
    if (last && last.t === t) last.s += s;
    else out.push({ t, s });
  };

  push("eq", A.slice(0, pre).join(""));

  // dp[i][j] = LCS length of a[i:] and b[j:], so the walk can go forwards.
  const W = m + 1;
  const dp = new Uint32Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * W + j] = a[i] === b[j] ? dp[(i + 1) * W + j + 1] + 1 : Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      push("eq", a[i]);
      i++;
      j++;
    } else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) {
      push("del", a[i++]);
    } else {
      push("ins", b[j++]);
    }
  }
  while (i < n) push("del", a[i++]);
  while (j < m) push("ins", b[j++]);

  push("eq", A.slice(A.length - suf).join(""));
  return out;
}
