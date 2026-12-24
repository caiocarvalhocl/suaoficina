import type { Category } from "../services/category.service";
import type { Product, StockMovement } from "../services/product.service";
import type { User } from "../services/user.service";

const DAY = 86_400_000;

interface ExtraProduct {
  name: string;
  categoryId?: number;
  costPrice: number;
  salePrice: number;
  minimumStock: number;
  active: boolean;
  history: { type: StockMovement["type"]; quantity: number; daysAgo: number; reason: string }[];
}

const EXTRA_PRODUCTS: ExtraProduct[] = [
  {
    name: "Capa de banco universal",
    costPrice: 38,
    salePrice: 89.9,
    minimumStock: 3,
    active: true,
    history: [
      { type: "IN", quantity: 6, daysAgo: 40, reason: "Compra de fornecedor" },
      { type: "OUT", quantity: 6, daysAgo: 12, reason: "Venda no balcão" },
    ],
  },
  {
    name: "Lâmpada de seta (descontinuada)",
    categoryId: 4,
    costPrice: 4,
    salePrice: 12.9,
    minimumStock: 4,
    active: false,
    history: [
      { type: "IN", quantity: 5, daysAgo: 90, reason: "Compra de fornecedor" },
      { type: "OUT", quantity: 4, daysAgo: 20, reason: "Venda no balcão" },
    ],
  },
];

export function addExtraProducts(
  products: Product[],
  movements: StockMovement[],
  categories: readonly Category[],
  user: User,
  now: number = Date.now(),
): void {
  for (const extra of EXTRA_PRODUCTS) {
    const id = products.length + 1;
    const product: Product = {
      id,
      name: extra.name,
      categoryId: extra.categoryId,
      categoryName: categories.find((category) => category.id === extra.categoryId)?.name,
      costPrice: extra.costPrice,
      salePrice: extra.salePrice,
      stockQuantity: 0,
      minimumStock: extra.minimumStock,
      unit: "UN",
      barcode: `789000000${String(id).padStart(4, "0")}`,
      active: extra.active,
      createdAt: new Date(now - (extra.history[0].daysAgo + 1) * DAY).toISOString(),
    };
    for (const step of extra.history) {
      const previous = product.stockQuantity;
      product.stockQuantity = step.type === "IN" ? previous + step.quantity : previous - step.quantity;
      movements.push({
        id: movements.length + 1,
        productId: id,
        productName: product.name,
        type: step.type,
        quantity: step.quantity,
        previousQuantity: previous,
        newQuantity: product.stockQuantity,
        reason: step.reason,
        userId: user.id,
        userName: user.name,
        createdAt: new Date(now - step.daysAgo * DAY).toISOString(),
      });
    }
    product.lowStock = product.stockQuantity <= extra.minimumStock;
    products.push(product);
  }
}
