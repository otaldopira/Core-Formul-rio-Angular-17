import { FormContext } from './form-context.model';

export interface ResetRule {
  /** Keys dos campos que disparam o reset */
  whenFieldsChange: string[];
  /**
   * Condição opcional. Se não informada, reseta sempre que os campos mudam.
   * Recebe os valores atuais dos campos gatilho e o contexto do form.
   */
  condition?: (triggerValues: Record<string, unknown>, ctx: FormContext) => boolean;
  /**
   * Valor para resetar. Pode ser estático ou uma função.
   * Se não informado, usa o defaultValue do FieldConfig.
   */
  value?: unknown | ((ctx: FormContext) => unknown);
}
