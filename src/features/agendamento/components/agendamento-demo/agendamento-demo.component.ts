import {
  AfterViewChecked,
  ChangeDetectionStrategy,
  Component,
  DoCheck,
  Signal,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormArray, ReactiveFormsModule } from '@angular/forms';
import { AsyncPipe, JsonPipe } from '@angular/common';
import { map, startWith } from 'rxjs';

import { DropdownModule } from 'primeng/dropdown';
import { MultiSelectModule } from 'primeng/multiselect';
import { InputNumberModule } from 'primeng/inputnumber';
import { CalendarModule } from 'primeng/calendar';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { TagModule } from 'primeng/tag';
import { DividerModule } from 'primeng/divider';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { ChipModule } from 'primeng/chip';
import { CheckboxModule } from 'primeng/checkbox';
import { MessageModule } from 'primeng/message';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';

import { FormEngineService, FormEngineSession } from '../../../../core/form-engine';
import { ArrayRowState, FieldState } from '../../../../core/form-engine/models/field-state.model';
import { FieldOption } from '../../../../core/form-engine/models/field-option.model';
import { MockApiCounterService } from '../../services/mock-api-counter.service';
import {
  AGENDAMENTO_MOCK,
  AgendamentoMock,
  agendamentoDemoSchema,
} from '../../schemas/agendamento-demo.schema';

@Component({
  selector: 'app-agendamento-demo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [MessageService],
  imports: [
    ReactiveFormsModule,
    AsyncPipe,
    JsonPipe,
    DropdownModule,
    MultiSelectModule,
    InputNumberModule,
    CalendarModule,
    ButtonModule,
    CardModule,
    TagModule,
    DividerModule,
    InputTextareaModule,
    ChipModule,
    CheckboxModule,
    MessageModule,
    ToastModule,
  ],
  templateUrl: './agendamento-demo.component.html',
})
export class AgendamentoDemoComponent implements DoCheck, AfterViewChecked {

  // ── Serviços ──────────────────────────────────────────────────────────────
  protected readonly apiCounter   = inject(MockApiCounterService);
  private  readonly msgService    = inject(MessageService);

  // ── Session (campo de classe = contexto de injeção ativo) ─────────────────
  protected readonly session: FormEngineSession =
    inject(FormEngineService).build(agendamentoDemoSchema);

  protected readonly form = this.session.form;

  // ── Referências de estado (evita chamadas de método no template) ──────────
  protected readonly modoRestritoState     = this.session.stateOf('modoRestrito');
  protected readonly perfilUsuarioState    = this.session.stateOf('perfilUsuario');
  protected readonly modalidadeState       = this.session.stateOf('modalidade');
  protected readonly especialidadeState    = this.session.stateOf('especialidade');
  protected readonly profissionalState     = this.session.stateOf('profissional');
  protected readonly motivoPresencialState = this.session.stateOf('motivoPresencial');
  protected readonly obsAdminState         = this.session.stateOf('observacaoAdmin');
  protected readonly duracaoState          = this.session.stateOf('duracao');
  protected readonly urgenteState          = this.session.stateOf('urgente');
  protected readonly obsPacienteState      = this.session.stateOf('observacaoPaciente');
  protected readonly horariosState         = this.session.stateOf('horarios');

  // ── Opções como Signals (substitui async pipe) ────────────────────────────
  protected readonly perfilOpcoes      : Signal<FieldOption[]> = this.session.optionsSignalOf('perfilUsuario');
  protected readonly modalidadeOpcoes  : Signal<FieldOption[]> = this.session.optionsSignalOf('modalidade');
  protected readonly especialidadeOpcoes: Signal<FieldOption[]> = this.session.optionsSignalOf('especialidade');
  protected readonly profissionalOpcoes: Signal<FieldOption[]> = this.session.optionsSignalOf('profissional');

  // ── Valor do formulário reativo ───────────────────────────────────────────
  protected readonly formValue = toSignal(
    this.form.valueChanges.pipe(startWith(null), map(() => this.form.getRawValue())),
    { initialValue: this.form.getRawValue() },
  );

  // ── FormArray ──────────────────────────────────────────────────────────────
  protected readonly rows = signal<ArrayRowState[]>([]);

  protected get horariosArray(): FormArray {
    return this.session.getFormArray('horarios');
  }

