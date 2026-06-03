import { Injectable, signal } from '@angular/core';

/** Conta as chamadas feitas ao mock de API — usado no painel de performance */
@Injectable({ providedIn: 'root' })
export class MockApiCounterService {
  readonly callCount = signal(0);
  increment(): void { this.callCount.update(c => c + 1); }
  reset(): void { this.callCount.set(0); }
}
