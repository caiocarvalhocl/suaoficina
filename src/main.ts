import { APP_INITIALIZER } from "@angular/core";
import { AuthService } from "./app/core/services/auth.service";
import { bootstrapApplication } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { provideAnimations } from "@angular/platform-browser/animations";
import { AppComponent } from "./app/app.component";
import { routes } from "./app/app.routes";
import { authInterceptor } from "./app/core/interceptors/auth.interceptor";
import { ConfirmationService, MessageService } from "primeng/api";
import { environment } from "@env/environment";
import { providePtBrLocale } from "./app/core/config/locale";

async function bootstrap(): Promise<void> {
  const demoInterceptors = environment.demo
    ? [(await import("./app/core/demo/demo-backend.interceptor")).demoBackendInterceptor]
    : [];

  await bootstrapApplication(AppComponent, {
    providers: [
      provideRouter(routes),
      {
        provide: APP_INITIALIZER,
        multi: true,
        deps: [AuthService],
        useFactory: (auth: AuthService) => () => auth.initialize(),
      },
      provideHttpClient(withInterceptors([authInterceptor, ...demoInterceptors])),
      provideAnimations(),
      providePtBrLocale(),
      MessageService,
      ConfirmationService,
    ],
  });
}

bootstrap().catch((err) => console.error(err));
