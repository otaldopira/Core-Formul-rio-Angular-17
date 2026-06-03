/**
 * @module FormEngine
 *
 * Core de formulários reativos declarativos para Angular 17+.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CONCEITO
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Em vez de escrever lógica de formulário espalhada em componentes
 * (subscribes, markForCheck, setValidators manuais), você declara o
 * COMPORTAMENTO de cada campo em um schema TypeScript:
 *
 *   const schema: FormSchema = {
 *     fields: [
 *       {
 *         key: 'profissional',
 *         type: FieldType.Select,
 *         label: 'Profissional',
 *         visible:  { dependsOn: ['especialidade'], evaluate: ctx => !!ctx.getValue('especialidade') },
 *         required: { dependsOn: ['especialidade'], evaluate: ctx => !!ctx.getValue('especialidade') },
 *         optionsSource: {
 *           endpoint: '/api/profissionais',
 *           dependsOn: ['especialidade'],
 *           params: ctx => ({ especialidade: ctx.getValue('especialidade') }),
 *         },
 *         resetRules: [{ whenFieldsChange: ['especialidade'], value: null }],
 *       },
 *     ],
 *   };
 *
 * O engine constrói o FormGroup, conecta todas as regras e retorna
 * uma FormEngineSession com Signals prontos para usar no template.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * USO BÁSICO
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *   @Component({ ... })
 *   export class MeuComponent {
 *     // 1. build() no campo de classe — contexto de injeção ativo
 *     readonly session = inject(FormEngineService).build(meuSchema);
 *     readonly form    = this.session.form;
 *
 *     // 2. Estado de campos como propriedades (evita chamadas de método no template)
 *     readonly tipoState   = this.session.stateOf('tipo');
 *     readonly tipoOpcoes  = this.session.optionsSignalOf('tipo');  // Signal<FieldOption[]>
 *   }
 *
 *   <!-- Template -->
 *   <form [formGroup]="form">
 *     @if (tipoState.visible()) {
 *       <p-dropdown formControlName="tipo" [options]="tipoOpcoes()" />
 *     }
 *   </form>
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * FORMARRAY
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *   // Componente:
 *   rows = signal<ArrayRowState[]>([]);
 *
 *   addItem(): void {
 *     const row = this.session.addRow('itens');
 *     if (row) this.rows.update(r => [...r, row]);
 *   }
 *
 *   removeItem(i: number): void {
 *     this.session.removeRow('itens', i);
 *     this.rows.update(r => r.filter((_, idx) => idx !== i).map((r, idx) => ({ ...r, rowIndex: idx })));
 *   }
 *
 *   // Acesso ao estado de campo de uma linha:
 *   rowStateOf(rowIndex: number, fieldKey: string) {
 *     return this.session.getRowFieldState('itens', rowIndex, fieldKey);
 *   }
 *
 *   <!-- Template -->
 *   <div [formArrayName]="'itens'">
 *     @for (row of rows(); track row.rowIndex) {
 *       <div [formGroupName]="row.rowIndex">
 *         <p-multiSelect
 *           formControlName="subtipos"
 *           [options]="(rowStateOf(row.rowIndex, 'subtipos')?.options$ | async) ?? []"
 *           [disabled]="!rowStateOf(row.rowIndex, 'subtipos')?.enabled()"
 *         />
 *         @if (row.rowForm.hasError('erroCustom')) { ... }
 *       </div>
 *     }
 *   </div>
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * RULEVALUE — AS TRÊS FORMAS
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *   // Forma 1 — Estático (sem subscription)
 *   required: true
 *
 *   // Forma 2 — Função (subscription no form inteiro)
 *   visible: (ctx) => ctx.getValue('tipo') !== null
 *
 *   // Forma 3 — Otimizado (subscription apenas nos campos declarados)
 *   // Use em formulários grandes ou FormArrays com muitas linhas
 *   visible: {
 *     dependsOn: ['tipo'],
 *     evaluate:  (ctx) => ctx.getValue('tipo') === 'especial',
 *   }
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * PERFORMANCE — BOAS PRÁTICAS
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *   ✅ Use ChangeDetectionStrategy.OnPush no componente
 *   ✅ Declare estados como campos de classe (não chame stateOf() no template)
 *   ✅ Use optionsSignalOf() em vez de (options$ | async) para campos raiz
 *   ✅ Use Forma 3 (dependsOn) em forms com > 20 campos dinâmicos
 *   ✅ Use rowValidators para validação cross-field em FormArray
 *   ❌ Não chame session.stateOf() ou session.getRowFieldState() inline no template
 *   ❌ Não use Signal em ngDoCheck/ngAfterViewChecked (cria loop de render)
 */

export * from './models';
export * from './services';
export * from './utils';
