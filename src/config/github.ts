export interface GitHubRepoStats {
  stars: number;
  forks: number;
}

let cachedPromise: Promise<GitHubRepoStats | null> | null = null;

/**
 * Fetches public repository statistics once per page session and shares the
 * in-flight promise across components to avoid duplicate API requests.
 */
export function fetchGitHubRepoStats(): Promise<GitHubRepoStats | null> {
  if (cachedPromise) return cachedPromise;

  cachedPromise = fetch('https://api.github.com/repos/JagaTheGhost/JBeam.editor', {
    headers: { Accept: 'application/vnd.github+json' },
  })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((data) => {
      if (
        typeof data?.stargazers_count === 'number' &&
        typeof data?.forks_count === 'number'
      ) {
        return {
          stars: data.stargazers_count,
          forks: data.forks_count,
        };
      }
      return null;
    })
    .catch(() => null);

  return cachedPromise;
}
