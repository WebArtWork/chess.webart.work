import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, NgZone, signal, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../components/icon/icon.component';
import { I18nService } from '../../feature/i18n/i18n.service';
import { TPipe } from '../../feature/i18n/t.pipe';
import { THEORY_CATALOG, THEORY_GROUPS } from '../../feature/theory/theory.catalog';
import { TheoryProgressService } from '../../feature/theory/theory-progress.service';
import type { TheoryLessonBody, TheorySection } from '../../feature/theory/theory.interface';
import { Chess, Square } from 'chess.js';
import { EngineService } from '../../feature/chess/engine.service';
import type { ScrollBlock, ScrollText, TableGameState, WalkMode, WorldScene } from '../../feature/world/world.scene';
import { bookMove, KEEPER_STYLE, MASTER_STYLES, pickMove } from '../../feature/world/world.styles';
import { topicPuzzles } from '../../feature/world/world.puzzles';
import { loadProgress, rankOf, ROOM_PUZZLES, roomOf, roomShare, saveProgress, templeShare, WorldProgress } from '../../feature/world/world.progress';
import { GameService } from '../../feature/game/game.service';
import { CATEGORY_LABELS, THEME_LABELS } from '../../feature/game/game.const';
import { PuzzleRun } from '../../feature/game/puzzle.run';
import type { CatalogPuzzle } from '../../feature/game/game.interface';

const ACCENTS = { fundamentals: 0x8f4934, masters: 0x3f6158, ukrainian: 0x3d536f, openings: 0x8b652f };
/** How long a page of theory stays on the wall: the choices in the World's settings, in seconds. */
const PAGE_CHOICES = [
	{ seconds: 30, label: '30 seconds' },
	{ seconds: 60, label: '1 minute' },
	{ seconds: 120, label: '2 minutes' },
	{ seconds: 180, label: '3 minutes' },
];
const PAGE_KEY = 'world-page-seconds';

/** The size of the text on the wall parchment, in canvas pixels. */
const FONT_CHOICES = [
	{ size: 32, label: 'Small' },
	{ size: 40, label: 'Medium' },
	{ size: 52, label: 'Large' },
];
const FONT_KEY = 'world-font-size';

/** A saved setting, if it is one of the choices; otherwise the fallback. */
function saved(key: string, choices: number[], fallback: number): number {
	const value = Number(localStorage.getItem(key));
	return choices.includes(value) ? value : fallback;
}

const LESSONS = THEORY_GROUPS.flatMap((group) => THEORY_CATALOG.filter((card) => card.group === group.value));

/** Piece names for the answer to a missed puzzle; English i18n keys. */
const PIECE_NAMES: Record<string, string> = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };

/** The puzzles of a room's topic at its table. */
export interface TablePuzzles {
	slug: string;
	title: string;
	pool: CatalogPuzzle[];
	/** Which of the pool is on the table. */
	index: number;
	solved: number;
	state: 'loading' | 'solving' | 'solved' | 'missed' | 'failed';
	/** After a miss: the move that was needed, in SAN. */
	answer: string | null;
	/** The answer in words: which piece goes from where to where. */
	answerPiece: string | null;
	answerFrom: string | null;
	answerTo: string | null;
	/** Hints taken in this puzzle: 1 the idea, 2 the piece to move as well. */
	clues: number;
}

/** A shuffled copy, so each visit to a table starts on other puzzles. */
function shuffle<T>(items: T[]): T[] {
	const result = [...items];
	for (let i = result.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[result[i], result[j]] = [result[j], result[i]];
	}
	return result;
}

/** What a keeper says: the whole lesson, translated, as it is written on the wall page by page. */
export interface KeeperSpeech extends ScrollText {
	slug: string;
}

