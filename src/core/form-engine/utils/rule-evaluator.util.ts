import { AbstractControl, FormGroup } from '@angular/forms';
import { Observable, NEVER, merge } from 'rxjs';
import { debounceTime, startWith } from 'rxjs/operators';

import { RuleValue } from '../models/field-config.model';
import { FormContext } from '../models/form-context.model';

// ─────────────────────────────────────────────────────────────────────────────
// Avaliação de regras
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Avalia uma RuleValue e retorna o valor resultante.
 *
 * Funciona com as três formas de RuleValue:
 *   - Estático: retorna o valor diretamente
 *   - Função: chama passando o contexto
 *   - { dependsOn, evaluate }: chama evaluate passando o contexto
 *
 * Retorna `fallback` quando a regra for undefined ou null.
 */
export function evaluateRule<T>(rule: RuleValue<T> | undefined, ctx: FormContext, fallback: T): T {
  if (rule === undefined || rule === null) return fallback;
  if (typeof rule === 'function') return (rule as (ctx: FormContext) => T)(ctx);
  if (isOptimizedRule<T>(rule)) return rule.evaluate(ctx);
  return rule as T;
}

// ─────────────────────────────────────────────────────────────────────────────
// Análise de regras — usados pelo engine para construir subscriptions mínimas
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Retorna true para regras que não precisam de subscription (valores estáticos).
 *
 * O engine usa isso para não criar subscriptions desnecessárias —
 * um `required: true` não precisa ouvir nenhum campo.
 */
export function isStaticRule<T>(rule: RuleValue<T> | undefined): boolean {
  if (rule === undefined || rule === null) return true;
  return typeof rule !== 'function' && !isOptimizedRule(rule);
}

/**
 * Retorna a chave de agrupamento de trigger desta regra.
 *
 * O engine agrupa regras com a mesma chave em uma única subscription,
 * minimizando o número total de observables ativos.
 *
 * Valores possíveis:
 *   null          → regra estática, sem subscription
 *   '__form__'    → ouve todo o formulário (Forma 2: função pura)
 *   'campo1,...'  → ouve apenas os campos declarados (Forma 3: dependsOn)
 */
export function getRuleTriggerKey<T>(rule: RuleValue<T> | undefined): string | null {
  if (isStaticRule(rule)) return null;
  if (isOptimizedRule(rule as RuleValue<T>)) {
    return [...(rule as { dependsOn: string[] }).dependsOn].sort().join(',');
  }
  return '__form__';
}

/**
 * Cria o Observable que dispara quando a regra precisa ser reavaliada.
 *
 * - Regra estática   → null (sem observable)
 * - Função pura      → scopeForm.valueChanges (qualquer campo)
 * - Com dependsOn    → merge dos campos declarados (apenas eles)
 *
 * O `debounceTime(0)` agrupa mudanças simultâneas em um único disparo,
 * evitando avaliações duplas quando dois campos mudam ao mesmo tempo
 * (ex: reset de campo A que dispara mudança em campo B).
 */
export function buildRuleTrigger$<T>(
  rule: RuleValue<T> | undefined,
  scopeForm: FormGroup,
): Observable<unknown> | null {
  const key = getRuleTriggerKey(rule);
  if (key === null) return null;

  if (key === '__form__') {
    return scopeForm.valueChanges.pipe(startWith(null), debounceTime(0));
  }

  // Forma 3: subscribe apenas nos campos declarados em dependsOn
  const depKeys = (rule as { dependsOn: string[] }).dependsOn;
  const controls = depKeys
    .map(k => scopeForm.get(k))
    .filter((c): c is AbstractControl => c !== null);

  // NEVER: nenhum dos campos existe no form (schema incorreto ou campo ainda não existe)
  if (!controls.length) return NEVER;

  return merge(...controls.map(c => c.valueChanges)).pipe(debounceTime(0));
}

/**
 * Combina os triggers de múltiplas regras em um único Observable.
 *
 * Usado para agrupar `required` e `validators` em uma subscription só,
 * já que ambos acabam chamando control.setValidators().
 *
 * Estratégia:
 *   - Se alguma regra é full-form (Forma 2), o resultado também é full-form.
 *   - Se todas têm dependsOn, faz a union dos campos e cria um trigger combinado.
 *   - Se todas são estáticas, retorna null.
 */
export function buildCombinedTrigger$<T>(
  rules: Array<RuleValue<T> | undefined>,
  scopeForm: FormGroup,
): Observable<unknown> | null {
  const nonStatic = rules.filter(r => !isStaticRule(r));
  if (!nonStatic.length) return null;

  const hasFullFormRule = nonStatic.some(r => getRuleTriggerKey(r) === '__form__');
  if (hasFullFormRule) {
    // Não há ganho em otimizar: ao menos uma regra ouve o form inteiro
    return scopeForm.valueChanges.pipe(startWith(null), debounceTime(0));
  }

  // Todas têm dependsOn: combina os campos sem duplicatas
  const allDepKeys = new Set<string>();
  for (const rule of nonStatic) {
    if (isOptimizedRule(rule)) {
      (rule as { dependsOn: string[] }).dependsOn.forEach(k => allDepKeys.add(k));
    }
  }

  if (!allDepKeys.size) return null;

  const controls = [...allDepKeys]
    .map(k => scopeForm.get(k))
    .filter((c): c is AbstractControl => c !== null);

  if (!controls.length) return NEVER;

  return merge(...controls.map(c => c.valueChanges)).pipe(debounceTime(0));
}

// ─────────────────────────────────────────────────────────────────────────────
// Type guard interno
// ─────────────────────────────────────────────────────────────────────────────

function isOptimizedRule<T>(
  rule: unknown,
): rule is { dependsOn: string[]; evaluate: (ctx: FormContext) => T } {
  return (
    typeof rule === 'object' &&
    rule !== null &&
    'dependsOn' in rule &&
    'evaluate' in rule
  );
}
