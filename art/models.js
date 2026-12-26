// The samples use the same models as the game, cut finer.
import { kit as build } from '../src/render/models.ts';
// Team paint came after the samples, so it falls back to the parts they knew.
export const kit = (m, q) => build(n => m({ paint: 'trim', bone: 'rock', rust: 'rock', slag: 'dark', molten: 'glow' }[n] ?? n), q);
