import { Observable, shareReplay } from 'rxjs';
import { FieldOption } from '../models/field-option.model';

/**
 * Cache de opções por chave serializada de parâmetros.
 * Cada instância do cache é scoped ao componente (ou linha do FormArray).
 */
export class OptionsCache {
  private readonly cache = new Map<string, Observable<FieldOption[]>>();

  get(params: Record<string, unknown>): Observable<FieldOption[]> | undefined {
    return this.cache.get(this.toKey(params));
  }

  set(params: Record<string, unknown>, obs$: Observable<FieldOption[]>): Observable<FieldOption[]> {
    const keyed$ = obs$.pipe(shareReplay(1));
    this.cache.set(this.toKey(params), keyed$);
    return keyed$;
  }

  clear(): void {
    this.cache.clear();
  }

  private toKey(params: Record<string, unknown>): string {
    return JSON.stringify(params, Object.keys(params).sort());
  }
}
