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

import { FormEngineService, FormEngineSession } from '../../../../core/form-engine';
import { ArrayRowState, FieldState } from '../../../../core/form-engine/models/field-state.model';
import { FieldOption } from '../../../../core/form-engine/models/field-option.model';
import { MockApiCounterService } from '../../services/mock-api-counter.service';
import { agendamentoTesteSchema } from '../../schemas/agendamento-teste.schema';

@Component({
  selector: 'app-agendamento-teste',
  standalone: true,
  // OnPush + Signals: Angular só re-renderiza as expressões que leram um Signal
  // que mudou — sem varredura do template inteiro.
  changeDetection: ChangeDetectionStrategy.OnPush,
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
  ],
  templateUrl: './agendamento-teste.component.html',
})
export class AgendamentoTesteComponent implements DoCheck, AfterViewChecked {

  // ── Serviços via inject() ──────────────────────────────────────────────────
  // inject() em campo de classe é o padrão Angular moderno.
  // Não use constructor(private service: Service) — inject() é mais flexível,
  // funciona em funções factory e facilita testes sem herança de construtor.
  protected readonly apiCounter = inject(MockApiCounterService);

  // ── Session do engine ──────────────────────────────────────────────────────
  // build() deve ser chamado aqui (campo de classe) — o contexto de injeção
  // Angular está ativo neste momento e inject(DestroyRef) / inject(Injector)
  // dentro do build() ficam vinculados ao ciclo de vida deste componente.
  protected readonly session: FormEngineSession =
    inject(FormEngineService).build(agendamentoTesteSchema);

  protected readonly form = this.session.form;

  // ── Estado dos campos como propriedades ───────────────────────────────────
  // Evita chamar session.stateOf() diretamente no template.
  // Chamar métodos no template (ex: stateOf('x').visible()) executa a chamada
  // a cada ciclo de CD — mesmo que o resultado não mude.
  // Com referências diretas ao Signal, o Angular rastreia apenas quem o lê.
  protected readonly modalidadeState    = this.session.stateOf('modalidade');
  protected readonly especialidadeState = this.session.stateOf('especialidade');
  protected readonly duracaoState       = this.session.stateOf('duracao');
  protected readonly profissionalState  = this.session.stateOf('profissional');
  protected readonly observacaoState    = this.session.stateOf('observacao');
  protected readonly horariosState      = this.session.stateOf('horarios');

  // ── Opções como Signals ────────────────────────────────────────────────────
  // optionsSignalOf() usa toSignal() internamente — mais eficiente que async pipe.
  // async pipe: markForCheck() a cada emissão → re-verifica o componente inteiro.
  // Signal:     atualiza apenas as expressões que o leram.
  protected readonly modalidadeOpcoes   : Signal<FieldOption[]> = this.session.optionsSignalOf('modalidade');
  protected readonly especialidadeOpcoes: Signal<FieldOption[]> = this.session.optionsSignalOf('especialidade');
  protected readonly profissionalOpcoes : Signal<FieldOption[]> = this.session.optionsSignalOf('profissional');

  // ── Valor do formulário como Signal ───────────────────────────────────────
  // toSignal converte o Observable valueChanges em um Signal reativo.
  // O template lê formValue() e só re-renderiza quando o valor mudar.
  protected readonly formValue = toSignal(
    this.form.valueChanges.pipe(
      startWith(null),
      map(() => this.form.getRawValue()),
    ),
    { initialValue: this.form.getRawValue() },
  );

  // ── FormArray ──────────────────────────────────────────────────────────────
  // Signal de linhas: atualizado via .update() → Angular detecta a mudança
  // e re-renderiza apenas o @for que o consome. Sem ChangeDetectorRef.markForCheck().
  protected readonly rows = signal<ArrayRowState[]>([]);

  // ── Métricas de performance ────────────────────────────────────────────────
  //
  // Por que números plain (não Signals) para os contadores?
  //
  // Se usarmos Signal aqui, atualizar o Signal dentro de um lifecycle hook
  // agenda um novo ciclo de CD, que chama o hook novamente — loop infinito.
  // O Angular limita esses loops, daí o salto de centenas de uma vez.
  //
  // Números plain com OnPush são seguros:
  // - Não disparam CD ao serem incrementados
  // - São lidos pela template durante renders causados por outros Signals
  // - A diferença entre doCheckCount e viewCheckCount mostra o quanto
  //   OnPush + Signals evitou verificações desnecessárias da view
  //
  protected doCheckCount  = 0; // toda vez que Angular considerou verificar este componente
  protected viewCheckCount = 0; // toda vez que a view foi de fato verificada (OnPush permitiu)

  ngDoCheck(): void {
    this.doCheckCount++;
  }

  ngAfterViewChecked(): void {
    this.viewCheckCount++;
  }

  // ── FormArray — adição e remoção de linhas ─────────────────────────────────

  addHorario(): void {
    const row = this.session.addRow('horarios');
    if (!row) return;

    // signal.update(): atualiza o array de forma imutável → Angular detecta a mudança.
    // Sem ChangeDetectorRef.markForCheck() — o Signal cuida do re-render.
    this.rows.update(current => [...current, row]);
  }

  removeHorario(rowIndex: number): void {
    this.session.removeRow('horarios', rowIndex);
    this.rows.update(current =>
      current
        .filter((_, i) => i !== rowIndex)
        .map((r, i) => ({ ...r, rowIndex: i })), // reindexar referências locais
    );
  }

  resetCounters(): void {
    this.doCheckCount   = 0;
    this.viewCheckCount = 0;
    this.apiCounter.reset();
  }

  // ── Helpers de template ────────────────────────────────────────────────────

  protected get horariosArray(): FormArray {
    return this.session.getFormArray('horarios');
  }

  /** Estado de um campo de linha — chamado no template apenas para linhas do FormArray */
  protected rowStateOf(rowIndex: number, fieldKey: string): FieldState | undefined {
    return this.session.getRowFieldState('horarios', rowIndex, fieldKey);
  }
}
