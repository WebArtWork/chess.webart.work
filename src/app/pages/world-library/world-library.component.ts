import { afterNextRender, Component, DestroyRef, ElementRef, inject, NgZone, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18nService } from '../../feature/i18n/i18n.service';
import { TPipe } from '../../feature/i18n/t.pipe';
import { THEORY_CATALOG, THEORY_GROUPS } from '../../feature/theory/theory.catalog';
import { TheoryProgressService } from '../../feature/theory/theory-progress.service';
import type { LibraryScene } from '../../feature/world/library.scene';

/** The lessons in the order of the Theory page: by block, then as listed. */
const LESSONS = THEORY_GROUPS.flatMap((group) => THEORY_CATALOG.filter((card) => card.group === group.value));

/** The World's library: a Greek hall with a door to every theory lesson. */
@Component({
	imports: [RouterLink, TPipe],
	templateUrl: './world-library.component.html',
})
export class WorldLibraryComponent {
	private readonly _host = viewChild.required<ElementRef<HTMLElement>>('host');
	private readonly _router = inject(Router);
	private readonly _zone = inject(NgZone);
	protected readonly count = LESSONS.length;
	protected readonly loading = signal(true);
	protected readonly failed = signal(false);

	constructor() {
		const i18n = inject(I18nService);
		const progress = inject(TheoryProgressService);
		let scene: LibraryScene | null = null;
		let destroyed = false;
		inject(DestroyRef).onDestroy(() => {
			destroyed = true;
			scene?.dispose();
		});
		afterNextRender(async () => {
			try {
				const { createLibrary } = await import('../../feature/world/library.scene');
				const created = await createLibrary(this._host().nativeElement, {
					doors: LESSONS.map((card) => ({
						slug: card.slug,
						title: i18n.t(card.title),
						passed: !!progress.get(card.slug).checked,
					})),
					heading: i18n.t('Library'),
					reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
					onOpen: (slug) => this._zone.run(() => void this._router.navigate(['/theory', slug])),
				});
				// the user may have left while Three.js was loading
				if (destroyed) created.dispose();
				else scene = created;
			} catch (error) {
				// e.g. WebGL turned off or not supported
				console.error('Could not open the library.', error);
				this.failed.set(true);
			} finally {
				this.loading.set(false);
			}
		});
	}
}
