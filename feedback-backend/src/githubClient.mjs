/**
 * GitHub REST API client for Feedback & Diagnostics issues.
 */

export async function createGitHubIssue({
  token,
  owner,
  repo,
  title,
  body,
  labels,
  fetchImpl = fetch
}) {
  const res = await fetchImpl(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'JBeam.editor-Feedback-Backend/1.0',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      body: JSON.stringify({ title, body, labels })
    }
  );

  if (res.status === 403 || res.status === 429) {
    const err = new Error('GitHub API rate limit exceeded.');
    err.status = 429;
    throw err;
  }

  if (!res.ok) {
    const err = new Error(`GitHub API rejected issue creation (${res.status}).`);
    err.status = 502;
    throw err;
  }

  const data = await res.json();
  return {
    issueNumber: data.number,
    issueUrl: data.html_url,
    state: data.state || 'open'
  };
}

export async function getGitHubIssueStatus({
  token,
  owner,
  repo,
  issueNumber,
  fetchImpl = fetch
}) {
  const res = await fetchImpl(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${encodeURIComponent(issueNumber)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'JBeam.editor-Feedback-Backend/1.0',
        'X-GitHub-Api-Version': '2022-11-28'
      }
    }
  );

  if (res.status === 404) {
    const err = new Error('Issue not found.');
    err.status = 404;
    throw err;
  }
  if (!res.ok) {
    const err = new Error(`GitHub API returned ${res.status}.`);
    err.status = 502;
    throw err;
  }

  const data = await res.json();
  return {
    issueNumber: data.number,
    issueUrl: data.html_url,
    state: data.state,
    title: data.title,
    updatedAt: data.updated_at
  };
}

export async function searchGitHubIssues({
  token,
  owner,
  repo,
  query,
  fetchImpl = fetch
}) {
  const q = `repo:${owner}/${repo} is:issue ${query}`.trim();
  const res = await fetchImpl(
    `https://api.github.com/search/issues?q=${encodeURIComponent(q)}&per_page=10`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'JBeam.editor-Feedback-Backend/1.0',
        'X-GitHub-Api-Version': '2022-11-28'
      }
    }
  );

  if (!res.ok) {
    const err = new Error(`GitHub search returned ${res.status}.`);
    err.status = res.status === 403 || res.status === 429 ? 429 : 502;
    throw err;
  }

  const data = await res.json();
  const items = Array.isArray(data?.items) ? data.items : [];
  return items
    .filter((item) => !item.pull_request)
    .map((item) => ({
      issueNumber: item.number,
      issueUrl: item.html_url,
      title: item.title,
      state: item.state || 'open',
      bodySnippet: typeof item.body === 'string' ? item.body.slice(0, 600) : ''
    }));
}

export async function addGitHubIssueComment({
  token,
  owner,
  repo,
  issueNumber,
  body,
  fetchImpl = fetch
}) {
  const res = await fetchImpl(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${encodeURIComponent(issueNumber)}/comments`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'JBeam.editor-Feedback-Backend/1.0',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      body: JSON.stringify({ body })
    }
  );

  if (res.status === 403 || res.status === 429) {
    const err = new Error('GitHub API rate limit exceeded.');
    err.status = 429;
    throw err;
  }
  if (!res.ok) {
    const err = new Error(`GitHub API rejected comment (${res.status}).`);
    err.status = 502;
    throw err;
  }

  const data = await res.json();
  return {
    commentId: data.id,
    commentUrl: data.html_url
  };
}
