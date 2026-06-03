import { AbstractControl, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { FieldType, FormSchema } from '../../../core/form-engine';

// ─────────────────────────────────────────────────────────────────────────────
// Dados estáticos — simulam enums de domínio ou listas de configuração
// ─────────────────────────────────────────────────────────────────────────────

const ESPECIALIDADES = [
  { label: 'Cardiologia',  value: 'cardiologia',  modalidades: ['presencial', 'telemedicina'] },
  { label: 'Ortopedia',    value: 'ortopedia',    modalidades: ['presencial', 'domiciliar'] },
  { label: 'Psicologia',   value: 'psicologia',   modalidades: ['presencial', 'telemedicina', 'domiciliar'] },
  { label: 'Fisioterapia', value: 'fisioterapia', modalidades: ['presencial', 'domiciliar'] },
];

// ─────────────────────────────────────────────────────────────────────────────
// Validator cross-field para linhas do FormArray
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Valida que 'dataFim' é posterior a 'dataInicio' na mesma linha.
 * Aplicado ao FormGroup da linha via rowValidators — não ao controle individual.
 */
const dataFimPosteriorInicio: ValidatorFn = (group: AbstractControl): ValidationErrors | null => {
  const inicio = group.get('dataInicio')?.value as Date | null;
  const fim    = group.get('dataFim')?.value   as Date | null;
  if (!inicio || !fim) return null;
  return new Date(fim) > new Date(inicio) ? null : { fimAnteriorInicio: true };
};

// ─────────────────────────────────────────────────────────────────────────────
// Schema de demonstração completo
//
// Cada campo demonstra uma feature específica do FormEngine.
// Leia os comentários — eles ensinam como usar cada recurso.
// ─────────────────────────────────────────────────────────────────────────────

export const agendamentoDemoSchema: FormSchema = {
  fields: [

    // ════════════════════════════════════════════════════════════════════════
    // SEÇÃO 1 — CONTROLES DE DEMO
    // Estes campos controlam o comportamento dos demais em tempo de execução.
    // Demonstram que o schema reage a qualquer valor do formulário, não apenas
    // a valores vindos do usuário — a regra é declarativa e agnóstica da origem.
    // ════════════════════════════════════════════════════════════════════════

    {
      // Feature: defaultValue + options estáticas fixas
      key: 'modoRestrito',
      type: FieldType.Checkbox,
      label: 'Modo Restrito',
      defaultValue: false,
      // Sem regras dinâmicas — campo de controle puro
    },

    {
      // Feature: options estáticas fixas (array simples)
      // Nenhuma subscription criada — o engine emite uma vez e pronto.
      key: 'perfilUsuario',
      type: FieldType.Select,
      label: 'Perfil do Usuário',
      defaultValue: 'basico',
      options: [
        { label: 'Básico',   value: 'basico' },
        { label: 'Avançado', value: 'avancado' },
        { label: 'Admin',    value: 'admin' },
      ],
    },

    // ════════════════════════════════════════════════════════════════════════
    // SEÇÃO 2 — OPÇÕES
    // Demonstra as três fontes de opções: estática, função e API.
    // ════════════════════════════════════════════════════════════════════════

    {
      // Feature: options como array estático
      // Sem subscription, sem re-avaliação.
      key: 'modalidade',
      type: FieldType.Select,
      label: 'Modalidade',
      required: true,
      validators: [Validators.required],
      options: [
        { label: 'Presencial',   value: 'presencial' },
        { label: 'Telemedicina', value: 'telemedicina' },
        { label: 'Domiciliar',   value: 'domiciliar' },
      ],
    },

    {
      // Feature: options como FUNÇÃO (filtro no front-end, sem API)
      // Reavaliada quando qualquer campo muda.
      // distinctUntilChanged evita re-emissão quando o resultado não muda.
      key: 'especialidade',
      type: FieldType.Select,
      label: 'Especialidade',
      required: true,
      validators: [Validators.required],
      options: (ctx) => {
        const modalidade = ctx.getValue<string>('modalidade');
        return ESPECIALIDADES
          .filter(e => !modalidade || e.modalidades.includes(modalidade))
          .map(({ label, value }) => ({ label, value }));
      },
      resetRules: [
        { whenFieldsChange: ['modalidade'], value: null },
      ],
    },

    {
      // Feature: options via API com dependsOn
      // Recarrega automaticamente quando 'especialidade' ou 'modalidade' mudam.
      // Cache por parâmetros: mesma combinação não rebate na API.
      key: 'profissional',
      type: FieldType.Select,
      label: 'Profissional',
      visible: {
        dependsOn: ['especialidade'],
        evaluate: (ctx) => !!ctx.getValue('especialidade'),
      },
      required: {
        dependsOn: ['especialidade'],
        evaluate: (ctx) => !!ctx.getValue('especialidade'),
      },
      validators: {
        dependsOn: ['especialidade'],
        evaluate: (ctx) => ctx.getValue('especialidade') ? [Validators.required] : [],
      },
      optionsSource: {
        endpoint: '/api/profissionais',
        dependsOn: ['especialidade', 'modalidade'],
        params: (ctx) => ({
          especialidade: ctx.getValue('especialidade'),
          modalidade:    ctx.getValue('modalidade'),
        }),
      },
      resetRules: [{ whenFieldsChange: ['especialidade'], value: null }],
    },

    // ════════════════════════════════════════════════════════════════════════
    // SEÇÃO 3 — VISIBLE / ENABLED / REQUIRED DINÂMICOS
    // ════════════════════════════════════════════════════════════════════════

    {
      // Feature: visible com Forma 2 (função simples)
      // Aparece apenas quando modalidade for 'presencial'.
      key: 'motivoPresencial',
      type: FieldType.Textarea,
      label: 'Motivo do Atendimento Presencial',
      visible: (ctx) => ctx.getValue('modalidade') === 'presencial',
      required: (ctx) => ctx.getValue('modalidade') === 'presencial',
      validators: (ctx) =>
        ctx.getValue('modalidade') === 'presencial' ? [Validators.required, Validators.minLength(10)] : [],
      placeholder: 'Descreva o motivo pelo qual o atendimento precisa ser presencial',
    },

    {
      // Feature: enabled dinâmico com dependsOn (Forma 3 — otimizada)
      // Visível para todos, mas editável apenas para Admin.
      // required muda conforme modoRestrito + perfil.
      key: 'observacaoAdmin',
      type: FieldType.Textarea,
      label: 'Observação Administrativa',
      placeholder: 'Apenas Admin pode editar este campo',
      enabled: {
        dependsOn: ['perfilUsuario'],
        evaluate: (ctx) => ctx.getValue('perfilUsuario') === 'admin',
      },
      required: {
        dependsOn: ['perfilUsuario', 'modoRestrito'],
        evaluate: (ctx) =>
          ctx.getValue('perfilUsuario') === 'admin' &&
          ctx.getValue<boolean>('modoRestrito') === true,
      },
      validators: {
        dependsOn: ['perfilUsuario', 'modoRestrito'],
        evaluate: (ctx) =>
          ctx.getValue('perfilUsuario') === 'admin' && ctx.getValue('modoRestrito')
            ? [Validators.required, Validators.minLength(5)]
            : [],
      },
    },

    // ════════════════════════════════════════════════════════════════════════
    // SEÇÃO 4 — VALIDATORS DINÂMICOS
    // ════════════════════════════════════════════════════════════════════════

    {
      // Feature: validators como Forma 3 (dependsOn)
      // Os limites mudam conforme modalidade + modoRestrito.
      // O validador Validators.required é gerenciado por 'required' — não incluir aqui.
      key: 'duracao',
      type: FieldType.Number,
      label: 'Duração (min)',
      defaultValue: 30,
      required: true,
      hint: 'Telemedicina ou Modo Restrito: 15–60 min | Outros: 30–180 min',
      validators: {
        dependsOn: ['modalidade', 'modoRestrito'],
        evaluate: (ctx) => {
          const isRestrito    = ctx.getValue<boolean>('modoRestrito');
          const isTelemed     = ctx.getValue<string>('modalidade') === 'telemedicina';
          return isRestrito || isTelemed
            ? [Validators.required, Validators.min(15), Validators.max(60)]
            : [Validators.required, Validators.min(30), Validators.max(180)];
        },
      },
    },

    // ════════════════════════════════════════════════════════════════════════
    // SEÇÃO 5 — RESET RULES
    // ════════════════════════════════════════════════════════════════════════

    {
      // Feature: resetRule sem condition (reseta sempre ao mudar o gatilho)
      key: 'urgente',
      type: FieldType.Checkbox,
      label: 'Urgente',
      defaultValue: false,
      // Quando modoRestrito ativa, força urgente para false automaticamente.
      resetRules: [{
        whenFieldsChange: ['modoRestrito'],
        condition: (values) => values['modoRestrito'] === true,
        value: false,
      }],
    },

    {
      // Feature: resetRule com condition baseada no valor anterior
      // Observação só reseta quando o profissional muda E o novo é nulo.
      key: 'observacaoPaciente',
      type: FieldType.Textarea,
      label: 'Observação do Paciente',
      visible: {
        dependsOn: ['profissional'],
        evaluate: (ctx) => !!ctx.getValue('profissional'),
      },
      placeholder: 'Informações relevantes para o profissional',
      resetRules: [{
        whenFieldsChange: ['profissional'],
        // Reseta APENAS se o profissional foi desmarcado (voltou a null)
        condition: (values) => !values['profissional'],
        value: '',
      }],
    },

    // ════════════════════════════════════════════════════════════════════════
    // SEÇÃO 6 — FORMARRAY COM ROWVALIDATORS
    // Demonstra: estado row-scoped, opções independentes por linha,
    // e validação cross-field dentro de cada linha (dataFim > dataInicio).
    // ════════════════════════════════════════════════════════════════════════

    {
      key: 'horarios',
      type: FieldType.Hidden,
      label: 'Horários',
      visible: {
        dependsOn: ['profissional'],
        evaluate: (ctx) => !!ctx.getValue('profissional'),
      },
      arrayConfig: {
        maxRows: 5,

        // Validator aplicado ao FormGroup de cada linha — cross-field.
        // dataFim deve ser posterior a dataInicio na mesma linha.
        rowValidators: [dataFimPosteriorInicio],

        rowSchema: [
          {
            key: 'dataInicio',
            type: FieldType.Date,
            label: 'Data Início',
            required: true,
            validators: [Validators.required],
          },
          {
            key: 'dataFim',
            type: FieldType.Date,
            label: 'Data Fim',
            required: true,
            validators: [Validators.required],
            // Reseta dataFim quando dataInicio muda (sem condition = reseta sempre)
            resetRules: [{ whenFieldsChange: ['dataInicio'], value: null }],
          },
          {
            // Feature: enabled row-scoped com múltiplos dependsOn
            // Só habilita quando AMBAS as datas da mesma linha estiverem preenchidas.
            // Feature: optionsSource row-scoped com dependsOn
            // Recarrega API usando as datas DESTA linha — não afeta outras linhas.
            key: 'periodos',
            type: FieldType.MultiSelect,
            label: 'Períodos Disponíveis',
            defaultValue: [],
            enabled: {
              dependsOn: ['dataInicio', 'dataFim'],
              evaluate: (ctx) =>
                !!ctx.getValue('dataInicio') && !!ctx.getValue('dataFim'),
            },
            optionsSource: {
              endpoint: '/api/horarios-disponiveis',
              dependsOn: ['dataInicio', 'dataFim'],
              params: (ctx) => ({
                dataInicio:   ctx.getValue('dataInicio'),
                dataFim:      ctx.getValue('dataFim'),
                // ctx.rootForm acessa o formulário raiz (fora do array)
                profissional: ctx.rootForm.get('profissional')?.value,
              }),
            },
            resetRules: [
              { whenFieldsChange: ['dataInicio'], value: [] },
              { whenFieldsChange: ['dataFim'],    value: [] },
            ],
          },
        ],
      },
    },

  ],
};

// ─────────────────────────────────────────────────────────────────────────────
// Dados mock para o modo de edição (patchValue)
// ─────────────────────────────────────────────────────────────────────────────

export interface HorarioMock {
  dataInicio: Date;
  dataFim: Date;
  periodos: string[];
}

export interface AgendamentoMock {
  modoRestrito: boolean;
  perfilUsuario: string;
  modalidade: string;
  especialidade: string;
  motivoPresencial: string | null;
  observacaoAdmin: string | null;
  duracao: number;
  profissional: string;
  urgente: boolean;
  observacaoPaciente: string;
  horarios: HorarioMock[];
}

export const AGENDAMENTO_MOCK: AgendamentoMock = {
  modoRestrito:       false,
  perfilUsuario:      'avancado',
  modalidade:         'telemedicina',
  especialidade:      'cardiologia',
  motivoPresencial:   null,
  observacaoAdmin:    null,
  duracao:            45,
  profissional:       'carlos',
  urgente:            false,
  observacaoPaciente: 'Paciente com histórico de hipertensão. Solicitar exames recentes.',
  horarios: [
    {
      dataInicio: new Date(new Date().setDate(new Date().getDate() + 3)),
      dataFim:    new Date(new Date().setDate(new Date().getDate() + 3)),
      periodos:   [],
    },
    {
      dataInicio: new Date(new Date().setDate(new Date().getDate() + 7)),
      dataFim:    new Date(new Date().setDate(new Date().getDate() + 7)),
      periodos:   [],
    },
  ],
};
