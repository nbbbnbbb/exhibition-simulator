import { neon } from '@neondatabase/serverless';
import { artworkIntakeHandler } from '../artwork-intake.mjs';

const database = process.env.MA_INTAKE_DATABASE_URL;
const query = database ? neon(database).query : null;
export default artworkIntakeHandler({ query });
