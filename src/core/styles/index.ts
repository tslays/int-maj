/**
 * Every playable style, registered with the kernel. Importing this module
 * (directly, or through `src/core/index.ts` / `src/core/game/index.ts`)
 * makes `getStyle` answer; the kernel itself never imports a style.
 */

import { registerStyle } from "../kernel/style.ts";
import { westernStyle } from "./western/index.ts";
import { singaporeStyle } from "./singapore/index.ts";
import { riichiStyle } from "./riichi/index.ts";

registerStyle(westernStyle);
registerStyle(singaporeStyle);
registerStyle(riichiStyle);

export { riichiStyle, singaporeStyle, westernStyle };
