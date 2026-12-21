import { DOCUMENT } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, NgZone, signal, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../components/icon/icon.component';
import { I18nService, I18nVars } from '../../feature/i18n/i18n.service';
import { TPipe } from '../../feature/i18n/t.pipe';
import { THEORY_CATALOG, THEORY_GROUPS } from '../../feature/theory/theory.catalog';
import { TheoryProgressService } from '../../feature/theory/theory-progress.service';
import type { TheoryLessonBody, TheorySection } from '../../feature/theory/theory.interface';
import { Chess, Square } from 'chess.js';
import { EngineService } from '../../feature/chess/engine.service';
import type { ScrollBlock, ScrollText, TableGameState, WalkMode, WorldScene } from '../../feature/world/world.scene';
import { bookMove, KEEPER_STYLE, MASTER_STYLES, pickMove } from '../../feature/world/world.styles';
import { topicPuzzles } from '../../feature/world/world.puzzles';
import { CoinsService } from '../../feature/coins/coins.service';
import { loadProgress, loadSeen, RANK_REWARD, rankOf, saveSeen, TEMPLE_REWARD, ROOM_PUZZLES, roomOf, roomShare, saveProgress, templeShare, WorldProgress } from '../../feature/world/world.progress';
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

/** Reorders puzzles so two from the same game do not come one after the other: their positions look alike. */
function spreadGames(puzzles: CatalogPuzzle[]): CatalogPuzzle[] {
	const left = [...puzzles];
	const result: CatalogPuzzle[] = [];
	while (left.length) {
		const previous = result.at(-1)?.game;
		const index = Math.max(0, left.findIndex((puzzle) => puzzle.game !== previous));
		result.push(...left.splice(index, 1));
	}
	return result;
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
	/** Coins just given, and what for, shown for a moment. */
	protected readonly reward = signal<{ title: string; amount: number } | null>(null);
	private _rewardTimer: ReturnType<typeof setTimeout> | null = null;
	/** A new rank just reached, shown for a moment. */
	protected readonly rankUp = signal<string | null>(null);
	protected readonly rankReward = RANK_REWARD;
	private _rankUpTimer: ReturnType<typeof setTimeout> | null = null;
	/** The settings window, opened by the gear. */
	protected readonly settingsOpen = signal(false);
	private readonly _i18n = inject(I18nService);
	private readonly _document = inject(DOCUMENT);
	private readonly _section = viewChild.required<ElementRef<HTMLElement>>('section');
	/** The World fills the screen, without the app's top bar and footer. */
	protected readonly full = signal(false);
	/** A phone or a tablet: walking by a thumb joystick, buttons instead of keys. */
	protected readonly touch = signal(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
	/** The browser can show the temple in a VR headset. */
	protected readonly vrReady = signal(false);
	/** The headset is on: the page is not seen, and the panel floats in front of the eyes. */
	protected readonly vr = signal(false);
	/** The height of the card at the bottom, so the touch controls sit above it. */
	protected readonly cardHeight = signal(0);
	/** The thumb joystick: how far it is pushed, each from -1 to 1. */
	protected readonly joy = signal({ x: 0, y: 0 });
	private _joyId: number | null = null;
	/** What the floating panel in VR says: where you are, what the buttons do. */
	protected readonly vrLines = computed(() => this._vrLines());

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
				this.cardHeight.set(Math.round(bottom));
				this._scene?.setInsets(Math.round(top + 8), Math.round(bottom + 8));
			};
			const observer = new ResizeObserver(measure);
			for (const element of [host, header, card]) observer.observe(element);
			measure();
			onCleanup(() => observer.disconnect());
		});
		// the whole temple done: 100 coins, once, shown on the Dashboard
		const coins = inject(CoinsService);
		effect(() => {
			const progress = this.progress();
			if (progress.rewarded || templeShare(progress, LESSONS.map((card) => card.slug)) < 1) return;
			untracked(() => {
				coins.add(TEMPLE_REWARD);
				this._saveProgress({ ...progress, rewarded: true });
				this._showReward('The temple is complete!', TEMPLE_REWARD);
			});
		});
		// every new rank level: 50 coins, once per level. Levels reached before this reward existed are
		// paid on the next visit
		effect(() => {
			const progress = this.progress();
			const level = rankOf(progress.solved).level;
			const paid = progress.rankPaid ?? 1;
			if (level <= paid) return;
			untracked(() => {
				const amount = (level - paid) * RANK_REWARD;
				coins.add(amount);
				this._saveProgress({ ...progress, rankPaid: level });
				// a rank just reached says so in its own message, with the coins
				if (!this.rankUp()) this._showReward('Coins for your ranks in the temple', amount);
			});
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
		// in VR the page is not seen: its state goes onto the panel in front of the eyes
		effect(() => {
			const lines = this.vrLines();
			if (!this._sceneReady()) return;
			untracked(() => this._scene?.setVrText(lines));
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
		// Esc leaves the browser's full screen: the page follows
		const onFullscreenChange = () => {
			if (!this._document.fullscreenElement && this.full()) this.full.set(false);
		};
		this._document.addEventListener('fullscreenchange', onFullscreenChange);
		destroyRef.onDestroy(() => {
			this._document.removeEventListener('fullscreenchange', onFullscreenChange);
			if (this._document.fullscreenElement) void this._document.exitFullscreen().catch(() => undefined);
		});
		destroyRef.onDestroy(() => {
			this._scene?.dispose();
			this.run()?.dispose();
			if (this._rankUpTimer) clearTimeout(this._rankUpTimer);
			if (this._rewardTimer) clearTimeout(this._rewardTimer);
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
					onVR: (active) => zone.run(() => this.vr.set(active)),
					onVrSit: (slug, kind) =>
						zone.run(() => {
							this.sitAt.set(slug);
							this.sit(kind);
						}),
					onVrAction: (action) => zone.run(() => this._vrAction(action)),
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
					void created.vrSupported().then((supported) => zone.run(() => this.vrReady.set(supported)));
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
		const topic = topicPuzzles(card, catalog?.puzzles ?? []);
		// the puzzles not seen yet; once the whole topic has been seen, it starts over in a new order
		const seen = loadSeen();
		let fresh = topic.filter((puzzle) => !seen.has(puzzle.id));
		if (!fresh.length) {
			for (const puzzle of topic) seen.delete(puzzle.id);
			saveSeen(seen);
			fresh = topic;
		}
		const pool = spreadGames(shuffle(fresh));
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
		const index = current.index + 1;
		// every puzzle of this sitting has been shown: the topic's unseen ones, or all of them again
		if (index >= current.pool.length) {
			const card = LESSONS.find((item) => item.slug === current.slug);
			if (card) await this._loadPuzzles(card);
			return;
		}
		this.puzzles.set({ ...current, index, state: 'loading', answer: null, answerPiece: null, answerFrom: null, answerTo: null, clues: 0 });
		this.run()?.dispose();
		this.run.set(null);
		const id = current.pool[index].id;
		const seen = loadSeen();
		seen.add(id);
		saveSeen(seen);
		const puzzle = await this._games.puzzle(id);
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

	private _showReward(title: string, amount: number): void {
		this.reward.set({ title, amount });
		if (this._rewardTimer) clearTimeout(this._rewardTimer);
		this._rewardTimer = setTimeout(() => this.reward.set(null), 6000);
	}

	/** A puzzle solved at a room's table: it counts for the room and for the rank. */
	private _countSolved(slug: string): void {
		const progress = this.progress();
		const room = roomOf(progress, slug);
		const before = rankOf(progress.solved);
		this._saveProgress({ ...progress, rooms: { ...progress.rooms, [slug]: { ...room, solved: room.solved + 1 } }, solved: progress.solved + 1 });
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

	/**
	 * Full screen: the section covers the page, and the browser's own full screen goes on top where it
	 * exists (not on iPhone, where the cover alone still hides the top bar).
	 */
	protected toggleFull(): void {
		const on = !this.full();
		this.full.set(on);
		if (on) this._section().nativeElement.requestFullscreen?.().catch(() => undefined);
		else if (this._document.fullscreenElement) void this._document.exitFullscreen().catch(() => undefined);
	}

	protected enterVR(): void {
		this._scene?.enterVR().catch((error) => console.error('Could not start VR.', error));
	}

	/** The talk key for a thumb. */
	protected interact(): void {
		this._scene?.interact();
	}

	/** The sit key for a thumb. */
	protected sitDown(): void {
		this._scene?.sit();
	}

	protected turnPage(direction: 1 | -1): void {
		this._scene?.turnPage(direction);
	}

	protected pause(): void {
		this._scene?.pause();
	}

	protected joyDown(event: PointerEvent): void {
		this._joyId = event.pointerId;
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		this.joyMove(event);
	}

	protected joyMove(event: PointerEvent): void {
		if (event.pointerId !== this._joyId) return;
		const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
		let x = (event.clientX - (box.left + box.width / 2)) / (box.width / 2);
		let y = -(event.clientY - (box.top + box.height / 2)) / (box.height / 2);
		const length = Math.hypot(x, y);
		if (length > 1) {
			x /= length;
			y /= length;
		}
		this.joy.set({ x, y });
		// a small dead zone, so a resting thumb does not drift
		this._scene?.setMove(length < 0.12 ? 0 : x, length < 0.12 ? 0 : y);
	}

	protected joyUp(event: PointerEvent): void {
		if (event.pointerId !== this._joyId) return;
		this._joyId = null;
		this.joy.set({ x: 0, y: 0 });
		this._scene?.setMove(0, 0);
	}

	/** VR: A and X at the table, as the buttons on the page do. */
	private _vrAction(action: 'primary' | 'secondary'): void {
		const set = this.puzzles();
		if (set) {
			if (action === 'primary') {
				if (set.state === 'solving') this.takeHint();
				else if (set.state === 'solved' || set.state === 'missed') this.nextPuzzle();
			} else if (set.state === 'solving') this.nextPuzzle();
			return;
		}
		if (action === 'primary' && this.game()?.canOfferDraw) this.offerDraw();
	}

	private _vrLines(): string[] {
		const t = (text: string, vars?: I18nVars) => this._i18n.t(text, vars);
		const set = this.puzzles();
		const played = this.game();
		if (set) {
			const state =
				set.state === 'loading'
					? t('Setting up the position…')
					: set.state === 'failed'
						? t('Could not load the puzzles')
						: set.state === 'solved'
							? t('Solved!')
							: set.state === 'missed'
								? set.answer
									? t('Not this time. The move was {move}', { move: set.answer })
									: t('Not this time')
								: t(this.run()?.puzzle?.side === 'white' ? 'White to move: find the best move' : 'Black to move: find the best move');
			const lines = [t('Puzzles: {topic}', { topic: t(set.title) }), state];
			const hint = this.clue();
			if (set.state === 'solving' && set.clues && hint) {
				lines.push(`${t('Idea:')} ${hint.ideas.map((idea) => t(idea)).join(' · ')}`);
				if (set.clues > 1) lines.push(t('{piece} on {square}, ringed in orange', { piece: t(hint.piece), square: hint.from }));
			}
			lines.push(t(set.state === 'solving' ? 'Trigger: move a piece · A: hint · X: skip · B: stand up' : set.state === 'solved' || set.state === 'missed' ? 'A: next puzzle · B: stand up' : 'B: stand up'));
			return lines;
		}
		if (played) {
			const name = this.opponent();
			const turn =
				played.turn === 'over'
					? played.result === 'win'
						? t('You won!')
						: played.result === 'loss'
							? t(played.reason === 'resigned' ? 'You gave up the game' : '{name} won', { name })
							: t(played.reason === 'agreed' ? 'Draw agreed' : 'Draw')
					: played.turn === 'keeper'
						? t('{name} is thinking…', { name })
						: played.draw === 'pending'
							? t('{name} is thinking about your draw offer…', { name })
							: played.draw === 'declined'
								? t('{name} declined the draw. Your move', { name })
								: t(played.check ? 'Check! Your move' : 'Your move: point at a piece, then its square');
			return [
				t(played.color === 'w' ? 'You play White against {name}' : 'You play Black against {name}', { name }),
				turn,
				t(played.turn === 'over' ? 'B: stand up' : 'Trigger: move a piece · A: offer a draw · B: stand up'),
			];
		}
		const lines = [this.room() ? t(this.room()!.title) : t('Temple of chess')];
		const near = this.near();
		if (this.table()) lines.push(t('B: solve puzzles · Y: play a game'));
		if (near) lines.push(t(this.speech()?.slug === near ? 'A: end the talk · X: next page' : 'A: talk to the keeper'));
		lines.push(t('Left stick: walk · Right stick: turn'));
		return lines;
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
