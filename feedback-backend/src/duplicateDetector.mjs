/**
 * Layered Duplicate Issue Detection (Phase 5):
 *   Layer A: Exact D1 fingerprint lookup
 *   Layer B: GitHub REST issue search (open + closed, excluding PRs)
 *   Layer C: Deterministic token similarity & confidence classification
 */
import { computeReportFingerprint, tokenizeNormalized } from './fingerprint.mjs';

export function computeTokenSimilarity(textA, textB) {
  const tokensA = tokenizeNormalized(textA);
  const tokensB = tokenizeNormalized(textB);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const setB = new Set(tokensB);
  let intersection = 0;
  for (const t of tokensA) {
    if (setB.has(t)) intersection += 1;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  return union > 0 ? intersection / union : 0;
}

export function classifyConfidence(similarity, { exactFingerprint = false, tokenOverlapCount = 0 } = {}) {
  if (exactFingerprint) return 'high';
  // Prevent generic single-word overlap from being classified as high confidence
  if (similarity >= 0.72 && tokenOverlapCount >= 3) return 'high';
  if (similarity >= 0.35 && tokenOverlapCount >= 2) return 'medium';
  if (similarity >= 0.18 && tokenOverlapCount >= 1) return 'low';
  return null;
}

export function buildSearchQueryTerms(report) {
  const tokens = tokenizeNormalized(`${report.title} ${report.actualBehavior || ''}`);
  return tokens.slice(0, 5).join(' ');
}

export async function detectDuplicateIssues({
  report,
  db,
  token,
  owner,
  repo,
  searchIssuesImpl,
  getIssueStatusImpl,
  fetchImpl = fetch
}) {
  const fpResult = await computeReportFingerprint(report);
  const candidatesByNumber = new Map();

  // Layer A: Exact D1 fingerprint match
  if (fpResult.fingerprint && db) {
    try {
      const existing = await db
        .prepare(
          'SELECT issue_number, issue_url, issue_title, issue_state FROM fingerprints WHERE fingerprint = ? AND algo_version = ?'
        )
        .bind(fpResult.fingerprint, fpResult.algoVersion)
        .first();

      if (existing && existing.issue_number) {
        let liveState = existing.issue_state || 'open';
        let liveTitle = existing.issue_title || '';
        let liveUrl = existing.issue_url;

        if (token && getIssueStatusImpl) {
          try {
            const live = await getIssueStatusImpl({
              token,
              owner,
              repo,
              issueNumber: existing.issue_number,
              fetchImpl
            });
            liveState = live.state || liveState;
            liveTitle = live.title || liveTitle;
            liveUrl = live.issueUrl || liveUrl;
          } catch {
            // Fall back to cached D1 metadata
          }
        }

        candidatesByNumber.set(existing.issue_number, {
          issueNumber: existing.issue_number,
          issueUrl: liveUrl,
          title: liveTitle,
          state: liveState,
          isClosed: liveState === 'closed',
          confidence: 'high',
          score: 1.0,
          reason: `Exact ${fpResult.algoVersion} error fingerprint match`
        });
      }
    } catch {
      // Continue to GitHub search if D1 read fails
    }
  }

  // Layer B & C: GitHub Search + Deterministic Similarity
  const queryTerms = buildSearchQueryTerms(report);
  if (token && searchIssuesImpl && queryTerms) {
    try {
      const items = await searchIssuesImpl({
        token,
        owner,
        repo,
        query: queryTerms,
        fetchImpl
      });

      const reportText = `${report.title} ${report.description} ${report.actualBehavior || ''}`;
      const reportTokens = new Set(tokenizeNormalized(reportText));

      for (const item of items) {
        if (!item || !item.issueNumber) continue;
        if (candidatesByNumber.has(item.issueNumber)) continue;

        const issueText = `${item.title || ''} ${item.bodySnippet || ''}`;
        const issueTokens = tokenizeNormalized(issueText);
        let overlapCount = 0;
        for (const t of issueTokens) {
          if (reportTokens.has(t)) overlapCount += 1;
        }

        const titleSim = computeTokenSimilarity(report.title, item.title || '');
        const fullSim = computeTokenSimilarity(reportText, issueText);
        const combinedScore = Math.max(titleSim * 0.85 + fullSim * 0.15, fullSim);

        const confidence = classifyConfidence(combinedScore, {
          exactFingerprint: false,
          tokenOverlapCount: overlapCount
        });

        if (!confidence) continue;

        candidatesByNumber.set(item.issueNumber, {
          issueNumber: item.issueNumber,
          issueUrl: item.issueUrl,
          title: item.title,
          state: item.state || 'open',
          isClosed: item.state === 'closed',
          confidence,
          score: Number(combinedScore.toFixed(2)),
          reason:
            confidence === 'high'
              ? `Strong title & keyword similarity (${overlapCount} matching terms)`
              : confidence === 'medium'
                ? `Related keywords (${overlapCount} matching terms)`
                : `Weak keyword overlap (${overlapCount} matching terms)`
        });
      }
    } catch {
      // Search failure should not break preflight if Layer A succeeded, or caller handles empty/error
    }
  }

  const rank = { high: 3, medium: 2, low: 1 };
  const candidates = Array.from(candidatesByNumber.values())
    .sort((a, b) => (rank[b.confidence] - rank[a.confidence]) || (b.score - a.score))
    .slice(0, 5);

  return {
    strategy: fpResult.strategy,
    fingerprint: fpResult.fingerprint,
    algoVersion: fpResult.algoVersion,
    candidates
  };
}
