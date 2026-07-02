import { connectDatabase, disconnectDatabase } from "../config/database";
import { seedProducts } from "../services/loanProductService";

async function main() {
  await connectDatabase();
  const results = await seedProducts();
  for (const r of results) {
    console.log(
      r.created
        ? `Created product: ${r.productCode}`
        : `Product already exists: ${r.productCode}`
    );
  }
  await disconnectDatabase();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
