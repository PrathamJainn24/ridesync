// Shared by seedTestUsers.js and removeTestUsers.js.
//
// Importing env.js loads server/.env (dotenv) and validates it.
import { env } from '../config/env.js';

// The test accounts. example.invalid is a reserved domain that can never
// receive email, so these addresses can't reach a real person.
// The remove script deletes ONLY these exact emails.
export const TEST_USERS = [
  { email: 'test.rider1@example.invalid', name: 'Test Riya', gender: 'female' },
  { email: 'test.rider2@example.invalid', name: 'Test Arjun', gender: 'male' },
  { email: 'test.rider3@example.invalid', name: 'Test Meera', gender: 'female' },
];

export const TEST_EMAILS = TEST_USERS.map((u) => u.email);

// Refuse to run anywhere except a development setup. We check the raw
// process.env value (not env.NODE_ENV) because env.js defaults a MISSING
// NODE_ENV to "development"; for these scripts, missing must mean "no".
export function requireDevelopment(scriptName) {
  if (process.env.NODE_ENV !== 'development' || env.NODE_ENV !== 'development') {
    console.error(
      `${scriptName} only runs when NODE_ENV=development (it is "${process.env.NODE_ENV ?? 'not set'}"). Nothing was changed.`
    );
    process.exit(1);
  }
}
