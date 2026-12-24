import { registerLocaleData } from "@angular/common";
import localePt from "@angular/common/locales/pt";
import { APP_INITIALIZER, LOCALE_ID, Provider } from "@angular/core";
import { PrimeNGConfig, Translation } from "primeng/api";

export const APP_LOCALE = "pt-BR";

registerLocaleData(localePt, APP_LOCALE);

export const PT_BR_TRANSLATION: Translation = {
  startsWith: "Começa com",
  contains: "Contém",
  notContains: "Não contém",
  endsWith: "Termina com",
  equals: "Igual a",
  notEquals: "Diferente de",
  noFilter: "Sem filtro",
  lt: "Menor que",
  lte: "Menor ou igual a",
  gt: "Maior que",
  gte: "Maior ou igual a",
  is: "É",
  isNot: "Não é",
  before: "Antes",
  after: "Depois",
  dateIs: "Data é",
  dateIsNot: "Data não é",
  dateBefore: "Data anterior a",
  dateAfter: "Data posterior a",
  clear: "Limpar",
  apply: "Aplicar",
  matchAll: "Corresponder a todos",
  matchAny: "Corresponder a qualquer",
  addRule: "Adicionar regra",
  removeRule: "Remover regra",
  accept: "Sim",
  reject: "Não",
  choose: "Escolher",
  upload: "Enviar",
  cancel: "Cancelar",
  dayNames: [
    "domingo",
    "segunda-feira",
    "terça-feira",
    "quarta-feira",
    "quinta-feira",
    "sexta-feira",
    "sábado",
  ],
  dayNamesShort: ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"],
  dayNamesMin: ["D", "S", "T", "Q", "Q", "S", "S"],
  monthNames: [
    "janeiro",
    "fevereiro",
    "março",
    "abril",
    "maio",
    "junho",
    "julho",
    "agosto",
    "setembro",
    "outubro",
    "novembro",
    "dezembro",
  ],
  monthNamesShort: [
    "jan",
    "fev",
    "mar",
    "abr",
    "mai",
    "jun",
    "jul",
    "ago",
    "set",
    "out",
    "nov",
    "dez",
  ],
  dateFormat: "dd/mm/yy",
  firstDayOfWeek: 0,
  today: "Hoje",
  weekHeader: "Sem",
  weak: "Fraca",
  medium: "Média",
  strong: "Forte",
  passwordPrompt: "Digite uma senha",
  emptyMessage: "Nenhum resultado encontrado",
  emptyFilterMessage: "Nenhum resultado encontrado",
};

export function applyPrimeNgTranslation(config: PrimeNGConfig): () => void {
  return () => config.setTranslation(PT_BR_TRANSLATION);
}

export function providePtBrLocale(): Provider[] {
  return [
    { provide: LOCALE_ID, useValue: APP_LOCALE },
    {
      provide: APP_INITIALIZER,
      useFactory: applyPrimeNgTranslation,
      deps: [PrimeNGConfig],
      multi: true,
    },
  ];
}
