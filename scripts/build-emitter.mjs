// `npm run build-emitter`: builds and packs the emitter pinned in toolchain/emitter.edn
// into .toolchain/ and prints the tarball path (the release workflow attaches it).
import { buildEmitter } from "./emitter.mjs";
import { main } from "./main.mjs";

main(() => console.log(buildEmitter()));
