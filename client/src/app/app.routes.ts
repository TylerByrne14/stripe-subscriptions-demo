import { Routes } from '@angular/router';

// Each page is lazy-loaded, so the pricing page doesn't download Checkout's code.
// Unknown paths fall back to pricing rather than a blank page.
export const routes: Routes = [
  {
    path: '',
    title: 'Sightline · Plans',
    loadComponent: () => import('./pages/pricing/pricing').then((m) => m.Pricing),
  },
  {
    path: 'checkout/:lookupKey',
    title: 'Sightline · Checkout',
    loadComponent: () => import('./pages/checkout/checkout').then((m) => m.Checkout),
  },
  {
    path: 'return',
    title: 'Sightline · Welcome',
    loadComponent: () => import('./pages/return/return').then((m) => m.Return),
  },
  {
    path: 'account',
    title: 'Sightline · Account',
    loadComponent: () => import('./pages/account/account').then((m) => m.Account),
  },
  { path: '**', redirectTo: '' },
];
