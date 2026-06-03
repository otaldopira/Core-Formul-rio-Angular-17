import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'demo',
    pathMatch: 'full',
  },
  {
    // Componente de demonstração completo — portfólio de todas as features do FormEngine
    path: 'demo',
    loadComponent: () =>
      import('../features/agendamento/components/agendamento-demo/agendamento-demo.component')
        .then(m => m.AgendamentoDemoComponent),
  },
  {
    // Componente de testes básicos (legado — mantido para referência)
    path: 'teste',
    loadComponent: () =>
      import('../features/agendamento/components/agendamento-teste/agendamento-teste.component')
        .then(m => m.AgendamentoTesteComponent),
  },
];
