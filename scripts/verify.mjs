// `npm run verify`: manifest/overlay layout, descriptors/ and index.json agree. Needs no node_modules.
import { verify } from "./index.mjs";
import { main } from "./main.mjs";

main(() => verify());
