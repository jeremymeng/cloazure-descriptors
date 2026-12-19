import { verifyEmitterPin } from "./github.mjs";
import { loadEmitterPin } from "./lib.mjs";
import { main } from "./main.mjs";

main(() => verifyEmitterPin(loadEmitterPin().commit));
