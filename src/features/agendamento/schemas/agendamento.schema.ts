import { AbstractControl, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { FieldType, FormSchema } from '../../../core/form-engine';

// ─────────────────────────────────────────────────────────────────────────────
// Validator cross-field de linha
// ─────────────────────────────────────────────────────────────────────────────

const horariosRowValidator: ValidatorFn = (group: AbstractControl): ValidationErrors | null => {
  const data      = group.get('data')?.value;
  const horario   = group.get('horario')?.value;
  if (!data || !horario) return null;
  // Exemplo: horário das 08h não pode ser escolhido para finais de semana
  const diaSemana = new Date(data).getDay();
  return (diaSemana === 0 || diaSemana === 6) && horario === '08:00'
    ? { horarioInvalidoFimDeSemana: true }
    : null;
};

// ─────────────────────────────────────────────────────────────────────────────
// Schema real de agendamento
// ─────────────────────────────────────────────────────────────────────────────

export const agendamentoSchema: FormSchema = {
  fields: [

    {
      key: 'unidade',
      type: FieldType.Select,
      label: 'Unidade',
      required: true,
      validators: [Validators.required],
      optionsSource: {
        endpoint: '/api/unidades',
      },
    },

    {
      key: 'tipoAtendimento',
      type: FieldType.Select,
      label: 'Tipo de Atendimento',
      required: true,
      validators: [Validators.required],
      enabled: {
        dependsOn: ['unidade'],
        evaluate: (ctx) => !!ctx.getValue('unidade'),
      },
      optionsSource: {
        endpoint: '/api/tipos-atendimento',
        dependsOn: ['unidade'],
        params: (ctx) => ({ unidadeId: ctx.getValue('unidade') }),
      },
      resetRules: [{ whenFieldsChange: ['unidade'], value: null }],
    },

    {
      key: 'especialidade',
      type: FieldType.Select,
      label: 'Especialidade',
      required: true,
      validators: [Validators.required],
      visible: {
        dependsOn: ['tipoAtendimento'],
        evaluate: (ctx) => !!ctx.getValue('tipoAtendimento'),
      },
      optionsSource: {
        endpoint: '/api/especialidades',
        dependsOn: ['tipoAtendimento', 'unidade'],
        params: (ctx) => ({
          tipoAtendimento: ctx.getValue('tipoAtendimento'),
          unidadeId:       ctx.getValue('unidade'),
        }),
      },
      resetRules: [{ whenFieldsChange: ['tipoAtendimento'], value: null }],
    },

    {
      key: 'profissional',
      type: FieldType.Select,
      label: 'Profissional',
      required: true,
      validators: [Validators.required],
      visible: {
        dependsOn: ['especialidade'],
        evaluate: (ctx) => !!ctx.getValue('especialidade'),
      },
      optionsSource: {
        endpoint: '/api/profissionais',
        dependsOn: ['especialidade', 'unidade'],
        params: (ctx) => ({
          especialidade: ctx.getValue('especialidade'),
          unidadeId:     ctx.getValue('unidade'),
        }),
      },
      resetRules: [{ whenFieldsChange: ['especialidade'], value: null }],
    },

    {
      key: 'observacao',
      type: FieldType.Textarea,
      label: 'Observação',
      visible: {
        dependsOn: ['profissional'],
        evaluate: (ctx) => !!ctx.getValue('profissional'),
      },
      placeholder: 'Informações adicionais para o profissional (opcional)',
    },

    {
      key: 'servicosAdicionais',
      type: FieldType.Hidden,
      label: 'Serviços Adicionais',
      visible: {
        dependsOn: ['profissional'],
        evaluate: (ctx) => !!ctx.getValue('profissional'),
      },
      arrayConfig: {
        maxRows: 10,
        rowValidators: [horariosRowValidator],
        rowSchema: [
          {
            key: 'data',
            type: FieldType.Date,
            label: 'Data',
            required: true,
            validators: [Validators.required],
          },
          {
            key: 'horario',
            type: FieldType.Select,
            label: 'Horário',
            required: true,
            validators: [Validators.required],
            enabled: {
              dependsOn: ['data'],
              evaluate: (ctx) => !!ctx.getValue('data'),
            },
            optionsSource: {
              endpoint: '/api/horarios-disponiveis',
              dependsOn: ['data'],
              params: (ctx) => ({
                data:          ctx.getValue('data'),
                profissional:  ctx.rootForm.get('profissional')?.value,
                unidadeId:     ctx.rootForm.get('unidade')?.value,
              }),
            },
            resetRules: [{ whenFieldsChange: ['data'], value: null }],
          },
          {
            key: 'procedimentos',
            type: FieldType.MultiSelect,
            label: 'Procedimentos',
            defaultValue: [],
            visible: {
              dependsOn: ['horario'],
              evaluate: (ctx) => !!ctx.getValue('horario'),
            },
            optionsSource: {
              endpoint: '/api/procedimentos',
              dependsOn: ['horario'],
              params: (ctx) => ({
                horario:       ctx.getValue('horario'),
                profissional:  ctx.rootForm.get('profissional')?.value,
              }),
            },
          },
        ],
      },
    },

  ],
};
