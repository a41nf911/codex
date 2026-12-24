import type { FrontGame } from '../../front/FrontGame';
import { useGame } from '../kit';
/** The shared screens only need sound and input, which both games offer, so one context carries either of them. */
export const useFront = () => useGame() as unknown as FrontGame | null;
