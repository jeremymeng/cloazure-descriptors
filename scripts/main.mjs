import { UserError } from "./lib.mjs";

/** Runs a script body, printing UserErrors without a stack trace. */
export async function main(body) {
  try {
    await body();
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    console.error(process.env.GITHUB_ACTIONS ? `::error::${e.message.replace(/\n/g, "%0A")}` : `error: ${e.message}`);
    process.exitCode = 1;
  }
}
