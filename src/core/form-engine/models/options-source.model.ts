import { FormContext } from './form-context.model';
import { FieldOption } from './field-option.model';

export interface OptionsSource {
  /** Endpoint da API */
  endpoint: string;
  /**
   * Parâmetros dinâmicos da requisição.
   * Recebe o contexto do form (inclui rowIndex para FormArray).
   */
  params?: (ctx: FormContext) => Record<string, unknown>;
  /**
   * Keys dos campos que, ao mudar, disparam novo carregamento das opções.
   * Em FormArray, o escopo é a própria linha (row-scoped).
   */
  dependsOn?: string[];
  /** Transforma a resposta da API em FieldOption[]. Default: resposta já é FieldOption[] */
  map?: (response: unknown) => FieldOption[];
  /** HTTP method. Default: 'GET' */
  method?: 'GET' | 'POST';
}
