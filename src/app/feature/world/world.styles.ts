/**
 * How the keeper of each room plays a game at its table. The master rooms play openings and a manner
 * in the spirit of that master: well-known lines of their repertoire and a taste for attack, quiet
 * manoeuvres or safety. It is a sketch of their style, not a replay of their games or their strength.
 */

/** How the keeper picks among the engine's good moves. */
export type PlayStyle = 'attacking' | 'positional' | 'solid' | 'classic';

export interface TableStyle {
	style: PlayStyle;
	/** Opening lines from the first move, in SAN; the keeper follows one while the game matches it. */
	white: string[][];
	black: string[][];
	/** Engine search depth: deeper plays stronger. */
	depth: number;
	/** How far below the best move (in pawns) a move may be and still be picked. */
	margin: number;
}

const OPEN_SICILIAN = ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'];
const RUY_LOPEZ = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7'];
const QUEENS_GAMBIT_DECLINED = ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O', 'Nf3'];
const NIMZO_INDIAN = ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'];
const FRENCH = ['e4', 'e6', 'd4', 'd5'];
const CARO_KANN = ['e4', 'c6', 'd4', 'd5'];
const KINGS_INDIAN = ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6'];

/** A plain, sound repertoire for the rooms without a master, and for masters known as teachers. */
const CLASSIC: Omit<TableStyle, 'style' | 'depth' | 'margin'> = {
	white: [
		['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3'],
		['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6'],
		RUY_LOPEZ,
	],
	black: [
		['e4', 'e5', 'Nf3', 'Nc6'],
		['d4', 'd5', 'c4', 'e6'],
		['c4', 'e5'],
		['Nf3', 'd5'],
	],
};

/** The keepers of the rooms without a master: a friendly opponent who makes mistakes. */
export const KEEPER_STYLE: TableStyle = { style: 'classic', ...CLASSIC, depth: 3, margin: 1.1 };

const master = (style: PlayStyle, lines: Partial<Pick<TableStyle, 'white' | 'black'>> = {}): TableStyle => ({
	style,
	white: lines.white ?? CLASSIC.white,
	black: lines.black ?? CLASSIC.black,
	depth: 8,
	margin: style === 'attacking' ? 0.45 : style === 'solid' ? 0.15 : 0.3,
});

