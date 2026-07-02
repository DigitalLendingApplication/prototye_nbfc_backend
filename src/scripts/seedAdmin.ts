import { connectDatabase, disconnectDatabase } from "../config/database";
import { env } from "../config/env";
import { seedAdmin } from "../services/authService";

async function main() {
  if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD || !env.ADMIN_NAME) {
    console.error(
      "Set ADMIN_EMAIL, ADMIN_PASSWORD, and ADMIN_NAME in .env before seeding."
    );
    process.exit(1);
  }

  await connectDatabase();

  const result = await seedAdmin(
    env.ADMIN_EMAIL,
    env.ADMIN_PASSWORD,
    env.ADMIN_NAME
  );

  if (result.created) {
    console.log(`Admin created: ${result.user.email}`);
  } else {
    console.log(`Admin already exists: ${result.user.email}`);
  }

  await disconnectDatabase();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
