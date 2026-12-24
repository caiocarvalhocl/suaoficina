import { AccordionModule } from "primeng/accordion";
import { InputMaskModule } from "primeng/inputmask";
import { fiscalControl, fiscalDigits, FISCAL_MASKS, PRODUCT_ORIGINS } from "@shared/utils/fiscal.util";
import { Component, OnInit, signal, ViewChild } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule, NgForm, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { InputTextModule } from "primeng/inputtext";
import { InputTextareaModule } from "primeng/inputtextarea";
import { InputNumberModule } from "primeng/inputnumber";
import { DropdownModule } from "primeng/dropdown";
import { ButtonModule } from "primeng/button";
import { ToastModule } from "primeng/toast";
import { MessageService } from "primeng/api";
import {
  ProductService,
  Product,
} from "../../../core/services/product.service";
import {
  CategoryService,
  Category,
} from "../../../core/services/category.service";
import { FormFieldComponent } from "@shared/components/form-field/form-field.component";
import { HttpErrorResponse } from "@angular/common/http";
import {
  applyFieldErrors,
  describeApiError,
} from "@shared/utils/api-error.util";

@Component({
  selector: "app-product-form",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    AccordionModule,
    InputMaskModule,
    RouterLink,
    InputTextModule,
    InputTextareaModule,
    InputNumberModule,
    DropdownModule,
    ButtonModule,
    ToastModule,
    FormFieldComponent,
  ],
  providers: [MessageService],
  templateUrl: "./product-form.component.html",
})
export class ProductFormComponent implements OnInit {
  @ViewChild(NgForm) private form?: NgForm;

  product: Product = {
    name: "",
    salePrice: 0,
    stockQuantity: 0,
    minimumStock: 0,
    unit: "UN",
  };
  readonly origins = PRODUCT_ORIGINS;
  readonly fiscalMasks = FISCAL_MASKS;
  readonly fiscalForm = new FormGroup({
    ncm: fiscalControl("ncm"),
    cest: fiscalControl("cest"),
    origin: fiscalControl<number>("origin"),
    cfop: fiscalControl("cfop"),
    icmsCode: fiscalControl("icmsCode"),
    pisCst: fiscalControl("pisCst"),
    cofinsCst: fiscalControl("cofinsCst"),
    commercialUnit: fiscalControl("commercialUnit"),
  });
  categories: Category[] = [];
  isEditing = signal(false);
  saving = signal(false);
  loading = signal(false);

  unitOptions = [
    { label: "Unidade", value: "UN" },
    { label: "Par", value: "PAR" },
    { label: "Kit", value: "KIT" },
    { label: "Litro", value: "LT" },
    { label: "Kg", value: "KG" },
    { label: "Metro", value: "MT" },
  ];

  constructor(
    private productService: ProductService,
    private categoryService: CategoryService,
    private messageService: MessageService,
    private route: ActivatedRoute,
    private router: Router,
  ) {}

  ngOnInit(): void {
    this.loadCategories();
    const id = this.route.snapshot.paramMap.get("id");
    if (id) {
      this.isEditing.set(true);
      this.loadProduct(+id);
    }
  }

  loadCategories(): void {
    this.categoryService.findAllActive().subscribe({
      next: (categories: Category[]) => {
        this.categories = categories;
      },
    });
  }

  loadProduct(id: number): void {
    this.loading.set(true);
    this.productService.findById(id).subscribe({
      next: (product: Product) => {
        this.product = product;
        this.fiscalForm.reset({ ...product, ncm: fiscalDigits(product.ncm) || null });
        this.loading.set(false);
      },
      error: () => {
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: "Produto não encontrado",
        });
        this.loading.set(false);
        this.router.navigate(["/products"]);
      },
    });
  }

  onSubmit(): void {
    this.fiscalForm.markAllAsTouched();
    if (this.fiscalForm.invalid || this.saving()) return;
    this.product = { ...this.product, ...this.fiscalForm.getRawValue() };
    this.saving.set(true);
    const operation = this.isEditing()
      ? this.productService.update(this.product.id!, this.product)
      : this.productService.create(this.product);

    operation.subscribe({
      next: () => {
        this.messageService.add({
          severity: "success",
          summary: "Sucesso",
          detail: `Produto ${this.isEditing() ? "atualizado" : "criado"} com sucesso`,
        });
        setTimeout(() => this.router.navigate(["/products"]), 1000);
      },
      error: (err: HttpErrorResponse) => {
        const unmatched = applyFieldErrors({ controls: { ...this.form?.controls, ...this.fiscalForm.controls } }, err);
        this.saving.set(false);
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: describeApiError(
            err,
            "Não foi possível salvar o produto",
            unmatched,
          ),
        });
      },
    });
  }
}
