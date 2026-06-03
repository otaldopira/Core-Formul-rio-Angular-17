import { AsyncValidatorFn, ValidatorFn } from '@angular/forms';
import { FieldType } from './field-type.enum';
import { FieldOption } from './field-option.model';
import { OptionsSource } from './options-source.model';
import { ResetRule } from './reset-rule.model';
import { FormContext } from './form-context.model';

// ─────────────────────────────────────────────────────────────────────────────
// RuleValue — núcleo do sistema de regras declarativas
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Define o valor de uma regra de campo. Escolha a forma mais específica possível:
 *
 * ── FORMA 1: Estático ────────────────────────────────────────────────────────
 * O valor nunca muda. O engine não cria nenhuma subscription para ele.
 * Use sempre que o comportamento não depende de outros campos.
 *
 *   required: true
 *   visible: false
 *
 * ── FORMA 2: Função (dinâmico) ───────────────────────────────────────────────
 * Reavaliado a cada mudança em qualquer campo do formulário.
 * Use quando a regra depende de muitos campos ou quando você está prototipando.
 *
 *   visible: (ctx) => ctx.getValue('tipo') !== null
 *
 * ── FORMA 3: Função com dependsOn (dinâmico otimizado) ──────────────────────
 * Reavaliado APENAS quando os campos declarados em `dependsOn` mudam.
 * O engine cria uma subscription mínima, ignorando mudanças em outros campos.
 *
 * ✅ Use em formulários grandes (> 20 campos com regras dinâmicas)
 * ✅ Use em FormArrays com muitas linhas (cada linha tem suas próprias subscriptions)
 * ✅ Use sempre que souber exatamente de quais campos a regra depende
 *
 *   visible: {
 *     dependsOn: ['categoria'],
 *     evaluate: (ctx) => ctx.getValue('categoria') === 'especial',
 *   }
 *
 *   // Múltiplas dependências: re-avalia quando 'tipo' OU 'ativo' mudar
 *   enabled: {
 *     dependsOn: ['tipo', 'ativo'],
 *     evaluate: (ctx) => ctx.getValue('tipo') === 'A' && ctx.getValue('ativo'),
 *   }
 */
export type RuleValue<T> =
  | T
  | ((ctx: FormContext) => T)
  | { dependsOn: string[]; evaluate: (ctx: FormContext) => T };

// ─────────────────────────────────────────────────────────────────────────────
// FieldConfig
// ─────────────────────────────────────────────────────────────────────────────

export interface FieldConfig<TValue = unknown> {
  /** Chave única que mapeia ao FormControl dentro do FormGroup */
  key: string;

  /** Tipo do campo — determina qual componente renderizar no template */
  type: FieldType;

  /** Rótulo exibido ao usuário */
  label: string;

  // ── Regras de estado ────────────────────────────────────────────────────────

  /**
   * Controla a visibilidade do campo na tela.
   * O FormControl ainda existe no FormGroup mesmo quando false.
   * Padrão: true
   *
   * @example
   * // Aparece somente após outra seleção
   * visible: { dependsOn: ['tipo'], evaluate: (ctx) => !!ctx.getValue('tipo') }
   */
  visible?: RuleValue<boolean>;

  /**
   * Controla se o campo aceita interação.
   * Quando false, o FormControl é desabilitado automaticamente via control.disable().
   * Padrão: true
   *
   * @example
   * // Habilitado somente quando 'data' for preenchida
   * enabled: { dependsOn: ['data'], evaluate: (ctx) => !!ctx.getValue('data') }
   */
  enabled?: RuleValue<boolean>;

  /**
   * Controla se o campo é obrigatório.
   * Quando true, Validators.required é adicionado automaticamente — não inclua
   * Validators.required manualmente em `validators` para evitar duplicação.
   * Padrão: false
   *
   * @example
   * // Obrigatório somente quando visível
   * required: { dependsOn: ['plano'], evaluate: (ctx) => ctx.getValue('plano') === 'premium' }
   */
  required?: RuleValue<boolean>;

  // ── Valor ───────────────────────────────────────────────────────────────────

  /** Valor inicial do campo ao construir o formulário */
  defaultValue?: TValue;

  // ── Validação dinâmica ──────────────────────────────────────────────────────

  /**
   * Validadores síncronos do campo. Aceita array fixo ou RuleValue.
   *
   * Não inclua Validators.required aqui — use a propriedade `required` para isso.
   * O engine combina automaticamente os dois ao aplicar no FormControl.
   *
   * @example
   * // Validadores fixos
   * validators: [Validators.minLength(3), Validators.maxLength(100)]
   *
   * // Validadores que mudam conforme outro campo
   * validators: {
   *   dependsOn: ['modalidade'],
   *   evaluate: (ctx) => ctx.getValue('modalidade') === 'telemedicina'
   *     ? [Validators.min(15), Validators.max(60)]
   *     : [Validators.min(30), Validators.max(120)],
   * }
   */
  validators?: RuleValue<ValidatorFn[]>;

