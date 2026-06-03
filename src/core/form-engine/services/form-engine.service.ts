import {
  DestroyRef,
  Injectable,
  Injector,
  NgZone,
  Signal,
  WritableSignal,
  effect,
  inject,
  runInInjectionContext,
  signal,
  untracked,
} from '@angular/core';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  Observable,
  Subject,
  debounceTime,
  distinctUntilChanged,
  merge,
  of,
  shareReplay,
  startWith,
  switchMap,
  map,
} from 'rxjs';

import { FieldConfig, FormArrayConfig } from '../models/field-config.model';
import { ArrayRowState, FieldState } from '../models/field-state.model';
import { FormContext } from '../models/form-context.model';
import { FormSchema } from '../models/form-schema.model';
import { FieldOption } from '../models/field-option.model';
import { OptionsSource } from '../models/options-source.model';
import {
  buildCombinedTrigger$,
  buildRuleTrigger$,
  evaluateRule,
  getRuleTriggerKey,
} from '../utils/rule-evaluator.util';
import { OptionsCache } from '../utils/memoize-options.util';
import { FieldOptionsService } from './field-options.service';

// ─────────────────────────────────────────────────────────────────────────────
// FormEngineSession
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// SessionDeps — dependências internas da FormEngineSession
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Dependências internas gerenciadas pelo engine.
 * Separadas em um objeto para não poluir o construtor público da Session
 * e deixar claro que esta é uma classe comum — não um service Angular.
 *
 * Não use inject() aqui. FormEngineSession é instanciada manualmente por
 * FormEngineService.build(), fora do sistema de DI do Angular.
 */
interface SessionDeps {
  readonly schema: FormSchema;
  readonly rowStatesMap: Map<string, Map<number, ArrayRowState>>;
  readonly rowDestroySubjects: Map<string, Map<number, Subject<void>>>;
  readonly destroyRef: DestroyRef;
  /** Injector do componente pai — permite criar effects fora do contexto de injeção */
  readonly injector: Injector;
  readonly engine: FormEngineService;
}

// ─────────────────────────────────────────────────────────────────────────────
// FormEngineSession
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Objeto retornado por FormEngineService.build().
 * É a única API que o componente precisa conhecer.
 *
 * NÃO é um Angular Service — não use inject() nem @Injectable aqui.
 * É instanciada diretamente por FormEngineService.build() com os
 * recursos capturados do contexto de injeção do componente.
 *
 * @example
 * // Campo de classe do componente (contexto de injeção ativo):
 * readonly session = inject(FormEngineService).build(meuSchema);
 * readonly form    = this.session.form;
 *
 * // Estado de um campo — Signal, lido diretamente no template:
 * readonly tipoState   = this.session.stateOf('tipo');
 * readonly tipoOpcoes  = this.session.optionsSignalOf('tipo');
 *
 * // Template:
 * @if (tipoState.visible()) { ... }
 * [options]="tipoOpcoes()"
 */
export class FormEngineSession {
  /** FormGroup Angular — conecte ao template com [formGroup] */
  readonly form: FormGroup;

  /** Estado reativo de cada campo raiz do formulário */
  readonly fieldStates: ReadonlyMap<string, FieldState>;

  // Dependências internas — separadas do contrato público da classe.
  private readonly deps: SessionDeps;

  constructor(
    form: FormGroup,
    fieldStates: Map<string, FieldState>,
    deps: SessionDeps,
  ) {
    this.form = form;
    this.fieldStates = fieldStates;
    this.deps = deps;
  }

  /**
   * Retorna o estado reativo de um campo raiz.
   * Lança erro descritivo em desenvolvimento se o campo não existir — detecta typos cedo.
   */
  stateOf(fieldKey: string): FieldState {
    const state = this.fieldStates.get(fieldKey);
    if (!state) {
      throw new Error(
        `[FormEngine] Campo "${fieldKey}" não encontrado. ` +
        `Disponíveis: ${[...this.fieldStates.keys()].join(', ')}`,
      );
    }
    return state;
  }

