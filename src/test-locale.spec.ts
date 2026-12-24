import { LOCALE_ID } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { APP_LOCALE } from "./app/core/config/locale";

beforeEach(() => {
  TestBed.configureTestingModule({
    providers: [{ provide: LOCALE_ID, useValue: APP_LOCALE }],
  });
});
