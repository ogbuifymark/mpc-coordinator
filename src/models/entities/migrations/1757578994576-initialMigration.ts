import { MigrationInterface, QueryRunner } from "typeorm";

export class InitialMigration1757578994576 implements MigrationInterface {
    name = 'InitialMigration1757578994576'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE \`mpc_keys\` (\`id\` int NOT NULL AUTO_INCREMENT, \`wallet_id\` varchar(255) NOT NULL, \`user_id\` varchar(255) NOT NULL, \`chain\` varchar(50) NOT NULL, \`public_key\` text NOT NULL, \`public_key_hash\` varchar(255) NULL, \`threshold\` int NOT NULL, \`total_parties\` int NOT NULL, \`status\` enum ('active', 'pending', 'revoked') NOT NULL DEFAULT 'active', \`ethereum_address\` varchar(255) NULL, \`bitcoin_address\` varchar(255) NULL, \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), UNIQUE INDEX \`IDX_8500f5353c5cca9d47dcecd521\` (\`wallet_id\`, \`public_key_hash\`, \`chain\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX \`IDX_8500f5353c5cca9d47dcecd521\` ON \`mpc_keys\``);
        await queryRunner.query(`DROP TABLE \`mpc_keys\``);
    }

}
