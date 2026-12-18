import type { CatalogPuzzle } from '../game/game.interface';
import type { TheoryCard } from '../theory/theory.interface';

/** The fewest puzzles a topic should have; a narrower pick falls back to a wider one below that. */
const ENOUGH = 12;

type Pick = (puzzle: CatalogPuzzle) => boolean;

const theme = (...themes: string[]): Pick => (puzzle) => puzzle.themes.some((value) => themes.includes(value));
const category = (...categories: string[]): Pick => (puzzle) => puzzle.categories.some((value) => categories.includes(value));
const structure = (...structures: string[]): Pick => (puzzle) => (puzzle.structure ?? []).some((value) => structures.includes(value));
const either = (...picks: Pick[]): Pick => (puzzle) => picks.some((pick) => pick(puzzle));

/** Lessons whose topic is narrower than their category. */
const BY_LESSON: Record<string, Pick> = {
	'candidate-moves': category('candidateMoves'),
	'pawn-structures': either(theme('weakPawn', 'pawnBreak', 'passedPawn'), structure('iqp', 'hangingPawns', 'backwardPawn')),
	'blockade-and-outposts': either(theme('outpost', 'passedPawn'), structure('passedPawn', 'iqp')),
	'position-imbalances': either(category('positional'), structure('bishopPair', 'oppositeBishops')),
	'initiative-and-sacrifice': either(theme('sacrifice'), category('attack')),
	'sacrifice-compensation': theme('sacrifice'),
	prophylaxis: either(category('defense'), theme('quietMove')),
	'clear-endgame-thinking': category('endgame'),
	'practical-endgames': category('endgame'),
	'piece-maneuvering': either(theme('quietMove'), category('positional')),
	'board-visualization': (puzzle) => puzzle.mode === 'line',
	'calculate-critical-lines': (puzzle) => puzzle.mode === 'line' || puzzle.categories.includes('calculation'),
	'calculation-discipline': category('calculation'),
	'chess-basics': (puzzle) => puzzle.level === 'beginner' && puzzle.categories.includes('tactics'),
};

/** The puzzle categories that fit each theory category. */
const BY_CATEGORY: Record<TheoryCard['category'], Pick> = {
	basics: (puzzle) => puzzle.level === 'beginner',
	opening: category('tactics'),
	calculation: category('calculation', 'tactics'),
	understanding: category('positional', 'criticalDecision'),
	learning: category('criticalDecision', 'tactics'),
	system: category('candidateMoves', 'criticalDecision'),
	strategy: either(category('positional'), theme('quietMove', 'pawnBreak', 'openFile')),
	practical: category('criticalDecision'),
	defense: category('defense'),
	endgame: category('endgame'),
	attack: either(category('attack'), theme('mate', 'sacrifice')),
	visualization: (puzzle) => puzzle.mode === 'line',
	psychology: category('criticalDecision'),
	improvement: category('criticalDecision', 'tactics'),
};

/** Letters only, for comparing an opening lesson with the openings games are filed under. */
const plain = (text: string) => text.toLowerCase().replace(/[^a-z]/g, '');

/**
 * The puzzles for a theory lesson's room: positions from games on the lesson's topic, the opening
 * itself for the openings lessons, near the lesson's level where there are enough of them.
 */
export function topicPuzzles(card: TheoryCard, puzzles: CatalogPuzzle[]): CatalogPuzzle[] {
	const tries: Pick[] = [];
	if (card.group === 'openings') {
		// "kings-indian-defense" finds "King's Indian Defense"; "queens-gambit" finds both its branches
		const name = plain(card.slug.replace(/-(opening|game)$/, ''));
		tries.push((puzzle) => plain(puzzle.opening).includes(name));
	}
	if (BY_LESSON[card.slug]) tries.push(BY_LESSON[card.slug]);
	tries.push(BY_CATEGORY[card.category]);
	for (const pick of tries) {
		const matching = puzzles.filter(pick);
		if (matching.length < ENOUGH) continue;
		const [low, high] = card.level;
		const near = matching.filter((puzzle) => puzzle.rating >= low - 200 && puzzle.rating <= high + 200);
		return near.length >= ENOUGH ? near : matching;
	}
	return puzzles;
}