@Component({
	imports: [IconComponent, RouterLink, TPipe],
	templateUrl: './world.component.html',
})
export class WorldComponent {
	private readonly _host = viewChild.required<ElementRef<HTMLElement>>('host');
	private readonly _header = viewChild<ElementRef<HTMLElement>>('header');
	private readonly _card = viewChild<ElementRef<HTMLElement>>('card');
	private _scene: WorldScene | null = null;
	protected readonly count = LESSONS.length;
	protected readonly loading = signal(true);
	protected readonly failed = signal(false);
	protected readonly mode = signal<WalkMode>('paused');
	protected readonly room = signal<(typeof LESSONS)[number] | null>(null);
	/** The keeper the visitor stands next to. */
	protected readonly near = signal<string | null>(null);
	/** What the keeper being talked to says (it is written on the wall); null while nobody talks or it loads. */
	protected readonly speech = signal<KeeperSpeech | null>(null);
	protected readonly pageChoices = PAGE_CHOICES;
	/** How long each page of theory stays on the parchment; kept in this browser. */
	protected readonly pageSeconds = signal(PAGE_CHOICES[0].seconds);
	protected readonly fontChoices = FONT_CHOICES;
	/** The size of the text on the parchment; kept in this browser. */
	protected readonly fontSize = signal(FONT_CHOICES[1].size);
	/** The table the visitor stands at, where C starts a game. */
	protected readonly table = signal<string | null>(null);
	/** The game at a table, while one is played. */
	protected readonly game = signal<TableGameState | null>(null);
	/** Who sits across the board: the master of the room, or its keeper. */
	protected readonly opponent = signal('');
	/** The table where C was pressed: the page asks whether to play or to solve puzzles. */
	protected readonly sitAt = signal<string | null>(null);
	protected readonly sitCard = computed(() => LESSONS.find((card) => card.slug === this.sitAt()) ?? null);
	/** The topic's puzzles at a table, while they are solved. */
	protected readonly puzzles = signal<TablePuzzles | null>(null);
	/** The puzzle on the table; its signals drive the board. */
	protected readonly run = signal<PuzzleRun | null>(null);
	/** What the hints say about the puzzle on the table: its idea, then which piece moves. */
	protected readonly clue = computed(() => {
		const run = this.run();
		return run ? puzzleClue(run) : null;
	});
	/** Reading and puzzles done in each room, and every puzzle solved; kept in this browser. */
	protected readonly progress = signal<WorldProgress>({ rooms: {}, solved: 0 });
	protected readonly roomPuzzles = ROOM_PUZZLES;
	/** The whole temple's share done, in percent. */
	protected readonly templePercent = computed(() => Math.round(templeShare(this.progress(), LESSONS.map((card) => card.slug)) * 100));
	protected readonly rank = computed(() => rankOf(this.progress().solved));
	/** The progress of the room the visitor stands in. */
	protected readonly roomProgress = computed(() => {
		const room = this.room();
		return room ? roomOf(this.progress(), room.slug) : null;
	});
	/** Sitting at a table, for a game or puzzles: the board takes the view. */
	protected readonly seated = computed(() => !!this.game() || !!this.puzzles());
	/** A new rank just reached, shown for a moment. */
	protected readonly rankUp = signal<string | null>(null);
	private _rankUpTimer: ReturnType<typeof setTimeout> | null = null;
	/** The settings window, opened by the gear. */
	protected readonly settingsOpen = signal(false);

