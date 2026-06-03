import { Validators } from '@angular/forms';
import { FieldType, FormSchema } from '../../../core/form-engine';

// ─── Dados estáticos (simulam tabelas de domínio ou enums de backend) ─────────

const ESPECIALIDADES = [
  { label: 'Cardiologia',  value: 'cardiologia',  modalidades: ['presencial', 'telemedicina'] },
  { label: 'Ortopedia',    value: 'ortopedia',    modalidades: ['presencial', 'domiciliar'] },
  { label: 'Psicologia',   value: 'psicologia',   modalidades: ['presencial', 'telemedicina', 'domiciliar'] },
  { label: 'Fisioterapia', value: 'fisioterapia', modalidades: ['presencial', 'domiciliar'] },
];

// ─────────────────────────────────────────────────────────────────────────────
// Schema de teste — cada campo demonstra uma feature diferente do engine
// ─────────────────────────────────────────────────────────────────────────────

export const agendamentoTesteSchema: FormSchema = {
  fields: [

    // ── Feature 1: Opções estáticas fixas ─────────────────────────────────
    // Nenhuma subscription criada — o engine identifica o array e emite uma só vez.
    {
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

    // ── Feature 2: Opções estáticas filtradas por função ──────────────────
    // Dados no front-end. O engine assina scopeForm.valueChanges e aplica
    // distinctUntilChanged para não re-emitir quando o resultado for igual.
    {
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
      resetRules: [{ whenFieldsChange: ['modalidade'], value: null }],
    },

    // ── Feature 3: Validators dinâmicos com dependsOn ─────────────────────
    // Forma 3 (otimizada): só re-avalia quando 'modalidade' muda.
    // Sem dependsOn, re-avaliaria a cada keypress em qualquer campo.
    {
      key: 'duracao',
      type: FieldType.Number,
      label: 'Duração (min)',
      required: true,
      defaultValue: 30,
      validators: {
        dependsOn: ['modalidade'],
        evaluate: (ctx) => {
          const modalidade = ctx.getValue<string>('modalidade');
          return modalidade === 'telemedicina'
            ? [Validators.min(15), Validators.max(60)]
            : [Validators.min(30), Validators.max(120)];
        },
      },
      hint: 'Telemedicina: 15–60 min | Outros: 30–120 min',
    },

    // ── Feature 4: visible + required + opções via API com dependsOn ──────
    // Todas as regras usam dependsOn: o engine cria 2 subscriptions pontuais
    // em vez de ouvir o form inteiro. Em um form com 50 campos, a diferença
    // é significativa — cada keypress não dispara a avaliação deste campo.
    {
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
      // API recarrega apenas quando 'especialidade' ou 'modalidade' mudam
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

    // ── Feature 5: visible simples (Forma 2 — função pura) ────────────────
    // Use Forma 2 (função) quando a regra é simples e você não se preocupa
    // com performance extra. Use Forma 3 (dependsOn) em formulários grandes.
    {
      key: 'observacao',
      type: FieldType.Textarea,
      label: 'Observação',
      visible: (ctx) => !!ctx.getValue('profissional'),
      placeholder: 'Informações adicionais para o profissional',
    },

    // ── Feature 6: FormArray com estado row-scoped e multiselect via API ──
    // Cada linha é totalmente isolada:
    //   - 'periodos' da linha 1 busca API com a 'data' da linha 1
    //   - Mudar 'data' da linha 2 não afeta a linha 1
    //   - dependsOn: ['data'] é resolvido dentro do rowForm de cada linha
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
        rowSchema: [
          {
            key: 'data',
            type: FieldType.Date,
            label: 'Data',
            required: true,
            validators: [Validators.required],
          },
          {
            key: 'periodos',
            type: FieldType.MultiSelect,
            label: 'Períodos Disponíveis',
            defaultValue: [],
            // dependsOn: ['data'] aqui é row-scoped — referencia o controle
            // 'data' do rowForm desta linha, não de outra linha ou do rootForm
            enabled: {
              dependsOn: ['data'],
              evaluate: (ctx) => !!ctx.getValue('data'),
            },
            optionsSource: {
              endpoint: '/api/horarios-disponiveis',
              dependsOn: ['data'],
              params: (ctx) => ({
                data:         ctx.getValue('data'),
                // Para acessar campos fora do array, use ctx.rootForm
                profissional: ctx.rootForm.get('profissional')?.value,
              }),
            },
            resetRules: [{ whenFieldsChange: ['data'], value: [] }],
          },
        ],
      },
    },

  ],
};
