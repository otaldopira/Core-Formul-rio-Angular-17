import { Signal, WritableSignal } from '@angular/core';
import { Observable } from 'rxjs';
import { FieldOption } from './field-option.model';

/**
 * Estado reativo de um campo do formulário.
 *
 * Todos os valores são Signals — o template Angular lê diretamente com () e
 * a re-renderização acontece apenas quando o valor do signal muda.
 *
 * Uso no template:
 *   @if (state.visible()) { ... }
 *   [disabled]="!state.enabled()"
 */
export interface FieldState {
  /** Campo visível na tela? */
  visible: Signal<boolean>;

  /** Campo habilitado para interação? */
  enabled: Signal<boolean>;

  /** Campo obrigatório? */
  required: Signal<boolean>;

  /**
   * Observable de opções para select/multiselect.
   * null quando o campo não possui opções (ex: campo de texto).
   * Use com async pipe: (state.options$ | async) ?? []
   */
  options$: Observable<FieldOption[]> | null;

  /** true enquanto a API de opções está sendo carregada */
  optionsLoading: WritableSignal<boolean>;
}

/**
 * Estado de uma linha de FormArray.
 * Cada linha tem seu próprio FormGroup e estados de campo isolados.
 */
export interface ArrayRowState {
  /** FormGroup desta linha */
  rowForm: import('@angular/forms').FormGroup;

  /** Posição da linha no array (começa em 0) */
  rowIndex: number;

  /** Estado reativo dos campos desta linha (isolado das outras linhas) */
  fieldStates: ReadonlyMap<string, FieldState>;
}
