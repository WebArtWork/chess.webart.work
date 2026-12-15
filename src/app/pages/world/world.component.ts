import { afterNextRender, Component, DestroyRef, ElementRef, inject, NgZone, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18nService } from '../../feature/i18n/i18n.service';
import { TPipe } from '../../feature/i18n/t.pipe';
import { THEORY_CATALOG, THEORY_GROUPS } from '../../feature/theory/theory.catalog';
import { TheoryProgressService } from '../../feature/theory/theory-progress.service';
import type { WalkMode, WorldScene } from '../../feature/world/world.scene';

const ACCENTS = { fundamentals: 0x8f4934, masters: 0x3f6158, ukrainian: 0x3d536f, openings: 0x8b652f };
const LESSONS = THEORY_GROUPS.flatMap((group) => THEORY_CATALOG.filter((card) => card.group === group.value));

@Component({
	imports: [RouterLink, TPipe],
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

	constructor() {
		const i18n = inject(I18nService);
		const progress = inject(TheoryProgressService);
		const router = inject(Router);
		const zone = inject(NgZone);
		const destroyRef = inject(DestroyRef);
		destroyRef.onDestroy(() => this._scene?.dispose());

		afterNextRender(() => zone.runOutsideAngular(async () => {
			try {
				const { createWorld } = await import('../../feature/world/world.scene');
				if (destroyRef.destroyed) return;
				const created = await createWorld(this._host().nativeElement, {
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
					onOpen: (slug) => zone.run(() => void router.navigate(['/theory', slug])),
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

	protected enter(): void {
		this._scene?.enter();
	}
}
