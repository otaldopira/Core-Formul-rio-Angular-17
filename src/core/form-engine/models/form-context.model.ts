import { FormGroup } from '@angular/forms';

/**
 * Contexto injetado nas funções de regra (visible, enabled, required, validators, options).
 *
 * Disponível em qualquer RuleValue do tipo função:
 *   visible: (ctx) => ctx.getValue('tipo') === 'A'
 *
 * Em campos de FormArray, `rawForm` é o FormGroup da linha
 * e `rootForm` é o FormGroup raiz do formulário inteiro.
 */
export interface FormContext {
  /** FormGroup da linha atual (igual a rootForm quando fora de um FormArray) */
  rawForm: FormGroup;

  /** FormGroup raiz do formulário completo */
  rootForm: FormGroup;

  /**
   * Retorna o valor atual de um campo pelo seu key.
   * Em campos de FormArray, busca dentro da linha atual.
   * Para acessar o formulário raiz de dentro de uma linha: ctx.rootForm.get('campo')?.value
   */
  getValue<T = unknown>(key: string): T;

  /**
   * Índice da linha no FormArray.
   * Disponível apenas dentro de campos de FormArray (undefined nos demais).
   */
  rowIndex?: number;
}
