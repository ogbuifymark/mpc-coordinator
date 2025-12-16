import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Unique, BeforeInsert, BeforeUpdate } from 'typeorm';
import * as crypto from 'crypto';

// Composite unique constraint: (walletId, chain)


@Entity({ name: 'mpc_keys' })
@Unique(['walletId', 'publicKeyHash', 'chain'])
export class MpcKey {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Column({ name: 'wallet_id', type: 'varchar', length: 255 })
  walletId: string;

  @Column({name :'user_id'})
  user_id:string;


  @Column({ name: 'chain', type: 'varchar', length: 50 })
  chain: string;

  @Column({ name: 'public_key', type: 'text' })
  publicKey: string;

  @Column({ name: 'public_key_hash', type: 'varchar', length: 255, nullable: true })
  publicKeyHash: string;


  @Column({ name: 'threshold', type: 'int' })
  threshold: number;

  @Column({ name: 'total_parties', type: 'int' })
  totalParties: number;

  @Column({
    name: 'status',
    type: 'enum',
    enum: ['active', 'pending', 'revoked'],
    default: 'active',
  })
  status: 'active' | 'pending' | 'revoked';

  @Column({ name: 'ethereum_address', type: 'varchar', length: 255, nullable: true })
  ethereumAddress?: string;

  @Column({ name: 'bitcoin_address', type: 'varchar', length: 255, nullable: true })
  bitcoinAddress?: string;


  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @BeforeInsert()
  @BeforeUpdate()
  generatePublicKeyHash() {
    if (this.publicKey) {
      this.publicKeyHash = crypto
        .createHash('sha256')
        .update(this.publicKey)
        .digest('hex');
    }
  }
}
// NOTE: You must drop the old unique index on wallet_id in the database for this to work as intended. 