import { TestBed } from "@angular/core/testing";
import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from "@angular/common/http";
import { Router } from "@angular/router";
import { firstValueFrom } from "rxjs";
import { environment } from "@env/environment";
import { authInterceptor } from "../interceptors/auth.interceptor";
import { AuthService } from "../services/auth.service";
import { UserService } from "../services/user.service";
import { demoBackendInterceptor } from "./demo-backend.interceptor";

describe("password change in the demo build", () => {
  let http: HttpClient;
  let authService: AuthService;
  let userService: UserService;
  let router: jasmine.SpyObj<Router>;

  const operatorEmail = "operador@suaoficina.example";
  let operatorPassword = "demo123";
  const me = () => firstValueFrom(http.get<{ id: number }>(`${environment.apiUrl}/users/me`));
  const failureOf = (promise: Promise<unknown>) =>
    promise.then(
      () => undefined,
      (error: HttpErrorResponse) => error,
    );

  beforeEach(async () => {
    localStorage.clear();
    router = jasmine.createSpyObj("Router", ["navigate"]);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor, demoBackendInterceptor])),
        { provide: Router, useValue: router },
      ],
    });
    http = TestBed.inject(HttpClient);
    authService = TestBed.inject(AuthService);
    userService = TestBed.inject(UserService);
    await firstValueFrom(authService.login({ email: operatorEmail, password: operatorPassword }));
  });

  afterEach(() => localStorage.clear());

  const changePassword = async (newPassword: string): Promise<void> => {
    await firstValueFrom(
      userService.changeMyPassword({ currentPassword: operatorPassword, newPassword }),
    );
    operatorPassword = newPassword;
  };

  it("keeps the session working with the new tokens", async () => {
    const before = authService.getToken();

    await changePassword("senha-nova-1");

    expect(authService.getToken()).not.toBe(before);
    expect((await me()).id).toBe(2);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it("renews the new cookie session after changing the password", async () => {
    await changePassword("senha-nova-2");
    const token = authService.getToken();
    await firstValueFrom(authService.renewAccessToken());
    expect(authService.getToken()).not.toBe(token);
  });

  it("keeps the old tokens when the current password is wrong", async () => {
    const before = authService.getToken();

    const failure = await failureOf(
      firstValueFrom(userService.changeMyPassword({ currentPassword: "errada", newPassword: "senha-nova-3" })),
    );

    expect(failure?.status).toBe(400);
    expect(authService.getToken()).toBe(before);
    expect((await me()).id).toBe(2);
  });
});
