import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/**
 * Featherweight root application shell.
 * Keeps public SEO routes (/, /resources, educational guides, trust pages)
 * completely decoupled from the heavy clinical workspace (/screen) and its services.
 */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet],
  template: `<router-outlet />`,
})
export class AppShell {}
