import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { SeoService } from '../services/seo.service';

@Component({
  selector: 'app-not-found',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatIconModule],
  template: `
    <div class="min-h-screen flex flex-col bg-[#f7faf9] text-slate-900 font-sans antialiased">
      <header class="bg-white border-b border-slate-200">
        <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 min-h-[64px] flex items-center justify-between gap-4">
          <a routerLink="/" class="flex items-center gap-2.5 whitespace-nowrap py-2">
            <div class="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center">
              <mat-icon class="text-xl">local_hospital</mat-icon>
            </div>
            <span class="font-bold text-lg text-slate-900 tracking-tight">Prescription Screen</span>
          </a>

          <a
            routerLink="/"
            class="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors whitespace-nowrap">
            <span>Free Medication Checker</span>
            <mat-icon class="text-base">arrow_forward</mat-icon>
          </a>
        </div>
      </header>

      <main class="flex-1 flex items-center justify-center px-4 py-16">
        <div class="max-w-xl w-full rounded-2xl bg-white border border-slate-200 p-8 sm:p-10 text-center space-y-5 shadow-sm">
          <div class="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <mat-icon class="text-3xl">search_off</mat-icon>
          </div>
          <div class="space-y-2">
            <p class="text-sm font-semibold text-teal-800 uppercase tracking-wide">404 &middot; Page Not Found</p>
            <h1 class="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              We couldn’t find that page
            </h1>
            <p class="text-base text-slate-600 leading-relaxed">
              The link may have moved or been mistyped. You can start a free medication safety screen or browse our evidence-based patient guides below.
            </p>
          </div>

          <div class="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
            <a
              routerLink="/"
              class="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold text-base transition-colors">
              <mat-icon class="text-lg">medication</mat-icon>
              <span>Go to Free Checker</span>
            </a>
            <a
              routerLink="/resources"
              class="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 font-semibold text-base transition-colors">
              <mat-icon class="text-lg text-teal-700">menu_book</mat-icon>
              <span>Browse All Guides</span>
            </a>
          </div>

          <div class="pt-4 border-t border-slate-200 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-teal-800 font-medium">
            <a routerLink="/methodology" class="hover:underline">Methodology</a>
            <a routerLink="/editorial-policy" class="hover:underline">Editorial Policy</a>
            <a routerLink="/privacy-policy" class="hover:underline">Privacy Policy</a>
          </div>
        </div>
      </main>
    </div>
  `,
})
export class NotFoundPage implements OnInit {
  private readonly seo = inject(SeoService);

  ngOnInit(): void {
    this.seo.applyRouteSeo({
      title: 'Page Not Found (404) | Prescription Screen',
      description: 'The requested page could not be found on Prescription Screen.',
      path: '/',
      robots: 'noindex, nofollow',
      jsonLd: null,
    });
  }
}
