// Minimal GitHub REST access for the onboarding tool and the bump check.
import { UserError } from "./lib.mjs";

async function api(path) {
  const headers = { accept: "application/vnd.github+json", "user-agent": "cloazure-descriptors" };
  const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new UserError(`GET ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

/** Latest commit on `repo`'s default branch that touches `path`: { sha, date }. */
export async function latestCommit(repo, path) {
  const commits = await api(`/repos/${repo}/commits?per_page=1&path=${encodeURIComponent(path)}`);
  if (!commits.length) throw new UserError(`no commits in ${repo} touch ${path}`);
  return { sha: commits[0].sha, date: commits[0].commit.committer.date };
}

/** Whether `head` has commits that `base` lacks (so `head` is newer, not an ancestor). */
export async function isAhead(repo, base, head) {
  if (base === head) return false;
  const { status } = await api(`/repos/${repo}/compare/${base}...${head}`);
  return status === "ahead" || status === "diverged";
}
