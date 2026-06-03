import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { delay, of } from 'rxjs';
import { MockApiCounterService } from '../services/mock-api-counter.service';

// ─── Base de dados mock ────────────────────────────────────────────────────────

const PROFISSIONAIS = [
  { label: 'Dr. Carlos Souza',   value: 'carlos',  especialidade: 'cardiologia', modalidades: ['presencial', 'telemedicina'] },
  { label: 'Dra. Ana Lima',      value: 'ana',     especialidade: 'cardiologia', modalidades: ['telemedicina'] },
  { label: 'Dr. Pedro Alves',    value: 'pedro',   especialidade: 'ortopedia',   modalidades: ['presencial', 'domiciliar'] },
  { label: 'Dra. Marcia Costa',  value: 'marcia',  especialidade: 'psicologia',  modalidades: ['presencial', 'telemedicina', 'domiciliar'] },
  { label: 'Dr. Rafael Melo',    value: 'rafael',  especialidade: 'fisioterapia',modalidades: ['presencial', 'domiciliar'] },
];

const HORARIOS_MANHA = [
  { label: '08:00', value: '08:00' },
  { label: '09:00', value: '09:00' },
  { label: '10:00', value: '10:00' },
  { label: '11:00', value: '11:00' },
];

const HORARIOS_TARDE = [
  { label: '14:00', value: '14:00' },
  { label: '15:00', value: '15:00' },
  { label: '16:00', value: '16:00' },
  { label: '17:00', value: '17:00' },
];

// ─── Handlers por endpoint ─────────────────────────────────────────────────────

type Params = Record<string, string>;

const HANDLERS: Record<string, (params: Params) => unknown> = {

  '/api/profissionais': ({ especialidade, modalidade }) =>
    PROFISSIONAIS
      .filter(p =>
        (!especialidade || p.especialidade === especialidade) &&
        (!modalidade    || p.modalidades.includes(modalidade)),
      )
      .map(({ label, value }) => ({ label, value })),

  '/api/horarios-disponiveis': ({ dataInicio, dataFim, data, profissional }) => {
    // Aceita tanto 'data' (schema simples) quanto 'dataInicio'/'dataFim' (schema completo)
    const referencia = dataInicio ?? data;
    if (!referencia) return [];

    // Simula disponibilidade variada baseada no hash da data+profissional
    const seed = (referencia + (profissional ?? '') + (dataFim ?? '')).length % 3;
    const todos = [...HORARIOS_MANHA, ...HORARIOS_TARDE];
    return todos.filter((_, i) => i % 3 !== seed);
  },

};

// ─── Interceptor ──────────────────────────────────────────────────────────────

/**
 * Intercepta chamadas aos endpoints de mock e retorna dados simulados.
 * Simula latência de rede para demonstrar estados de loading.
 *
 * Endpoints suportados:
 *   GET  /api/profissionais        → filtro por especialidade e modalidade
 *   GET  /api/horarios-disponiveis → filtro por data, dataInicio, dataFim, profissional
 */
export const mockApiInterceptor: HttpInterceptorFn = (req, next) => {
  const handler = HANDLERS[req.url];
  if (!handler) return next(req);

  const counter = inject(MockApiCounterService);
  counter.increment();

  const params: Params = req.method === 'POST'
    ? (req.body as Params ?? {})
    : Object.fromEntries(req.params.keys().map(k => [k, req.params.get(k) ?? '']));

  const body = handler(params);

  // Latência simulada de 600ms para deixar o estado de loading visível
  return of(new HttpResponse({ body, status: 200 })).pipe(delay(600));
};
