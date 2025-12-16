import { DataSource } from 'typeorm';
import { config } from 'dotenv';
import { join } from 'path';

config({ path: join(__dirname, '../.env') });

export default new DataSource({
  type: 'mysql',
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT || '3306', 10),
  username: process.env.DB_USERNAME || process.env.DB_USER,
  password: process.env.DB_PASSWORD || process.env.DB_PASS,
  database: process.env.DB_NAME || 'mpc_coordinator',
  entities: [join(__dirname, 'models/entities/*.entity.{ts,js}')],
  migrationsTableName: 'migrations',
  migrations: [join(__dirname, 'models/entities/migrations/*.{ts,js}')],
  synchronize: false,
}); 