import { afterNextRender, Component, DestroyRef, ElementRef, inject, NgZone, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18nService } from '../../feature/i18n/i18n.service';
import { TPipe } from '../../feature/i18n/t.pipe';
import type { WorldScene } from '../../feature/world/world.scene';

/** The World: a 3D island with a giant chessboard. Reached from the Online page, not from the bar. */
@Component({
	imports: [RouterLink, TPipe],
	templateUrl: './world.component.html',
})
export class WorldComponent {
	private readonly _host = viewChild.required<ElementRef<HTMLElement>>('host');
	protected readonly loading = signal(true);
	protected readonly failed = signal(false);

	constructor() {
		const i18n = inject(I18nService);
		const router = inject(Router);
		const zone = inject(NgZone);
		let scene: WorldScene | null = null;
		let destroyed = false;
		inject(DestroyRef).onDestroy(() => {
			destroyed = true;
			scene?.dispose();
		});
		afterNextRender(async () => {
			try {
				const { createWorld } = await import('../../feature/world/world.scene');
				const created = await createWorld(this._host().nativeElement, {
					reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
					libraryLabel: i18n.t('Library'),
					onLibrary: () => zone.run(() => void router.navigate(['/world/library'])),
				});
				// the user may have left while Three.js was loading
				if (destroyed) created.dispose();
				else scene = created;
			} catch (error) {
				// e.g. WebGL turned off or not supported
				console.error('Could not open the World.', error);
				this.failed.set(true);
			} finally {
				this.loading.set(false);
			}
		});
	}
}