  /**
   * Validadores assíncronos (ex: verificar disponibilidade via API).
   * Não suportam ser dinâmicos — são fixos na criação do FormControl.
   */
  asyncValidators?: AsyncValidatorFn[];

  // ── Reset automático ─────────────────────────────────────────────────────────

  /**
   * Regras para resetar o valor deste campo automaticamente.
   * O reset dispara quando os campos de `whenFieldsChange` mudam,
   * mas NÃO na inicialização do formulário.
   *
   * @example
   * // Reseta 'profissional' sempre que 'especialidade' mudar
   * resetRules: [{ whenFieldsChange: ['especialidade'], value: null }]
   *
   * // Reseta com condição: só se o novo valor for diferente do atual
   * resetRules: [{
   *   whenFieldsChange: ['tipo'],
   *   condition: (values, ctx) => values['tipo'] !== ctx.getValue('tipoPrevio'),
   *   value: [],
   * }]
   */
  resetRules?: ResetRule[];

  // ── Opções (select, multiselect, radio, checkbox) ────────────────────────────

  /**
   * Opções do campo. Aceita:
   *
   * Array fixo — mesmas opções sempre (sem subscription):
   *   options: [{ label: 'Ativo', value: true }, { label: 'Inativo', value: false }]
   *
   * Função — opções filtradas com base no contexto atual.
   * Use quando os dados já existem no front-end mas a exibição depende de outro campo.
   * O engine re-avalia quando qualquer campo muda e aplica distinctUntilChanged para
   * evitar emissões redundantes:
   *   options: (ctx) => todasOpcoes.filter(o => o.grupo === ctx.getValue('grupo'))
   *
   * Quando as opções vêm de uma API, use `optionsSource` no lugar deste campo.
   */
  options?: FieldOption[] | ((ctx: FormContext) => FieldOption[]);

  /**
   * Opções carregadas via API com cache automático por parâmetros.
   * Recarrega automaticamente quando os campos de `dependsOn` mudam.
   * Tem prioridade sobre `options` quando ambos estão definidos.
   *
   * @example
   * optionsSource: {
   *   endpoint: '/api/profissionais',
   *   dependsOn: ['especialidade', 'modalidade'],
   *   params: (ctx) => ({
   *     especialidade: ctx.getValue('especialidade'),
   *     modalidade: ctx.getValue('modalidade'),
   *   }),
   * }
   */
  optionsSource?: OptionsSource;

  // ── UI ──────────────────────────────────────────────────────────────────────

  placeholder?: string;
  hint?: string;
  cssClass?: string;

  // ── FormArray ────────────────────────────────────────────────────────────────

  /**
   * Transforma este campo em um FormArray de linhas independentes.
   * Cada linha é um FormGroup isolado — regras e opções são row-scoped:
   * mudar o campo X da linha 1 não afeta a linha 2.
   *
   * @example
   * arrayConfig: {
   *   maxRows: 10,
   *   rowSchema: [
   *     { key: 'tipo', type: FieldType.Select, ... },
   *     {
   *       key: 'subtipos',
   *       type: FieldType.MultiSelect,
   *       // ctx.getValue('tipo') lê o 'tipo' da MESMA linha
   *       enabled: { dependsOn: ['tipo'], evaluate: (ctx) => !!ctx.getValue('tipo') },
   *       optionsSource: {
   *         endpoint: '/api/subtipos',
   *         dependsOn: ['tipo'],   // row-scoped: só esta linha recarrega
   *         params: (ctx) => ({ tipo: ctx.getValue('tipo') }),
   *       },
   *     },
   *   ],
   * }
   */
  arrayConfig?: FormArrayConfig;
}

// ─────────────────────────────────────────────────────────────────────────────
// FormArrayConfig
// ─────────────────────────────────────────────────────────────────────────────

export interface FormArrayConfig {
  /** Definição dos campos de cada linha. Todas as linhas seguem o mesmo schema. */
  rowSchema: FieldConfig[];

  /**
   * Mínimo de linhas. O engine cria essas linhas automaticamente ao inicializar.
   * Padrão: 0
   */
  minRows?: number;

  /**
   * Máximo de linhas. session.addRow() retorna null quando o limite é atingido.
   * Padrão: sem limite
   */
  maxRows?: number;

  /**
   * Validadores aplicados ao FormGroup de CADA linha (cross-field validation).
   * Use para regras que envolvem dois ou mais campos da mesma linha.
   *
   * O erro fica em rowForm.errors — acesse no template via:
   *   row.rowForm.hasError('nomeDaChaveDeErro')
   *
   * @example
   * rowValidators: [
   *   (group: AbstractControl): ValidationErrors | null => {
   *     const inicio = group.get('dataInicio')?.value;
   *     const fim    = group.get('dataFim')?.value;
   *     if (!inicio || !fim) return null;
   *     return new Date(fim) > new Date(inicio)
   *       ? null
   *       : { fimAnteriorInicio: true };
   *   }
   * ]
   *
   * // No template:
   * @if (row.rowForm.hasError('fimAnteriorInicio')) {
   *   <small>Data fim deve ser posterior à data início</small>
   * }
   */
  rowValidators?: ValidatorFn[];
}
