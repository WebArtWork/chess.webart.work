import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, NgZone, signal, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../components/icon/icon.component';
import { I18nService } from '../../feature/i18n/i18n.service';
import { TPipe } from '../../feature/i18n/t.pipe';
import { THEORY_CATALOG, THEORY_GROUPS } from '../../feature/theory/theory.catalog';
import { TheoryProgressService } from '../../feature/theory/theory-progress.service';
import type { TheoryLessonBody, TheorySection } from '../../feature/theory/theory.interface';
import { Chess } from 'chess.js';
import { EngineService } from '../../feature/chess/engine.service';
import type { ScrollBlock, ScrollText, TableGameState, WalkMode, WorldScene } from '../../feature/world/world.scene';
import { bookMove, KEEPER_STYLE, MASTER_STYLES, pickMove } from '../../feature/world/world.styles';
import { topicPuzzles } from '../../feature/world/world.puzzles';
import { GameService } from '../../feature/game/game.service';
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
	/** The settings window, opened by the gear. */
	protected readonly settingsOpen = signal(false);

	constructor() {
		const i18n = inject(I18nService);
		const progress = inject(TheoryProgressService);
		const engine = inject(EngineService);
		this._engine = engine;
		this._games = inject(GameService);
		// the puzzle's position goes onto the table whenever it changes
		effect(() => {
			const run = this.run();
			if (!run) return;
			const position = {
				fen: run.fen(),
				color: run.puzzle.side === 'white' ? ('w' as const) : ('b' as const),
				lastMove: run.lastMove(),
				interactive: run.interactive(),
			};
			untracked(() => this._scene?.showPosition(position));
			if (run.done()) untracked(() => this._finishPuzzle(run));
		});
		const zone = inject(NgZone);
		const destroyRef = inject(DestroyRef);
		destroyRef.onDestroy(() => {
			this._scene?.dispose();
			this.run()?.dispose();
		});

		afterNextRender(() => zone.runOutsideAngular(async () => {
			try {
				const { createWorld } = await import('../../feature/world/world.scene');
				if (destroyRef.destroyed) return;
				this.pageSeconds.set(saved(PAGE_KEY, PAGE_CHOICES.map((choice) => choice.seconds), PAGE_CHOICES[0].seconds));
				this.fontSize.set(saved(FONT_KEY, FONT_CHOICES.map((choice) => choice.size), FONT_CHOICES[1].size));
				const created = await createWorld(this._host().nativeElement, {
					pageSeconds: this.pageSeconds(),
					fontSize: this.fontSize(),
					lessons: LESSONS.map((card) => ({
						slug: card.slug,
						title: i18n.t(card.title),
						passed: !!progress.get(card.slug).checked,
						accent: ACCENTS[card.group],
						master: card.inspiredBy && i18n.t(card.inspiredBy),
					})),
					heading: i18n.t('Temple of chess'),
					onMode: (mode) => zone.run(() => this.mode.set(mode)),
					onRoom: (slug) => zone.run(() => this.room.set(LESSONS.find((card) => card.slug === slug) ?? null)),
					onNear: (slug) => zone.run(() => this.near.set(slug)),
					onTalk: (slug) => zone.run(() => void this._talk(slug, i18n)),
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
				else this._scene = created;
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
		this.puzzles.set({ ...current, index, state: 'loading', answer: null });
		this.run()?.dispose();
		this.run.set(null);
		const puzzle = await this._games.puzzle(current.pool[index].id);
		if (this.puzzles()?.slug !== current.slug) return;
		if (!puzzle) {
			this.puzzles.update((value) => value && { ...value, state: 'failed' });
			return;
		}
		// one answer, played move by move; the first wrong move ends the puzzle, as in Puzzle practice
		this.run.set(new PuzzleRun(puzzle.puzzle, this._engine, true));
		this.puzzles.update((value) => value && { ...value, state: 'solving' });
	}

	private _finishPuzzle(run: PuzzleRun): void {
		const current = this.puzzles();
		if (!current || current.state !== 'solving') return;
		const won = run.won();
		// after a miss, the move that was needed
		const next = run.line?.solution[run.line.played().length];
		const answer = !won && next && run.line ? (run.line.solutionSans[run.line.played().length] ?? next) : null;
		this.puzzles.set({ ...current, state: won ? 'solved' : 'missed', solved: current.solved + Number(won), answer });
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
		this.puzzles.set({ slug, title: card.title, pool: [], index: 0, solved: 0, state: 'loading', answer: null });
		this._scene?.startPuzzles(slug);
		void this._loadPuzzles(card);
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
