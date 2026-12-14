import { switchBrand } from "@/lib/brand-route";

export function GET(request: Request) {
  return switchBrand(request, "hexstone");
}
