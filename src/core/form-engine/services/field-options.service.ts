import { Injectable, WritableSignal, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { FieldOption } from '../models/field-option.model';
import { OptionsSource } from '../models/options-source.model';
import { FormContext } from '../models/form-context.model';
import { OptionsCache } from '../utils/memoize-options.util';

@Injectable({ providedIn: 'root' })
export class FieldOptionsService {
  private readonly http = inject(HttpClient);

  /** Cria um cache de opções scoped por instância (componente ou linha de FormArray) */
  createCache(): OptionsCache {
    return new OptionsCache();
  }

  /**
   * Faz a requisição HTTP para buscar opções, usando cache por parâmetros.
   *
   * O signal `loading` é atualizado automaticamente (true durante a requisição, false ao concluir).
   * Em caso de erro, emite [] e loga no console sem quebrar o fluxo.
   *
   * @param source  - Configuração da fonte de dados (endpoint, params, map)
   * @param ctx     - Contexto do formulário para resolução de parâmetros dinâmicos
   * @param loading - Signal de loading a ser controlado durante a requisição
   * @param cache   - Cache de opções para evitar requisições duplicadas
   */
  fetch(
    source: OptionsSource,
    ctx: FormContext,
    loading: WritableSignal<boolean>,
    cache: OptionsCache,
  ): Observable<FieldOption[]> {
    const params = source.params ? source.params(ctx) : {};
    const cached = cache.get(params);
    if (cached) return cached;

    const obs$ = this.doRequest(source, params, loading);
    return cache.set(params, obs$);
  }

  private doRequest(
    source: OptionsSource,
    params: Record<string, unknown>,
    loading: WritableSignal<boolean>,
  ): Observable<FieldOption[]> {
    return new Observable<FieldOption[]>((subscriber) => {
      loading.set(true);

      const request$ = source.method === 'POST'
        ? this.http.post<unknown>(source.endpoint, params)
        : this.http.get<unknown>(source.endpoint, { params: params as Record<string, string> });

      const sub = request$.subscribe({
        next: (response) => {
          loading.set(false);
          const options = source.map ? source.map(response) : (response as FieldOption[]);
          subscriber.next(options);
          subscriber.complete();
        },
        error: (err) => {
          loading.set(false);
          console.error(`[FormEngine] Erro ao carregar opções de "${source.endpoint}"`, err);
          subscriber.next([]);
          subscriber.complete();
        },
      });

      return () => sub.unsubscribe();
    });
  }
}
