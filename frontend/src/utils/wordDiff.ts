export interface DiffToken {
  type: "equal" | "removed" | "added";
  value: string;
}

function tokenizeWords(text: string): string[] {
  return text.split(/(\s+)/).filter((part) => part.length > 0);
}

/** Compute a simple LCS word-level diff preserving whitespace tokens. */
export function computeWordDiff(original: string, suggestion: string): DiffToken[] {
  const a = tokenizeWords(original);
  const b = tokenizeWords(suggestion);
  const m = a.length;
  const n = b.length;

  // Fallback for very large inputs to keep UI responsive
  if (m * n > 250_000) {
    return [
      { type: "removed", value: original },
      { type: "added", value: suggestion },
    ];
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const tokens: DiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      tokens.push({ type: "equal", value: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      tokens.push({ type: "removed", value: a[i] });
      i++;
    } else {
      tokens.push({ type: "added", value: b[j] });
      j++;
    }
  }

  while (i < m) {
    tokens.push({ type: "removed", value: a[i] });
    i++;
  }
  while (j < n) {
    tokens.push({ type: "added", value: b[j] });
    j++;
  }

  return tokens;
}
