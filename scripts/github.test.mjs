import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyEmitterPin } from "./github.mjs";

const commit = "a".repeat(40);
const compareUrl = `https://api.github.com/repos/jeremymeng/cloazure/compare/${commit}...main?per_page=1`;

for (const status of ["ahead", "identical"]) {
  test(`accepts a pin when main is ${status}`, async (t) => {
    const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ status }));
    await verifyEmitterPin(commit);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(fetch.mock.calls[0].arguments[0], compareUrl);
  });
}

for (const status of ["behind", "diverged"]) {
  test(`rejects a pin when main is ${status}`, async (t) => {
    t.mock.method(globalThis, "fetch", async () => Response.json({ status }));
    await assert.rejects(verifyEmitterPin(commit), new RegExp(`${commit}.*${status}.*Land the emitter change in cloazure main first`));
  });
}

test("rejects a failed GitHub comparison with diagnostics", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("Not Found", { status: 404 }));
  await assert.rejects(verifyEmitterPin(commit), new RegExp(`${commit}.*404 Not Found`));
});

test("rejects a comparison with no status", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({}));
  await assert.rejects(verifyEmitterPin(commit), /unexpected GitHub compare status/);
});