	constructor() {
		const i18n = inject(I18nService);
		const progress = inject(TheoryProgressService);
		const engine = inject(EngineService);
		this._engine = engine;
		this._games = inject(GameService);
		// the board at a table is framed between the header and the card, so neither covers it
		effect((onCleanup) => {
			if (!this._sceneReady()) return;
			const host = this._host().nativeElement;
			const header = this._header()?.nativeElement;
			const card = this._card()?.nativeElement;
			if (!header || !card) return;
			const measure = () => {
				const box = host.getBoundingClientRect();
				// the header's own content, not its fading background below it
				const top = Math.max(0, ...[...header.children].map((child) => child.getBoundingClientRect().bottom - box.top));
				const bottom = Math.max(0, box.bottom - card.getBoundingClientRect().top);
				this._scene?.setInsets(Math.round(top + 8), Math.round(bottom + 8));
			};
			const observer = new ResizeObserver(measure);
			for (const element of [host, header, card]) observer.observe(element);
			measure();
			onCleanup(() => observer.disconnect());
		});
		// the candles over the doors follow the progress: lit for a lesson read, blue for its puzzles done
		effect(() => {
			const progress = this.progress();
			if (!this._sceneReady()) return;
			untracked(() => {
				for (const card of LESSONS) {
					const room = roomOf(progress, card.slug);
					this._scene?.setRoomProgress(card.slug, room.read, room.solved >= ROOM_PUZZLES);
				}
			});
		});
		// the puzzle's position goes onto the table whenever it changes
		effect(() => {
			const run = this.run();
			if (!run) return;
			const position = {
				fen: run.fen(),
				color: run.puzzle.side === 'white' ? ('w' as const) : ('b' as const),
				lastMove: run.lastMove(),
				interactive: run.interactive(),
				hint: missedMove(run),
				// the second hint marks the piece that has to move
				clue: run.done() || (this.puzzles()?.clues ?? 0) < 2 ? null : (this.clue()?.from ?? null),
			};
			untracked(() => this._scene?.showPosition(position));
			if (run.done()) untracked(() => this._finishPuzzle(run));
		});
		const zone = inject(NgZone);
		const destroyRef = inject(DestroyRef);
		destroyRef.onDestroy(() => {
			this._scene?.dispose();
			this.run()?.dispose();
			if (this._rankUpTimer) clearTimeout(this._rankUpTimer);
		});

		afterNextRender(() => zone.runOutsideAngular(async () => {
			try {
				const { createWorld } = await import('../../feature/world/world.scene');
				if (destroyRef.destroyed) return;
				this.pageSeconds.set(saved(PAGE_KEY, PAGE_CHOICES.map((choice) => choice.seconds), PAGE_CHOICES[0].seconds));
				this.fontSize.set(saved(FONT_KEY, FONT_CHOICES.map((choice) => choice.size), FONT_CHOICES[1].size));
				zone.run(() => this.progress.set(loadProgress()));
				const created = await createWorld(this._host().nativeElement, {
					pageSeconds: this.pageSeconds(),
					fontSize: this.fontSize(),
					lessons: LESSONS.map((card) => ({
						slug: card.slug,
						title: i18n.t(card.title),
						passed: !!progress.get(card.slug).checked,
						accent: ACCENTS[card.group],
					})),
					heading: i18n.t('Temple of chess'),
					onMode: (mode) => zone.run(() => this.mode.set(mode)),
					onRoom: (slug) => zone.run(() => this.room.set(LESSONS.find((card) => card.slug === slug) ?? null)),
					onNear: (slug) => zone.run(() => this.near.set(slug)),
					onTalk: (slug) => zone.run(() => void this._talk(slug, i18n)),
					onRead: (slug) => zone.run(() => this._markRead(slug)),
					onTable: (slug) => zone.run(() => this.table.set(slug)),
					onSit: (slug) => zone.run(() => this.sitAt.set(slug)),
					onPuzzleMove: (from, to, promotion) => zone.run(() => this.run()?.submit(from, to, promotion)),
					onGame: (state) =>
						zone.run(() => {
							if (state) {
								const card = LESSONS.find((item) => item.slug === state.slug);
								this.opponent.set(card?.inspiredBy ? i18n.t(card.inspiredBy) : i18n.t('Keeper of the room'));
							}
							this.game.set(state);
							// standing up from the table ends the puzzles too
							if (!state) this._stopPuzzles();
						}),
					chooseMove: (slug, fen, history) => keeperMove(engine, slug, fen, history),
					judgeDraw: (slug, fen, history) => keeperAcceptsDraw(engine, slug, fen, history),
				});
				if (destroyRef.destroyed) created.dispose();
				else {
					this._scene = created;
					zone.run(() => this._sceneReady.set(true));
				}
			} catch (error) {
				console.error('Could not open the World.', error);
				if (!destroyRef.destroyed) this.failed.set(true);
			} finally {
				if (!destroyRef.destroyed) this.loading.set(false);
			}
		}));
	}

	/** Loads the lesson's text and its translation, then writes it on the room's wall parchment. */
	private readonly _engine: EngineService;
	/** Set once the 3D scene exists, so effects that drive it run again. */
	private readonly _sceneReady = signal(false);
	private readonly _games: GameService;