/** By lesson slug. */
export const MASTER_STYLES: Record<string, TableStyle> = {
	// Mikhail Tal: open games, the Sicilian and the Benoni, always looking for the initiative
	'initiative-and-sacrifice': master('attacking', {
		white: [[...RUY_LOPEZ.slice(0, 9), 'Be7', 'Re1', 'b5', 'Bb3'], [...OPEN_SICILIAN, 'Bg5'], [...FRENCH, 'Nc3', 'Bb4', 'e5']],
		black: [['d4', 'Nf6', 'c4', 'c5', 'd5', 'e6', 'Nc3', 'exd5', 'cxd5', 'd6'], OPEN_SICILIAN, ['c4', 'e5'], ['Nf3', 'Nf6', 'c4', 'c5']],
	}),
	// José Raúl Capablanca: the Queen's Gambit and the Ruy Lopez, clear play towards a better endgame
	'clear-endgame-thinking': master('classic', {
		white: [QUEENS_GAMBIT_DECLINED, [...NIMZO_INDIAN, 'Qc2'], RUY_LOPEZ.slice(0, 9)],
		black: [RUY_LOPEZ, QUEENS_GAMBIT_DECLINED.slice(0, 10), ['c4', 'e5'], ['Nf3', 'd5']],
	}),
	// Aron Nimzowitsch: the Nimzo-Indian and the French as Black, 1.b3 and 1.Nf3 as White
	'blockade-and-outposts': master('positional', {
		white: [['Nf3', 'd5', 'b3'], ['b3', 'e5', 'Bb2', 'Nc6'], [...FRENCH, 'e5', 'c5', 'c3', 'Nc6', 'Nf3']],
		black: [NIMZO_INDIAN, FRENCH, ['e4', 'Nc6'], ['c4', 'Nf6', 'Nc3', 'e6']],
	}),
	// Tigran Petrosian: safety first, the French and the Caro-Kann, quiet systems with White
	prophylaxis: master('solid', {
		white: [['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6', 'a3'], ['c4', 'e5', 'Nc3'], ['Nf3', 'd5', 'g3']],
		black: [FRENCH, CARO_KANN, NIMZO_INDIAN, ['c4', 'c5']],
	}),
	// John Nunn: sharp 1.e4, the Najdorf and the King's Indian
	'explain-every-move': master('attacking', {
		white: [[...OPEN_SICILIAN, 'Be3'], RUY_LOPEZ.slice(0, 9), [...FRENCH, 'Nc3']],
		black: [OPEN_SICILIAN, KINGS_INDIAN, ['c4', 'Nf6', 'Nc3', 'g6'], ['Nf3', 'Nf6', 'c4', 'g6']],
	}),
	// Artur Yusupov: the Queen's Gambit, and solid defences such as the French and the Petroff
	'structured-improvement': master('classic', {
		white: [QUEENS_GAMBIT_DECLINED.slice(0, 7), ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'd5', 'Nc3']],
		black: [FRENCH, ['e4', 'e5', 'Nf3', 'Nf6'], ['d4', 'd5', 'c4', 'e6'], ['c4', 'e6']],
	}),
	// Andrei Volokitin: active, sharp chess
	'sacrifice-compensation': master('attacking', {
		white: [[...OPEN_SICILIAN, 'Bg5'], RUY_LOPEZ.slice(0, 5)],
		black: [OPEN_SICILIAN, ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5'], ['c4', 'e5'], ['Nf3', 'Nf6']],
	}),
	// the masters known for positional teaching
	'position-imbalances': master('positional'),
	'piece-maneuvering': master('positional'),
	'strategic-plans': master('positional'),
	'practical-endgames': master('positional'),
	// the masters known as trainers of calculation and method
	'candidate-moves': master('classic'),
	'calculate-critical-lines': master('classic'),
	'calculation-discipline': master('classic'),
	'board-visualization': master('classic'),
	'practical-improvement': master('classic'),
	'positions-without-hints': master('classic'),
	'stop-repeating-mistakes': master('classic'),
	// the Steps method is for learners: a gentler opponent
	'step-by-step-training': { ...master('classic'), depth: 4, margin: 0.8 },
};

/** A candidate from the engine, scored for the side to move. */
export interface Candidate {
	uci: string;
	san: string;
	/** Pawns, from the point of view of the side to move. */
	score: number;
}

/** Picks a move in the keeper's manner: good enough by the engine, then to the keeper's taste. */
export function pickMove(candidates: Candidate[], style: TableStyle): string | null {
	if (!candidates.length) return null;
	const best = Math.max(...candidates.map((candidate) => candidate.score));
	const good = candidates.filter((candidate) => candidate.score >= best - style.margin);
	const taste = (candidate: Candidate) => {
		const check = candidate.san.includes('+') || candidate.san.includes('#');
		const capture = candidate.san.includes('x');
		switch (style.style) {
			case 'attacking':
				return (check ? 0.35 : 0) + (capture ? 0.2 : 0);
			case 'positional':
				return !check && !capture ? 0.2 : 0;
			case 'solid':
				return 0;
			case 'classic':
				return 0;
		}
	};
	// a little chance, so the same keeper does not play the same game every time
	const weighted = good.map((candidate) => ({ candidate, value: candidate.score + taste(candidate) + Math.random() * style.margin * 0.5 }));
	weighted.sort((a, b) => b.value - a.value);
	return weighted[0].candidate.uci;
}

/** The next move of a matching opening line, if the game is still in one; lines are tried at random. */
export function bookMove(history: string[], lines: string[][]): string | null {
	const matching = lines.filter((line) => line.length > history.length && history.every((san, index) => line[index] === san));
	if (!matching.length) return null;
	return matching[Math.floor(Math.random() * matching.length)][history.length];
}
