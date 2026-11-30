// Loads .env and validates it with Zod, so the app fails fast with a clear
// message if a required setting is missing, instead of crashing later.
import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // .env values are always strings; coerce turns "5000" into the number 5000.
  PORT: z.coerce.number().int().positive().default(5000),
  MONGO_URI: z
    .string()
    .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),

  // Used to sign login tokens. Anyone who knows it can forge a login, so it must be long and random.
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  // Where the React app lives; used to build the link in verification emails.
  CLIENT_URL: z.url().default('http://localhost:5173'),

  // Only emails at exactly this domain may register. Stored lowercase so the
  // comparison in auth.schemas.js is case-insensitive. A leading "@" is tolerated.
  ALLOWED_EMAIL_DOMAIN: z
    .string()
    .trim()
    .toLowerCase()
    .transform((d) => d.replace(/^@/, ''))
    .pipe(z.string().min(3, 'e.g. learner.manipal.edu')),

  // Outgoing mail (Nodemailer). For Gmail: host smtp.gmail.com, port 465,
  // user = the Gmail address, pass = a 16-character App Password.
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive(),
  SMTP_USER: z.string().min(1),
  SMTP_PASS: z.string().min(1),

  // Road-routing server for ride distances. The public demo server is fine for development.
  OSRM_URL: z.url().default('https://router.project-osrm.org'),
  // Place-name search for the map pin picker (OpenStreetMap's public server).
  NOMINATIM_URL: z.url().default('https://nominatim.openstreetmap.org'),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error('Invalid environment variables (check server/.env):');
  for (const issue of result.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = result.data;