	private async _loadPuzzles(card: (typeof LESSONS)[number]): Promise<void> {
		const catalog = await this._games.catalog();
		const current = this.puzzles();
		if (current?.slug !== card.slug) return;
		const pool = shuffle(topicPuzzles(card, catalog?.puzzles ?? []));
		if (!pool.length) {
			this.puzzles.set({ ...current, state: 'failed' });
			return;
		}
		this.puzzles.set({ ...current, pool, index: -1 });
		await this._nextPuzzle();
	}

	private async _nextPuzzle(): Promise<void> {
		const current = this.puzzles();
		if (!current?.pool.length) return;
		const index = (current.index + 1) % current.pool.length;
		this.puzzles.set({ ...current, index, state: 'loading', answer: null, answerPiece: null, answerFrom: null, answerTo: null, clues: 0 });
		this.run()?.dispose();
		this.run.set(null);
		const puzzle = await this._games.puzzle(current.pool[index].id);
		if (this.puzzles()?.slug !== current.slug) return;
		if (!puzzle) {
			this.puzzles.update((value) => value && { ...value, state: 'failed' });
			return;
		}
		// one move to find: a puzzle with a longer line asks only for its first move, the engine's best;
		// the first wrong move ends the puzzle, as in Puzzle practice
		this.run.set(new PuzzleRun({ ...puzzle.puzzle, mode: 'best', target: 1 }, this._engine, true));
		this.puzzles.update((value) => value && { ...value, state: 'solving' });
	}

	private _finishPuzzle(run: PuzzleRun): void {
		const current = this.puzzles();
		if (!current || current.state !== 'solving') return;
		const won = run.won();
		// after a miss, the move that was needed
		const next = run.line?.solution[run.line.played().length];
		const answer = !won && next && run.line ? (run.line.solutionSans[run.line.played().length] ?? next) : null;
		// the piece that had to move, named, so the answer reads without knowing notation
		const piece = answer && next ? new Chess(run.fen()).get(next.slice(0, 2) as Square)?.type : undefined;
		this.puzzles.set({
			...current,
			state: won ? 'solved' : 'missed',
			solved: current.solved + Number(won),
			answer,
			answerPiece: piece ? PIECE_NAMES[piece] : null,
			answerFrom: answer && next ? next.slice(0, 2) : null,
			answerTo: answer && next ? next.slice(2, 4) : null,
		});
		if (won) this._countSolved(current.slug);
	}

	private _markRead(slug: string): void {
		const progress = this.progress();
		const room = roomOf(progress, slug);
		if (room.read) return;
		this._saveProgress({ ...progress, rooms: { ...progress.rooms, [slug]: { ...room, read: true } } });
	}

	/** A puzzle solved at a room's table: it counts for the room and for the rank. */
	private _countSolved(slug: string): void {
		const progress = this.progress();
		const room = roomOf(progress, slug);
		const before = rankOf(progress.solved);
		this._saveProgress({ rooms: { ...progress.rooms, [slug]: { ...room, solved: room.solved + 1 } }, solved: progress.solved + 1 });
		const after = rankOf(progress.solved + 1);
		if (after.level > before.level) {
			this.rankUp.set(after.name);
			if (this._rankUpTimer) clearTimeout(this._rankUpTimer);
			this._rankUpTimer = setTimeout(() => this.rankUp.set(null), 4000);
		}
	}

	private _saveProgress(progress: WorldProgress): void {
		this.progress.set(progress);
		saveProgress(progress);
	}

	/** A room's share done, in percent, for its progress bar. */
	protected roomPercent(slug: string): number {
		return Math.round(roomShare(roomOf(this.progress(), slug)) * 100);
	}

	private _stopPuzzles(): void {
		this.run()?.dispose();
		this.run.set(null);
		this.puzzles.set(null);
	}

	/** The keeper the visitor last asked to talk to, so a slow load does not open an old talk. */
	private _talking: string | null = null;