  /**
   * Converte as opções de um campo em um Signal.
   *
   * Prefira este método ao async pipe no template:
   * - async pipe chama markForCheck() a cada emissão → CD para o componente inteiro
   * - Signal → Angular re-renderiza apenas as expressões que leram o signal
   *
   * ⚠️ Chame no campo de classe do componente (contexto de injeção ativo).
   *
   * @example
   * readonly tipoOpcoes = this.session.optionsSignalOf('tipo');
   * // template: [options]="tipoOpcoes()"
   */
  optionsSignalOf(fieldKey: string): Signal<FieldOption[]> {
    const options$ = this.stateOf(fieldKey).options$;
    if (!options$) return signal([]);
    return toSignal(options$, { initialValue: [] as FieldOption[] });
  }

  /**
   * Adiciona uma nova linha ao FormArray.
   * Pode ser chamado fora do contexto de injeção (ex: click handler).
   * Retorna null se o array atingiu maxRows.
   */
  addRow(arrayFieldKey: string): ArrayRowState | null {
    const field = this.deps.schema.fields.find((f: FieldConfig) => f.key === arrayFieldKey);
    if (!field?.arrayConfig) {
      console.warn(`[FormEngine] Campo "${arrayFieldKey}" não possui arrayConfig.`);
      return null;
    }

    const formArray = this.form.get(arrayFieldKey) as FormArray;
    if (field.arrayConfig.maxRows != null && formArray.length >= field.arrayConfig.maxRows) {
      return null;
    }

    return this.deps.engine.addRowInternal(
      arrayFieldKey, field.arrayConfig, this.form,
      this.deps.rowStatesMap, this.deps.rowDestroySubjects,
      this.deps.destroyRef, this.deps.injector,
    );
  }

  /**
   * Remove uma linha pelo índice e limpa todas as subscriptions e effects dela.
   * As linhas posteriores são reindexadas automaticamente.
   */
  removeRow(arrayFieldKey: string, rowIndex: number): void {
    this.deps.engine.removeRowInternal(
      arrayFieldKey, rowIndex, this.form,
      this.deps.rowStatesMap, this.deps.rowDestroySubjects,
    );
  }

  /** Estado de um campo dentro de uma linha específica de FormArray */
  getRowFieldState(arrayFieldKey: string, rowIndex: number, fieldKey: string): FieldState | undefined {
    return this.deps.rowStatesMap.get(arrayFieldKey)?.get(rowIndex)?.fieldStates.get(fieldKey);
  }

