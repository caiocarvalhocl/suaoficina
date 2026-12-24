# SuaOficina

Sistema web para gestão de oficinas de motocicletas: ordens de serviço, orçamentos, estoque, vendas, financeiro e relatórios.

> Versão pública e sanitizada de um produto real. Nome, marca e dados foram substituídos por equivalentes fictícios, e a documentação das regras de negócio não é publicada.

[![CI do frontend](https://github.com/caiocarvalhocl/suaoficina/actions/workflows/ci.yml/badge.svg)](https://github.com/caiocarvalhocl/suaoficina/actions/workflows/ci.yml)
[![CI da API](https://github.com/caiocarvalhocl/suaoficina-api/actions/workflows/ci.yml/badge.svg)](https://github.com/caiocarvalhocl/suaoficina-api/actions/workflows/ci.yml)
[![Security](https://github.com/caiocarvalhocl/suaoficina/actions/workflows/security.yml/badge.svg)](https://github.com/caiocarvalhocl/suaoficina/actions/workflows/security.yml)
[![Monitor](https://github.com/caiocarvalhocl/suaoficina/actions/workflows/monitor.yml/badge.svg)](https://github.com/caiocarvalhocl/suaoficina/actions/workflows/monitor.yml)

**[Testar a demo ao vivo](https://caiocarvalhocl.github.io/suaoficina/)** | [Código da API](https://github.com/caiocarvalhocl/suaoficina-api)

A demo roda inteira no navegador, sem servidor. Na tela de login, escolha um dos perfis e entre.

## Telas

<table>
  <tr>
    <td><img src="docs/screenshots/dashboard.png" alt="Painel inicial" width="420"/></td>
    <td><img src="docs/screenshots/dashboard-dark.png" alt="Painel inicial no tema escuro" width="420"/></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/service-orders-board.png" alt="Quadro de ordens de serviço" width="420"/></td>
    <td><img src="docs/screenshots/service-order-form.png" alt="Formulário de ordem de serviço" width="420"/></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/revenue-report.png" alt="Relatório de faturamento" width="420"/></td>
    <td><img src="docs/screenshots/login.png" alt="Tela de login" width="420"/></td>
  </tr>
</table>

## Tecnologias

| Camada | Tecnologias |
| --- | --- |
| Frontend | Angular 18 (componentes standalone e signals), TypeScript, RxJS, PrimeNG, PrimeFlex |
| Backend | Java 21, Spring Boot 3.5, Spring Security, Spring Data JPA, JWT, OpenAPI, Actuator |
| Banco de dados | PostgreSQL 16, Flyway |
| Testes | Karma, Jasmine, Cypress, JUnit 5, Testcontainers |
| Entrega | Docker, Nginx, GitHub Actions |

## Destaques de engenharia

- **Demo sem servidor:** uma API em memória no próprio navegador reproduz o comportamento da API real, inclusive erros e códigos de resposta.
- **Segurança:** JWT com rotação de refresh token e detecção de reuso, cookie `HttpOnly`, verificação em duas etapas (TOTP) com segredos cifrados em AES-256-GCM, limite de requisições e trilha de auditoria.
- **Consistência:** operações transacionais, controle de concorrência no estoque e idempotência em pagamentos.
- **Testes:** mais de 2.000 testes unitários no frontend com cobertura mínima exigida, ponta a ponta com Cypress e, na API, consultas reais em PostgreSQL com Testcontainers.
- **Entrega contínua:** lint, testes, build, CodeQL, varredura de segredos, imagens Docker e publicação da demo automáticos.
- **Operação:** verificação de saúde, métricas, scripts de backup e monitoramento de disponibilidade.
- **Interface:** tema claro e escuro, telas responsivas, controle de acesso por perfil, exportação CSV e impressão.

## Arquitetura

```mermaid
flowchart LR
    Browser["Angular 18 + PrimeNG"]
    Demo["API em memória (demo)"]
    Api["Java 21 + Spring Boot"]
    Db[("PostgreSQL 16")]

    Browser -- "demo pública" --> Demo
    Browser -- "REST + JWT" --> Api
    Api --> Db
```

## Como rodar

Frontend, neste repositório:

```bash
npm install
npm start
```

API, no repositório [suaoficina-api](https://github.com/caiocarvalhocl/suaoficina-api), depois de preencher os segredos no `.env`:

```bash
cp .env.example .env
docker compose up -d --build
```

A aplicação abre em `http://localhost:4200` e a API responde em `http://localhost:8080/api`.

<details>
<summary><strong>English</strong></summary>

Web system for motorcycle workshop management: service orders, quotes, inventory, sales, finance and reports.

This is a public, sanitised version of a real product. Name, brand and data were replaced with fictitious equivalents, and the business rules documentation is not published. The [live demo](https://caiocarvalhocl.github.io/suaoficina/) runs entirely in the browser; pick a profile on the login screen. The interface is in Portuguese.

- **Stack:** Angular 18, PrimeNG, Java 21, Spring Boot 3.5, PostgreSQL 16, Flyway, Docker, GitHub Actions.
- **Serverless demo:** an in-memory API reproduces the behaviour of the real one, including errors and status codes.
- **Security:** refresh token rotation with reuse detection, two-factor authentication, rate limiting and audit trail.
- **Quality:** more than 2,000 front-end unit tests with a coverage gate, Cypress end-to-end tests and Testcontainers in the API.

</details>

<details>
<summary><strong>Créditos das imagens</strong></summary>

Fotos do Wikimedia Commons, recortadas, redimensionadas e convertidas para WebP. As versões derivadas de fotos CC BY-SA continuam sob a mesma licença.

- `login.webp`: [DFC 3998](https://commons.wikimedia.org/wiki/File:DFC_3998_A_rugged_motorcycle_parked_in_front_of_a_small_well-used_workshop_filled_with_tools_and_spare_parts.jpg), de PattayaPatrol, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0).
- `dashboard.webp`: [Detailed view of a motorcycle engine](https://commons.wikimedia.org/wiki/File:Detailed_view_of_a_motorcycle_engine_showing_craftsmanship_and_design.jpg), de Shixart1985, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0).
- `service-orders.webp`: [Mechanic tools and worn vehicle parts](https://commons.wikimedia.org/wiki/File:Mechanic_tools_and_worn_vehicle_parts_arranged_on_a_stained_workshop_floor_during_repair_work.jpg), de Shixart1985, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0).
- `vehicles.webp`: [DSC 9374](https://commons.wikimedia.org/wiki/File:DSC_9374_Close-up_of_a_vintage_motorcycles_front_end_showing_the_headlight_and_dual_springer_front_suspension_in_warm_sunlight.jpg), de PattayaPatrol, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0).
- `clients.webp`: [Mechanic repairs motorcycle](https://commons.wikimedia.org/wiki/File:Mechanic_repairs_motorcycle_while_enjoying_a_sunny_afternoon.jpg), de Shixart1985, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0).
- `products.webp`: [DFC 2435](https://commons.wikimedia.org/wiki/File:DFC_2435_A_small_motorcycle_repair_and_parts_shop_with_several_scooters_parked_outside_while_a_mechanic_works_on_a_bike_and_colorful_fairings_and_rims_hang_on_display.jpg), de PattayaPatrol, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0).
- `categories.webp`: [DSC 9329](https://commons.wikimedia.org/wiki/File:DSC_9329_Close-up_of_a_polished_chrome_motorcycle_engine_and_foot_pegs_catching_the_sunlight.jpg), de PattayaPatrol, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0).

</details>