	private async _talk(slug: string | null, i18n: I18nService): Promise<void> {
		this._talking = slug;
		const previous = this.speech();
		this.speech.set(null);
		if (previous) this._scene?.write(previous.slug, null);
		if (!slug) return;
		const card = LESSONS.find((item) => item.slug === slug);
		const [{ THEORY_LESSONS }] = await Promise.all([
			import('../../feature/theory/lessons'),
			i18n.loadPage(`/i18n/theory/${slug}/`, i18n.language()),
		]);
		const lesson = THEORY_LESSONS.find((item) => item.slug === slug);
		// the visitor may have ended the talk or turned to another keeper meanwhile
		if (!card || !lesson || this._talking !== slug) return;
		this.speech.set({
			slug,
			speaker: card.inspiredBy ? i18n.t(card.inspiredBy) : i18n.t('Keeper of the room'),
			title: i18n.t(card.title),
			blocks: lessonBlocks(lesson, (text) => i18n.t(text)),
		});
		this._scene?.write(slug, this.speech());
	}

	protected setPageSeconds(value: string): void {
		const seconds = Number(value);
		this.pageSeconds.set(seconds);
		localStorage.setItem(PAGE_KEY, String(seconds));
		this._scene?.setPageSeconds(seconds);
	}

	protected setFontSize(size: number): void {
		this.fontSize.set(size);
		localStorage.setItem(FONT_KEY, String(size));
		this._scene?.setFontSize(size);
	}

	/** The choice after C at a table. */
	protected sit(kind: 'game' | 'puzzles'): void {
		const slug = this.sitAt();
		this.sitAt.set(null);
		if (!slug) return;
		if (kind === 'game') {
			this._scene?.startGame(slug);
			return;
		}
		const card = LESSONS.find((item) => item.slug === slug);
		if (!card) return;
		this.puzzles.set({ slug, title: card.title, pool: [], index: 0, solved: 0, state: 'loading', answer: null, answerPiece: null, answerFrom: null, answerTo: null, clues: 0 });
		this._scene?.startPuzzles(slug);
		void this._loadPuzzles(card);
	}

	/** The next hint: first the idea, then the piece that moves. */
	protected takeHint(): void {
		this.puzzles.update((set) => (set && set.state === 'solving' && set.clues < 2 ? { ...set, clues: set.clues + 1 } : set));
	}

	protected nextPuzzle(): void {
		void this._nextPuzzle();
	}

	protected offerDraw(): void {
		this._scene?.offerDraw();
	}

	protected leaveGame(): void {
		this._scene?.leaveGame();
	}

	protected enter(): void {
		this._scene?.enter();
	}
}

/** The whole lesson in the order of its page: note, idea, steps, example, sections, mistakes, checks, takeaway. */
function lessonBlocks(lesson: TheoryLessonBody, t: (text: string) => string): ScrollBlock[] {
	const blocks: ScrollBlock[] = [];
	const plain = (texts: string[] = []) => texts.map((text) => ({ text: t(text) }));
	const section = (item: TheorySection) => {
		blocks.push({
			heading: t(item.heading),
			items: [
				...plain(item.paragraphs),
				...(item.points ?? []).map((text, index) => ({ text: t(text), marker: item.ordered ? `${index + 1}.` : '•' })),
				...plain(item.after),
			],
		});
		item.parts?.forEach(section);
	};
	if (lesson.note) section(lesson.note);
	if (lesson.idea?.length) blocks.push({ heading: t('Main idea'), items: plain(lesson.idea) });
	if (lesson.steps?.length) {
		blocks.push({ heading: t(lesson.stepsHeading ?? 'How to think'), items: lesson.steps.map((text, index) => ({ text: t(text), marker: `${index + 1}.` })) });
	}
	if (lesson.example?.length) blocks.push({ heading: t('Example'), items: plain(lesson.example) });
	lesson.sections?.forEach(section);
	if (lesson.mistakes?.length) {
		blocks.push({ heading: t(lesson.mistakes.length === 1 ? 'Common mistake' : 'Common mistakes'), items: lesson.mistakes.map((text) => ({ text: t(text), marker: '•' })) });
	}
	if (lesson.selfCheck) blocks.push({ heading: t('Check yourself'), items: [{ text: t(lesson.selfCheck.question) }, { text: `— ${t(lesson.selfCheck.answer)}` }] });
	if (lesson.exercise) section(lesson.exercise);
	if (lesson.questions?.length) {
		blocks.push({
			heading: t('Questions to check yourself'),
			items: lesson.questions.flatMap((item, index) => [{ text: t(item.question), marker: `${index + 1}.` }, { text: `— ${t(item.answer)}` }]),
		});
	}
	if (lesson.takeaway) blocks.push({ heading: t('Key takeaway'), items: [{ text: t(lesson.takeaway) }] });
	return blocks.filter((block) => block.items.length || block.heading);
}