  /** FormArray Angular para uso no template com [formArrayName] */
  getFormArray(arrayFieldKey: string): FormArray {
    return this.form.get(arrayFieldKey) as FormArray;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// FormEngineService
// ─────────────────────────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class FormEngineService {
  // inject() em campo de classe — padrão Angular moderno.
  // Não use constructor(private service: Service) — inject() é mais flexível,
  // funciona fora de construtores e é mais fácil de refatorar.
  private readonly optionsService = inject(FieldOptionsService);
  private readonly ngZone = inject(NgZone);

  // ── API pública ────────────────────────────────────────────────────────────

  /**
   * Constrói o formulário reativo a partir de um schema declarativo.
   *
   * ⚠️ Deve ser chamado no campo de classe do componente:
   *   readonly session = inject(FormEngineService).build(meuSchema);
   *
   * Motivo: inject(DestroyRef) e inject(Injector) precisam do contexto de injeção
   * ativo na inicialização do componente. Chamar em ngOnInit já não funciona.
   */
  build(schema: FormSchema): FormEngineSession {
    const destroyRef = inject(DestroyRef);
    // Injector capturado aqui é do componente — usado para criar effects nas linhas
    // de FormArray (adicionadas depois, fora do contexto de injeção).
    const injector = inject(Injector);

    const form = this.buildFormGroup(schema.fields);
    const rootCtx = this.makeContext(form, form);

    const fieldStates = new Map<string, FieldState>();
    const rowStatesMap = new Map<string, Map<number, ArrayRowState>>();
    const rowDestroySubjects = new Map<string, Map<number, Subject<void>>>();

    for (const field of schema.fields) {
      if (field.arrayConfig) {
        rowStatesMap.set(field.key, new Map());
        rowDestroySubjects.set(field.key, new Map());
        fieldStates.set(field.key, this.wireField(field, form, rootCtx, destroyRef, injector, null));

        for (let i = 0; i < (field.arrayConfig.minRows ?? 0); i++) {
          this.addRowInternal(field.key, field.arrayConfig, form, rowStatesMap, rowDestroySubjects, destroyRef, injector);
        }
        continue;
      }

      fieldStates.set(field.key, this.wireField(field, form, rootCtx, destroyRef, injector, null));
    }

    return new FormEngineSession(form, fieldStates, {
      schema,
      rowStatesMap,
      rowDestroySubjects,
      destroyRef,
      injector,
      engine: this,
    });
  }

  // ── Gerenciamento de linhas de FormArray ───────────────────────────────────

  /** @internal */
  addRowInternal(
    arrayFieldKey: string,
    arrayConfig: FormArrayConfig,
    rootForm: FormGroup,
    rowStatesMap: Map<string, Map<number, ArrayRowState>>,
    rowDestroySubjects: Map<string, Map<number, Subject<void>>>,
    destroyRef: DestroyRef,
    injector: Injector,
  ): ArrayRowState {
    const formArray = rootForm.get(arrayFieldKey) as FormArray;
    // Passa rowValidators para o FormGroup da linha — habilita validação cross-field.
    const rowForm = this.buildFormGroup(arrayConfig.rowSchema, arrayConfig.rowValidators ?? []);
    const rowIndex = formArray.length;

    formArray.push(rowForm);

    // Subject de cleanup isolado por linha:
    // emite quando esta linha é removida → para todas as subscriptions e effects dela.
    const rowDestroyed$ = new Subject<void>();
    rowDestroySubjects.get(arrayFieldKey)!.set(rowIndex, rowDestroyed$);

    // ctx row-scoped: rawForm = rowForm → ctx.getValue('x') lê desta linha apenas.
    const rowCtx = this.makeContext(rowForm, rootForm, rowIndex);
    const fieldStates = new Map<string, FieldState>();

    for (const field of arrayConfig.rowSchema) {
      fieldStates.set(
        field.key,
        this.wireField(field, rowForm, rowCtx, destroyRef, injector, rowDestroyed$),
      );
    }

    const rowState: ArrayRowState = { rowForm, rowIndex, fieldStates };
    rowStatesMap.get(arrayFieldKey)!.set(rowIndex, rowState);
    return rowState;
  }

  /** @internal */
  removeRowInternal(
    arrayFieldKey: string,
    rowIndex: number,
    rootForm: FormGroup,
    rowStatesMap: Map<string, Map<number, ArrayRowState>>,
    rowDestroySubjects: Map<string, Map<number, Subject<void>>>,
  ): void {
    const formArray = rootForm.get(arrayFieldKey) as FormArray;
    if (rowIndex < 0 || rowIndex >= formArray.length) return;

    // Emitir no Subject da linha para parar subscriptions e destruir effects dela.
    const subjectMap = rowDestroySubjects.get(arrayFieldKey)!;
    subjectMap.get(rowIndex)?.next();
    subjectMap.get(rowIndex)?.complete();

    formArray.removeAt(rowIndex);
    rowStatesMap.get(arrayFieldKey)!.delete(rowIndex);
    subjectMap.delete(rowIndex);

    // Reindexar linhas posteriores.
    const stateMap = rowStatesMap.get(arrayFieldKey)!;
    Array.from(stateMap.entries())
      .filter(([idx]) => idx > rowIndex)
      .sort(([a], [b]) => a - b)
      .forEach(([oldIdx, state]) => {
        stateMap.delete(oldIdx);
        stateMap.set(oldIdx - 1, { ...state, rowIndex: oldIdx - 1 });

        const subject = subjectMap.get(oldIdx);
        if (subject) { subjectMap.delete(oldIdx); subjectMap.set(oldIdx - 1, subject); }
      });
  }

  // ── Construção do FormGroup ────────────────────────────────────────────────

  /**
   * @param groupValidators Validators aplicados ao FormGroup inteiro (cross-field).
   *   Usado para rowValidators de FormArray. Vazio para campos raiz.
   */
  private buildFormGroup(fields: FieldConfig[], groupValidators: ValidatorFn[] = []): FormGroup {
    const controls: Record<string, AbstractControl> = {};

    for (const field of fields) {
      controls[field.key] = field.arrayConfig
        ? new FormArray<FormGroup>([])
        : new FormControl(
            field.defaultValue ?? null,
            // Validators de campo são aplicados dinamicamente em wireStateRules.
            [],
            field.asyncValidators ?? [],
          );
    }

    return new FormGroup(controls, groupValidators);
  }

  // ── Wiring de campo ────────────────────────────────────────────────────────

  /**
   * Conecta todas as regras de um FieldConfig ao FormControl correspondente.
   * Funciona identicamente para campos raiz e campos de linhas de FormArray.
   * A diferença está no `scopeForm` e no `injector` passados.
   */
  private wireField(
    field: FieldConfig,
    scopeForm: FormGroup,
    ctx: FormContext,
    destroyRef: DestroyRef,
    injector: Injector,
    rowDestroyed$: Subject<void> | null,
  ): FieldState {
    const control = scopeForm.get(field.key);

    // Aplica takeUntilDestroyed (componente) E takeUntilRow (linha removida) quando aplicável.
    const withLifecycle = <T>(obs$: Observable<T>): Observable<T> => {
      const withDestroy$ = obs$.pipe(takeUntilDestroyed(destroyRef));
      return rowDestroyed$ ? withDestroy$.pipe(takeUntilRow(rowDestroyed$)) : withDestroy$;
    };

    // ── Estado inicial (síncrono, sem subscription) ───────────────────────
    const visible = signal(evaluateRule(field.visible, ctx, true));
    const enabled = signal(evaluateRule(field.enabled, ctx, true));
    const required = signal(evaluateRule(field.required, ctx, false));

    if (control) {
      // Aplica validators iniciais antes de qualquer subscription.
      applyValidators(control, field, ctx, required());

      // ── effect() para sincronizar enabled → FormControl ──────────────────
      // Padrão Angular: effects são para side effects de Signals.
      // O enabled signal é a fonte de verdade; o effect propaga para a API do Forms.
      //
      // runInInjectionContext permite criar o effect fora do contexto de injeção
      // (ex: quando wireField é chamado de addRow() em um click handler).
      // O effect é automaticamente destruído com o componente (via injector).
      const enabledEffect = runInInjectionContext(injector, () =>
        effect(() => {
          const isEnabled = enabled();
          // untracked: control.enable/disable não devem criar dependências no effect.
          untracked(() => {
            if (isEnabled && control.disabled) control.enable({ emitEvent: false });
            if (!isEnabled && control.enabled) control.disable({ emitEvent: false });
          });
        }),
      );

      // Para linhas de FormArray: o effect também precisa parar ao remover a linha.
      // EffectRef.destroy() cancela manualmente o effect.
      rowDestroyed$?.subscribe({ next: () => enabledEffect.destroy() });

      this.wireStateRules(field, scopeForm, ctx, control, visible, enabled, required, withLifecycle);
      this.wireResetRules(field, scopeForm, ctx, control, withLifecycle);
    }

    const { options$, optionsLoading } = this.buildOptions(field, scopeForm, ctx, withLifecycle);

    return { visible, enabled, required, options$, optionsLoading };
  }

  // ── Subscriptions de estado (visible / required / validators) ─────────────

  /**
   * Cria subscriptions mínimas para manter os signals de estado atualizados.
   *
   * Responsabilidades aqui:
   *   - visible → signal (re-render cirúrgico via Signal)
   *   - required + validators → signal + setValidators() (juntos para um só setValidators())
   *
   * Responsabilidade do effect() em wireField:
   *   - enabled → control.enable/disable() (side effect declarativo, não aqui)
   *
   * Todas as subscriptions rodam fora da Angular Zone:
   *   - Mudanças de form não acionam CD
   *   - Apenas signal.set() com novo valor agenda re-render (via scheduler interno Angular)
   */
  private wireStateRules(
    field: FieldConfig,
    scopeForm: FormGroup,
    ctx: FormContext,
    control: AbstractControl,
    visible: WritableSignal<boolean>,
    enabled: WritableSignal<boolean>,
    required: WritableSignal<boolean>,
    withLifecycle: <T>(obs: Observable<T>) => Observable<T>,
  ): void {
    type TriggerGroup = { source$: Observable<unknown>; tasks: Array<() => void> };
    const groups = new Map<string, TriggerGroup>();

    const registerTask = (rule: typeof field.visible, task: () => void): void => {
      const key = getRuleTriggerKey(rule);
      if (key === null) return; // estático: sem subscription necessária

      if (!groups.has(key)) {
        groups.set(key, { source$: buildRuleTrigger$(rule, scopeForm)!, tasks: [] });
      }
      groups.get(key)!.tasks.push(task);
    };

    // visible: signal atualizado → @if no template re-avalia automaticamente
    registerTask(field.visible, () => {
      const next = evaluateRule(field.visible, ctx, true);
      if (next !== visible()) visible.set(next);
    });

    // enabled: signal atualizado → effect() cuida do control.enable/disable()
    registerTask(field.enabled, () => {
      const next = evaluateRule(field.enabled, ctx, true);
      if (next !== enabled()) enabled.set(next);
    });

    // required + validators: avaliados juntos para um único setValidators().
    // buildCombinedTrigger$ calcula a union dos dependsOn de ambas as regras.
    const syncValidators = (): void => {
      const nextRequired = evaluateRule(field.required, ctx, false);
      if (nextRequired !== required()) required.set(nextRequired);
      applyValidators(control, field, ctx, nextRequired);
    };

    const validatorTrigger$ = buildCombinedTrigger$([field.required, field.validators], scopeForm);

    this.ngZone.runOutsideAngular(() => {
      if (validatorTrigger$) {
        withLifecycle(validatorTrigger$).subscribe(syncValidators);
      }

      for (const { source$, tasks } of groups.values()) {
        withLifecycle(source$).subscribe(() => {
          for (const task of tasks) task();
        });
      }
    });
  }

  // ── Reset automático ───────────────────────────────────────────────────────

  private wireResetRules(
    field: FieldConfig,
    scopeForm: FormGroup,
    ctx: FormContext,
    control: AbstractControl,
    withLifecycle: <T>(obs: Observable<T>) => Observable<T>,
  ): void {
    for (const rule of field.resetRules ?? []) {
      const triggerControls = rule.whenFieldsChange
        .map(k => scopeForm.get(k))
        .filter((c): c is AbstractControl => c !== null);

      if (!triggerControls.length) continue;

      // merge: dispara quando QUALQUER campo muda, mas não na criação do form.
      // Evita resetar valores carregados de APIs ou de edição já existente.
      this.ngZone.runOutsideAngular(() => {
        withLifecycle(merge(...triggerControls.map(c => c.valueChanges))).subscribe(() => {
          const triggerValues = rule.whenFieldsChange.reduce(
            (acc, k) => ({ ...acc, [k]: scopeForm.get(k)?.value }),
            {} as Record<string, unknown>,
          );

          const shouldReset = rule.condition ? rule.condition(triggerValues, ctx) : true;
          if (!shouldReset) return;

          const resetValue =
            rule.value !== undefined
              ? typeof rule.value === 'function' ? rule.value(ctx) : rule.value
              : (field.defaultValue ?? null);

          // setValue com emitEvent:true deve rodar na Angular Zone:
          // a mudança de valor é intencional e precisa ser visível ao template.
          this.ngZone.run(() => control.setValue(resetValue, { emitEvent: true }));
        });
      });
    }
  }

  // ── Opções ─────────────────────────────────────────────────────────────────

  private buildOptions(
    field: FieldConfig,
    scopeForm: FormGroup,
    ctx: FormContext,
    withLifecycle: <T>(obs: Observable<T>) => Observable<T>,
  ): { options$: Observable<FieldOption[]> | null; optionsLoading: WritableSignal<boolean> } {
    const loading = signal(false);

    if (field.optionsSource) {
      return { options$: this.buildApiOptions(field.optionsSource, scopeForm, ctx, loading, withLifecycle), optionsLoading: loading };
    }

    if (field.options) {
      return { options$: this.buildStaticOptions(field.options, scopeForm, ctx, withLifecycle), optionsLoading: loading };
    }

    return { options$: null, optionsLoading: loading };
  }

  private buildApiOptions(
    source: OptionsSource,
    scopeForm: FormGroup,
    ctx: FormContext,
    loading: WritableSignal<boolean>,
    withLifecycle: <T>(obs: Observable<T>) => Observable<T>,
  ): Observable<FieldOption[]> {
    const cache = this.optionsService.createCache();

    if (!source.dependsOn?.length) {
      return withLifecycle(
        this.optionsService.fetch(source, ctx, loading, cache),
      ).pipe(shareReplay({ bufferSize: 1, refCount: false }));
    }

    // debounceTime(0) agrupa mudanças simultâneas (ex: dois campos resolvendo juntos).
    const depChanges$ = merge(
      ...source.dependsOn.map(k =>
        (scopeForm.get(k) ?? scopeForm).valueChanges.pipe(startWith(null)),
      ),
    ).pipe(debounceTime(0));

    return withLifecycle(
      depChanges$.pipe(
        switchMap(() => {
          cache.clear();
          return this.optionsService.fetch(source, ctx, loading, cache);
        }),
      ),
    ).pipe(shareReplay({ bufferSize: 1, refCount: false }));
  }

  private buildStaticOptions(
    optionsDef: FieldOption[] | ((ctx: FormContext) => FieldOption[]),
    scopeForm: FormGroup,
    ctx: FormContext,
    withLifecycle: <T>(obs: Observable<T>) => Observable<T>,
  ): Observable<FieldOption[]> {
    if (typeof optionsDef !== 'function') {
      // Array fixo: sem subscription, sem re-avaliação.
      return of(optionsDef).pipe(shareReplay({ bufferSize: 1, refCount: false }));
    }

    const optionsFn = optionsDef;
    return withLifecycle(
      scopeForm.valueChanges.pipe(
        startWith(null),
        debounceTime(0),
        map(() => optionsFn(ctx)),
        // Evita re-emitir quando o resultado da função é igual ao anterior.
        distinctUntilChanged((prev, curr) => JSON.stringify(prev) === JSON.stringify(curr)),
      ),
    ).pipe(shareReplay({ bufferSize: 1, refCount: false }));
  }

  // ── Context factory ────────────────────────────────────────────────────────

  makeContext(rawForm: FormGroup, rootForm: FormGroup, rowIndex?: number): FormContext {
    return {
      rawForm,
      rootForm,
      rowIndex,
      getValue: <T>(key: string): T => rawForm.get(key)?.value as T,
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Funções auxiliares internas
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Aplica os validators corretos ao FormControl de acordo com o estado atual.
 * Centralizado aqui para garantir que required e validators nunca desincronizem.
 */
function applyValidators(
  control: AbstractControl,
  field: FieldConfig,
  ctx: FormContext,
  isRequired: boolean,
): void {
  const base = evaluateRule(field.validators, ctx, []);
  control.setValidators(isRequired ? [Validators.required, ...base] : base);
  control.updateValueAndValidity({ emitEvent: false });
}

/**
 * Operador RxJS que completa o source$ quando rowDestroyed$ emite.
 * Par do takeUntilDestroyed para o ciclo de vida de uma linha de FormArray.
 */
function takeUntilRow<T>(rowDestroyed$: Subject<void>) {
  return (source$: Observable<T>): Observable<T> =>
    new Observable<T>(subscriber => {
      const notifier = rowDestroyed$.subscribe({ next: () => subscriber.complete() });
      const src = source$.subscribe(subscriber);
      return () => { notifier.unsubscribe(); src.unsubscribe(); };
    });
}
