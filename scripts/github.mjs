// Minimal GitHub REST access for onboarding, bumps and emitter pin checks.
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

/** Require that cloazure main contains the pinned emitter commit. */
export async function verifyEmitterPin(commit) {
  const upstream = "jeremymeng/cloazure";
  const pin = `toolchain/emitter.edn :commit ${commit}`;
  let status;
  try {
    const comparison = await api(`/repos/${upstream}/compare/${commit}...main?per_page=1`);
    status = comparison?.status;
  } catch (e) {
    throw new UserError(`Cannot verify ${pin} against ${upstream} main: ${e.message}`);
  }
  if (status === "ahead" || status === "identical") return;
  if (status === "behind" || status === "diverged") {
    throw new UserError(
      `${pin} is not reachable from ${upstream} main (GitHub compare: ${status}). ` +
        "Land the emitter change in cloazure main first, then pin a commit from main.",
    );
  }
  throw new UserError(`Cannot verify ${pin} against ${upstream} main: unexpected GitHub compare status ${JSON.stringify(status)}`);
}