/** The keeper's move at the table: an opening line of the master while it lasts, then the engine in their manner. */
async function keeperMove(engine: EngineService, slug: string, fen: string, history: string[]): Promise<string | null> {
	const style = MASTER_STYLES[slug] ?? KEEPER_STYLE;
	const chess = new Chess(fen);
	const book = bookMove(history, chess.turn() === 'w' ? style.white : style.black);
	if (book) {
		try {
			const move = chess.move(book);
			return move.from + move.to + (move.promotion ?? '');
		} catch {
			// not legal here after all: think instead
		}
	}
	const top = await engine.getTopMoves(fen, 4, `go depth ${style.depth}`);
	const black = fen.split(' ')[1] === 'b';
	return pickMove(
		top.map((move) => ({ uci: move.move, san: move.san, score: black ? -move.rawEval : move.rawEval })),
		style,
	);
}

/**
 * Whether the keeper agrees to a draw: when the position is level or worse for them. Masters who like
 * to attack want a clear edge before they give up the fight; the solid ones take a level draw sooner.
 * Nobody agrees in the first moves, unless they are losing.
 */
async function keeperAcceptsDraw(engine: EngineService, slug: string, fen: string, history: string[]): Promise<boolean> {
	const style = MASTER_STYLES[slug] ?? KEEPER_STYLE;
	const [best] = await engine.getTopMoves(fen, 1, `go depth ${Math.max(style.depth, 8)}`);
	if (!best) return true;
	// the visitor is to move, so the keeper's score is the other side of the engine's
	const keeper = fen.split(' ')[1] === 'b' ? best.rawEval : -best.rawEval;
	// how good the keeper's position may be and they still agree
	const limit = style.style === 'attacking' ? -0.6 : style.style === 'solid' ? 0.3 : 0;
	return keeper <= -1.5 || (history.length >= 20 && keeper <= limit);
}

/** After a missed puzzle, the move that was needed: shown on the board in blue. */
function missedMove(run: PuzzleRun): { from: string; to: string } | null {
	if (!run.done() || run.won() || !run.line) return null;
	const next = run.line.solution[run.line.played().length];
	return next ? { from: next.slice(0, 2), to: next.slice(2, 4) } : null;
}

/** The hints for a one-move puzzle: what kind of move it is, and which piece makes it. */
function puzzleClue(run: PuzzleRun): { ideas: string[]; piece: string; from: string } | null {
	const uci = run.puzzle.lines[0]?.uci.split(' ')[0];
	if (!uci) return null;
	const san = run.line?.solutionSans[0] ?? '';
	const ideas: string[] = [];
	// the themes of the whole line, less those about its length ("mate in 3") now that one move is asked
	for (const theme of run.puzzle.themes) if (THEME_LABELS[theme]) ideas.push(THEME_LABELS[theme]);
	if (san.includes('#')) ideas.unshift('The move gives mate');
	else if (san.includes('+')) ideas.unshift('The move gives check');
	if (san.includes('x')) ideas.push('The move captures');
	if (!ideas.length) ideas.push(CATEGORY_LABELS[run.puzzle.category] ?? 'Find the strongest move');
	const type = new Chess(run.puzzle.fen).get(uci.slice(0, 2) as Square)?.type;
	return { ideas: [...new Set(ideas)], piece: PIECE_NAMES[type ?? 'p'], from: uci.slice(0, 2) };
}