  // ── Estado de submit ───────────────────────────────────────────────────────
  protected readonly isSubmitting = signal(false);
  protected readonly submitStatus = signal<'idle' | 'success' | 'error'>('idle');

  // ── Métricas de performance ────────────────────────────────────────────────
  // Números plain (não Signals) — evitam loop de render ao serem incrementados
  // em lifecycle hooks. São lidos pela template no próximo render causado por Signals.
  protected doCheckCount   = 0;
  protected viewCheckCount = 0;

  ngDoCheck(): void       { this.doCheckCount++; }
  ngAfterViewChecked(): void { this.viewCheckCount++; }

  // ── FormArray — gerenciamento de linhas ───────────────────────────────────

  addHorario(): void {
    const row = this.session.addRow('horarios');
    if (!row) return;
    this.rows.update(current => [...current, row]);
  }

  removeHorario(rowIndex: number): void {
    this.session.removeRow('horarios', rowIndex);
    this.rows.update(current =>
      current
        .filter((_, i) => i !== rowIndex)
        .map((r, i) => ({ ...r, rowIndex: i })),
    );
  }

  rowStateOf(rowIndex: number, fieldKey: string): FieldState | undefined {
    return this.session.getRowFieldState('horarios', rowIndex, fieldKey);
  }

  // ── Modo de edição — carregar dados existentes ────────────────────────────

  /**
   * Simula o carregamento de um agendamento existente para edição.
   * Demonstra como popular o formulário via patchValue após busca de API.
   *
   * Fluxo real: GET /api/agendamentos/:id → patchValue(response)
   */
  carregarDados(): void {
    const mock: AgendamentoMock = AGENDAMENTO_MOCK;

    // 1. Limpar estado atual
    this.limpar();

    // 2. Preencher campos raiz
    // patchValue: só atualiza campos fornecidos (ignora os ausentes)
    // setValue:   exige todos os campos — use patchValue para edição parcial
    this.form.patchValue({
      modoRestrito:       mock.modoRestrito,
      perfilUsuario:      mock.perfilUsuario,
      modalidade:         mock.modalidade,
      especialidade:      mock.especialidade,
      motivoPresencial:   mock.motivoPresencial,
      observacaoAdmin:    mock.observacaoAdmin,
      duracao:            mock.duracao,
      profissional:       mock.profissional,
      urgente:            mock.urgente,
      observacaoPaciente: mock.observacaoPaciente,
    });

    // 3. Preencher linhas do FormArray
    // Cada linha é adicionada via addRow() e depois populada com patchValue
    for (const horario of mock.horarios) {
      const row = this.session.addRow('horarios');
      if (!row) break;
      this.rows.update(r => [...r, row]);
      // patchValue no FormGroup da linha — as opções de 'periodos' serão
      // carregadas pela API após dataInicio/dataFim serem preenchidos
      row.rowForm.patchValue(horario);
    }
  }

  // ── Submit ─────────────────────────────────────────────────────────────────

  /**
   * Valida o formulário completo e simula envio à API.
   * Demonstra: form.markAllAsTouched(), form.valid, estado de loading.
   */
  submit(): void {
    if (this.form.invalid) {
      // Marca todos os controles como tocados para exibir erros de validação
      this.form.markAllAsTouched();
      this.msgService.add({
        severity: 'warn',
        summary:  'Formulário inválido',
        detail:   'Corrija os campos destacados antes de enviar.',
      });
      return;
    }

    this.isSubmitting.set(true);
    this.submitStatus.set('idle');

    // Simula POST /api/agendamentos com delay de 2s
    setTimeout(() => {
      this.isSubmitting.set(false);
      this.submitStatus.set('success');
      this.msgService.add({
        severity: 'success',
        summary:  'Agendamento enviado!',
        detail:   'Os dados foram salvos com sucesso.',
        life:     4000,
      });
    }, 2000);
  }

  limpar(): void {
    // Limpar FormArray
    const arr = this.session.getFormArray('horarios');
    while (arr.length > 0) {
      this.session.removeRow('horarios', 0);
    }
    this.rows.set([]);

    // Resetar form raiz
    this.form.reset({
      modoRestrito:  false,
      perfilUsuario: 'basico',
    });

    this.submitStatus.set('idle');
  }

  resetCounters(): void {
    this.doCheckCount   = 0;
    this.viewCheckCount = 0;
    this.apiCounter.reset();
  }
}
