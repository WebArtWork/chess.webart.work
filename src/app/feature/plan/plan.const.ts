export interface PlanTopic {
	title: string;
	/** What the topic is, in plain words, for a player who has never heard the term. */
	about: string;
	/** What to do today. */
	detail: string;
	minutes: number;
	action: string;
	path: string;
	query?: Record<string, string>;
}

export interface PlanDay extends PlanTopic {
	/** 0 = Sunday, matching `Date.getDay()`. */
	day: number;
	label: string;
}

/** Every day starts with the daily puzzle; the focus below is the extra work for that day. */
export const DAILY_MINUTES = 5;

/** Monday first, as the week is shown. */
const WEEK_DAYS = [
	{ day: 1, label: 'Mon' },
	{ day: 2, label: 'Tue' },
	{ day: 3, label: 'Wed' },
	{ day: 4, label: 'Thu' },
	{ day: 5, label: 'Fri' },
	{ day: 6, label: 'Sat' },
	{ day: 0, label: 'Sun' },
];

/**
 * The weekly plans, Monday to Sunday, taken in turn: week after week the topics change and come
 * back after the last set. Each set mixes tactics, calculation, understanding and a whole game.
 */
const WEEK_SETS: PlanTopic[][] = [
	[
		{
			title: 'Mate in 1',
			about: 'A move that checks the king so that it has no escape: the game ends at once.',
			detail: 'A run of mates in one. Check every check before you move.',
			minutes: 10,
			action: 'Start practice',
			path: '/practice/mate-in-one',
		},
		{
			title: 'Candidate moves',
			about: 'The few moves worth considering in a position. Strong players list them first, then choose.',
			detail: 'Three positions with several good moves. Name them all before you commit.',
			minutes: 20,
			action: 'Practice candidate moves',
			path: '/practice/good-moves',
		},
		{
			title: 'Tactics',
			about: 'Short forcing sequences that win material or mate: forks, pins, double attacks.',
			detail: 'Tactics from real games, one try each. See the replies before you move.',
			minutes: 15,
			action: 'Start practice',
			path: '/practice/tactics',
		},
		{
			title: 'Critical decisions',
			about: 'Moments where one move decides the game: after a wrong one the position cannot be saved.',
			detail: 'Three positions where the game turned. Find every move that keeps it.',
			minutes: 15,
			action: 'Practice decisions',
			path: '/practice/good-moves',
			query: { category: 'criticalDecision' },
		},
		{
			title: 'Endgames',
			about: 'The last stage of the game, with few pieces left. The king becomes a fighting piece.',
			detail: 'Three endgames. Count pawns, activate the king, then name your moves.',
			minutes: 15,
			action: 'Practice endgames',
			path: '/practice/good-moves',
			query: { category: 'endgame' },
		},
		{
			title: 'A whole game',
			about: 'A real game from start to end, to see how the opening, middlegame and endgame connect.',
			detail: 'Replay one game from start to end and solve its key positions on the way.',
			minutes: 25,
			action: 'Browse games',
			path: '/library/games',
		},
		{
			title: 'Your own game',
			about: 'Your mistakes teach you most: the engine shows where the game turned and what was better.',
			detail: 'Load a game you played and check its critical moments with the engine.',
			minutes: 20,
			action: 'Open Library',
			path: '/library/board',
		},
	],
	[
		{
			title: 'Mate in 3',
			about: 'A forced mate in three moves: every move is a check or a threat the opponent must answer.',
			detail: 'Play each mating line move by move. Look for checks first.',
			minutes: 15,
			action: 'Start practice',
			path: '/practice/mate-in-three',
		},
		{
			title: 'What’s the threat?',
			about: 'What your opponent wants to do next move. Ask it after every one of their moves.',
			detail: 'Name the threat, then find a move that stops it.',
			minutes: 15,
			action: 'Start practice',
			path: '/practice/threats',
		},
		{
			title: 'Is it safe?',
			about: 'Checking a tempting capture or check before you play it: can the opponent punish it?',
			detail: 'Decide whether to play the move. If not, show the refutation.',
			minutes: 15,
			action: 'Start practice',
			path: '/practice/is-it-safe',
		},
		{
			title: 'Look Ahead',
			about: 'Calculation: seeing in your head how the position changes a few moves ahead.',
			detail: 'Calculate three moves deep and find every good line.',
			minutes: 20,
			action: 'Start practice',
			path: '/practice/look-ahead',
		},
		{
			title: 'Who is better?',
			about: 'Judging a position: material, king safety, active pieces and pawns decide who stands better.',
			detail: 'Rate quiet positions, then compare with the engine’s score.',
			minutes: 15,
			action: 'Start practice',
			path: '/practice/who-is-better',
		},
		{
			title: 'Opening moves',
			about: 'The first moves of the game: take the centre, develop pieces, castle the king to safety.',
			detail: 'Find the move that follows the principles, or spot the mistake.',
			minutes: 15,
			action: 'Start practice',
			path: '/practice/opening-moves',
		},
		{
			title: 'Your mistakes',
			about: 'Positions you got wrong before come back, so the lesson sticks.',
			detail: 'Go through what is due for review today.',
			minutes: 15,
			action: 'Open review',
			path: '/practice/review',
		},
	],
	[
		{
			title: 'Tactics',
			about: 'Short forcing sequences that win material or mate: forks, pins, double attacks.',
			detail: 'Find the best move or play the winning line.',
			minutes: 15,
			action: 'Start practice',
			path: '/practice/tactics',
		},
		{
			title: 'See it in your head',
			about: 'Visualisation: following moves without moving the pieces, the base of calculation.',
			detail: 'Read a few moves while the board stays still, then answer about the new position.',
			minutes: 15,
			action: 'Start practice',
			path: '/practice/see-it',
		},
		{
			title: 'Sound sacrifice?',
			about: 'A sacrifice gives up material for an attack or a better position. Not every one works.',
			detail: 'Judge sacrifices from real games: sound, unsound or unclear.',
			minutes: 20,
			action: 'Start practice',
			path: '/practice/sound-sacrifice',
		},
		{
			title: 'Spot the feature',
			about: 'Features of a position: isolated and passed pawns, outposts, open files. Plans grow from them.',
			detail: 'Find the feature on the board in each position.',
			minutes: 10,
			action: 'Start practice',
			path: '/practice/spot-the-feature',
		},
		{
			title: 'Endgame technique',
			about: 'Standard ways to win or hold typical endgames: pawn, rook, minor piece and queen.',
			detail: 'Solve endgame puzzles by type, and watch for stalemate traps.',
			minutes: 15,
			action: 'Practice endgames',
			path: '/practice/endgames',
		},
		{
			title: 'A whole game',
			about: 'A real game from start to end, to see how the opening, middlegame and endgame connect.',
			detail: 'Replay one game from start to end and solve its key positions on the way.',
			minutes: 25,
			action: 'Browse games',
			path: '/library/games',
		},
		{
			title: 'Your mistakes',
			about: 'Positions you got wrong before come back, so the lesson sticks.',
			detail: 'Go through what is due for review today.',
			minutes: 15,
			action: 'Open review',
			path: '/practice/review',
		},
	],
];

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Weeks run Monday to Sunday in UTC, like the daily puzzle's date. 1 January 1970 was a Thursday,
 * so three days on puts every Monday at the start of a week.
 */
function weekNumber(now: Date): number {
	return Math.floor((Math.floor(now.getTime() / DAY_MS) + 3) / 7);
}

/** This week's plan, Monday to Sunday. */
export function weekPlan(now: Date): PlanDay[] {
	const set = WEEK_SETS[weekNumber(now) % WEEK_SETS.length];
	return WEEK_DAYS.map((day, i) => ({ ...set[i], ...day }));
}

/** When the next week's plan starts: the coming Monday, 00:00 UTC. */
export function nextWeekStart(now: Date): Date {
	return new Date((weekNumber(now) + 1) * 7 * DAY_MS - 3 * DAY_MS);
}
